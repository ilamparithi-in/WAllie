import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, RefreshCw, XCircle, X } from 'lucide-react';
import type { ToastAction } from '../../shared/types';
import type { ToastItem } from '../types';

interface ToastCardProps {
  toast: ToastItem;
  onDismiss: (id: number) => void;
  onReopen: (url: string) => void;
  onAction?: (action: ToastAction) => void;
}

export const ToastCard: React.FC<ToastCardProps> = ({ toast, onDismiss, onReopen, onAction }) => {
  const { t } = useTranslation(['dialogs', 'common']);
  const isCancelled = toast.message.toLowerCase().includes('cancel');
  const isReloadAction = toast.action?.type === 'reload-account';
  const canReopen = Boolean(isCancelled && toast.url);
  const [progress, setProgress] = useState(100);
  const [isHovered, setIsHovered] = useState(false);
  const startTimeRef = useRef<number>(Date.now());
  const animationFrameRef = useRef<number | null>(null);
  const duration = toast.durationMs && toast.durationMs > 0 ? toast.durationMs : 4500;

  useEffect(() => {
    if (toast.isExiting) return;

    if (isHovered) {
      setProgress(100);
      startTimeRef.current = Date.now();
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      return;
    }

    startTimeRef.current = Date.now();
    const updateProgress = () => {
      const elapsed = Date.now() - startTimeRef.current;
      const remaining = Math.max(0, 100 - (elapsed / duration) * 100);
      setProgress(remaining);

      if (elapsed >= duration) {
        onDismiss(toast.id);
      } else {
        animationFrameRef.current = requestAnimationFrame(updateProgress);
      }
    };

    animationFrameRef.current = requestAnimationFrame(updateProgress);

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isHovered, toast.isExiting, toast.id, onDismiss, duration]);

  const borderClass = isCancelled
    ? 'border-[#f15c6d]/40'
    : isReloadAction
      ? 'border-[#f59e0b]/45'
      : 'border-[#00a884]/40';
  const barClass = isCancelled
    ? 'bg-[#f15c6d]'
    : isReloadAction
      ? 'bg-[#f59e0b]'
      : 'bg-[#00a884]';
  const iconBoxClass = isCancelled
    ? 'bg-[#f15c6d]/20 text-[#f15c6d]'
    : isReloadAction
      ? 'bg-[#f59e0b]/20 text-[#f59e0b]'
      : 'bg-[#00a884]/20 text-[#00a884]';

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={() => {
        if (canReopen && toast.url && !toast.isExiting) {
          onReopen(toast.url);
          onDismiss(toast.id);
        }
      }}
      className={`relative overflow-hidden flex items-center gap-3 p-3.5 bg-[#1f2c34] border ${borderClass} text-[#e9edef] rounded-xl shadow-2xl backdrop-blur-md ${
        toast.isExiting ? 'win10-toast-exit' : 'win10-toast-enter'
      } ${
        canReopen ? 'cursor-pointer hover:bg-[#25323a] hover:border-[#f15c6d]/80 transition-all select-none' : ''
      }`}
      title={canReopen ? t('dialogs:toast.clickToReopen') : undefined}
    >
      {/* KDE-style Expiration Progress Bar at the Top */}
      <div className="absolute top-0 start-0 end-0 h-[3px] bg-black/25 overflow-hidden rounded-t-xl">
        <div
          className={`h-full transition-none ${barClass}`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className={`p-2 ${iconBoxClass} rounded-lg shrink-0 mt-0.5`}>
        {isCancelled ? (
          <XCircle className="w-4 h-4" />
        ) : isReloadAction ? (
          <RefreshCw className="w-4 h-4" />
        ) : (
          <ExternalLink className="w-4 h-4" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold leading-tight text-[#e9edef]">{toast.message}</p>
        {toast.url && (
          <p className="text-[10px] text-[#8696a0] truncate mt-0.5" title={toast.url}>
            {toast.url}
          </p>
        )}
        {canReopen && (
          <p className="text-[9px] text-[#f15c6d] font-medium mt-1">
            {t('dialogs:toast.clickToReopen')}
          </p>
        )}
        {toast.action && onAction && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onAction(toast.action!);
              onDismiss(toast.id);
            }}
            className="mt-2 px-2.5 py-1 text-[11px] font-semibold text-[#111b21] bg-[#00a884] hover:brightness-110 rounded-md transition cursor-pointer"
          >
            {toast.action.label}
          </button>
        )}
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDismiss(toast.id);
        }}
        className="text-[#8696a0] hover:text-[#e9edef] transition-colors p-1 rounded-md hover:bg-[#2a3942]"
        title={t('dialogs:toast.dismiss')}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

