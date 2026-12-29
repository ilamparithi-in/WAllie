import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings as SettingsIcon, Shield, ExternalLink, Plus, Trash2, Search, ChevronLeft, ChevronRight, X, Bell, History, Sliders, Pin, Puzzle, RefreshCw, Code, Globe, RotateCw } from 'lucide-react';
import type { GlobalSettings, AccountInfo, LocaleInfo } from '../../../preload';
import { SettingsToggle } from './common';

interface GeneralSettingsPageProps {
  globalSettings: GlobalSettings | null;
  handleToggleGlobalSetting: (key: keyof GlobalSettings, value: any) => Promise<boolean | void> | boolean | void;
  accounts?: AccountInfo[];
  onNavigateToExtensions?: () => void;
}

const DOMAINS_PER_PAGE = 5;
const PRESET_SCALES = [80, 90, 100, 110, 125, 150, 200];
const PRESET_DISMISSAL_TIMES = [
  { value: -1, labelKey: 'settings:general.notifications.dismissal.systemDefault' },
  { value: 5, labelKey: 'settings:general.notifications.dismissal.sec5' },
  { value: 10, labelKey: 'settings:general.notifications.dismissal.sec10' },
  { value: 20, labelKey: 'settings:general.notifications.dismissal.sec20' },
  { value: 0, labelKey: 'settings:general.notifications.dismissal.never' },
];

const PRESET_RETENTION_DAYS = [
  { value: 7, labelKey: 'settings:general.history.retention.d7' },
  { value: 30, labelKey: 'settings:general.history.retention.d30' },
  { value: 90, labelKey: 'settings:general.history.retention.d90' },
  { value: 180, labelKey: 'settings:general.history.retention.d180' },
  { value: 365, labelKey: 'settings:general.history.retention.d365' },
  { value: 0, labelKey: 'settings:general.history.retention.forever' },
];

export const GeneralSettingsPage: React.FC<GeneralSettingsPageProps> = ({
  globalSettings,
  handleToggleGlobalSetting,
  accounts = [],
  onNavigateToExtensions,
}) => {
  const { t } = useTranslation(['settings', 'common']);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [localeInfo, setLocaleInfo] = useState<LocaleInfo | null>(null);

  useEffect(() => {
    window.electronAPI?.getLocaleInfo?.().then(setLocaleInfo).catch(() => {});
    const unsub = window.electronAPI?.onLanguageChanged?.((info) => {
      setLocaleInfo(info);
    });
    return () => unsub?.();
  }, []);

  const currentScale = globalSettings?.appScale ?? 100;
  const isCustomScale = !PRESET_SCALES.includes(currentScale);
  const [selectValue, setSelectValue] = useState<string>(isCustomScale ? 'custom' : currentScale.toString());
  const [customScaleInput, setCustomScaleInput] = useState<string>(currentScale.toString());

  useEffect(() => {
    setSelectValue(isCustomScale ? 'custom' : currentScale.toString());
    setCustomScaleInput(currentScale.toString());
  }, [currentScale, isCustomScale]);

  const handleSelectScaleChange = (val: string) => {
    setSelectValue(val);
    if (val !== 'custom') {
      const num = parseInt(val, 10);
      handleToggleGlobalSetting('appScale', num);
    }
  };

  const handleApplyCustomScale = () => {
    let num = parseInt(customScaleInput, 10);
    if (isNaN(num)) num = 100;
    num = Math.max(50, Math.min(300, num));
    handleToggleGlobalSetting('appScale', num);
  };

  const currentDismissalTime = globalSettings?.notificationDismissalTime ?? 10;
  const isCustomDismissal = !PRESET_DISMISSAL_TIMES.some((p) => p.value === currentDismissalTime);
  const [dismissalSelectValue, setDismissalSelectValue] = useState<string>(
    isCustomDismissal ? 'custom' : currentDismissalTime.toString()
  );
  const [customDismissalInput, setCustomDismissalInput] = useState<string>(currentDismissalTime.toString());

  useEffect(() => {
    setDismissalSelectValue(isCustomDismissal ? 'custom' : currentDismissalTime.toString());
    setCustomDismissalInput(currentDismissalTime.toString());
  }, [currentDismissalTime, isCustomDismissal]);

  const handleSelectDismissalChange = (val: string) => {
    setDismissalSelectValue(val);
    if (val !== 'custom') {
      const num = parseInt(val, 10);
      handleToggleGlobalSetting('notificationDismissalTime', num);
    }
  };

  const handleApplyCustomDismissal = () => {
    let num = parseInt(customDismissalInput, 10);
    if (isNaN(num)) num = 10;
    num = Math.max(0, Math.min(300, num));
    handleToggleGlobalSetting('notificationDismissalTime', num);
  };

  const currentRetentionDays = globalSettings?.notificationRetentionDays ?? 30;
  const isCustomRetention = !PRESET_RETENTION_DAYS.some((p) => p.value === currentRetentionDays);
  const [retentionSelectValue, setRetentionSelectValue] = useState<string>(
    isCustomRetention ? 'custom' : currentRetentionDays.toString()
  );
  const [customRetentionInput, setCustomRetentionInput] = useState<string>(currentRetentionDays.toString());

  useEffect(() => {
    setRetentionSelectValue(isCustomRetention ? 'custom' : currentRetentionDays.toString());
    setCustomRetentionInput(currentRetentionDays.toString());
  }, [currentRetentionDays, isCustomRetention]);

  const handleSelectRetentionChange = (val: string) => {
    setRetentionSelectValue(val);
    if (val !== 'custom') {
      const num = parseInt(val, 10);
      handleToggleGlobalSetting('notificationRetentionDays', num);
    }
  };

  const handleApplyCustomRetention = () => {
    let num = parseInt(customRetentionInput, 10);
    if (isNaN(num)) num = 30;
    num = Math.max(0, num);
    handleToggleGlobalSetting('notificationRetentionDays', num);
  };

  const trustedDomains = useMemo(() => {
    return globalSettings?.trustedDomains || ['whatsapp.com', 'whatsapp.net'];
  }, [globalSettings]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const candidateDomain = useMemo(() => {
    return debouncedQuery.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  }, [debouncedQuery]);

  const isAddEnabled = useMemo(() => {
    if (!candidateDomain) return false;
    return !trustedDomains.includes(candidateDomain);
  }, [candidateDomain, trustedDomains]);

  const filteredDomains = useMemo(() => {
    if (!query.trim()) return trustedDomains;
    const q = query.trim().toLowerCase();
    return trustedDomains.filter((d) => d.toLowerCase().includes(q));
  }, [trustedDomains, query]);

  const totalPages = Math.ceil(filteredDomains.length / DOMAINS_PER_PAGE) || 1;

  const paginatedDomains = useMemo(() => {
    const validPage = Math.min(currentPage, totalPages);
    const start = (validPage - 1) * DOMAINS_PER_PAGE;
    return filteredDomains.slice(start, start + DOMAINS_PER_PAGE);
  }, [filteredDomains, currentPage, totalPages]);

  const handleAddDomain = async () => {
    const candidate = query.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!candidate) return;
    if (!trustedDomains.includes(candidate)) {
      const updated = [...trustedDomains, candidate];
      await handleToggleGlobalSetting('trustedDomains', updated);
    }
    setQuery('');
    setDebouncedQuery('');
    setCurrentPage(1);
  };

  const handleRemoveDomain = async (domainToRemove: string) => {
    const updated = trustedDomains.filter((d) => d !== domainToRemove);
    await handleToggleGlobalSetting('trustedDomains', updated);
  };

  return (
    <div className="space-y-5 subpage-animate">
      <div>
        <h3 className="text-sm font-semibold text-[#e9edef] border-b border-[#222d34] pb-2 flex items-center gap-1.5">
          <SettingsIcon className="w-4 h-4 text-[#00a884]" />
          <span>{t('settings:general.title')}</span>
        </h3>
        <p className="text-[11px] text-[#8696a0] mt-2 mb-4 leading-relaxed">
          {t('settings:general.description')}
        </p>
        <div className="mt-2 space-y-2">
          {/* Language Selector */}
          <div className="p-2 rounded hover:bg-[#182229] transition-colors space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{t('settings:general.language.label')}</span>
                </div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.language.description')}
                </div>
              </div>
              <select
                value={globalSettings?.language || 'system'}
                onChange={(e) => handleToggleGlobalSetting('language', e.target.value)}
                aria-label={t('settings:general.language.label')}
                className="bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer"
              >
                <option value="system">{t('settings:general.language.systemDefault')}</option>
                {(localeInfo?.availableLanguages || [{ code: 'en', nativeName: 'English', dir: 'ltr' }]).map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.nativeName}
                  </option>
                ))}
              </select>
            </div>
            {localeInfo?.needsRestartForExtensions && (
              <div className="flex items-center justify-between gap-2 p-2 rounded bg-[#00a884]/10 border border-[#00a884]/30 text-[10px] text-[#e9edef]">
                <span className="leading-relaxed">{t('settings:general.language.restartHint')}</span>
                <button
                  type="button"
                  onClick={() => window.electronAPI?.relaunchApp?.()}
                  className="px-2.5 py-1 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-semibold rounded transition-colors flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RotateCw className="w-3 h-3" />
                  <span>{t('settings:general.language.restartNow')}</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.closeToTray.label')}</div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.closeToTray.description')}
              </div>
            </div>
            <SettingsToggle
              checked={globalSettings?.closeToTray ?? true}
              onChange={(checked) => handleToggleGlobalSetting('closeToTray', checked)}
              ariaLabel={t('settings:general.closeToTray.label')}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.startMinimized.label')}</div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.startMinimized.description')}
              </div>
            </div>
            <SettingsToggle
              checked={globalSettings?.startMinimized ?? false}
              onChange={(checked) => handleToggleGlobalSetting('startMinimized', checked)}
              ariaLabel={t('settings:general.startMinimized.label')}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.hardwareAcceleration.label')}</div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.hardwareAcceleration.description')}
              </div>
            </div>
            <SettingsToggle
              checked={globalSettings?.hardwareAcceleration ?? true}
              onChange={(checked) => handleToggleGlobalSetting('hardwareAcceleration', checked)}
              ariaLabel={t('settings:general.hardwareAcceleration.label')}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.theme.label')}</div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.theme.description')}
              </div>
            </div>
            <select
              value={globalSettings?.themeMode || 'system'}
              onChange={(e) => handleToggleGlobalSetting('themeMode', e.target.value)}
              className="bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer"
            >
              <option value="system">{t('settings:general.theme.system')}</option>
              <option value="light">{t('settings:general.theme.light')}</option>
              <option value="dark">{t('settings:general.theme.dark')}</option>
            </select>
          </div>

          <div className="p-2 rounded hover:bg-[#182229] transition-colors space-y-2">
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.appScale.label')}</div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.appScale.description')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectValue}
                  onChange={(e) => handleSelectScaleChange(e.target.value)}
                  className="bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer"
                >
                  <option value="80">80%</option>
                  <option value="90">90%</option>
                  <option value="100">{t('settings:general.appScale.defaultOption')}</option>
                  <option value="110">110%</option>
                  <option value="125">125%</option>
                  <option value="150">150%</option>
                  <option value="200">200%</option>
                  <option value="custom">{t('settings:general.appScale.customOption')}</option>
                </select>

                {currentScale !== 100 && (
                  <button
                    type="button"
                    onClick={() => {
                      window.electronAPI?.resetAppScale();
                    }}
                    title={t('settings:general.appScale.resetTitle')}
                    className="px-2 py-1 bg-[#202c33] text-[#ea4335] border border-[#ea4335]/40 hover:bg-[#ea4335] hover:text-white transition-colors rounded text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    {t('settings:general.appScale.resetBtn')}
                  </button>
                )}
              </div>
            </div>

            {selectValue === 'custom' && (
              <div className="flex items-center justify-end gap-2 pt-1">
                <span className="text-[10px] text-[#8696a0]">{t('settings:general.appScale.customLabel')}</span>
                <input
                  type="number"
                  min={50}
                  max={300}
                  value={customScaleInput}
                  onChange={(e) => setCustomScaleInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyCustomScale();
                  }}
                  className="w-20 bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleApplyCustomScale}
                  className="px-3 py-1 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-bold rounded text-xs transition-colors cursor-pointer"
                >
                  {t('common:actions.apply')}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.ctrlScrollZoom.label')}</div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.ctrlScrollZoom.description')}
              </div>
            </div>
            <SettingsToggle
              checked={globalSettings?.ctrlScrollZoomEnabled ?? true}
              onChange={(checked) => handleToggleGlobalSetting('ctrlScrollZoomEnabled', checked)}
              ariaLabel={t('settings:general.ctrlScrollZoom.label')}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-2">
                <span>{t('settings:general.responsiveLayout.label')}</span>
                <span className="text-[9px] bg-[#53bdeb]/15 text-[#53bdeb] border border-[#53bdeb]/20 px-1.5 py-0.5 rounded font-semibold select-none whitespace-nowrap">
                  {t('settings:general.responsiveLayout.badge')}
                </span>
              </div>
              <div className="text-[10px] text-[#8696a0]">
                {t('settings:general.responsiveLayout.description')}
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                window.electronAPI?.openExtensionPopup?.(accounts?.[0]?.id || '', 'builtin_responsive-layout', {
                  x: Math.round(rect.left),
                  y: Math.round(rect.top),
                  width: Math.round(rect.width),
                  height: Math.round(rect.height),
                });
              }}
              className="px-2.5 py-1 bg-[#202c33] hover:bg-[#2a3942] active:scale-[0.98] text-[#e9edef] hover:text-[#00a884] rounded text-xs font-medium border border-[#2c3943] transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]/60"
              title={t('settings:general.responsiveLayout.configureTitle')}
            >
              <Sliders className="w-3.5 h-3.5 text-[#00a884]" />
              <span>{t('settings:general.responsiveLayout.configureBtn')}</span>
            </button>
          </div>
        </div>

        {/* Desktop Notifications Section */}
        <div className="mt-6 pt-4 border-t border-[#222d34]">
          <h4 className="text-xs font-semibold text-[#e9edef] mb-1 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-[#00a884]" />
            <span>{t('settings:general.notifications.sectionTitle')}</span>
          </h4>
          <p className="text-[10px] text-[#8696a0] mb-3 leading-relaxed">
            {t('settings:general.notifications.sectionDesc')}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.notifications.inlineReply.label')}</div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.notifications.inlineReply.description')}
                </div>
              </div>
              <SettingsToggle
                checked={globalSettings?.inlineReplyEnabled ?? true}
                onChange={(checked) => handleToggleGlobalSetting('inlineReplyEnabled', checked)}
                ariaLabel={t('settings:general.notifications.inlineReply.ariaLabel')}
              />
            </div>

            {/* Multi-Account Notification Coalescing */}
            <div className="p-2 rounded hover:bg-[#182229] transition-colors space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0 pe-2">
                  <div className="font-medium text-[#e9edef] text-[11px]">
                    {t('settings:general.notifications.coalesce.label')}
                  </div>
                  <div className="text-[10px] text-[#8696a0]">
                    {t('settings:general.notifications.coalesce.description')}
                  </div>
                </div>
                <SettingsToggle
                  checked={globalSettings?.coalesceMultiAccountNotifications ?? true}
                  onChange={(checked) => handleToggleGlobalSetting('coalesceMultiAccountNotifications', checked)}
                  ariaLabel={t('settings:general.notifications.coalesce.label')}
                />
              </div>

              {(globalSettings?.coalesceMultiAccountNotifications ?? true) && (
                <div className="ps-3 border-s-2 border-[#00a884]/40 space-y-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#e9edef]">
                      {t('settings:general.notifications.coalesce.openChatLabel')}
                    </label>
                    <select
                      value={globalSettings?.multiAccountOpenChatBehavior || 'all'}
                      onChange={(e) => handleToggleGlobalSetting('multiAccountOpenChatBehavior', e.target.value)}
                      className="w-full bg-[#202c33] text-[#e9edef] text-xs px-2.5 py-1.5 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer"
                    >
                      <option value="all">{t('settings:general.notifications.coalesce.openChatAll')}</option>
                      <option value="focused">{t('settings:general.notifications.coalesce.openChatFocused')}</option>
                      <option value="disabled">{t('settings:general.notifications.coalesce.openChatDisabled')}</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#e9edef]">
                      {t('settings:general.notifications.coalesce.inlineReplyLabel')}
                    </label>
                    <select
                      value={globalSettings?.multiAccountInlineReplyBehavior || 'disabled'}
                      onChange={(e) => handleToggleGlobalSetting('multiAccountInlineReplyBehavior', e.target.value)}
                      className="w-full bg-[#202c33] text-[#e9edef] text-xs px-2.5 py-1.5 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer"
                    >
                      <option value="disabled">{t('settings:general.notifications.coalesce.inlineReplyDisabled')}</option>
                      <option value="focused">{t('settings:general.notifications.coalesce.inlineReplyFocused')}</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="p-2 rounded hover:bg-[#182229] transition-colors space-y-2">
              <div>
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.notifications.dismissal.label')}</div>
                <div className="text-[10px] text-[#8696a0] mt-0.5">
                  {t('settings:general.notifications.dismissal.description')}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <select
                  value={dismissalSelectValue}
                  onChange={(e) => handleSelectDismissalChange(e.target.value)}
                  className="bg-[#202c33] text-[#e9edef] text-xs px-2.5 py-1.5 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer flex-1 min-w-[150px]"
                >
                  {PRESET_DISMISSAL_TIMES.map((preset) => (
                    <option key={preset.value} value={preset.value.toString()}>
                      {t(preset.labelKey)}
                    </option>
                  ))}
                  <option value="custom">{t('settings:general.notifications.dismissal.custom')}</option>
                </select>

                {(dismissalSelectValue === 'custom' || currentDismissalTime !== 10) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleToggleGlobalSetting('notificationDismissalTime', 10);
                      setDismissalSelectValue('10');
                      setCustomDismissalInput('10');
                    }}
                    title={t('settings:general.notifications.dismissal.resetTitle')}
                    className="px-2.5 py-1.5 bg-[#202c33] text-[#ea4335] border border-[#ea4335]/40 hover:bg-[#ea4335] hover:text-white transition-colors rounded text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    {t('settings:general.notifications.dismissal.resetBtn')}
                  </button>
                )}
              </div>

              {dismissalSelectValue === 'custom' && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-[10px] text-[#8696a0] shrink-0">{t('settings:general.notifications.dismissal.customLabel')}</span>
                  <input
                    type="number"
                    min={0}
                    max={300}
                    value={customDismissalInput}
                    onChange={(e) => setCustomDismissalInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleApplyCustomDismissal();
                    }}
                    className="w-20 bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCustomDismissal}
                    className="px-3 py-1 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-bold rounded text-xs transition-colors cursor-pointer"
                  >
                    {t('common:actions.apply')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Notification History & Logging Section */}
        <div className="mt-6 pt-4 border-t border-[#222d34]">
          <h4 className="text-xs font-semibold text-[#e9edef] mb-1 flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-[#00a884]" />
            <span>{t('settings:general.history.sectionTitle')}</span>
          </h4>
          <p className="text-[10px] text-[#8696a0] mb-3 leading-relaxed">
            {t('settings:general.history.sectionDesc')}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.history.enableLogging.label')}</div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.history.enableLogging.description')}
                </div>
              </div>
              <SettingsToggle
                checked={globalSettings?.notificationLoggingEnabled ?? false}
                onChange={async (checked) => {
                  await handleToggleGlobalSetting('notificationLoggingEnabled', checked);
                }}
                ariaLabel={t('settings:general.history.enableLogging.label')}
              />
            </div>

            {/* Display the retention setting ONLY when notification logging is enabled */}
            {globalSettings?.notificationLoggingEnabled && (
              <div className="p-2 rounded hover:bg-[#182229] transition-colors space-y-2 ps-3 border-s-2 border-[#00a884]/40 mt-1">
                <div>
                  <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.history.retention.label')}</div>
                  <div className="text-[10px] text-[#8696a0] mt-0.5">
                    {t('settings:general.history.retention.description')}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <select
                    value={retentionSelectValue}
                    onChange={(e) => handleSelectRetentionChange(e.target.value)}
                    className="bg-[#202c33] text-[#e9edef] text-xs px-2.5 py-1.5 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none cursor-pointer flex-1 min-w-[150px]"
                  >
                    {PRESET_RETENTION_DAYS.map((preset) => (
                      <option key={preset.value} value={preset.value.toString()}>
                        {t(preset.labelKey)}
                      </option>
                    ))}
                    <option value="custom">{t('settings:general.history.retention.custom')}</option>
                  </select>

                  {(retentionSelectValue === 'custom' || currentRetentionDays !== 30) && (
                    <button
                      type="button"
                      onClick={() => {
                        handleToggleGlobalSetting('notificationRetentionDays', 30);
                        setRetentionSelectValue('30');
                        setCustomRetentionInput('30');
                      }}
                      title={t('settings:general.history.retention.resetTitle')}
                      className="px-2.5 py-1.5 bg-[#202c33] text-[#ea4335] border border-[#ea4335]/40 hover:bg-[#ea4335] hover:text-white transition-colors rounded text-[10px] font-semibold cursor-pointer shrink-0"
                    >
                      {t('settings:general.history.retention.resetBtn')}
                    </button>
                  )}
                </div>

                {retentionSelectValue === 'custom' && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-[10px] text-[#8696a0] shrink-0">{t('settings:general.history.retention.customLabel')}</span>
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      value={customRetentionInput}
                      onChange={(e) => setCustomRetentionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleApplyCustomRetention();
                      }}
                      className="w-20 bg-[#202c33] text-[#e9edef] text-xs px-2 py-1 rounded border border-[#2c3943] focus:border-[#00a884] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCustomRetention}
                      className="px-3 py-1 bg-[#00a884] hover:bg-[#00c298] text-[#111b21] font-bold rounded text-xs transition-colors cursor-pointer"
                    >
                      {t('common:actions.apply')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* External Links & Security Section */}
        <div className="mt-6 pt-4 border-t border-[#222d34]">
          <h4 className="text-xs font-semibold text-[#e9edef] mb-1 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#00a884]" />
            <span>{t('settings:general.externalLinks.sectionTitle')}</span>
          </h4>
          <p className="text-[10px] text-[#8696a0] mb-3 leading-relaxed">
            {t('settings:general.externalLinks.sectionDesc')}
          </p>

          <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
            <div className="flex-1 min-w-0 pe-2">
              <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.externalLinks.warnLabel')}</div>
              <div className="text-[10px] text-[#8696a0] leading-normal">
                {t('settings:general.externalLinks.warnDesc')}
              </div>
            </div>
            <SettingsToggle
              checked={globalSettings?.externalLinkWarningEnabled ?? true}
              onChange={(checked) => handleToggleGlobalSetting('externalLinkWarningEnabled', checked)}
              ariaLabel={t('settings:general.externalLinks.warnLabel')}
            />
          </div>

          {accounts.length > 0 && (
            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors mt-2">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#e9edef] text-[11px]">{t('settings:general.externalLinks.defaultAccountLabel')}</div>
                <div className="text-[10px] text-[#8696a0] leading-normal">
                  {t('settings:general.externalLinks.defaultAccountDesc')}
                </div>
              </div>
              <select
                value={globalSettings?.defaultProtocolAccountId || 'ask'}
                onChange={(e) => handleToggleGlobalSetting('defaultProtocolAccountId', e.target.value)}
                className="bg-[#202c33] text-[#e9edef] px-2.5 py-1.5 rounded border border-[#222d34] text-[11px] outline-none focus:border-[#00a884] cursor-pointer ms-2"
              >
                <option value="ask">{t('settings:general.externalLinks.askEverytime')}</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.emoji ? `${acc.emoji} ` : ''}{acc.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-4 p-3.5 bg-[#111b21] border border-[#222d34] rounded-lg space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                <ExternalLink className="w-3.5 h-3.5 text-[#00a884]" />
                <span>{t('settings:general.externalLinks.trustedTitle')}</span>
              </div>
              <span className="text-[10px] text-[#8696a0] bg-[#182229] px-2 py-0.5 rounded border border-[#222d34]">
                {t('settings:general.externalLinks.domainCount', { count: trustedDomains.length })}
              </span>
            </div>

            {/* Merged Search & Add Input Row */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 absolute start-3 top-2.5 text-[#8696a0]" />
                <input
                  type="text"
                  placeholder={t('settings:general.externalLinks.searchPlaceholder')}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (isAddEnabled) {
                        handleAddDomain();
                      }
                    } else if (e.key === 'Escape') {
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-full bg-[#202c33] text-[#e9edef] text-xs ps-8 pe-7 py-2 rounded-lg border border-[#2c3943] focus:border-[#00a884] focus:outline-none placeholder-[#8696a0]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setDebouncedQuery('');
                      setCurrentPage(1);
                    }}
                    className="absolute end-2 top-2 text-[#8696a0] hover:text-[#e9edef] p-0.5 rounded-md hover:bg-[#2c3943]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleAddDomain}
                disabled={!isAddEnabled}
                className="px-3.5 py-2 bg-[#00a884] hover:bg-[#00c298] disabled:opacity-30 disabled:hover:bg-[#00a884] text-[#111b21] font-semibold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('settings:general.externalLinks.addBtn')}</span>
              </button>
            </div>

            {/* Domain List Items */}
            <div className="space-y-1.5 min-h-[120px]">
              {paginatedDomains.map((domain) => (
                <div
                  key={domain}
                  className="flex items-center justify-between px-3 py-2 bg-[#1f2c34] rounded-lg border border-[#2c3943]/60 text-xs text-[#e9edef] hover:border-[#00a884]/40 transition-colors"
                >
                  <span dir="ltr" className="font-mono text-[11px] text-[#00a884] truncate flex-1 min-w-0 pe-2 text-start">{domain}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveDomain(domain)}
                    title={t('settings:general.externalLinks.removeTitle', { domain })}
                    className="text-[#8696a0] hover:text-[#ea4335] transition-colors p-1.5 rounded-md hover:bg-[#202c33] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {filteredDomains.length === 0 && (
                <p className="text-[11px] text-[#8696a0] italic text-center py-6">
                  {query
                    ? t('settings:general.externalLinks.noMatches', { query })
                    : t('settings:general.externalLinks.noDomains')}
                </p>
              )}
            </div>

            {/* Pagination Footer */}
            {filteredDomains.length > DOMAINS_PER_PAGE && (
              <div className="flex items-center justify-between pt-2 border-t border-[#222d34] text-[10px] text-[#8696a0]">
                <span>
                  {t('settings:general.externalLinks.showingRange', {
                    from: (Math.min(currentPage, totalPages) - 1) * DOMAINS_PER_PAGE + 1,
                    to: Math.min(currentPage * DOMAINS_PER_PAGE, filteredDomains.length),
                    total: filteredDomains.length,
                  })}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1 rounded bg-[#202c33] hover:bg-[#2c3943] disabled:opacity-30 disabled:hover:bg-[#202c33] text-[#e9edef] transition-colors"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                  <span className="px-1.5 font-medium text-[#e9edef]">
                    {Math.min(currentPage, totalPages)} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1 rounded bg-[#202c33] hover:bg-[#2c3943] disabled:opacity-30 disabled:hover:bg-[#202c33] text-[#e9edef] transition-colors"
                  >
                    <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 pt-4 border-t border-[#222d34]">
          <h4 className="text-xs font-semibold text-[#e9edef] mb-1">{t('settings:general.toolbar.sectionTitle')}</h4>
          <p className="text-[10px] text-[#8696a0] mb-3 leading-relaxed">
            {t('settings:general.toolbar.sectionDesc')}
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{t('settings:general.toolbar.refreshLabel')}</span>
                </div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.toolbar.refreshDesc')}
                </div>
              </div>
              <SettingsToggle
                checked={globalSettings?.showRefreshButton ?? true}
                onChange={(checked) => handleToggleGlobalSetting('showRefreshButton', checked)}
                ariaLabel={t('settings:general.toolbar.refreshLabel')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                  <Code className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{t('settings:general.toolbar.devToolsLabel')}</span>
                </div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.toolbar.devToolsDesc')}
                </div>
              </div>
              <SettingsToggle
                checked={globalSettings?.showDevToolsToggle ?? false}
                onChange={(checked) => handleToggleGlobalSetting('showDevToolsToggle', checked)}
                ariaLabel={t('settings:general.toolbar.devToolsLabel')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{t('settings:general.toolbar.historyLabel')}</span>
                </div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.toolbar.historyDesc')}
                </div>
              </div>
              <SettingsToggle
                checked={globalSettings?.showNotificationHistoryButton ?? true}
                onChange={(checked) => handleToggleGlobalSetting('showNotificationHistoryButton', checked)}
                ariaLabel={t('settings:general.toolbar.historyLabel')}
              />
            </div>

            <div className="flex items-center justify-between gap-4 p-2 rounded hover:bg-[#182229] transition-colors">
              <div className="flex-1 min-w-0 pe-2">
                <div className="font-medium text-[#e9edef] text-[11px] flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>{t('settings:general.toolbar.pinsLabel')}</span>
                </div>
                <div className="text-[10px] text-[#8696a0]">
                  {t('settings:general.toolbar.pinsDesc')}
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateToExtensions}
                className="px-2.5 py-1 bg-[#202c33] hover:bg-[#2a3942] active:scale-[0.98] text-[#e9edef] hover:text-[#00a884] rounded text-xs font-medium border border-[#2c3943] transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00a884]/60"
                title={t('settings:general.toolbar.pinsTitle')}
              >
                <Puzzle className="w-3.5 h-3.5 text-[#00a884]" />
                <span>{t('settings:general.toolbar.pinsBtn')}</span>
                <ChevronRight className="w-3 h-3 opacity-60 rtl:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
