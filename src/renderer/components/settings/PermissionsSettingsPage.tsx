import React from 'react';
import { useTranslation } from 'react-i18next';
import { Shield } from 'lucide-react';
import type { AccountInfo } from '../../../preload';
import { SettingsToggle, SettingsSelect } from './common';

interface PermissionsSettingsPageProps {
  accounts: AccountInfo[];
  selectedAccountId: string;
  setSelectedAccountId: (id: string) => void;
  selectedAccount: AccountInfo | undefined;
  handleToggleAccountPermission: (
    permission: 'cameraEnabled' | 'micEnabled' | 'notificationsEnabled' | 'geolocationEnabled' | 'clipboardReadEnabled',
    value: boolean
  ) => Promise<void> | void;
}

export const PermissionsSettingsPage: React.FC<PermissionsSettingsPageProps> = ({
  accounts,
  selectedAccountId,
  setSelectedAccountId,
  selectedAccount,
  handleToggleAccountPermission,
}) => {
  const { t } = useTranslation(['settings']);
  const accountOptions = accounts.map((acc) => ({
    value: acc.id,
    label: `${acc.emoji ? `${acc.emoji} ` : ''}${acc.name}`,
  }));

  return (
    <div className="space-y-4 subpage-animate">
      <div>
        <h3 className="text-sm font-semibold text-[#e9edef] border-b border-[#222d34] pb-2 flex items-center gap-1.5">
          <Shield className="w-4 h-4 text-[#00a884]" />
          <span>{t('settings:permissions.title')}</span>
        </h3>
        <p className="text-[11px] text-[#8696a0] mt-2 mb-4 leading-relaxed">
          {t('settings:permissions.description')}
        </p>
      </div>

      {/* Unified Account Selector Banner */}
      <div className="flex items-center justify-between p-3 bg-[#182229] border border-[#222d34] rounded-lg">
        <span className="font-semibold text-xs text-[#e9edef]">{t('settings:permissions.targetAccount')}</span>
        <SettingsSelect
          value={selectedAccountId}
          onChange={(val) => setSelectedAccountId(val)}
          options={accountOptions}
          ariaLabel={t('settings:permissions.targetAccount')}
        />
      </div>

      {selectedAccount && (
        <div className="p-3 bg-[#182229] border border-[#222d34] rounded-lg space-y-3">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4 p-1.5 rounded hover:bg-[#202c33]/40 transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:permissions.notifications.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:permissions.notifications.desc')}</div>
              </div>
              <SettingsToggle
                checked={selectedAccount.settings?.notificationsEnabled ?? true}
                onChange={(checked) => handleToggleAccountPermission('notificationsEnabled', checked)}
                ariaLabel={t('settings:permissions.notifications.aria')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-1.5 rounded hover:bg-[#202c33]/40 transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:permissions.camera.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:permissions.camera.desc')}</div>
              </div>
              <SettingsToggle
                checked={selectedAccount.settings?.cameraEnabled ?? true}
                onChange={(checked) => handleToggleAccountPermission('cameraEnabled', checked)}
                ariaLabel={t('settings:permissions.camera.aria')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-1.5 rounded hover:bg-[#202c33]/40 transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:permissions.mic.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:permissions.mic.desc')}</div>
              </div>
              <SettingsToggle
                checked={selectedAccount.settings?.micEnabled ?? true}
                onChange={(checked) => handleToggleAccountPermission('micEnabled', checked)}
                ariaLabel={t('settings:permissions.mic.aria')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-1.5 rounded hover:bg-[#202c33]/40 transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:permissions.geolocation.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:permissions.geolocation.desc')}</div>
              </div>
              <SettingsToggle
                checked={selectedAccount.settings?.geolocationEnabled ?? false}
                onChange={(checked) => handleToggleAccountPermission('geolocationEnabled', checked)}
                ariaLabel={t('settings:permissions.geolocation.aria')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-1.5 rounded hover:bg-[#202c33]/40 transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:permissions.clipboard.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">{t('settings:permissions.clipboard.desc')}</div>
              </div>
              <SettingsToggle
                checked={selectedAccount.settings?.clipboardReadEnabled ?? false}
                onChange={(checked) => handleToggleAccountPermission('clipboardReadEnabled', checked)}
                ariaLabel={t('settings:permissions.clipboard.aria')}
              />
            </div>

            <div className="text-[10px] text-[#8696a0] italic text-center pt-2 border-t border-[#222d34]/60">
              {t('settings:permissions.reloadNote')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
