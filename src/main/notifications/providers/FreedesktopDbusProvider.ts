import { app } from 'electron';
import dbus from 'dbus-native';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  NotificationProvider,
  NotificationPayload,
  NotificationCapabilities,
} from '../types';
import {
  formatNotificationSummary,
  formatNotificationBody,
  stripNotificationMarkup,
} from '../../../shared/notificationFormatting';
import { getDesktopEntryName } from '../../utils';
import { mt } from '../../i18n';

interface FreedesktopNotificationsInterface {
  GetCapabilities(): Promise<string[]>;
  Notify(
    appName: string,
    replacesId: number,
    appIcon: string,
    summary: string,
    body: string,
    actions: string[],
    hints: Record<string, dbus.Variant | [string, unknown]>,
    expireTimeout: number
  ): Promise<number>;
  CloseNotification(id: number): Promise<void>;
  on(event: string, callback: (...args: any[]) => void): this;
}

interface TrackedNotification {
  payload: NotificationPayload;
  tempAvatarPath?: string;
  ttlTimer?: NodeJS.Timeout;
}

export class FreedesktopDbusProvider implements NotificationProvider {
  public readonly name = 'freedesktop-dbus';

  private bus: dbus.MessageBus | null = null;
  private iface: FreedesktopNotificationsInterface | null = null;
  private isConnected = false;
  private initPromise: Promise<FreedesktopNotificationsInterface | null> | null = null;
  private availabilityChecked: boolean | null = null;
  private serverCapabilities = new Set<string>();
  private activeNotifications = new Map<number, TrackedNotification>();
  private avatarCacheDir: string;
  private avatarLruCache = new Map<string, string>();
  private static readonly MAX_AVATAR_CACHE_ENTRIES = 50;

  constructor() {
    this.avatarCacheDir = path.join(app.getPath('userData'), 'cache', 'avatars');
    this.initAvatarCache();

    app.on('before-quit', () => {
      this.dispose().catch(() => { });
    });
  }

  private initAvatarCache(): void {
    try {
      if (!fs.existsSync(this.avatarCacheDir)) {
        fs.mkdirSync(this.avatarCacheDir, { recursive: true, mode: 0o700 });
      } else {
        // Clean up leftover avatar files from previous sessions
        fs.promises.readdir(this.avatarCacheDir).then((files) => {
          for (const file of files) {
            fs.promises.unlink(path.join(this.avatarCacheDir, file)).catch(() => { });
          }
        }).catch(() => { });
      }
    } catch (err) {
      console.error('[FreedesktopDbusProvider] Failed to initialize avatar cache directory:', err);
    }
  }

  public async isAvailable(): Promise<boolean> {
    if (process.platform !== 'linux') {
      return false;
    }
    if (this.availabilityChecked !== null && this.isConnected) {
      return this.availabilityChecked;
    }

    try {
      const iface = await this.ensureInterface();
      this.availabilityChecked = !!iface;
      return this.availabilityChecked;
    } catch {
      this.availabilityChecked = false;
      return false;
    }
  }

  public getCapabilities(): NotificationCapabilities {
    return {
      actions: true,
      inlineReply: true,
      customIcons: true,
    };
  }

  private async ensureInterface(): Promise<FreedesktopNotificationsInterface | null> {
    if (this.iface && this.isConnected) {
      return this.iface;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        if (!this.bus) {
          this.bus = dbus.sessionBus();
          this.bus.connection.on('error', (err: any) => {
            console.warn('[FreedesktopDbusProvider] D-Bus session bus error:', err);
            this.cleanupBus();
          });
        }

        const iface = await this.bus.getInterface<FreedesktopNotificationsInterface>(
          'org.freedesktop.Notifications',
          '/org/freedesktop/Notifications',
          'org.freedesktop.Notifications'
        );

        // Bind signals
        iface.on('ActionInvoked', (id: number, actionKey: string) => {
          const tracked = this.activeNotifications.get(id);
          if (!tracked) return;

          this.cleanupTracked(id);
          try {
            tracked.payload.onAction?.(actionKey);
          } catch (err) {
            console.error('[FreedesktopDbusProvider] Error in onAction callback:', err);
          }
        });

        iface.on('NotificationReplied', (id: number, replyText: string) => {
          const tracked = this.activeNotifications.get(id);
          if (!tracked) return;

          this.cleanupTracked(id);
          try {
            tracked.payload.onReply?.(replyText);
          } catch (err) {
            console.error('[FreedesktopDbusProvider] Error in onReply callback:', err);
          }
        });

        iface.on('NotificationClosed', (id: number, reason: number) => {
          const tracked = this.activeNotifications.get(id);
          if (!tracked) return;

          this.cleanupTracked(id);
          try {
            tracked.payload.onClose?.(reason);
          } catch (err) {
            console.error('[FreedesktopDbusProvider] Error in onClose callback:', err);
          }
        });

        this.iface = iface;
        this.isConnected = true;

        try {
          const caps = await iface.GetCapabilities();
          if (Array.isArray(caps)) {
            this.serverCapabilities = new Set(caps.map((c) => String(c).toLowerCase()));
          }
        } catch (e) {
          console.warn('[FreedesktopDbusProvider] Could not retrieve server capabilities:', e);
        }

        return this.iface;
      } catch (err) {
        console.warn('[FreedesktopDbusProvider] Could not connect to org.freedesktop.Notifications:', err);
        this.cleanupBus();
        return null;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  private cleanupBus(): void {
    this.isConnected = false;
    this.iface = null;
    this.initPromise = null;
    if (this.bus) {
      try {
        this.bus.connection.end();
      } catch { }
      this.bus = null;
    }
  }

  private cleanupTracked(id: number): void {
    const tracked = this.activeNotifications.get(id);
    if (!tracked) return;

    this.activeNotifications.delete(id);

    if (tracked.ttlTimer) {
      clearTimeout(tracked.ttlTimer);
    }

    if (tracked.tempAvatarPath && !this.isPathInLru(tracked.tempAvatarPath)) {
      fs.promises.unlink(tracked.tempAvatarPath).catch(() => { });
    }
  }

  private isPathInLru(filePath: string): boolean {
    for (const p of this.avatarLruCache.values()) {
      if (p === filePath) return true;
    }
    return false;
  }

  private writeTempAvatar(dataUrl: string): string | null {
    try {
      if (this.avatarLruCache.has(dataUrl)) {
        const cachedPath = this.avatarLruCache.get(dataUrl)!;
        if (fs.existsSync(cachedPath)) {
          this.avatarLruCache.delete(dataUrl);
          this.avatarLruCache.set(dataUrl, cachedPath);
          return cachedPath;
        } else {
          this.avatarLruCache.delete(dataUrl);
        }
      }

      const match = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return null;

      const rawExt = match[1].toLowerCase();
      const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
      const buffer = Buffer.from(match[2], 'base64');

      const contentHash = crypto.createHash('sha256').update(buffer).digest('hex').substring(0, 16);
      const filename = `avatar-${contentHash}.${ext}`;
      const fullPath = path.join(this.avatarCacheDir, filename);

      if (!fs.existsSync(fullPath)) {
        fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
      }

      if (this.avatarLruCache.size >= FreedesktopDbusProvider.MAX_AVATAR_CACHE_ENTRIES) {
        const oldestKey = this.avatarLruCache.keys().next().value;
        if (oldestKey) {
          const oldPath = this.avatarLruCache.get(oldestKey);
          this.avatarLruCache.delete(oldestKey);
          if (oldPath && oldPath !== fullPath && !this.isPathInLru(oldPath)) {
            fs.promises.unlink(oldPath).catch(() => { });
          }
        }
      }

      this.avatarLruCache.set(dataUrl, fullPath);
      return fullPath;
    } catch (err) {
      console.error('[FreedesktopDbusProvider] Failed to cache avatar:', err);
      return null;
    }
  }

  public async notify(payload: NotificationPayload): Promise<number | null> {
    const iface = await this.ensureInterface();
    if (!iface) {
      return null;
    }

    const title = formatNotificationSummary(payload.title, 256);
    const supportsMarkup = this.serverCapabilities.size === 0 || this.serverCapabilities.has('body-markup');
    const body = supportsMarkup
      ? formatNotificationBody(payload.body, 4096)
      : stripNotificationMarkup(payload.body, 4096);

    let iconPath = '';
    let tempAvatarPath: string | undefined;

    if (payload.icon && payload.icon.startsWith('data:image/')) {
      const cached = this.writeTempAvatar(payload.icon);
      if (cached) {
        iconPath = cached;
        tempAvatarPath = cached;
      }
    } else if (payload.icon) {
      // Local path or system icon name
      iconPath = payload.icon;
    }

    if (!iconPath) {
      const candidates = [
        path.join(app.getAppPath(), 'dist/renderer/icon.png'),
        path.join(app.getAppPath(), 'public/icon.png'),
        path.join(app.getAppPath(), 'build/icon.png'),
        path.join(app.getAppPath(), 'build/icons/512x512.png'),
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          iconPath = p;
          break;
        }
      }
      if (!iconPath) {
        iconPath = getDesktopEntryName();
      }
    }

    // Build action list: [action_id, label, ...]
    const actionsList: string[] = [];
    if (payload.actions && payload.actions.length > 0) {
      for (const action of payload.actions) {
        actionsList.push(action.id, formatNotificationSummary(action.label, 100));
      }
    }

    if (payload.canReply) {
      if (!actionsList.includes('inline-reply')) {
        actionsList.push('inline-reply', mt('main:notifications.reply'));
      }
    }

    if (actionsList.length === 0) {
      actionsList.push('default', mt('main:notifications.actionOpen'));
    }

    const hints: Record<string, dbus.Variant> = {
      'desktop-entry': new dbus.Variant('s', getDesktopEntryName()),
      'resident': new dbus.Variant('b', true),
    };

    if (payload.canReply) {
      const placeholder = payload.replyPlaceholder
        ? formatNotificationSummary(payload.replyPlaceholder, 256)
        : mt('main:notifications.replyPlaceholder', { title });
      hints['x-kde-reply-placeholder-text'] = new dbus.Variant('s', placeholder);
    }

    // Timeout: -1 = server default, 0 = never expire, >0 = ms
    let expireTimeout = 10000;
    if (typeof payload.timeoutMs === 'number') {
      expireTimeout = payload.timeoutMs;
    }

    const replacesId = typeof payload.replacesId === 'number'
      ? payload.replacesId
      : (typeof payload.replacesId === 'string' ? parseInt(payload.replacesId, 10) || 0 : 0);

    try {
      const nid = await iface.Notify(
        'WAllie',
        replacesId,
        iconPath,
        title,
        body,
        actionsList,
        hints,
        expireTimeout
      ) as number;

      if (nid > 0) {
        // If replacesId was tracked under a different ID, clean up old entry
        if (replacesId > 0 && replacesId !== nid) {
          this.cleanupTracked(replacesId);
        }

        // Track notification for lifecycle callbacks & memory TTL cleanup
        const ttlMs = expireTimeout > 0 ? expireTimeout + 15000 : 120000;
        const ttlTimer = setTimeout(() => {
          this.cleanupTracked(nid);
        }, ttlMs);

        this.activeNotifications.set(nid, {
          payload,
          tempAvatarPath,
          ttlTimer,
        });

        return nid;
      }

      // If notification was not accepted, clean up any temp avatar
      if (tempAvatarPath) {
        fs.promises.unlink(tempAvatarPath).catch(() => { });
      }
      return null;
    } catch (err) {
      console.error('[FreedesktopDbusProvider] Notify failed:', err);
      if (tempAvatarPath) {
        fs.promises.unlink(tempAvatarPath).catch(() => { });
      }
      return null;
    }
  }

  public async close(id: number | string): Promise<void> {
    const numId = typeof id === 'number' ? id : parseInt(id, 10);
    if (!numId) return;

    if (this.iface && this.isConnected) {
      try {
        await this.iface.CloseNotification(numId);
      } catch (err) {
        console.warn(`[FreedesktopDbusProvider] CloseNotification failed for id ${numId}:`, err);
      }
    }

    this.cleanupTracked(numId);
  }

  public async dispose(): Promise<void> {
    for (const p of this.avatarLruCache.values()) {
      fs.promises.unlink(p).catch(() => { });
    }
    this.avatarLruCache.clear();
    for (const id of Array.from(this.activeNotifications.keys())) {
      this.cleanupTracked(id);
    }
    this.cleanupBus();
  }
}
