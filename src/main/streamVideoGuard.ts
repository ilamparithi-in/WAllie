export interface StreamVideoRequestDetails {
  method: string;
  url: string;
  statusCode: number;
  responseHeaders?: Record<string, string[]>;
}

/**
 * Detects when a WhatsApp Web `/stream/video?key=...` request bypassed the
 * Service Worker and hit Meta's origin edge directly (returning HTTP 404 with
 * origin debug/proxy headers).
 *
 * When `sw.js` is healthy, it intercepts `/stream/video` locally and never
 * lets the request reach Meta's edge with an `x-fb-debug` / `proxy-status`
 * response header.
 */
export function isStreamVideoServiceWorkerBypass(details: StreamVideoRequestDetails): boolean {
  if (details.method !== 'GET' || details.statusCode !== 404) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(details.url);
  } catch {
    return false;
  }

  if (parsed.hostname !== 'web.whatsapp.com' || parsed.pathname !== '/stream/video') {
    return false;
  }

  if (!parsed.searchParams.get('key')) {
    return false;
  }

  const headers = details.responseHeaders;
  if (!headers) {
    return false;
  }

  for (const name of Object.keys(headers)) {
    const lower = name.toLowerCase();
    if (lower === 'x-fb-debug' || lower === 'proxy-status') {
      return true;
    }
  }

  return false;
}

/**
 * Prevents repeated toast spam when WhatsApp Web retries a failing
 * `/stream/video` request (e.g. `media` followed immediately by `xhr`).
 */
export function createCooldownTracker(cooldownMs = 30_000) {
  const lastTriggered = new Map<string, number>();

  return {
    shouldTrigger(key: string, now = Date.now()): boolean {
      const prev = lastTriggered.get(key);
      if (prev !== undefined && now - prev < cooldownMs) {
        return false;
      }
      lastTriggered.set(key, now);
      return true;
    },
    reset(key?: string): void {
      if (key === undefined) {
        lastTriggered.clear();
      } else {
        lastTriggered.delete(key);
      }
    },
  };
}
