import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import type { AccountInfo, GlobalSettings } from '../../../preload';
import { SettingsToggle } from './common';

interface PreloadSettingsPageProps {
  accounts: AccountInfo[];
  globalSettings: GlobalSettings | null;
  handleToggleGlobalSetting: (key: keyof GlobalSettings, value: any) => Promise<boolean | void> | boolean | void;
}

export const PreloadSettingsPage: React.FC<PreloadSettingsPageProps> = ({
  accounts,
  globalSettings,
  handleToggleGlobalSetting,
}) => {
  const { t } = useTranslation(['settings', 'common']);
  return (
    <div className="space-y-5 subpage-animate">
      <div>
        <h3 className="text-sm font-semibold text-[#e9edef] border-b border-[#222d34] pb-2 flex items-center gap-1.5">
          <Users className="w-4 h-4 text-[#00a884]" />
          <span>{t('settings:preload.title')}</span>
        </h3>
        <p className="text-[11px] text-[#8696a0] mt-2 mb-4 leading-relaxed">
          {t('settings:preload.description')}
        </p>

        {accounts.length === 0 ? (
          <div className="text-center py-6 text-[#8696a0] bg-[#182229] border border-[#222d34] rounded-lg">
            {t('settings:preload.noAccounts')}
          </div>
        ) : (
          <div className="bg-[#182229] border border-[#222d34] rounded-lg divide-y divide-[#222d34]/60">
            {accounts.map((acc) => {
              const isPreloaded = globalSettings?.preloadAccountIds
                ? globalSettings.preloadAccountIds.includes(acc.id)
                : false;
              const isLoaded = acc.isLoaded !== false;
              return (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-4 p-3 hover:bg-[#202c33]/50 transition-colors"
                >
                  <div className="flex flex-col min-w-0 pe-4 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#e9edef] text-[12px] truncate">
                        {acc.emoji ? `${acc.emoji} ` : ''}{acc.name}
                      </span>
                      <span
                        className={`text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                          isLoaded
                            ? 'bg-[#00a884]/20 text-[#00a884] border border-[#00a884]/30'
                            : 'bg-[#8696a0]/20 text-[#8696a0] border border-[#8696a0]/30'
                        }`}
                      >
                        {isLoaded ? t('common:status.loaded') : t('common:status.unloaded')}
                      </span>
                    </div>
                    <span dir="ltr" className="text-[10px] text-[#8696a0] truncate mt-0.5 text-start">
                      {acc.id}
                    </span>
                  </div>
                  <SettingsToggle
                    checked={isPreloaded}
                    onChange={(checked) => {
                      if (!globalSettings) return;
                      const currentIds = globalSettings.preloadAccountIds || [];
                      const updatedIds = checked
                        ? [...currentIds, acc.id]
                        : currentIds.filter((id) => id !== acc.id);
                      handleToggleGlobalSetting('preloadAccountIds', updatedIds);
                    }}
                    ariaLabel={t('settings:preload.toggleAria', { name: acc.name })}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
