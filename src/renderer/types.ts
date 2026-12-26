export interface DownloadState {
  id: number;
  filename: string;
  savePath?: string;
  percent: number;
  state: 'progressing' | 'completed' | 'failed' | 'cancelled';
  receivedBytes?: number;
  totalBytes?: number;
}

import type { ToastAction } from '../shared/types';

export interface ToastItem {
  id: number;
  message: string;
  url?: string;
  action?: ToastAction;
  durationMs?: number;
  isExiting?: boolean;
}

export type SettingsPageType =
  | 'main'
  | 'extensions'
  | 'css'
  | 'storage'
  | 'notifications'
  | 'general'
  | 'preload'
  | 'permissions'
  | 'accounts'
  | 'downloads'
  | 'advanced';

