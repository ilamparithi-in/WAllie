import React, { useState, useEffect } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useTheme } from './hooks/useTheme';
import { useGlobalSettings } from './hooks/useGlobalSettings';

export const DisclaimerApp: React.FC = () => {
  const { t } = useTranslation(['dialogs', 'common']);
  useTheme();
  const { globalSettings, updateGlobalSettings } = useGlobalSettings();

  const params = new URLSearchParams(window.location.search);
  const isFirstLaunch = params.get('firstLaunch') === 'true';

  const [disclaimerChecked, setDisclaimerChecked] = useState(false);

  useEffect(() => {
    if (isFirstLaunch) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        window.electronAPI?.closeWindow?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFirstLaunch]);

  const handleAccept = async () => {
    if (!globalSettings) return;
    await updateGlobalSettings({
      ...globalSettings,
      disclaimerAccepted: true,
    });
    window.electronAPI?.closeWindow?.();
  };

  const handleDecline = () => {
    window.electronAPI?.closeWindow?.();
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111b21] p-6 select-text overflow-hidden font-sans">
      <div className="text-center shrink-0">
        <div className="w-14 h-14 rounded-2xl bg-[#182229] border border-[#2c3943]/60 flex items-center justify-center mx-auto mb-2.5 overflow-hidden p-2 shadow-lg">
          <img src="./icon.png" alt={t('dialogs:disclaimer.logoAlt')} className="w-full h-full object-contain" />
        </div>
        <h2 className="text-base font-bold text-[#e9edef] tracking-wide">
          {t('dialogs:disclaimer.title')}
        </h2>
        <p className="text-[11px] text-[#8696a0] mt-0.5">{t('dialogs:disclaimer.subtitle')}</p>
      </div>

      {/* Scrollable Terms Content */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#182229]/60 border border-[#222d34] rounded-xl p-4 my-3 text-xs text-[#8696a0] leading-relaxed space-y-3 pe-3 select-text">
        <div>
          <h4 className="font-bold text-[#e9edef] mb-1">{t('dialogs:disclaimer.sections.acceptance.title')}</h4>
          <p>{t('dialogs:disclaimer.sections.acceptance.body')}</p>
        </div>

        <div>
          <h4 className="font-bold text-[#e9edef] mb-1">{t('dialogs:disclaimer.sections.unofficial.title')}</h4>
          <p>
            <Trans
              i18nKey="dialogs:disclaimer.sections.unofficial.body"
              components={{
                1: <a href="https://whatsapp.com" target="_blank" rel="noopener noreferrer" dir="ltr" className="text-[#00a884] hover:underline" />,
              }}
            />
          </p>
        </div>

        <div>
          <h4 className="font-bold text-[#e9edef] mb-1">{t('dialogs:disclaimer.sections.liability.title')}</h4>
          <p>{t('dialogs:disclaimer.sections.liability.body')}</p>
          <ul className="list-disc ps-5 mt-1.5 space-y-1">
            <li>{t('dialogs:disclaimer.sections.liability.item1')}</li>
            <li>{t('dialogs:disclaimer.sections.liability.item2')}</li>
            <li>{t('dialogs:disclaimer.sections.liability.item3')}</li>
          </ul>
        </div>

        <div>
          <h4 className="font-bold text-[#e9edef] mb-1">{t('dialogs:disclaimer.sections.tos.title')}</h4>
          <p>{t('dialogs:disclaimer.sections.tos.body')}</p>
        </div>

        <div>
          <h4 className="font-bold text-[#e9edef] mb-1">{t('dialogs:disclaimer.sections.extensions.title')}</h4>
          <p>{t('dialogs:disclaimer.sections.extensions.body')}</p>
        </div>
      </div>

      {/* Footer */}
      <div className="shrink-0 pt-2 border-t border-[#2c3943]/60">
        {isFirstLaunch ? (
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 cursor-pointer group select-none text-start">
              <input
                type="checkbox"
                checked={disclaimerChecked}
                onChange={(e) => setDisclaimerChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-[#2c3943] bg-[#111b21] text-[#00a884] cursor-pointer accent-[#00a884]"
              />
              <span className="text-[11px] text-[#8696a0] group-hover:text-[#e9edef] transition-colors leading-normal select-text">
                {t('dialogs:disclaimer.acknowledge')}
              </span>
            </label>

            <div className="flex gap-3 justify-end">
              <button
                onClick={handleDecline}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#2a3942] hover:bg-[#3d4f5c] text-[#ea4335] hover:text-[#ff6b6b] transition-all"
              >
                {t('dialogs:disclaimer.declineExit')}
              </button>
              <button
                onClick={handleAccept}
                disabled={!disclaimerChecked}
                className={`px-5 py-2 rounded-lg text-xs font-bold text-[#111b21] transition-all ${
                  disclaimerChecked
                    ? 'bg-[#00a884] hover:bg-[#00c298] cursor-pointer shadow-md'
                    : 'bg-[#00a884]/40 text-[#111b21]/50 cursor-not-allowed'
                }`}
              >
                {t('dialogs:disclaimer.acceptContinue')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              onClick={() => window.electronAPI?.closeWindow?.()}
              className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#00c298] text-[#111b21] transition-all shadow-md cursor-pointer"
            >
              {t('dialogs:disclaimer.closeDisclaimer')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
