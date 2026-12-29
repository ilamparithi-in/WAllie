import { app, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { state } from './state';
import { showAppToast, getConfigDir, getActiveWindow } from './utils';
import { DownloadRecord } from '../shared/types';
import { notificationManager } from './notifications/index';
import { saveSettings } from './config';
import { mt } from './i18n';
export {
  LARGE_FILE_THRESHOLD,
  computeFileSha256Sync,
  computeFileSha256,
  validateFileContentSafety,
} from './downloadSafety';
import {
  LARGE_FILE_THRESHOLD,
  computeFileSha256Sync,
  computeFileSha256,
  validateFileContentSafety,
} from './downloadSafety';

export interface FileMatchOptions {
  size?: number;
  hash?: string;
}

export type DownloadIntent = 'first-download' | 'second-click' | 'context-menu-download' | 'export-download' | 'none';

export class DownloadManager extends EventEmitter {
  private downloadsFile: string;
  private history: DownloadRecord[] = [];
  private lastManualDownloadPath?: string;
  private lastOpenedPath?: string;
  private lastOpenedFilename?: string;
  private lastOpenedTimestamp: number = 0;
  private exportDownloadedPaths: Set<string> = new Set();
  private consumedExportPaths: Set<string> = new Set();
  private pendingIntent: {
    intent: DownloadIntent;
    filename?: string;
    size?: number;
    hash?: string;
    autoOpen?: boolean;
    timestamp: number;
  } = { intent: 'none', timestamp: 0 };

  constructor() {
    super();
    this.downloadsFile = path.join(getConfigDir(), 'downloads.json');
    this.lastManualDownloadPath = state.globalSettings?.lastManualDownloadPath;
    this.loadHistory();
  }

  private loadHistory(): void {
    try {
      if (fs.existsSync(this.downloadsFile)) {
        const data = fs.readFileSync(this.downloadsFile, 'utf8');
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          this.history = parsed;
        }
      }
    } catch (err) {
      console.error('Failed to load download history:', err);
      this.history = [];
    }
  }

  private async saveHistory(): Promise<void> {
    try {
      // Keep up to 200 recent records
      if (this.history.length > 200) {
        this.history = this.history.slice(0, 200);
      }
      await fs.promises.writeFile(this.downloadsFile, JSON.stringify(this.history, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch (err) {
      console.error('Failed to save download history:', err);
    }
  }

  public getHistory(): DownloadRecord[] {
    return [...this.history];
  }

  public async clearHistory(): Promise<boolean> {
    this.history = [];
    await this.saveHistory();
    return true;
  }

  public async addRecord(record: DownloadRecord): Promise<void> {
    // Add to beginning of history
    this.history.unshift(record);
    await this.saveHistory();
  }

  public setIntent(
    intent: DownloadIntent | 'anchor-detected',
    filename?: string,
    size?: number,
    hash?: string,
    autoOpen?: boolean
  ): void {
    if (intent === 'anchor-detected') {
      if (this.pendingIntent.intent !== 'none' && Date.now() - this.pendingIntent.timestamp <= 5000) {
        if (filename && !this.pendingIntent.filename) {
          this.pendingIntent.filename = filename;
        }
        if (size !== undefined && this.pendingIntent.size === undefined) {
          this.pendingIntent.size = size;
        }
        if (hash && !this.pendingIntent.hash) {
          this.pendingIntent.hash = hash;
        }
        if (autoOpen !== undefined && this.pendingIntent.autoOpen === undefined) {
          this.pendingIntent.autoOpen = autoOpen;
        }
        return;
      }
      this.pendingIntent = {
        intent: 'none',
        filename,
        size,
        hash,
        autoOpen,
        timestamp: Date.now(),
      };
      return;
    }
    this.pendingIntent = {
      intent,
      filename,
      size,
      hash,
      autoOpen,
      timestamp: Date.now(),
    };
  }

  private isExportActive: boolean = false;

  public setExportActive(active: boolean): void {
    this.isExportActive = active;
    if (!active) {
      this.consumedExportPaths.clear();
    }
    console.log(`[DownloadManager] Chat export active state set to: ${active}`);
  }

  public markExportPathConsumed(p: string): void {
    if (p) {
      this.consumedExportPaths.add(path.resolve(p));
    }
  }

  public getIsExportActive(): boolean {
    return this.isExportActive;
  }

  public isExportDownloadedPath(p: string): boolean {
    return this.exportDownloadedPaths.has(path.resolve(p));
  }

  public removeExportDownloadedPath(p: string): void {
    this.exportDownloadedPaths.delete(path.resolve(p));
  }

  public consumeIntent(): { intent: DownloadIntent; filename?: string; size?: number; hash?: string; autoOpen?: boolean } {
    const now = Date.now();
    // Allow up to 5 seconds between DOM click and will-download event (or up to 45s for export downloads)
    const maxAge = this.pendingIntent.intent === 'export-download' ? 45000 : 5000;
    if (now - this.pendingIntent.timestamp <= maxAge) {
      const result = { ...this.pendingIntent };
      this.pendingIntent = { intent: 'none', timestamp: 0 };
      return result;
    }
    return { intent: 'none' };
  }

  public handleDownloadFailure(errorText: string, filename?: string): void {
    console.warn('[DownloadManager] WhatsApp download failure detected:', errorText, filename);
    const targetName = filename || this.pendingIntent.filename;
    this.pendingIntent = { intent: 'none', timestamp: 0 };

    if (targetName) {
      const existing = this.findExistingDownloadedFile(targetName);
      if (existing && fs.existsSync(existing.savePath)) {
        showAppToast(`File missing on phone, but found your local copy! Opening ${targetName}...`);
        this.openDownloadedFile(existing.savePath);
        return;
      }
    }
    showAppToast(`Download failed: File is no longer available on your phone.`);
  }

  public doesFileMatch(
    candidatePath: string,
    candidateFilename: string,
    targetFilename: string,
    cachedSize?: number,
    cachedHash?: string,
    options?: FileMatchOptions
  ): boolean {
    if (!fs.existsSync(candidatePath)) return false;

    // 1. Filename match (case-insensitive & trimmed, tolerating duplicate counter suffixes like ' (1)')
    const norm = (s: string) => s.trim().toLowerCase();
    const cleanTarget = norm(targetFilename);
    const cleanCandidateName = norm(candidateFilename);
    const cleanBase = norm(path.basename(candidatePath));

    const stripCounter = (name: string) => {
      const ext = path.extname(name);
      const base = path.basename(name, ext).replace(/\s*\(\d+\)$/, '').trim();
      return `${base}${ext}`.toLowerCase();
    };

    const targetNoCounter = stripCounter(cleanTarget);
    const candidateNoCounter = stripCounter(cleanCandidateName);
    const baseNoCounter = stripCounter(cleanBase);

    const isNameMatch =
      cleanCandidateName === cleanTarget ||
      cleanBase === cleanTarget ||
      candidateNoCounter === targetNoCounter ||
      baseNoCounter === targetNoCounter;

    if (!isNameMatch) {
      return false;
    }

    // If no size or hash options provided, matching name & existence is sufficient
    if (!options || (options.size === undefined && !options.hash)) {
      return true;
    }

    let diskSize = cachedSize;
    if (diskSize === undefined) {
      try {
        diskSize = fs.statSync(candidatePath).size;
      } catch {
        return false;
      }
    }

    // 2. Check if it's considered a large file (> 20 MB)
    const targetSize = options.size !== undefined ? options.size : diskSize;
    const isLarge = targetSize > LARGE_FILE_THRESHOLD || diskSize > LARGE_FILE_THRESHOLD;

    if (isLarge) {
      // For large files, compare the file size alone with 5% tolerance
      if (options.size !== undefined) {
        const tolerance = Math.max(diskSize * 0.05, 1024);
        const diff = Math.abs(diskSize - options.size);
        if (diff > tolerance) {
          return false;
        }
      }
      return true;
    }

    // 3. For non-large files, match both name and hash (with fallback to size with 5% tolerance if hash not yet available)
    if (options.hash) {
      let fileHash = cachedHash;
      if (!fileHash) {
        try {
          fileHash = computeFileSha256Sync(candidatePath);
        } catch (err) {
          console.error('[DownloadManager] Failed to compute hash of file on disk:', err);
        }
      }
      if (fileHash && fileHash.toLowerCase() !== options.hash.toLowerCase()) {
        return false;
      }
      return true;
    }

    if (options.size !== undefined) {
      // When size comes from UI text (e.g. "3 MB", "719 kB", "5 MB"), WhatsApp rounds aggressively.
      // Allow generous tolerance (e.g. 35% or 2MB) so rounded UI sizes don't falsely reject valid files!
      const tolerance = Math.max(diskSize * 0.35, 2 * 1024 * 1024);
      const diff = Math.abs(diskSize - options.size);
      if (diff > tolerance) {
        return false;
      }
    }

    return true;
  }

  public findExistingDownloadedFile(filename: string, options?: FileMatchOptions): DownloadRecord | undefined {
    if (!filename || typeof filename !== 'string') return undefined;

    const tryFind = (targetName: string): DownloadRecord | undefined => {
      // 1. Check history for completed records matching criteria
      const inHistory = this.history.find((rec) => {
        if (rec.state !== 'completed') return false;
        return this.doesFileMatch(rec.savePath, rec.filename, targetName, rec.fileSize, rec.fileHash, options);
      });

      if (inHistory) return inHistory;

      // 2. Fallback: check default download directory
      const defaultDir = state.globalSettings?.defaultDownloadsPath || app.getPath('downloads');
      const defaultPath = path.join(defaultDir, targetName.trim());
      if (this.doesFileMatch(defaultPath, targetName, targetName, undefined, undefined, options)) {
        let statSize: number | undefined;
        let statHash: string | undefined;
        try {
          statSize = fs.statSync(defaultPath).size;
          if (statSize <= LARGE_FILE_THRESHOLD) {
            statHash = computeFileSha256Sync(defaultPath);
          }
        } catch { }
        return {
          id: Date.now(),
          filename: targetName.trim(),
          savePath: defaultPath,
          fileSize: statSize,
          fileHash: statHash,
          timestamp: Date.now(),
          state: 'completed',
        };
      }

      // 2b. If exact path not found, scan directory for duplicate counter variants e.g. "name (1).ext"
      const scanDirForDuplicates = (dir: string): DownloadRecord | undefined => {
        try {
          if (!fs.existsSync(dir)) return undefined;
          const files = fs.readdirSync(dir);
          const candidates: { path: string; name: string; mtime: number }[] = [];
          for (const f of files) {
            const candidatePath = path.join(dir, f);
            if (this.doesFileMatch(candidatePath, f, targetName, undefined, undefined, options)) {
              try {
                const stat = fs.statSync(candidatePath);
                candidates.push({ path: candidatePath, name: f, mtime: stat.mtimeMs });
              } catch { }
            }
          }
          if (candidates.length > 0) {
            candidates.sort((a, b) => b.mtime - a.mtime);
            const best = candidates[0];
            let statSize: number | undefined;
            let statHash: string | undefined;
            try {
              statSize = fs.statSync(best.path).size;
              if (statSize <= LARGE_FILE_THRESHOLD) {
                statHash = computeFileSha256Sync(best.path);
              }
            } catch { }
            return {
              id: Date.now(),
              filename: best.name,
              savePath: best.path,
              fileSize: statSize,
              fileHash: statHash,
              timestamp: Date.now(),
              state: 'completed',
            };
          }
        } catch { }
        return undefined;
      };

      const scannedDefault = scanDirForDuplicates(defaultDir);
      if (scannedDefault) return scannedDefault;

      // 3. Fallback: check last manual download directory
      const manualDir = this.lastManualDownloadPath || state.globalSettings?.lastManualDownloadPath;
      if (manualDir && manualDir !== defaultDir && fs.existsSync(manualDir)) {
        const manualPath = path.join(manualDir, targetName.trim());
        if (this.doesFileMatch(manualPath, targetName, targetName, undefined, undefined, options)) {
          let statSize: number | undefined;
          let statHash: string | undefined;
          try {
            statSize = fs.statSync(manualPath).size;
            if (statSize <= LARGE_FILE_THRESHOLD) {
              statHash = computeFileSha256Sync(manualPath);
            }
          } catch { }
          return {
            id: Date.now(),
            filename: targetName.trim(),
            savePath: manualPath,
            fileSize: statSize,
            fileHash: statHash,
            timestamp: Date.now(),
            state: 'completed',
          };
        }

        const scannedManual = scanDirForDuplicates(manualDir);
        if (scannedManual) return scannedManual;
      }

      return undefined;
    };

    // Primary search with exact filename
    const direct = tryFind(filename);
    if (direct) return direct;

    // WhatsApp often appends .txt to script/code files or .zip to compressed models
    if (!filename.toLowerCase().endsWith('.txt')) {
      const withTxt = tryFind(`${filename}.txt`);
      if (withTxt) return withTxt;
    }
    if (!filename.toLowerCase().endsWith('.zip')) {
      const withZip = tryFind(`${filename}.zip`);
      if (withZip) return withZip;
    }
    if (filename.toLowerCase().endsWith('.txt')) {
      const stripped = tryFind(filename.slice(0, -4));
      if (stripped) return stripped;
    }

    return undefined;
  }

  public async handleFileCardClick(filename: string, options?: FileMatchOptions): Promise<{ handled: boolean; isExisting: boolean }> {
    if (!filename || typeof filename !== 'string') return { handled: false, isExisting: false };
    const trimmed = filename.trim();

    const existing = this.findExistingDownloadedFile(trimmed, options);
    if (!existing) {
      return { handled: false, isExisting: false };
    }

    this.setIntent('second-click', trimmed, options?.size, options?.hash);

    const action = state.globalSettings?.fileSecondClickAction || 'open';
    if (action === 'open') {
      if (this.lastOpenedPath === existing.savePath && Date.now() - this.lastOpenedTimestamp < 1500) {
        return { handled: true, isExisting: true };
      }
      this.lastOpenedPath = path.resolve(existing.savePath);
      this.lastOpenedFilename = trimmed.toLowerCase();
      this.lastOpenedTimestamp = Date.now();
      console.log(`[DownloadManager] Opening file directly on card click: ${existing.savePath}`);
      await this.openDownloadedFile(existing.savePath);
      showAppToast(`Opened ${trimmed}`);
      return { handled: true, isExisting: true };
    } else if (action === 'showInFolder') {
      if (this.lastOpenedPath === existing.savePath && Date.now() - this.lastOpenedTimestamp < 1500) {
        return { handled: true, isExisting: true };
      }
      this.lastOpenedPath = existing.savePath;
      this.lastOpenedTimestamp = Date.now();
      console.log(`[DownloadManager] Revealing file in folder on card click: ${existing.savePath}`);
      this.showItemInFolder(existing.savePath);
      showAppToast(`Revealed ${trimmed} in folder.`);
      return { handled: true, isExisting: true };
    }

    return { handled: false, isExisting: true };
  }

  public async openDownloadedFile(filePath: string): Promise<boolean> {
    try {
      if (!filePath || typeof filePath !== 'string') {
        return false;
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return false;
      }

      const safety = validateFileContentSafety(resolved);
      if (!safety.safe) {
        console.warn(`[DownloadManager] Blocked automatic opening of ${resolved}: ${safety.reason}`);
        showAppToast('For security, this file cannot be opened directly. Revealing in folder instead.');
        shell.showItemInFolder(resolved);
        return false;
      }

      const error = await shell.openPath(resolved);
      return !error;
    } catch (err) {
      console.error('Failed to open downloaded file:', err);
      return false;
    }
  }

  public showItemInFolder(filePath: string): boolean {
    try {
      if (!filePath || typeof filePath !== 'string') {
        return false;
      }
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) {
        return false;
      }
      shell.showItemInFolder(resolved);
      return true;
    } catch (err) {
      console.error('Failed to show item in folder:', err);
      return false;
    }
  }

  public async chooseDownloadsFolder(): Promise<string | null> {
    const current = state.globalSettings?.defaultDownloadsPath || app.getPath('downloads');
    const targetWin = getActiveWindow();
    const result = await dialog.showOpenDialog(targetWin as any, {
      title: mt('main:dialogs.chooseDownloadsFolder.title'),
      defaultPath: current,
      properties: ['openDirectory', 'createDirectory'],
    });

    if (!result.canceled && result.filePaths.length > 0) {
      return result.filePaths[0];
    }
    return null;
  }

  public getDefaultDownloadsDir(): string {
    const defaultDir = state.globalSettings?.defaultDownloadsPath || app.getPath('downloads');
    if (!fs.existsSync(defaultDir)) {
      try {
        fs.mkdirSync(defaultDir, { recursive: true });
      } catch (err) {
        console.error('Failed to create default downloads directory:', err);
      }
    }
    return defaultDir;
  }

  public getPromptDownloadsDir(): string {
    const defaultDir = this.getDefaultDownloadsDir();
    const manualDir = this.lastManualDownloadPath || state.globalSettings?.lastManualDownloadPath;
    return (manualDir && fs.existsSync(manualDir)) ? manualDir : defaultDir;
  }

  public shouldAskWhereToSave(): boolean {
    return !!state.globalSettings?.askWhereToSaveEveryTime;
  }

  public recordManualDownloadPath(filePath?: string): void {
    if (!filePath) return;
    const dir = path.dirname(filePath);
    if (dir && fs.existsSync(dir) && dir !== this.lastManualDownloadPath) {
      this.lastManualDownloadPath = dir;
      if (state.globalSettings) {
        state.globalSettings.lastManualDownloadPath = dir;
        saveSettings(state.globalSettings);
      }
    }
  }

  public emitDownloadProgress(payload: {
    id: number | string;
    filename: string;
    savePath: string;
    percent: number;
    state: 'progressing' | 'completed' | 'failed' | 'cancelled';
    receivedBytes?: number;
    totalBytes?: number;
  }): void {
    state.mainWindow?.webContents.send('download:progress', payload);
  }

  public async recordCompletedDownload(params: {
    id: number | string;
    filename: string;
    savePath: string;
    fileSize: number;
    mimeType?: string;
    accountId?: string;
  }): Promise<DownloadRecord> {
    let fileHash: string | undefined;
    if (params.fileSize <= LARGE_FILE_THRESHOLD && fs.existsSync(params.savePath)) {
      try {
        fileHash = await computeFileSha256(params.savePath);
      } catch (err) {
        console.error('[DownloadManager] Failed to hash downloaded file:', err);
      }
    }

    const record: DownloadRecord = {
      id: params.id,
      filename: params.filename,
      savePath: params.savePath,
      fileSize: params.fileSize,
      fileHash,
      mimeType: params.mimeType,
      timestamp: Date.now(),
      accountId: params.accountId,
      state: 'completed',
    };

    await this.addRecord(record);
    this.emit('download-completed', record);
    this.emitDownloadProgress({
      id: params.id,
      filename: params.filename,
      savePath: params.savePath,
      percent: 100,
      state: 'completed',
    });
    return record;
  }

  public async notifyDownloadComplete(finalPath: string): Promise<void> {
    if (state.globalSettings?.downloadNotificationsEnabled === false) {
      return;
    }
    const dismissalTimeSec = typeof state.globalSettings?.notificationDismissalTime === 'number'
      ? state.globalSettings.notificationDismissalTime
      : 10;
    const timeoutMs = dismissalTimeSec === -1 ? -1 : (dismissalTimeSec === 0 ? 0 : dismissalTimeSec * 1000);

    await notificationManager.notify({
      title: mt('main:notifications.downloadComplete'),
      body: mt('main:notifications.downloadCompleteBody', { filename: path.basename(finalPath) }),
      icon: 'document-save',
      timeoutMs,
      actions: [
        { id: 'default', label: mt('main:notifications.actionOpen') },
        { id: 'open', label: mt('main:notifications.actionOpen') },
        { id: 'show_in_folder', label: mt('main:notifications.actionShowInFolder') },
      ],
      onAction: (actionId) => {
        if (actionId === 'default' || actionId === 'open') {
          this.openDownloadedFile(finalPath);
        } else if (actionId === 'show_in_folder') {
          this.showItemInFolder(finalPath);
        }
      },
    });
  }

  public handleWillDownload(
    item: Electron.DownloadItem,
    _webContents: Electron.WebContents,
    accountId: string
  ): void {
    const fileName = item.getFilename();
    const startTime = item.getStartTime();
    const totalBytes = item.getTotalBytes();
    const { intent, filename: intentFilename, size: intentSize, hash: intentHash, autoOpen: intentAutoOpen } = this.consumeIntent();

    const isContextMenu = intent === 'context-menu-download';
    const isSecondClick = intent === 'second-click';
    const isExportDownload = intent === 'export-download' || this.isExportActive;
    const askEveryTime = !this.isExportActive && !!state.globalSettings?.askWhereToSaveEveryTime;
    const secondClickAction = state.globalSettings?.fileSecondClickAction || 'open';

    const matchOpts: FileMatchOptions = {
      size: intentSize !== undefined ? intentSize : (totalBytes > 0 ? totalBytes : undefined),
      hash: intentHash,
    };

    // Check if file exists matching name and hash/size
    const existing = this.findExistingDownloadedFile(fileName, matchOpts) ||
      (intentFilename ? this.findExistingDownloadedFile(intentFilename, matchOpts) : undefined);

    // If file already exists and matches on disk, handle as second click (open / showInFolder)
    // unless user explicitly selected "Download" from context menu or action is 'download' or an export is active
    if (!isContextMenu && !isExportDownload && !this.isExportActive && existing) {
      const isRecentlyOpened = (
        (this.lastOpenedPath && (this.lastOpenedPath === path.resolve(existing.savePath) || path.basename(this.lastOpenedPath).toLowerCase() === fileName.toLowerCase())) ||
        (this.lastOpenedFilename && (this.lastOpenedFilename === fileName.toLowerCase() || (intentFilename && this.lastOpenedFilename === intentFilename.toLowerCase())))
      ) && Date.now() - this.lastOpenedTimestamp < 5000;

      if (isRecentlyOpened) {
        console.log(`[DownloadManager] Download cancelled as file was already opened on click: ${fileName}`);
        item.cancel();
        return;
      }
      if (secondClickAction === 'open') {
        console.log(`[DownloadManager] Matching downloaded file detected for ${fileName}. Opening existing file.`);
        item.cancel();
        this.lastOpenedPath = path.resolve(existing.savePath);
        this.lastOpenedFilename = fileName.toLowerCase();
        this.lastOpenedTimestamp = Date.now();
        this.openDownloadedFile(existing.savePath);
        showAppToast(`Opened ${fileName}`);
        return;
      } else if (secondClickAction === 'showInFolder') {
        console.log(`[DownloadManager] Matching downloaded file detected for ${fileName}. Revealing in folder.`);
        item.cancel();
        this.lastOpenedPath = path.resolve(existing.savePath);
        this.lastOpenedFilename = fileName.toLowerCase();
        this.lastOpenedTimestamp = Date.now();
        this.showItemInFolder(existing.savePath);
        showAppToast(`Revealed ${fileName} in folder.`);
        return;
      }
      // If secondClickAction === 'download', fall through to download again
    }

    const shouldPrompt = !isExportDownload && (isContextMenu || askEveryTime || (isSecondClick && secondClickAction === 'saveAs'));
    const defaultDir = this.getDefaultDownloadsDir();
    const promptDir = this.getPromptDownloadsDir();

    if (shouldPrompt) {
      const ext = path.extname(fileName).replace(/^\./, '');
      const filters = ext
        ? [{ name: `${ext.toUpperCase()}`, extensions: [ext] }, { name: mt('main:contextMenu.filterAllFiles'), extensions: ['*'] }]
        : [{ name: mt('main:contextMenu.filterAllFiles'), extensions: ['*'] }];
      item.setSaveDialogOptions({
        title: mt('main:dialogs.saveAs.title'),
        defaultPath: path.join(promptDir, fileName),
        filters,
      });
    } else {
      const savePath = path.join(defaultDir, fileName);
      let uniqueSavePath = savePath;
      let counter = 1;
      const ext = path.extname(fileName);
      const base = path.basename(fileName, ext);
      while (fs.existsSync(uniqueSavePath)) {
        uniqueSavePath = path.join(defaultDir, `${base} (${counter})${ext}`);
        counter++;
      }
      item.setSavePath(uniqueSavePath);
    }

    const recordManualPath = (filePath?: string) => {
      if (shouldPrompt && filePath) {
        this.recordManualDownloadPath(filePath);
      }
    };

    const initialSavePath = item.getSavePath() || path.join(promptDir, fileName);

    state.mainWindow?.webContents.send('download:progress', {
      id: startTime,
      filename: fileName,
      savePath: initialSavePath,
      percent: 0,
      state: 'progressing',
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
    });

    item.on('updated', (_event, stateName) => {
      recordManualPath(item.getSavePath());
      const currentSavePath = item.getSavePath() || path.join(promptDir, fileName);
      if (stateName === 'interrupted') {
        state.mainWindow?.webContents.send('download:progress', {
          id: startTime,
          filename: fileName,
          savePath: currentSavePath,
          percent: 0,
          state: 'failed',
        });
      } else if (stateName === 'progressing') {
        if (!item.isPaused()) {
          const received = item.getReceivedBytes();
          const total = item.getTotalBytes();
          const percent = total > 0 ? Math.round((received / total) * 100) : 0;
          state.mainWindow?.webContents.send('download:progress', {
            id: startTime,
            filename: fileName,
            savePath: currentSavePath,
            percent,
            state: 'progressing',
            receivedBytes: received,
            totalBytes: total,
          });
        }
      }
    });

    item.once('done', async (_event, stateName) => {
      const finalPath = item.getSavePath() || path.join(promptDir, fileName);
      recordManualPath(finalPath);
      if (stateName === 'completed') {
        let fileHash: string | undefined;
        const totalBytes = item.getTotalBytes();
        if (totalBytes <= LARGE_FILE_THRESHOLD && fs.existsSync(finalPath)) {
          try {
            fileHash = await computeFileSha256(finalPath);
          } catch (err) {
            console.error('[DownloadManager] Failed to hash downloaded file:', err);
          }
        }

        const record: DownloadRecord = {
          id: startTime,
          filename: fileName,
          savePath: finalPath,
          fileSize: totalBytes,
          fileHash,
          mimeType: item.getMimeType(),
          timestamp: Date.now(),
          accountId,
          state: 'completed',
        };

        await this.addRecord(record);
        if (isExportDownload || this.isExportActive) {
          this.exportDownloadedPaths.add(path.resolve(finalPath));
        }
        this.emit('download-completed', record);

        state.mainWindow?.webContents.send('download:progress', {
          id: startTime,
          filename: fileName,
          savePath: finalPath,
          percent: 100,
          state: 'completed',
        });

        // Do not auto-open or notify for background chat export downloads or whenever an export is active
        if (!isExportDownload && !this.isExportActive) {
          // Auto-open if user initiated download by clicking file card to open it
          const shouldAutoOpen = intentAutoOpen || (intent === 'first-download' && secondClickAction === 'open');
          if (shouldAutoOpen) {
            console.log(`[DownloadManager] Auto-opening freshly downloaded file: ${finalPath}`);
            await this.openDownloadedFile(finalPath);
            showAppToast(`Opened ${fileName}`);
          } else if (secondClickAction === 'showInFolder' && intentAutoOpen) {
            console.log(`[DownloadManager] Auto-revealing freshly downloaded file: ${finalPath}`);
            this.showItemInFolder(finalPath);
            showAppToast(`Revealed ${fileName} in folder.`);
          }

          await this.notifyDownloadComplete(finalPath);
        }
      } else if (stateName === 'cancelled') {
        this.emit('download-failed', { filename: fileName, savePath: finalPath, state: 'cancelled' });
        state.mainWindow?.webContents.send('download:progress', {
          id: startTime,
          filename: fileName,
          savePath: finalPath,
          percent: 0,
          state: 'cancelled',
        });
      } else {
        this.emit('download-failed', { filename: fileName, savePath: finalPath, state: 'failed' });
        state.mainWindow?.webContents.send('download:progress', {
          id: startTime,
          filename: fileName,
          savePath: finalPath,
          percent: 0,
          state: 'failed',
        });
      }
    });
  }

  /**
   * Waits for a pending download to complete matching an optional expected filename.
   */
  public waitForRecentDownload(
    expectedFilename?: string,
    timeoutMs: number = 8000
  ): Promise<DownloadRecord | null> {
    return new Promise((resolve) => {
      let timer: NodeJS.Timeout | null = null;
      const cleanExpected = expectedFilename ? expectedFilename.trim().toLowerCase() : '';
      const expectedBase = cleanExpected ? cleanExpected.split('.')[0] : '';

      // Immediately check if a matching download completed recently (only when file exists on disk and is unconsumed)
      if (cleanExpected) {
        const now = Date.now();
        const recentMatch = this.history.find((rec) => {
          if (rec.state !== 'completed' || now - rec.timestamp > 30000) return false;
          const resolvedPath = path.resolve(rec.savePath);
          if (!fs.existsSync(resolvedPath) || this.consumedExportPaths.has(resolvedPath)) return false;
          const baseName = path.basename(rec.savePath).toLowerCase();
          const recFile = (rec.filename || '').toLowerCase();
          const recBase = (path.parse(rec.savePath).name || '').toLowerCase();
          const isZipMatch = (cleanExpected.endsWith('.zip') || cleanExpected === 'zip') && (baseName.endsWith('.zip') || recFile.endsWith('.zip'));
          return (
            isZipMatch ||
            baseName === cleanExpected ||
            recFile === cleanExpected ||
            baseName.includes(cleanExpected) ||
            cleanExpected.includes(baseName) ||
            (expectedBase && (recBase.includes(expectedBase) || expectedBase.includes(recBase)))
          );
        });

        if (recentMatch) {
          this.consumedExportPaths.add(path.resolve(recentMatch.savePath));
          resolve(recentMatch);
          return;
        }
      }

      const onComplete = (rec: DownloadRecord) => {
        const resolvedPath = path.resolve(rec.savePath);
        if (this.consumedExportPaths.has(resolvedPath)) return;

        if (cleanExpected) {
          const baseName = path.basename(rec.savePath).toLowerCase();
          const recFile = (rec.filename || '').toLowerCase();
          const recBase = (path.parse(rec.savePath).name || '').toLowerCase();

          const isZipMatch = (cleanExpected.endsWith('.zip') || cleanExpected === 'zip') && (baseName.endsWith('.zip') || recFile.endsWith('.zip'));
          const matchesName =
            isZipMatch ||
            baseName === cleanExpected ||
            recFile === cleanExpected ||
            baseName.includes(cleanExpected) ||
            cleanExpected.includes(baseName) ||
            (expectedBase && (recBase.includes(expectedBase) || expectedBase.includes(recBase)));

            if (matchesName) {
              this.consumedExportPaths.add(resolvedPath);
              cleanup();
              resolve(rec);
              return;
            }
          } else {
            this.consumedExportPaths.add(resolvedPath);
            cleanup();
            resolve(rec);
            return;
          }
        };

        const onFailed = (info: any) => {
          if (cleanExpected) {
            const file = (info.filename || '').toLowerCase();
            if (file === cleanExpected || file.includes(cleanExpected)) {
              cleanup();
              resolve(null);
              return;
            }
          }
        };

        const cleanup = () => {
          if (timer) clearTimeout(timer);
          this.removeListener('download-completed', onComplete);
          this.removeListener('download-failed', onFailed);
        };

        timer = setTimeout(() => {
          cleanup();
          resolve(null);
        }, timeoutMs);

        this.on('download-completed', onComplete);
        this.on('download-failed', onFailed);
      });
  }
}

export const downloadManager = new DownloadManager();
