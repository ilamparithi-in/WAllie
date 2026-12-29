import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Puzzle, Palette, Database, Bell, Settings as SettingsIcon, Shield, ArrowLeft, Users, RotateCw, User, Download, Copy, Check, Sliders, ExternalLink } from 'lucide-react';
import type { AccountInfo, GlobalSettings, AppVersionInfo, AccountSettings, SystemFontInfo } from '../../preload';
import { GeneralSettingsPage } from './settings/GeneralSettingsPage';
import { PreloadSettingsPage } from './settings/PreloadSettingsPage';
import { AccountsSettingsPage } from './settings/AccountsSettingsPage';
import { PermissionsSettingsPage } from './settings/PermissionsSettingsPage';
import { ExtensionsSettingsPage } from './settings/ExtensionsSettingsPage';
import { ThemeSettingsPage } from './settings/ThemeSettingsPage';
import { StorageSettingsPage } from './settings/StorageSettingsPage';
import { NotificationSettingsPage } from './settings/NotificationSettingsPage';
import { DownloadsSettingsPage } from './settings/DownloadsSettingsPage';
import { AdvancedSettingsPage } from './settings/AdvancedSettingsPage';
import { AddAccountModal } from './AddAccountModal';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPage?: PageType;
  initialAccountId?: string;
  onShowDisclaimer: () => void;
  isDetached?: boolean;
  onPopout?: (page?: PageType, accountId?: string) => void;
  onCurrentPageChange?: (page: PageType, accountId?: string) => void;
  onOpenAddAccount?: () => void;
}

type PageType = 'main' | 'extensions' | 'css' | 'storage' | 'notifications' | 'general' | 'preload' | 'permissions' | 'accounts' | 'downloads' | 'advanced';

const SETTINGS_MENU_ITEMS: {
  page: PageType;
  icon: React.ElementType;
  titleKey: string;
  descriptionKey: string;
}[] = [
    { page: 'accounts', icon: User, titleKey: 'settings:modal.menu.accounts.title', descriptionKey: 'settings:modal.menu.accounts.description' },
    { page: 'general', icon: SettingsIcon, titleKey: 'settings:modal.menu.general.title', descriptionKey: 'settings:modal.menu.general.description' },
    { page: 'downloads', icon: Download, titleKey: 'settings:modal.menu.downloads.title', descriptionKey: 'settings:modal.menu.downloads.description' },
    { page: 'preload', icon: Users, titleKey: 'settings:modal.menu.preload.title', descriptionKey: 'settings:modal.menu.preload.description' },
    { page: 'permissions', icon: Shield, titleKey: 'settings:modal.menu.permissions.title', descriptionKey: 'settings:modal.menu.permissions.description' },
    { page: 'extensions', icon: Puzzle, titleKey: 'settings:modal.menu.extensions.title', descriptionKey: 'settings:modal.menu.extensions.description' },
    { page: 'css', icon: Palette, titleKey: 'settings:modal.menu.css.title', descriptionKey: 'settings:modal.menu.css.description' },
    { page: 'storage', icon: Database, titleKey: 'settings:modal.menu.storage.title', descriptionKey: 'settings:modal.menu.storage.description' },
    { page: 'notifications', icon: Bell, titleKey: 'settings:modal.menu.notifications.title', descriptionKey: 'settings:modal.menu.notifications.description' },
    { page: 'advanced', icon: Sliders, titleKey: 'settings:modal.menu.advanced.title', descriptionKey: 'settings:modal.menu.advanced.description' },
  ];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialPage,
  initialAccountId,
  onShowDisclaimer,
  isDetached = false,
  onPopout,
  onCurrentPageChange,
  onOpenAddAccount,
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const modalRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const [activePage, setActivePage] = useState<PageType>('main');

  const [accounts, setAccounts] = useState<AccountInfo[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [isAddAccountModalOpen, setIsAddAccountModalOpen] = useState(false);

  const handleOpenAddAccount = () => {
    if (window.electronAPI?.openAddAccountWindow) {
      window.electronAPI.openAddAccountWindow();
    } else if (onOpenAddAccount) {
      onOpenAddAccount();
    } else {
      setIsAddAccountModalOpen(true);
    }
  };

  const handleAddAccountConfirm = async (options: any) => {
    await window.electronAPI?.addAccount(options);
  };

  useEffect(() => {
    onCurrentPageChange?.(activePage, selectedAccountId);
  }, [activePage, selectedAccountId, onCurrentPageChange]);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [showImportDropdown, setShowImportDropdown] = useState<boolean>(false);
  const [webstoreUrlOrId, setWebstoreUrlOrId] = useState<string>('');
  const [isInstallingWebStore, setIsInstallingWebStore] = useState<boolean>(false);

  const [globalSettings, setGlobalSettings] = useState<GlobalSettings | null>(null);
  const [storageSizes, setStorageSizes] = useState<{
    cache: number;
    localStorage: number;
    indexedDb: number;
    cookies: number;
  } | null>(null);
  const [isLoadingStorage, setIsLoadingStorage] = useState<boolean>(false);
  const [isClearing, setIsClearing] = useState<boolean>(false);
  const [accountsNeedingReload, setAccountsNeedingReload] = useState<string[]>([]);
  const initialAccountPermissionsRef = useRef<Map<string, any>>(new Map());

  useEffect(() => {
    if (isOpen) {
      accounts.forEach((acc) => {
        if (!initialAccountPermissionsRef.current.has(acc.id)) {
          initialAccountPermissionsRef.current.set(acc.id, { ...acc.settings });
        }
      });
    }
  }, [isOpen, accounts]);

  const [lastSubPage, setLastSubPage] = useState<PageType | null>(null);

  useEffect(() => {
    if (activePage !== 'main') {
      setLastSubPage(activePage);
    }
  }, [activePage]);

  // Custom CSS & Appearance live states
  const [customCss, setCustomCss] = useState<string>('');
  const [fontFamily, setFontFamily] = useState<string>('');
  const [monoFontFamily, setMonoFontFamily] = useState<string>('');
  const [followSystemFont, setFollowSystemFont] = useState<boolean>(false);
  const [preferGoogleFont, setPreferGoogleFont] = useState<boolean>(false);
  const [preferGoogleMonoFont, setPreferGoogleMonoFont] = useState<boolean>(false);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [systemFontsMeta, setSystemFontsMeta] = useState<SystemFontInfo[]>([]);
  const [desktopFont, setDesktopFont] = useState<{ name: string; isVariable: boolean }>({ name: '', isVariable: false });
  const [desktopMonoFont, setDesktopMonoFont] = useState<{ name: string; isVariable: boolean }>({ name: '', isVariable: false });
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Notification History state
  const [notificationHistory, setNotificationHistory] = useState<any[]>([]);
  const [notifSearch, setNotifSearch] = useState<string>('');
  const [notifAccountFilter, setNotifAccountFilter] = useState<string>('all');

  // Dynamic Version Info state
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  const [copiedVersion, setCopiedVersion] = useState<boolean>(false);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  const handleToggleGlobalSetting = async (key: keyof GlobalSettings, value: any): Promise<boolean> => {
    if (!globalSettings) return false;
    if (key === 'extensionDevMode' && value === true) {
      const confirmEnable = await window.electronAPI?.confirm({
        type: 'warning',
        title: 'Developer Mode Notice',
        message: 'Enable Extension Developer Mode?',
        detail: 'Developer Mode allows loading unpacked extensions from your computer.\n\nOnly load extensions if you fully trust their source, as they can access your WhatsApp messages and session data.',
        confirmLabel: 'Enable',
        cancelLabel: 'Cancel',
      });
      if (!confirmEnable) return false;
    }
    if (key === 'notificationLoggingEnabled' && value === true) {
      const confirmEnable = await window.electronAPI?.confirm({
        type: 'warning',
        title: 'Notification History Privacy Notice',
        message: 'Enable Notification History Logging?',
        detail: 'Notification history is stored unencrypted on your local disk.\n\nFor privacy reasons, enabling notification history is not recommended.',
        confirmLabel: 'Enable',
        cancelLabel: 'Cancel',
      });
      if (!confirmEnable) return false;
    }
    const updated: GlobalSettings = {
      ...globalSettings,
      [key]: value,
    };
    setStorageSizes(null); // Force recalculation if anything changes
    setGlobalSettings(updated);
    try {
      await window.electronAPI.saveGlobalSettings(updated);
      if (key === 'hardwareAcceleration' && value === false) {
        const confirmRestart = await window.electronAPI?.confirm({
          type: 'question',
          title: 'Restart Required',
          message: 'Restart WAllie Now?',
          detail: 'Hardware acceleration has been disabled. A restart is required to apply this change.',
          confirmLabel: 'Restart Now',
          cancelLabel: 'Later',
        });
        if (confirmRestart) {
          window.electronAPI.relaunchApp();
        }
      }
      return true;
    } catch (err) {
      console.error('Failed to save global settings:', err);
      return false;
    }
  };

  const handleToggleAccountPermission = async (
    permission: 'cameraEnabled' | 'micEnabled' | 'notificationsEnabled' | 'geolocationEnabled' | 'clipboardReadEnabled',
    value: boolean
  ) => {
    if (!selectedAccountId) return;
    const targetAccount = accounts.find((a) => a.id === selectedAccountId);
    if (!targetAccount) return;

    const currentSettings = targetAccount.settings || {
      cameraEnabled: true,
      micEnabled: true,
      notificationsEnabled: true,
      geolocationEnabled: false,
      clipboardReadEnabled: false,
    };

    const updatedSettings = {
      ...currentSettings,
      [permission]: value,
    };

    // Optimistically update local accounts state
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === selectedAccountId
          ? { ...acc, settings: updatedSettings }
          : acc
      )
    );

    const initialSettings = initialAccountPermissionsRef.current.get(selectedAccountId) || currentSettings;

    const isRestored =
      (updatedSettings.cameraEnabled ?? true) === (initialSettings.cameraEnabled ?? true) &&
      (updatedSettings.micEnabled ?? true) === (initialSettings.micEnabled ?? true) &&
      (updatedSettings.notificationsEnabled ?? true) === (initialSettings.notificationsEnabled ?? true) &&
      (updatedSettings.geolocationEnabled ?? false) === (initialSettings.geolocationEnabled ?? false) &&
      (updatedSettings.clipboardReadEnabled ?? false) === (initialSettings.clipboardReadEnabled ?? false);

    try {
      await window.electronAPI.updateAccountSettings(selectedAccountId, updatedSettings);
      if (isRestored) {
        setAccountsNeedingReload((prev) => prev.filter((id) => id !== selectedAccountId));
      } else {
        setAccountsNeedingReload((prev) =>
          prev.includes(selectedAccountId) ? prev : [...prev, selectedAccountId]
        );
      }
    } catch (err) {
      console.error('Failed to update account permission:', err);
    }
  };

  const fetchStorageSizes = (accountId: string) => {
    if (!accountId) return;
    setIsLoadingStorage(true);
    window.electronAPI
      ?.getStorageSizes(accountId)
      .then((sizes) => {
        setStorageSizes(sizes);
      })
      .catch((err) => {
        console.error('Failed to get storage sizes:', err);
      })
      .finally(() => {
        setIsLoadingStorage(false);
      });
  };

  useEffect(() => {
    if (activePage === 'storage' && selectedAccountId) {
      fetchStorageSizes(selectedAccountId);
    }
  }, [activePage, selectedAccountId]);

  const handleClearStorage = async (type: 'cache' | 'media') => {
    if (!selectedAccountId) return;
    setIsClearing(true);
    try {
      const success = await window.electronAPI.clearStorage(selectedAccountId, type);
      if (success) {
        fetchStorageSizes(selectedAccountId);
        if (type === 'media') {
          setAccountsNeedingReload((prev) => prev.filter((id) => id !== selectedAccountId));
        } else {
          setAccountsNeedingReload((prev) =>
            prev.includes(selectedAccountId) ? prev : [...prev, selectedAccountId]
          );
        }
      }
    } catch (err) {
      console.error('Clear storage error:', err);
    } finally {
      setIsClearing(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes === undefined || bytes === null || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const selectedAccountIdRef = useRef(selectedAccountId);
  useEffect(() => {
    selectedAccountIdRef.current = selectedAccountId;
  }, [selectedAccountId]);

  useEffect(() => {
    if (isOpen && activePage === 'css') {
      window.electronAPI.getSystemFontsMeta?.().then((res) => {
        if (res && res.fonts && res.fonts.length > 0) {
          setSystemFontsMeta(res.fonts);
          setSystemFonts(res.fonts.map((f) => f.name));
          if (res.desktopFont) {
            setDesktopFont(res.desktopFont);
          }
          if (res.desktopMonoFont) {
            setDesktopMonoFont(res.desktopMonoFont);
          }
        }
      }).catch(() => {
        window.electronAPI.getSystemFonts?.().then((fonts) => {
          if (fonts && fonts.length > 0) {
            setSystemFonts(fonts);
          }
        }).catch(() => { });
      });
    }
  }, [isOpen, activePage]);

  useEffect(() => {
    if (selectedAccount) {
      setCustomCss(selectedAccount.settings?.customCss || '');
      setFontFamily(selectedAccount.settings?.fontFamily || '');
      setMonoFontFamily(selectedAccount.settings?.monoFontFamily || '');
      setFollowSystemFont(!!selectedAccount.settings?.followSystemFont);
      setPreferGoogleFont(!!selectedAccount.settings?.preferGoogleFont);
      setPreferGoogleMonoFont(!!selectedAccount.settings?.preferGoogleMonoFont);
    }
  }, [selectedAccountId, accounts]);

  const handleSaveAppearance = async (updates: Partial<AccountSettings>) => {
    if (!selectedAccountId) return;
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === selectedAccountId
          ? { ...acc, settings: { ...acc.settings!, ...updates } }
          : acc
      )
    );
    try {
      await window.electronAPI.saveAppearance(selectedAccountId, updates);
    } catch (err) {
      console.error('Failed to save appearance settings:', err);
    }
  };

  const handleCssChange = (newCss: string) => {
    setCustomCss(newCss);
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = setTimeout(() => {
      handleSaveAppearance({ customCss: newCss });
    }, 300);
  };

  const handleSelectPresetTheme = async (themeName: string) => {
    await handleSaveAppearance({ selectedTheme: themeName });
  };

  const handleUpdateFont = (newFont: string, fontUrl?: string) => {
    setFontFamily(newFont);
    handleSaveAppearance({ fontFamily: newFont, fontUrl: fontUrl || '' });
  };

  const handleUpdateMonoFont = (newMono: string, monoFontUrl?: string) => {
    setMonoFontFamily(newMono);
    handleSaveAppearance({ monoFontFamily: newMono, monoFontUrl: monoFontUrl || '' });
  };

  const handleToggleFollowSystemFont = (enabled: boolean) => {
    setFollowSystemFont(enabled);
    handleSaveAppearance({ followSystemFont: enabled });
  };

  const handleTogglePreferGoogleFont = (enabled: boolean) => {
    setPreferGoogleFont(enabled);
    handleSaveAppearance({ preferGoogleFont: enabled });
  };

  const handleTogglePreferGoogleMonoFont = (enabled: boolean) => {
    setPreferGoogleMonoFont(enabled);
    handleSaveAppearance({ preferGoogleMonoFont: enabled });
  };

  const handleImportCustomCss = async () => {
    try {
      const fileContent = await window.electronAPI.selectCustomCssFile();
      if (typeof fileContent === 'string') {
        setCustomCss(fileContent);
        await handleSaveAppearance({ customCss: fileContent });
      }
    } catch (err) {
      console.error('Failed to import custom CSS:', err);
    }
  };

  const handleClearCustomCss = () => {
    setCustomCss('');
    handleSaveAppearance({ customCss: '' });
  };

  const handleClearHistory = async (options?: any) => {
    try {
      await window.electronAPI.clearNotificationHistory(options);
    } catch (err) {
      console.error('Failed to clear notification logs:', err);
    }
  };

  const filteredNotifications = (Array.isArray(notificationHistory) ? notificationHistory : []).filter((notif) => {
    const sender = notif?.type === 'message' ? (notif.sender?.displayName || '') : '';
    const textContent = notif?.type === 'message'
      ? (notif.content?.type === 'text' ? notif.content.body : '')
      : (notif?.type === 'system_event' ? notif.text : '');
    const searchLower = notifSearch.toLowerCase().trim();
    const isEditedMatch = Boolean(notif?.flags?.isEdited && 'edited'.includes(searchLower) && searchLower.length > 0);
    const matchesSearch =
      sender.toLowerCase().includes(searchLower) ||
      textContent.toLowerCase().includes(searchLower) ||
      isEditedMatch;
    const matchesAccount = notifAccountFilter === 'all' || notif?.accountId === notifAccountFilter;
    return matchesSearch && matchesAccount;
  });

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    // Fetch accounts and active account on open
    window.electronAPI?.getAccounts().then((accs) => {
      setAccounts(Array.isArray(accs) ? accs : []);
    });

    window.electronAPI?.getActiveAccountId().then((activeId) => {
      setSelectedAccountId(activeId);
    });

    // Fetch global settings
    window.electronAPI?.getGlobalSettings().then((settings) => {
      setGlobalSettings(settings);
    });

    // Fetch initial notification history
    window.electronAPI?.getNotificationHistory().then((history) => {
      setNotificationHistory(Array.isArray(history) ? history : []);
    });

    // Fetch dynamic build version information
    window.electronAPI?.getAppVersion().then((info) => {
      setVersionInfo(info);
    }).catch(console.error);

    // Listen for real-time account list changes
    const unsubscribeAccount = window.electronAPI?.onAccountListChanged((updatedAccounts, updatedActiveId) => {
      setAccounts(Array.isArray(updatedAccounts) ? updatedAccounts : []);
      // Stay locked onto a valid account if current one got removed
      if (!updatedAccounts.find((a) => a.id === selectedAccountIdRef.current)) {
        setSelectedAccountId(updatedActiveId);
      }
    });

    // Listen for notification log changes
    const unsubscribeHistory = window.electronAPI?.onNotificationHistoryChanged((updatedHistory) => {
      setNotificationHistory(Array.isArray(updatedHistory) ? updatedHistory : []);
    });

    return () => {
      unsubscribeAccount?.();
      unsubscribeHistory?.();
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      if (initialPage) {
        setActivePage(initialPage);
      }
      if (initialAccountId) {
        setSelectedAccountId(initialAccountId);
      }
    }
  }, [isOpen, initialPage, initialAccountId]);

  const extensions = selectedAccount?.extensions || [];

  const handleImportExtension = async (importType: 'folder' | 'archive') => {
    if (!selectedAccountId) return;
    setIsImporting(true);
    try {
      await window.electronAPI.importExtension(selectedAccountId, importType);
    } catch (err) {
      console.error('Import extension error:', err);
    } finally {
      setIsImporting(false);
    }
  };

  const handleToggleExtension = async (extId: string, enabled: boolean) => {
    if (!selectedAccountId) return;
    try {
      await window.electronAPI.toggleExtension(selectedAccountId, extId, enabled);
    } catch (err) {
      console.error('Toggle extension error:', err);
    }
  };

  const handleToggleExtensionPin = async (extId: string, pinned: boolean) => {
    if (!selectedAccountId) return;
    try {
      await window.electronAPI.toggleExtensionPin(selectedAccountId, extId, pinned);
    } catch (err) {
      console.error('Toggle extension pin error:', err);
    }
  };

  const handleToggleAccountShowExtensionsButton = async (accountId: string, show: boolean) => {
    try {
      await window.electronAPI.setAccountShowExtensionsButton(accountId, show);
      setAccounts((prev) =>
        prev.map((acc) => (acc.id === accountId ? { ...acc, showExtensionsButton: show } : acc))
      );
    } catch (err) {
      console.error('Toggle account show extensions button error:', err);
    }
  };

  const handleRemoveExtension = async (extId: string) => {
    if (!selectedAccountId) return;
    try {
      await window.electronAPI.removeExtension(selectedAccountId, extId);
    } catch (err) {
      console.error('Remove extension error:', err);
    }
  };

  const handleDeleteAccount = async (id: string) => {
    try {
      await window.electronAPI.removeAccount(id);
    } catch (err) {
      console.error('Failed to remove account:', err);
    }
  };

  const handleBrowseWebStore = () => {
    if (!selectedAccountId) return;
    window.electronAPI?.openWebStore(selectedAccountId);
  };

  const handleInstallWebStoreExtension = async () => {
    if (!selectedAccountId || !webstoreUrlOrId.trim()) return;
    setIsInstallingWebStore(true);
    try {
      await window.electronAPI?.installWebStoreExtension(selectedAccountId, webstoreUrlOrId.trim());
      setWebstoreUrlOrId('');
    } catch (err) {
      console.error('Install webstore extension error:', err);
    } finally {
      setIsInstallingWebStore(false);
    }
  };

  const containerClass = isDetached
    ? 'w-full h-full relative flex flex-col bg-[#111b21] select-text settings-modal-drawer m-0 p-0 border-none'
    : `fixed top-[28px] end-0 bottom-0 z-50 w-[450px] bg-[#111b21] border-s border-[#222d34] shadow-2xl flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.1,0.9,0.2,1)] select-text settings-modal-drawer m-0 p-0 ${isOpen ? 'translate-x-0' : 'translate-x-full rtl:-translate-x-full pointer-events-none invisible'
    }`;

  return (
    <div
      ref={modalRef}
      role="dialog"
      aria-modal="true"
      id="settings-dialog"
      aria-labelledby="settings-dialog-title"
      aria-hidden={!isOpen && !isDetached}
      tabIndex={-1}
      style={{
        WebkitAppRegion: 'no-drag',
        overscrollBehavior: 'contain',
      } as React.CSSProperties}
      className={containerClass}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#222d34] bg-[#202c33] flex-shrink-0 settings-modal-header">
        {activePage === 'main' ? (
          <div id="settings-dialog-title" className="flex items-center gap-2 text-[#e9edef] font-medium text-sm">
            <SettingsIcon className="w-4 h-4 text-[#00a884]" />
            <span>{t('settings:modal.title')}</span>
          </div>
        ) : (
          <button
            onClick={(e) => {
              setActivePage('main');
              e.currentTarget.blur();
            }}
            onMouseDown={(e) => e.preventDefault()}
            className="flex items-center gap-2 text-[#00a884] font-medium text-sm hover:text-[#00c298] transition-colors focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none"
          >
            <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
            <span id="settings-dialog-title" className="text-[#e9edef] font-semibold text-xs">
              {activePage === 'general' && t('settings:modal.menu.general.title')}
              {activePage === 'downloads' && t('settings:modal.menu.downloads.title')}
              {activePage === 'preload' && t('settings:modal.menu.preload.title')}
              {activePage === 'permissions' && t('settings:modal.menu.permissions.title')}
              {activePage === 'extensions' && t('settings:modal.menu.extensions.title')}
              {activePage === 'css' && t('settings:modal.menu.css.title')}
              {activePage === 'storage' && t('settings:modal.menu.storage.title')}
              {activePage === 'notifications' && t('settings:modal.menu.notifications.title')}
              {activePage === 'accounts' && t('settings:modal.menu.accounts.title')}
              {activePage === 'advanced' && t('settings:modal.menu.advanced.title')}
            </span>
          </button>
        )}
        <div className="flex items-center gap-1">
          {!isDetached && onPopout && (
            <button
              onClick={(e) => {
                onPopout(activePage, selectedAccountId);
                e.currentTarget.blur();
              }}
              onMouseDown={(e) => e.preventDefault()}
              tabIndex={-1}
              title={t('settings:modal.openInNewWindow')}
              aria-label={t('settings:modal.openInNewWindowAria')}
              className="p-1 rounded hover:bg-[#111b21] text-[#8696a0] hover:text-[#e9edef] transition-colors focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={(e) => {
              setActivePage('main');
              onClose();
              e.currentTarget.blur();
            }}
            onMouseDown={(e) => e.preventDefault()}
            tabIndex={-1}
            title={t('settings:modal.closeSettings')}
            aria-label={t('settings:modal.closeSettings')}
            className="p-1 rounded hover:bg-[#111b21] text-[#8696a0] hover:text-[#e9edef] transition-colors focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Modal Body / Drawer Content */}
      <div className="flex-grow relative overflow-hidden bg-[#111b21] settings-modal-body">
        {/* Main Menu Page */}
        <div className={`absolute inset-0 p-4 overflow-y-auto transition-transform duration-300 ease-in-out flex flex-col ${activePage === 'main' ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full pointer-events-none invisible'
          }`}>
          <div
            ref={menuContainerRef}
            role="navigation"
            aria-label={t('settings:modal.categoriesAriaLabel')}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
              const container = menuContainerRef.current;
              if (!container) return;
              const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button.settings-menu-card'));
              if (buttons.length === 0) return;
              const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
              let nextIndex = activeIndex;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                nextIndex = activeIndex === -1 || activeIndex === buttons.length - 1 ? 0 : activeIndex + 1;
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                nextIndex = activeIndex <= 0 ? buttons.length - 1 : activeIndex - 1;
              } else if (e.key === 'Home') {
                e.preventDefault();
                nextIndex = 0;
              } else if (e.key === 'End') {
                e.preventDefault();
                nextIndex = buttons.length - 1;
              }
              buttons[nextIndex]?.focus();
            }}
            className="flex flex-col space-y-2 select-text pb-4"
          >
            {SETTINGS_MENU_ITEMS.map((item) => {
              const IconComponent = item.icon;
              return (
                <button
                  key={item.page}
                  onClick={() => setActivePage(item.page)}
                  onMouseDown={(e) => e.preventDefault()}
                  className="flex items-center gap-3.5 p-3 rounded-lg bg-[#182229] border border-[#222d34] hover:bg-[#202c33] hover:border-[#374248] text-start transition-all settings-menu-card focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none"
                >
                  <div className="w-8 h-8 rounded-full bg-[#202c33] settings-icon-bubble flex items-center justify-center text-[#00a884] flex-shrink-0">
                    <IconComponent className="w-4 h-4" />
                  </div>
                  <div className="flex-grow min-w-0">
                    <div className="font-semibold text-[#e9edef] text-[12px]">{t(item.titleKey)}</div>
                    <div className="text-[10px] text-[#8696a0] mt-0.5">{t(item.descriptionKey)}</div>
                  </div>
                </button>
              );
            })}

            {/* About Section */}
            <div className="mt-6 pt-4 border-t border-[#222d34]/60 text-center select-text">
              <div className="flex justify-center mb-2.5">
                <img src="./icon.png" alt="WAllie Logo" className="w-14 h-14 object-contain" />
              </div>
              <div className="text-sm font-bold text-[#e9edef] tracking-wide">WAllie</div>
              <div className="text-[10px] text-[#8696a0] mt-1 leading-normal max-w-[320px] mx-auto">
                {t('settings:modal.aboutDescription')}
              </div>
              {/* Dynamic Version & Build Info */}
              <div className="flex items-center justify-center mt-2">
                <span dir="ltr" className="text-[11px] font-mono font-medium text-[#d1d7db]">
                  {versionInfo ? versionInfo.displayVersion : 'v1.0.0'}
                </span>
              </div>

              <div className="text-[10px] text-[#8696a0] mt-1 flex items-center justify-center gap-1.5">
                <span>{t('settings:modal.licenseBy')}</span>
                {versionInfo && (
                  <>
                    <span>•</span>
                    <button
                      type="button"
                      onClick={() => {
                        const details = `WAllie ${versionInfo.version} (Commit: ${versionInfo.commitHash}, Built: ${versionInfo.buildDate})`;
                        navigator.clipboard.writeText(details);
                        setCopiedVersion(true);
                        setTimeout(() => setCopiedVersion(false), 2000);
                      }}
                      title={t('settings:modal.copyDiagnosticsTitle')}
                      className="text-[#8696a0] hover:text-[#00a884] transition-colors inline-flex items-center gap-1 cursor-pointer bg-transparent border-none p-0 text-[10px]"
                    >
                      {copiedVersion ? (
                        <>
                          <Check className="w-3 h-3 text-[#00a884]" />
                          <span className="text-[#00a884] font-medium">{t('settings:modal.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span className="underline hover:text-[#00a884]">{t('settings:modal.copyDetails')}</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
              <div className="mt-1.5 flex flex-col gap-1 items-center">
                <button
                  onClick={(e) => {
                    onShowDisclaimer();
                    e.currentTarget.blur();
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  className="text-[#00a884] hover:text-[#00c298] transition-colors underline font-medium text-[10px] cursor-pointer bg-transparent border-none p-0 focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none"
                >
                  {t('settings:modal.viewDisclaimer')}
                </button>
                <button
                  onClick={(e) => {
                    window.electronAPI?.toggleWallieDevTools();
                    e.currentTarget.blur();
                  }}
                  onMouseDown={(e) => e.preventDefault()}
                  className="text-[#8696a0] hover:text-[#e9edef] transition-colors underline font-medium text-[10px] cursor-pointer bg-transparent border-none p-0 focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none"
                >
                  {t('settings:modal.openDevTools')}
                </button>
              </div>
              <div className="flex items-center justify-center gap-3 mt-3">
                <a
                  href="https://github.com/ilamparithi-in/WAllie"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#00a884] hover:text-[#00c298] transition-colors underline font-medium text-[11px]"
                >
                  {t('settings:modal.leaveStar')}
                </a>
                <span className="text-[#374248]">•</span>
                <a
                  href="https://pseudosmp.github.io/donate"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#00a884] hover:text-[#00c298] transition-colors underline font-medium text-[11px]"
                >
                  {t('settings:modal.donate')}
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Details Sub-pages Container */}
        <div className={`absolute inset-0 p-4 overflow-y-auto transition-transform duration-300 ease-in-out bg-[#111b21] settings-subpage-container ${activePage !== 'main' ? 'translate-x-0' : 'translate-x-full rtl:-translate-x-full pointer-events-none invisible'
          }`}>
          {(() => {
            const subPage = activePage !== 'main' ? activePage : lastSubPage;
            return (
              <>
                {subPage === 'general' && (
                  <GeneralSettingsPage
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                    accounts={accounts}
                    onNavigateToExtensions={() => setActivePage('extensions')}
                  />
                )}

                {subPage === 'downloads' && (
                  <DownloadsSettingsPage
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                  />
                )}

                {subPage === 'preload' && (
                  <PreloadSettingsPage
                    accounts={accounts}
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                  />
                )}

                {subPage === 'accounts' && (
                  <AccountsSettingsPage
                    accounts={accounts}
                    setAccounts={setAccounts}
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                    handleDeleteAccount={handleDeleteAccount}
                    setSelectedAccountId={setSelectedAccountId}
                    setNotifAccountFilter={setNotifAccountFilter}
                    setActivePage={setActivePage}
                    onOpenAddAccount={handleOpenAddAccount}
                  />
                )}

                {subPage === 'permissions' && (
                  <PermissionsSettingsPage
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    setSelectedAccountId={setSelectedAccountId}
                    selectedAccount={selectedAccount}
                    handleToggleAccountPermission={handleToggleAccountPermission}
                  />
                )}

                {subPage === 'extensions' && (
                  <ExtensionsSettingsPage
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    setSelectedAccountId={setSelectedAccountId}
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                    showImportDropdown={showImportDropdown}
                    setShowImportDropdown={setShowImportDropdown}
                    isImporting={isImporting}
                    handleImportExtension={handleImportExtension}
                    handleBrowseWebStore={handleBrowseWebStore}
                    webstoreUrlOrId={webstoreUrlOrId}
                    setWebstoreUrlOrId={setWebstoreUrlOrId}
                    isInstallingWebStore={isInstallingWebStore}
                    handleInstallWebStoreExtension={handleInstallWebStoreExtension}
                    extensions={extensions}
                    handleToggleExtension={handleToggleExtension}
                    handleToggleExtensionPin={handleToggleExtensionPin}
                    handleRemoveExtension={handleRemoveExtension}
                    onToggleShowExtensionsButton={handleToggleAccountShowExtensionsButton}
                  />
                )}

                {subPage === 'css' && (
                  <ThemeSettingsPage
                    themeMode={globalSettings?.themeMode || 'system'}
                    onChangeThemeMode={(mode) => handleToggleGlobalSetting('themeMode', mode)}
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    setSelectedAccountId={setSelectedAccountId}
                    selectedAccount={selectedAccount}
                    handleSelectPresetTheme={handleSelectPresetTheme}
                    customCss={customCss}
                    handleCssChange={handleCssChange}
                    fontFamily={fontFamily}
                    monoFontFamily={monoFontFamily}
                    followSystemFont={followSystemFont}
                    systemFonts={systemFonts}
                    systemFontsMeta={systemFontsMeta}
                    desktopFont={desktopFont}
                    desktopMonoFont={desktopMonoFont}
                    preferGoogleFont={preferGoogleFont}
                    onTogglePreferGoogleFont={handleTogglePreferGoogleFont}
                    preferGoogleMonoFont={preferGoogleMonoFont}
                    onTogglePreferGoogleMonoFont={handleTogglePreferGoogleMonoFont}
                    onUpdateFont={handleUpdateFont}
                    onUpdateMonoFont={handleUpdateMonoFont}
                    onToggleFollowSystemFont={handleToggleFollowSystemFont}
                    onImportCustomCss={handleImportCustomCss}
                    onClearCustomCss={handleClearCustomCss}
                  />
                )}

                {subPage === 'storage' && (
                  <StorageSettingsPage
                    accounts={accounts}
                    selectedAccountId={selectedAccountId}
                    setSelectedAccountId={setSelectedAccountId}
                    isLoadingStorage={isLoadingStorage}
                    storageSizes={storageSizes}
                    formatBytes={formatBytes}
                    isClearing={isClearing}
                    handleClearStorage={handleClearStorage}
                  />
                )}

                {subPage === 'notifications' && (
                  <NotificationSettingsPage
                    accounts={accounts}
                    globalSettings={globalSettings}
                    setActivePage={setActivePage}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                    notifSearch={notifSearch}
                    setNotifSearch={setNotifSearch}
                    notifAccountFilter={notifAccountFilter}
                    setNotifAccountFilter={setNotifAccountFilter}
                    handleClearHistory={handleClearHistory}
                    notificationHistory={notificationHistory}
                    filteredNotifications={filteredNotifications}
                  />
                )}

                {subPage === 'advanced' && (
                  <AdvancedSettingsPage
                    globalSettings={globalSettings}
                    handleToggleGlobalSetting={handleToggleGlobalSetting}
                    selectedAccountId={selectedAccountId}
                    accounts={accounts}
                  />
                )}
              </>
            );
          })()}
        </div>
      </div>

      {/* Reload required card */}
      {selectedAccountId && accountsNeedingReload.includes(selectedAccountId) && (
        <div className="p-3.5 bg-[#202c33] border-t border-[#00a884] flex items-center justify-between flex-shrink-0 animate-in slide-in-from-bottom duration-250 select-none">
          <div className="flex items-center gap-2.5">
            <RotateCw className="w-4 h-4 text-[#00a884]" />
            <div>
              <div className="font-semibold text-[#e9edef] text-[11px]">{t('settings:modal.reloadRequired')}</div>
              <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:modal.reloadRequiredDesc')}</div>
            </div>
          </div>
          <button
            onClick={() => {
              window.electronAPI.reloadAccount(selectedAccountId);
              const acc = accounts.find((a) => a.id === selectedAccountId);
              if (acc?.settings) {
                initialAccountPermissionsRef.current.set(selectedAccountId, { ...acc.settings });
              }
              setAccountsNeedingReload((prev) => prev.filter((id) => id !== selectedAccountId));
            }}
            className="px-3.5 py-1.5 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-bold rounded transition-colors text-[11px] whitespace-nowrap shadow-sm"
          >
            {t('settings:modal.reloadPage')}
          </button>
        </div>
      )}

      {/* Add Account Modal Prompt (for detached window or direct modal display) */}
      <AddAccountModal
        isOpen={isAddAccountModalOpen}
        onClose={() => setIsAddAccountModalOpen(false)}
        onConfirm={handleAddAccountConfirm}
        accounts={accounts}
      />
    </div>
  );
};
