import fs from 'node:fs';
import path from 'node:path';

export interface DetectedStatusMedia {
  mediaType: 'image' | 'video';
  src: string;
  contactName?: string;
  mimeHint?: string;
  pausedByUs: boolean;
}

export const STATUS_VIDEO_CHUNK_BYTES = 1572864; // 1.5 MiB (matches WhatsApp SW chunk size)

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/3gpp': '3gp',
};

export function sanitizeStatusFilenamePart(name: string | undefined): string {
  if (!name) return 'status';
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._\s]+|[._\s]+$/g, '')
    .slice(0, 60);
  return cleaned || 'status';
}

export function getExtensionFromMimeType(
  mimeType: string | undefined | null,
  mediaType: 'image' | 'video'
): string {
  if (mimeType) {
    const normalized = mimeType.split(';')[0].trim().toLowerCase();
    const mapped = MIME_TO_EXT[normalized];
    if (mapped) return mapped;
  }
  return mediaType === 'video' ? 'mp4' : 'jpg';
}

export function buildStatusFilename(
  contactName: string | undefined,
  mediaType: 'image' | 'video',
  ext: string,
  now: Date = new Date()
): string {
  const safeContact = sanitizeStatusFilenamePart(contactName);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
  ].join('-') + '_' + [
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('-');
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || (mediaType === 'video' ? 'mp4' : 'jpg');
  return `WhatsApp_Status_${safeContact}_${stamp}.${cleanExt}`;
}

export function parseContentRangeTotal(contentRange: string | null | undefined): number | null {
  if (!contentRange) return null;
  const match = contentRange.match(/bytes\s+\d+-\d+\/(\d+|\*)/i);
  if (!match || match[1] === '*') return null;
  const total = Number(match[1]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

export function getUniqueFilePath(dir: string, filename: string): string {
  const ext = path.extname(filename);
  const base = path.basename(filename, ext);
  let candidate = path.join(dir, filename);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base} (${counter})${ext}`);
    counter++;
  }
  return candidate;
}

const FIND_STATUS_BTN_FN = `
  const findStatusControlBtn = (frame, label, svgTitle) => {
    const byLabel = frame.querySelector('button[aria-label="' + label + '"]');
    if (byLabel) return byLabel;
    const buttons = frame.querySelectorAll('button');
    for (const btn of buttons) {
      const title = btn.querySelector('svg title')?.textContent?.trim();
      if (title === svgTitle) return btn;
    }
    return null;
  };
`;

/**
 * Inspects the given CSS viewport coordinates inside WhatsApp Web.
 * If they fall inside an image or video status viewer frame (and not over a
 * text-only status or header control button), pauses the status if it is
 * currently playing and returns its metadata.
 */
export function buildDetectAndPauseStatusMediaScript(cssX: number, cssY: number): string {
  return `
    (() => {
      try {
        const frame = document.querySelector('[data-testid="status-player-frame"]');
        if (!frame) return null;

        const rect = frame.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          ${JSON.stringify(cssX)} < rect.left ||
          ${JSON.stringify(cssX)} > rect.right ||
          ${JSON.stringify(cssY)} < rect.top ||
          ${JSON.stringify(cssY)} > rect.bottom
        ) {
          return null;
        }

        // Ignore right-clicks directly inside interactive reply/header controls
        const topEl = document.elementFromPoint(${JSON.stringify(cssX)}, ${JSON.stringify(cssY)});
        if (topEl) {
          if (
            topEl.closest('[data-testid="status-player-contact-name"]') ||
            topEl.closest('[data-testid="status_reply_expressions_tray"]') ||
            topEl.closest('[data-testid="status-inline-quick-reply-group"]') ||
            topEl.closest('[data-testid="status_like_toggle_button"]') ||
            topEl.closest('[contenteditable="true"]') ||
            topEl.closest('input, textarea')
          ) {
            return null;
          }
          const btn = topEl.closest('button');
          if (btn && btn.getAttribute('data-testid') !== 'status-player-media') {
            return null;
          }
        }

        const mediaRoot = frame.querySelector('[data-testid="status-player-media"]') || frame;

        const videoEl =
          mediaRoot.querySelector('[data-testid="status-video"] video') ||
          mediaRoot.querySelector('video');
        const imageEl = mediaRoot.querySelector('[data-testid="status-image"] img');

        let mediaType = null;
        let src = '';
        let mimeHint = undefined;

        if (videoEl && (videoEl.currentSrc || videoEl.src)) {
          mediaType = 'video';
          src = videoEl.currentSrc || videoEl.src;
        } else if (imageEl && (imageEl.currentSrc || imageEl.src)) {
          mediaType = 'image';
          src = imageEl.currentSrc || imageEl.src;
          if (src.startsWith('data:image/')) {
            const m = src.match(/^data:(image\\/[a-z0-9+.-]+);/i);
            if (m) mimeHint = m[1].toLowerCase();
          }
        } else {
          // Text-only status or media not yet loaded
          return null;
        }

        ${FIND_STATUS_BTN_FN}

        let pausedByUs = false;
        const pauseBtn = findStatusControlBtn(frame, 'Pause', 'ic-pause-filled');
        if (pauseBtn) {
          pauseBtn.click();
          pausedByUs = true;
        }

        const contactEl = frame.querySelector('[data-testid="status-player-contact-name"]');
        const contactName = contactEl ? (contactEl.innerText || '').trim() : undefined;

        return {
          mediaType,
          src,
          contactName: contactName || undefined,
          mimeHint,
          pausedByUs,
        };
      } catch (err) {
        return null;
      }
    })()
  `;
}

/**
 * Resumes a status viewer only if the same status media is still displayed
 * and a Play button is present.
 */
export function buildResumeStatusScript(expectedSrc: string): string {
  return `
    (() => {
      try {
        const frame = document.querySelector('[data-testid="status-player-frame"]');
        if (!frame) return false;

        const mediaRoot = frame.querySelector('[data-testid="status-player-media"]') || frame;
        const videoEl =
          mediaRoot.querySelector('[data-testid="status-video"] video') ||
          mediaRoot.querySelector('video');
        const imageEl = mediaRoot.querySelector('[data-testid="status-image"] img');
        const currentSrc =
          (videoEl && (videoEl.currentSrc || videoEl.src)) ||
          (imageEl && (imageEl.currentSrc || imageEl.src)) ||
          '';

        if (${JSON.stringify(expectedSrc)} && currentSrc !== ${JSON.stringify(expectedSrc)}) {
          return false;
        }

        ${FIND_STATUS_BTN_FN}
        const playBtn = findStatusControlBtn(frame, 'Play', 'ic-play-arrow-filled');
        if (playBtn) {
          playBtn.click();
          return true;
        }
        return false;
      } catch {
        return false;
      }
    })()
  `;
}

/**
 * Fetches an image status URL in the renderer context (supports blob:, data:, and https:)
 * and returns its MIME type and base64-encoded bytes.
 */
export function buildFetchStatusImageScript(src: string): string {
  return `
    (async () => {
      const response = await fetch(${JSON.stringify(src)});
      if (!response.ok) {
        throw new Error('Failed to fetch status image: HTTP ' + response.status);
      }
      const blob = await response.blob();
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('FileReader failed'));
        reader.readAsDataURL(blob);
      });
      const commaIdx = dataUrl.indexOf(',');
      const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
      return {
        mimeType: blob.type || '',
        size: blob.size || 0,
        base64,
      };
    })()
  `;
}

/**
 * Fetches a single chunk of a video status using HTTP Range requests.
 * WhatsApp Web's Service Worker serves /stream/video in ~1.5 MiB 206 chunks
 * and returns a 0-length body (or 416) at EOF. Looping with Range: bytes=<offset>-
 * avoids both the 1.5 MiB truncation of plain fetch() and the partial truncation
 * observed with full-range requests.
 */
export function buildFetchStatusVideoChunkScript(src: string, offset: number): string {
  return `
    (async () => {
      const url = ${JSON.stringify(src)};
      const offset = ${JSON.stringify(offset)};
      const chunkSize = ${STATUS_VIDEO_CHUNK_BYTES};

      const arrayBufferToBase64 = (buffer) => {
        const bytes = new Uint8Array(buffer);
        const step = 0x8000;
        let binary = '';
        for (let i = 0; i < bytes.length; i += step) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(binary);
      };

      if (url.startsWith('blob:') || url.startsWith('data:')) {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error('Failed to fetch status video: HTTP ' + res.status);
        }
        const blob = await res.blob();
        const total = blob.size;
        if (offset >= total) {
          return { done: true, status: 200, byteLength: 0, total, mimeType: blob.type || '', base64: '' };
        }
        const slice = blob.slice(offset, offset + chunkSize);
        const buffer = await slice.arrayBuffer();
        const done = offset + buffer.byteLength >= total;
        return {
          done,
          status: 200,
          byteLength: buffer.byteLength,
          total,
          mimeType: blob.type || '',
          base64: arrayBufferToBase64(buffer),
        };
      }

      const res = await fetch(url, {
        credentials: 'include',
        headers: { Range: 'bytes=' + offset + '-' },
      });

      if (res.status === 416) {
        return { done: true, status: 416, byteLength: 0, total: null, contentRange: res.headers.get('content-range'), mimeType: res.headers.get('content-type') || '', base64: '' };
      }

      if (!res.ok) {
        throw new Error('Failed to fetch status video chunk: HTTP ' + res.status);
      }

      const buffer = await res.arrayBuffer();
      const contentRange = res.headers.get('content-range');
      const mimeType = res.headers.get('content-type') || '';
      const byteLength = buffer.byteLength;
      const done = byteLength === 0 || res.status === 200;

      return {
        done,
        status: res.status,
        byteLength,
        total: null,
        contentRange,
        mimeType,
        base64: byteLength > 0 ? arrayBufferToBase64(buffer) : '',
      };
    })()
  `;
}

/**
 * Probes an image or video status URL's MIME type quickly without downloading the full payload.
 */
export function buildProbeStatusMediaMimeScript(src: string, mediaType: 'image' | 'video'): string {
  return `
    (async () => {
      try {
        const url = ${JSON.stringify(src)};
        if (url.startsWith('data:')) {
          const m = url.match(/^data:([^;,]+)/i);
          return m ? m[1].toLowerCase() : '';
        }
        if (${JSON.stringify(mediaType)} === 'video' && !url.startsWith('blob:')) {
          return 'video/mp4';
        }
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) return '';
        const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (ct && ct !== 'application/octet-stream') return ct;
        if (url.startsWith('blob:')) {
          const b = await res.blob();
          return (b.type || '').toLowerCase();
        }
        return '';
      } catch {
        return '';
      }
    })()
  `;
}
