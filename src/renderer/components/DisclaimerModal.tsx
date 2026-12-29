import React, { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Modal } from './Modal';

interface DisclaimerModalProps {
  isOpen: boolean;
  isFirstLaunch: boolean;
  onAccept: () => void;
  onDecline: () => void;
  onClose: () => void;
}

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({
  isOpen,
  isFirstLaunch,
  onAccept,
  onDecline,
  onClose,
}) => {
  const { t } = useTranslation(['dialogs']);
  const [disclaimerChecked, setDisclaimerChecked] = useState(false);

  return (
    <Modal
      id="disclaimer"
      isOpen={isOpen}
      onClose={onClose}
      disableClose={isFirstLaunch}
      closeOnBackdropClick={!isFirstLaunch}
      closeOnEscape={!isFirstLaunch}
      showCloseButton={!isFirstLaunch}
      backdropClassName="fixed inset-0 z-50 flex items-center justify-center bg-[#0b141a]/95 select-text font-sans p-4 bg-[radial-gradient(ellipse_at_center,rgba(0,168,132,0.12),transparent_70%)]"
      className="bg-[#222e35]/95 backdrop-blur-md border border-[#2c3943]/80 w-full max-w-2xl rounded-2xl shadow-2xl p-7 flex flex-col max-h-[90vh] overflow-hidden"
      ariaLabelledBy="disclaimer-dialog-title"
    >
      <div className="text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#111b21]/50 border border-[#2c3943]/60 flex items-center justify-center mx-auto mb-3 overflow-hidden p-2.5 shadow-lg">
          <img src="./icon.png" alt={t('dialogs:disclaimer.logoAlt')} className="w-full h-full object-contain" />
        </div>
        <h2 id="disclaimer-dialog-title" className="text-lg font-bold text-[#e9edef] tracking-wide">
          {t('dialogs:disclaimer.title')}
        </h2>
        <p className="text-[11px] text-[#8696a0] mt-0.5">{t('dialogs:disclaimer.subtitle')}</p>
      </div>

      {/* Scrollable Terms Content */}
      <div className="flex-1 overflow-y-auto bg-[#111b21]/70 border border-[#222d34] rounded-xl p-5 my-4 text-xs text-[#8696a0] leading-relaxed space-y-4 pe-3 select-text">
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
      {isFirstLaunch ? (
        <div className="space-y-4">
          <label className="flex items-start gap-3 cursor-pointer group mt-1 select-none text-start">
            <input
              type="checkbox"
              checked={disclaimerChecked}
              onChange={(e) => setDisclaimerChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded border-[#2c3943] bg-[#111b21] text-[#00a884] focus:ring-0 focus:ring-offset-0 cursor-pointer accent-[#00a884]"
            />
            <span className="text-[11px] text-[#8696a0] group-hover:text-[#e9edef] transition-colors leading-normal select-text">
              {t('dialogs:disclaimer.acknowledge')}
            </span>
          </label>

          <div className="flex gap-3 justify-end border-t border-[#2c3943]/60 pt-4">
            <button
              onClick={onDecline}
              onMouseDown={(e) => e.preventDefault()}
              className="px-5 py-2 rounded-lg text-xs font-semibold bg-[#2a3942] hover:bg-[#3d4f5c] text-[#ea4335] hover:text-[#ff6b6b] transition-all duration-200 cursor-pointer focus-visible:ring-2 focus-visible:ring-[#ea4335] focus-visible:outline-none"
            >
              {t('dialogs:disclaimer.declineExit')}
            </button>
            <button
              onClick={onAccept}
              onMouseDown={(e) => e.preventDefault()}
              disabled={!disclaimerChecked}
              className={`px-6 py-2 rounded-lg text-xs font-bold text-[#111b21] transition-all duration-200 flex items-center gap-1.5 shadow-lg focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none ${
                disclaimerChecked
                  ? 'bg-[#00a884] hover:bg-[#00c298] hover:shadow-[#00a884]/20 cursor-pointer transform hover:-translate-y-0.5 active:translate-y-0'
                  : 'bg-[#00a884]/40 text-[#111b21]/50 cursor-not-allowed'
              }`}
            >
              {t('dialogs:disclaimer.acceptContinue')}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end border-t border-[#2c3943]/60 pt-4">
          <button
            onClick={onClose}
            onMouseDown={(e) => e.preventDefault()}
            className="px-6 py-2 rounded-lg text-xs font-semibold bg-[#00a884] hover:bg-[#00c298] text-[#111b21] transition-all duration-200 shadow-md cursor-pointer focus-visible:ring-2 focus-visible:ring-[#00a884] focus-visible:outline-none"
          >
            {t('dialogs:disclaimer.closeDisclaimer')}
          </button>
        </div>
      )}
    </Modal>
  );
};
