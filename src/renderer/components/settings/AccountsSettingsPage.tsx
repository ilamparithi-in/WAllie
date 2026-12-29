import React from 'react';
import { useTranslation } from 'react-i18next';
import { User, Trash2, Database, Shield, Puzzle, Palette, Bell, ExternalLink, Plus } from 'lucide-react';
import type { AccountInfo, GlobalSettings } from '../../../preload';

interface AccountsSettingsPageProps {
  accounts: AccountInfo[];
  setAccounts: React.Dispatch<React.SetStateAction<AccountInfo[]>>;
  globalSettings: GlobalSettings | null;
  handleToggleGlobalSetting: (key: keyof GlobalSettings, value: any) => Promise<boolean | void> | boolean | void;
  handleDeleteAccount: (id: string) => Promise<void> | void;
  setSelectedAccountId: (id: string) => void;
  setNotifAccountFilter: (filter: string) => void;
  setActivePage: (page: any) => void;
  onOpenAddAccount?: () => void;
}

export const AccountsSettingsPage: React.FC<AccountsSettingsPageProps> = ({
  accounts,
  setAccounts,
  globalSettings,
  handleToggleGlobalSetting,
  handleDeleteAccount,
  setSelectedAccountId,
  setNotifAccountFilter,
  setActivePage,
  onOpenAddAccount,
}) => {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="space-y-5 subpage-animate">
      <div>
        <div className="flex items-center justify-between border-b border-[#222d34] pb-2">
          <h3 className="text-sm font-semibold text-[#e9edef] flex items-center gap-1.5">
            <User className="w-4 h-4 text-[#00a884]" />
            <span>{t('settings:accounts.title')}</span>
          </h3>
          {onOpenAddAccount && (
            <button
              onClick={onOpenAddAccount}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#00a884]/20 hover:bg-[#00a884]/30 text-[#00a884] border border-[#00a884]/40 text-xs font-medium transition-colors"
              title={t('settings:accounts.addAccountTitle')}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('settings:accounts.addAccountBtn')}</span>
            </button>
          )}
        </div>
        <p className="text-[11px] text-[#8696a0] mt-2 mb-4 leading-relaxed">
          {t('settings:accounts.description')}
        </p>

        {/* Default Account for External Links */}
        <div className="p-3 bg-[#182229] border border-[#222d34] rounded-lg mb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-xs text-[#e9edef] flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-[#00a884]" />
                <span>{t('settings:accounts.defaultLinkTitle')}</span>
              </div>
              <p className="text-[10px] text-[#8696a0] mt-0.5 leading-relaxed">
                {t('settings:accounts.defaultLinkDesc')}
              </p>
            </div>
            <select
              value={globalSettings?.defaultProtocolAccountId || 'ask'}
              onChange={(e) => handleToggleGlobalSetting('defaultProtocolAccountId', e.target.value)}
              className="bg-[#202c33] text-[#e9edef] px-2.5 py-1.5 rounded border border-[#222d34] text-[11px] outline-none focus:border-[#00a884] cursor-pointer"
            >
              <option value="ask">{t('settings:accounts.askEverytime')}</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.emoji ? `${acc.emoji} ` : ''}{acc.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-3 pb-4">
          {accounts.map((acc) => (
            <div key={acc.id} className="p-3 bg-[#182229] border border-[#222d34] rounded-lg space-y-3">
              {/* Row 1: Name and Emoji inputs */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-[#e9edef] block truncate">
                      {acc.emoji ? `${acc.emoji} ` : ''}{acc.name}
                    </span>
                    <span
                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                        acc.isLoaded !== false
                          ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/30'
                          : 'bg-[#8696a0]/20 text-[#8696a0] border border-[#8696a0]/30'
                      }`}
                    >
                      {acc.isLoaded !== false ? t('common:status.loaded') : t('common:status.unloaded')}
                    </span>
                  </div>
                  <span dir="ltr" className="text-[10px] text-[#8696a0] block truncate text-start">{acc.id}</span>
                </div>
                
                {/* Name Input */}
                <input
                  type="text"
                  value={acc.name}
                  onChange={async (e) => {
                    const newName = e.target.value;
                    setAccounts(prev => prev.map(a => a.id === acc.id ? { ...a, name: newName } : a));
                    await window.electronAPI.renameAccount(acc.id, newName);
                  }}
                  placeholder={t('settings:accounts.namePlaceholder')}
                  className="bg-[#202c33] text-[#e9edef] px-2 py-1 rounded border border-[#222d34] text-[11px] outline-none focus:border-[#00a884] w-28"
                />
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#222d34]/60">
                <span className="text-[11px] text-[#8696a0]">{t('settings:accounts.emojiLabel')}</span>
                
                {/* Emoji Input */}
                <input
                  type="text"
                  value={acc.emoji || ''}
                  onChange={async (e) => {
                    const emoji = e.target.value;
                    setAccounts(prev => prev.map(a => a.id === acc.id ? { ...a, emoji } : a));
                    await window.electronAPI.updateAccountEmoji(acc.id, emoji);
                  }}
                  placeholder={t('settings:accounts.emojiPlaceholder')}
                  maxLength={8}
                  className="bg-[#202c33] text-[#e9edef] px-2 py-1 rounded border border-[#222d34] text-[11px] outline-none focus:border-[#00a884] w-14 text-center"
                />

                {/* Quick Emoji selection */}
                <div className="flex gap-1 overflow-x-auto no-scrollbar">
                  {['💬', '🏢', '🏠', '👥', '💼', '🔔', '🚀', '🟢', '🔵', '🔴'].map(em => (
                    <button
                      key={em}
                      onClick={async () => {
                        setAccounts(prev => prev.map(a => a.id === acc.id ? { ...a, emoji: em } : a));
                        await window.electronAPI.updateAccountEmoji(acc.id, em);
                      }}
                      className={`text-[12px] p-1 rounded hover:bg-[#202c33] transition-colors ${acc.emoji === em ? 'bg-[#202c33] border border-[#00a884]/40' : ''}`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Action Buttons */}
              <div className="flex items-center gap-1.5 pt-2 border-t border-[#222d34]/60">
                <span className="text-[10px] text-[#8696a0] me-1">{t('settings:accounts.actionsLabel')}</span>
                <button
                  onClick={() => handleDeleteAccount(acc.id)}
                  disabled={accounts.length <= 1}
                  className={`p-1.5 rounded hover:bg-[#202c33] transition-colors ${
                    accounts.length <= 1 ? 'text-[#374248] cursor-not-allowed' : 'text-[#ea4335] hover:text-[#ff5c4c]'
                  }`}
                  title={accounts.length <= 1 ? t('settings:accounts.cannotDeleteLast') : t('settings:accounts.deleteAccount')}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setActivePage('storage');
                  }}
                  className="p-1.5 rounded hover:bg-[#202c33] text-[#8696a0] hover:text-[#00a884] transition-colors"
                  title={t('settings:accounts.storageUsage')}
                >
                  <Database className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setActivePage('permissions');
                  }}
                  className="p-1.5 rounded hover:bg-[#202c33] text-[#8696a0] hover:text-[#00a884] transition-colors"
                  title={t('settings:accounts.browserPermissions')}
                >
                  <Shield className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setActivePage('extensions');
                  }}
                  className="p-1.5 rounded hover:bg-[#202c33] text-[#8696a0] hover:text-[#00a884] transition-colors"
                  title={t('settings:accounts.chromeExtensions')}
                >
                  <Puzzle className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setActivePage('css');
                  }}
                  className="p-1.5 rounded hover:bg-[#202c33] text-[#8696a0] hover:text-[#00a884] transition-colors"
                  title={t('settings:accounts.customCssTheme')}
                >
                  <Palette className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setSelectedAccountId(acc.id);
                    setNotifAccountFilter(acc.id);
                    setActivePage('notifications');
                  }}
                  className="p-1.5 rounded hover:bg-[#202c33] text-[#8696a0] hover:text-[#00a884] transition-colors"
                  title={t('settings:accounts.notificationHistory')}
                >
                  <Bell className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Row 3: Load account on launch checkbox */}
              <div className="flex items-center justify-between pt-2 border-t border-[#222d34]/60">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={
                      globalSettings?.preloadAccountIds
                        ? globalSettings.preloadAccountIds.includes(acc.id)
                        : false
                    }
                    onChange={(e) => {
                      if (!globalSettings) return;
                      const currentIds = globalSettings.preloadAccountIds || [];
                      const updatedIds = e.target.checked
                        ? [...currentIds, acc.id]
                        : currentIds.filter((id) => id !== acc.id);
                      handleToggleGlobalSetting('preloadAccountIds', updatedIds);
                    }}
                    className="accent-[#00a884] w-3.5 h-3.5 cursor-pointer rounded flex-shrink-0"
                  />
                  <span className="text-[11px] text-[#e9edef] font-medium">{t('settings:accounts.loadOnLaunch')}</span>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
