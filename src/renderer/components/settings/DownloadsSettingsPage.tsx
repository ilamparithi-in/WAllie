import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SettingsToggle } from './common';
import {
  Download,
  Folder,
  FolderOpen,
  ExternalLink,
  RotateCcw,
  CheckCircle2,
  FileCheck,
  MousePointerClick,
} from 'lucide-react';
import type { GlobalSettings, FileSecondClickAction } from '../../../preload';

interface DownloadsSettingsPageProps {
  globalSettings: GlobalSettings | null;
  handleToggleGlobalSetting: (key: keyof GlobalSettings, value: any) => Promise<boolean | void> | boolean | void;
}

export const DownloadsSettingsPage: React.FC<DownloadsSettingsPageProps> = ({
  globalSettings,
  handleToggleGlobalSetting,
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const defaultFolder = globalSettings?.defaultDownloadsPath || t('settings:downloads.defaultSystemDownloads');
  const askEveryTime = !!globalSettings?.askWhereToSaveEveryTime;
  const secondClickAction: FileSecondClickAction = globalSettings?.fileSecondClickAction || 'open';
  const notifEnabled = globalSettings?.downloadNotificationsEnabled !== false;

  const showTemporaryFeedback = (msg: string) => {
    setFeedbackMessage(msg);
    setTimeout(() => {
      setFeedbackMessage(null);
    }, 3000);
  };

  const handleChangeFolder = async () => {
    try {
      const selected = await window.electronAPI.chooseDownloadsFolder();
      if (selected) {
        await handleToggleGlobalSetting('defaultDownloadsPath', selected);
        showTemporaryFeedback(t('settings:downloads.locationSet', { path: selected }));
      }
    } catch (err) {
      console.error('Failed to choose downloads folder:', err);
    }
  };

  const handleResetFolder = async () => {
    // Empty string triggers default app.getPath('downloads') in main process
    await handleToggleGlobalSetting('defaultDownloadsPath', '');
    showTemporaryFeedback(t('settings:downloads.locationReset'));
  };

  const handleOpenFolder = async () => {
    try {
      if (globalSettings?.defaultDownloadsPath) {
        window.electronAPI.showItemInFolder(globalSettings.defaultDownloadsPath);
      } else {
        const chosen = await window.electronAPI.chooseDownloadsFolder();
        if (chosen) {
          window.electronAPI.showItemInFolder(chosen);
        }
      }
    } catch (err) {
      console.error('Failed to open downloads folder:', err);
    }
  };

  const secondClickOptions: {
    id: FileSecondClickAction;
    title: string;
    description: string;
    badge?: string;
  }[] = [
    {
      id: 'open',
      title: t('settings:downloads.options.open.title'),
      description: t('settings:downloads.options.open.description'),
      badge: t('settings:downloads.recommended'),
    },
    {
      id: 'showInFolder',
      title: t('settings:downloads.options.showInFolder.title'),
      description: t('settings:downloads.options.showInFolder.description'),
    },
    {
      id: 'saveAs',
      title: t('settings:downloads.options.saveAs.title'),
      description: t('settings:downloads.options.saveAs.description'),
    },
    {
      id: 'download',
      title: t('settings:downloads.options.download.title'),
      description: t('settings:downloads.options.download.description'),
    },
  ];

  return (
    <div className="space-y-6 subpage-animate text-[#e9edef]">
      {/* Title Header */}
      <div>
        <h3 className="text-sm font-semibold text-[#e9edef] border-b border-[#222d34] pb-2 flex items-center gap-2">
          <Download className="w-4 h-4 text-[#00a884]" />
          <span>{t('settings:downloads.title')}</span>
        </h3>
        <p className="text-[11px] text-[#8696a0] mt-1.5 leading-relaxed">
          {t('settings:downloads.description')}
        </p>
      </div>

      {feedbackMessage && (
        <div className="p-2.5 bg-[#00a884]/10 border border-[#00a884]/30 rounded text-[#00a884] text-xs flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Section 1: Default Location */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-1.5">
          <Folder className="w-3.5 h-3.5 text-[#00a884]" />
          <span>{t('settings:downloads.defaultLocationTitle')}</span>
        </h4>

        <div className="p-3 bg-[#111b21] border border-[#222d34] rounded-lg space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span dir="ltr" className="font-mono text-[11px] text-[#00a884] bg-[#202c33] px-2.5 py-1.5 rounded flex-1 truncate border border-[#222d34]/60 text-start" title={defaultFolder}>
              {defaultFolder}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={handleChangeFolder}
              className="px-3 py-1.5 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-semibold text-xs rounded transition-all flex items-center gap-1.5 shadow-sm active:scale-95"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>{t('settings:downloads.changeFolder')}</span>
            </button>

            <button
              onClick={handleOpenFolder}
              className="px-3 py-1.5 bg-[#202c33] hover:bg-[#2a3942] text-[#e9edef] text-xs rounded border border-[#222d34] transition-colors flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#8696a0]" />
              <span>{t('settings:downloads.openInFileManager')}</span>
            </button>

            {globalSettings?.defaultDownloadsPath && (
              <button
                onClick={handleResetFolder}
                className="px-2.5 py-1.5 text-[#8696a0] hover:text-[#e9edef] hover:bg-[#202c33] text-xs rounded transition-colors flex items-center gap-1"
                title={t('settings:downloads.resetTitle')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('common:actions.reset')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Section 2: Download Preferences */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-1.5">
          <FileCheck className="w-3.5 h-3.5 text-[#00a884]" />
          <span>{t('settings:downloads.preferencesTitle')}</span>
        </h4>

        <div className="space-y-2">
          {/* Ask every time toggle */}
          <div className="flex items-center justify-between gap-4 p-3 bg-[#111b21] border border-[#222d34] rounded-lg">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-xs">{t('settings:downloads.askEveryTimeLabel')}</div>
              <div className="text-[10px] text-[#8696a0] mt-0.5">
                {t('settings:downloads.askEveryTimeDesc')}
              </div>
            </div>
            <SettingsToggle
              checked={askEveryTime}
              onChange={(checked) => handleToggleGlobalSetting('askWhereToSaveEveryTime', checked)}
              ariaLabel={t('settings:downloads.askEveryTimeLabel')}
            />
          </div>

          {/* Download notifications toggle */}
          <div className="flex items-center justify-between gap-4 p-3 bg-[#111b21] border border-[#222d34] rounded-lg">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-xs">{t('settings:downloads.notifLabel')}</div>
              <div className="text-[10px] text-[#8696a0] mt-0.5">
                {t('settings:downloads.notifDesc')}
              </div>
            </div>
            <SettingsToggle
              checked={notifEnabled}
              onChange={(checked) => handleToggleGlobalSetting('downloadNotificationsEnabled', checked)}
              ariaLabel={t('settings:downloads.notifLabel')}
            />
          </div>
        </div>
      </div>

      {/* Section 3: Action on Second Click */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold text-[#8696a0] uppercase tracking-wider flex items-center gap-1.5">
          <MousePointerClick className="w-3.5 h-3.5 text-[#00a884]" />
          <span>{t('settings:downloads.secondClickTitle')}</span>
        </h4>
        <p className="text-[11px] text-[#8696a0]">
          {t('settings:downloads.secondClickDesc')}
        </p>

        <div className="grid grid-cols-1 gap-2">
          {secondClickOptions.map((opt) => {
            const isSelected = secondClickAction === opt.id;
            return (
              <div
                key={opt.id}
                onClick={() => handleToggleGlobalSetting('fileSecondClickAction', opt.id)}
                className={`p-3 rounded-lg border cursor-pointer transition-all flex items-start justify-between gap-3 ${
                  isSelected
                    ? 'bg-[#202c33] border-[#00a884] shadow-md'
                    : 'bg-[#111b21] border-[#222d34] hover:bg-[#182229]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#e9edef]">{opt.title}</span>
                    {opt.badge && (
                      <span className="px-1.5 py-0.5 text-[9px] font-bold bg-[#00a884]/15 text-[#00a884] rounded border border-[#00a884]/30">
                        {opt.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-[#8696a0] leading-relaxed">{opt.description}</p>
                </div>
                <div
                  className={`w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    isSelected ? 'border-[#00a884] bg-[#00a884]' : 'border-[#8696a0]'
                  }`}
                >
                  {isSelected && <div className="w-1.5 h-1.5 bg-[#111b21] rounded-full" />}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
