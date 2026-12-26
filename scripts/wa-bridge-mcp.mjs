#!/usr/bin/env node
/**
 * WAllie Dev Bridge MCP Server (Zero-Dependency Stdio Transport)
 *
 * SECURITY WARNING — HIGH-RISK LOCAL DEBUG TOOL:
 * This MCP server connects to the local WAllie Dev Bridge HTTP loopback server
 * (127.0.0.1:3888, enabled only when built with ENABLE_DEV_BRIDGE=true).
 * It exposes the live WhatsApp Web DOM, React internals, console logs, network
 * metadata, screenshots, CDP commands, and arbitrary JavaScript evaluation to
 * the connected AI agent.
 *
 * - FOR DEVELOPMENT PURPOSES ONLY.
 * - NOT intended for userbotting, unauthorized automation, scraping, or any
 *   Terms of Service (ToS)-violating or unlawful activities.
 * - Strictly for local debugging on a trusted single-user workstation.
 * - Never distribute binaries built with ENABLE_DEV_BRIDGE=true.
 * - Never use a bridge-enabled build as a daily driver for confidential chats.
 * - Never commit or share captured private messages, cookies, or lockfiles.
 * - Reads /tmp/wallie-dev-bridge.json on each call so WAllie restarts need no
 *   MCP server restart.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const LOCK_FILE = process.env.WALLIE_BRIDGE_LOCKFILE || '/tmp/wallie-dev-bridge.json';
const DEFAULT_TIMEOUT_MS = 10000;
const MAX_OUTPUT_DEFAULT = 8000;

function readBridgeCredentials() {
  if (!fs.existsSync(LOCK_FILE)) {
    throw new Error(
      `Dev Bridge lockfile not found at ${LOCK_FILE}. Ensure WAllie is running with 'npm run dev:bridge' (and not blocked by a sandbox).`
    );
  }
  const raw = fs.readFileSync(LOCK_FILE, 'utf8');
  const data = JSON.parse(raw);
  if (!data.port || !data.token) {
    throw new Error(`Invalid Dev Bridge lockfile at ${LOCK_FILE}: missing port or token.`);
  }
  return data;
}

async function bridgeRequest(endpoint, { method = 'GET', body, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const { port, token } = readBridgeCredentials();
  const url = `http://127.0.0.1:${port}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-bridge-token': token,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }

  if (!res.ok) {
    throw new Error(`Bridge HTTP ${res.status} ${res.statusText}: ${json.error || text.slice(0, 500)}`);
  }
  return json;
}

function truncateText(str, maxChars = MAX_OUTPUT_DEFAULT) {
  if (str.length <= maxChars) return str;
  return `${str.slice(0, maxChars)}\n... [truncated ${str.length - maxChars} chars; narrow query or raise maxChars]`;
}

function formatResult(value, maxChars = MAX_OUTPUT_DEFAULT) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  return {
    content: [{ type: 'text', text: truncateText(text, maxChars) }],
  };
}

function targetPayload(args) {
  const target = args?.target ?? args?.accountId;
  return target ? { accountId: String(target) } : {};
}

async function evalInBridge(code, target, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const res = await bridgeRequest('/eval', {
    method: 'POST',
    body: { code, ...targetPayload({ target }) },
    timeoutMs,
  });
  return res.result;
}

// Wraps arbitrary JS so undefined, DOM nodes, Errors, BigInts, circular refs, and Promises serialize cleanly.
function buildSafeEvalWrapper(code) {
  return `(async () => {
    const __safe = (val, depth = 0, seen = new WeakSet()) => {
      if (val === undefined) return '[undefined]';
      if (val === null || typeof val === 'boolean' || typeof val === 'number') {
        if (typeof val === 'number' && !Number.isFinite(val)) return String(val);
        return val;
      }
      if (typeof val === 'bigint') return val.toString() + 'n';
      if (typeof val === 'string') return val.length > 2000 ? val.slice(0, 2000) + '...[+' + (val.length - 2000) + ']' : val;
      if (typeof val === 'function') return '[Function ' + (val.name || 'anon') + ']';
      if (typeof val === 'symbol') return val.toString();
      if (typeof val !== 'object') return String(val);
      if (val instanceof Error) return { __type: 'Error', name: val.name, message: val.message, stack: (val.stack || '').slice(0, 1200) };
      if (typeof Element !== 'undefined' && val instanceof Element) {
        const tid = val.getAttribute('data-testid');
        const cls = typeof val.className === 'string' ? val.className.split(/\\s+/).slice(0, 3).join('.') : '';
        return '[Element ' + val.tagName + (val.id ? '#' + val.id : '') + (tid ? '[' + tid + ']' : '') + (cls ? '.' + cls : '') + ']';
      }
      if (typeof Node !== 'undefined' && val instanceof Node) return '[Node ' + val.nodeName + ']';
      if (seen.has(val)) return '[Circular]';
      if (depth >= 5) return Array.isArray(val) ? '[Array(' + val.length + ')]' : '[Object]';
      seen.add(val);
      if (Array.isArray(val)) return val.slice(0, 100).map((item) => __safe(item, depth + 1, seen));
      const out = {};
      const keys = Object.keys(val);
      for (const k of keys.slice(0, 60)) {
        try { out[k] = __safe(val[k], depth + 1, seen); } catch (e) { out[k] = '[Throws: ' + e.message + ']'; }
      }
      if (keys.length > 60) out.__moreKeys = keys.length - 60;
      return out;
    };
    const __raw = await (async () => {
      return (${code});
    })();
    return __safe(__raw);
  })()`;
}

// Fallback wrapper when user passes multi-statement code (statements instead of a single expression).
function buildSafeEvalStatementWrapper(code) {
  return `(async () => {
    const __safe = (val, depth = 0, seen = new WeakSet()) => {
      if (val === undefined) return '[undefined]';
      if (val === null || typeof val === 'boolean' || typeof val === 'number') {
        if (typeof val === 'number' && !Number.isFinite(val)) return String(val);
        return val;
      }
      if (typeof val === 'bigint') return val.toString() + 'n';
      if (typeof val === 'string') return val.length > 2000 ? val.slice(0, 2000) + '...[+' + (val.length - 2000) + ']' : val;
      if (typeof val === 'function') return '[Function ' + (val.name || 'anon') + ']';
      if (typeof val === 'symbol') return val.toString();
      if (typeof val !== 'object') return String(val);
      if (val instanceof Error) return { __type: 'Error', name: val.name, message: val.message, stack: (val.stack || '').slice(0, 1200) };
      if (typeof Element !== 'undefined' && val instanceof Element) {
        const tid = val.getAttribute('data-testid');
        return '[Element ' + val.tagName + (val.id ? '#' + val.id : '') + (tid ? '[' + tid + ']' : '') + ']';
      }
      if (seen.has(val)) return '[Circular]';
      if (depth >= 5) return Array.isArray(val) ? '[Array(' + val.length + ')]' : '[Object]';
      seen.add(val);
      if (Array.isArray(val)) return val.slice(0, 100).map((item) => __safe(item, depth + 1, seen));
      const out = {};
      const keys = Object.keys(val);
      for (const k of keys.slice(0, 60)) {
        try { out[k] = __safe(val[k], depth + 1, seen); } catch (e) { out[k] = '[Throws: ' + e.message + ']'; }
      }
      if (keys.length > 60) out.__moreKeys = keys.length - 60;
      return out;
    };
    const __raw = await (async () => {
      ${code}
    })();
    return __safe(__raw);
  })()`;
}

const TARGET_PROP = {
  type: 'string',
  description: 'Optional target: omit for active account, pass an accountId (no tab switch), or "main" for the Electron shell renderer.',
};

const TOOLS = [
  {
    name: 'bridge_status',
    description: 'Check WAllie Dev Bridge health, accounts, activeAccountId, activeModals/isAnyModalOpen, telemetry counts, and active view.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'bridge_console',
    description: 'Read filtered DevTools console logs with message truncation to save tokens.',
    inputSchema: {
      type: 'object',
      properties: {
        level: { type: 'string', enum: ['verbose', 'info', 'warning', 'error'] },
        search: { type: 'string', description: 'Case-insensitive substring filter on message or source.' },
        accountId: { type: 'string', description: 'Filter logs by accountId.' },
        sinceMs: { type: 'number', description: 'Only return entries with timestamp >= sinceMs.' },
        limit: { type: 'number', description: 'Max entries (default 30, max 200).' },
        maxMsgChars: { type: 'number', description: 'Truncate each log message to N chars (default 300).' },
        clear: { type: 'boolean', description: 'Clear buffer after reading.' },
      },
    },
  },
  {
    name: 'bridge_network',
    description: 'Read filtered HTTP/WebSocket network logs (omits verbose requestHeaders by default).',
    inputSchema: {
      type: 'object',
      properties: {
        resourceType: { type: 'string', description: 'e.g. xhr, fetch, websocket, script, image, media.' },
        search: { type: 'string', description: 'Substring filter on URL.' },
        failedOnly: { type: 'boolean', description: 'Only HTTP >= 400 or network errors.' },
        partition: { type: 'string', description: 'Optional Electron session partition filter.' },
        sinceMs: { type: 'number', description: 'Only return entries with timestamp >= sinceMs.' },
        limit: { type: 'number', description: 'Max entries (default 30, max 200).' },
        includeHeaders: { type: 'boolean', description: 'Include requestHeaders (default false).' },
        clear: { type: 'boolean', description: 'Clear buffer after reading.' },
      },
    },
  },
  {
    name: 'bridge_dom_outline',
    description: 'Token-efficient indented DOM skeleton (tag#id[testid][role][aria-label], optional rect/z-index/text). Prefer this over raw /dom HTML.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'Root CSS selector (default "body").' },
        maxDepth: { type: 'number', description: 'Max traversal depth (default 4, max 10).' },
        maxNodes: { type: 'number', description: 'Max nodes emitted (default 80, max 250).' },
        includeRect: { type: 'boolean', description: 'Include WxH@x,y and z-index (default true).' },
        includeText: { type: 'boolean', description: 'Include short leaf text snippet (default true).' },
        includeHidden: { type: 'boolean', description: 'Include display:none or 0x0 nodes (default false).' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_query',
    description: 'Query elements by CSS selector and return compact descriptors with optional computed style allowlist, bounding rect, attributes, or bounded HTML.',
    inputSchema: {
      type: 'object',
      required: ['selector'],
      properties: {
        selector: { type: 'string' },
        limit: { type: 'number', description: 'Max matches (default 20, max 100).' },
        styles: {
          type: 'array',
          items: { type: 'string' },
          description: 'Computed style properties to read (camelCase or kebab-case), e.g. ["display","position","zIndex","pointerEvents"].',
        },
        includeRect: { type: 'boolean', description: 'Include rounded bounding rect (default true).' },
        includeAttrs: { type: 'boolean', description: 'Include all DOM attributes (default false).' },
        includeHtml: { type: 'boolean', description: 'Include bounded outerHTML (default false).' },
        maxHtmlChars: { type: 'number', description: 'Max outerHTML chars per element (default 800).' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_inspect_point',
    description: 'Run elementsFromPoint(x, y) and inspect the top element ancestor stacking-context chain (position, zIndex, isolation, opacity, transform, filter, contain, pointerEvents).',
    inputSchema: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'Viewport X (defaults to selector center or viewport center).' },
        y: { type: 'number', description: 'Viewport Y (defaults to selector center or viewport center).' },
        selector: { type: 'string', description: 'Optional selector whose center coordinates to inspect.' },
        maxStack: { type: 'number', description: 'Max elementsFromPoint entries (default 12).' },
        maxAncestors: { type: 'number', description: 'Max ancestor levels for top element (default 12).' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_styles',
    description: 'Inspect matched CSS rules (including @media/@layer/@supports), resolve CSS custom properties, or run a z-index audit across live elements and accessible stylesheets.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'Target element selector for matched rules.' },
        zIndexAudit: { type: 'boolean', description: 'Audit z-index values on live elements and stylesheets.' },
        minZ: { type: 'number', description: 'Minimum z-index for audit (default 100).' },
        cssVars: { type: 'array', items: { type: 'string' }, description: 'Custom property names (e.g. ["--primary"]) to resolve.' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_react_fiber',
    description: 'Safely walk __reactFiber$ around an element (selector or x/y or viewport center), returning component names, primitive prop summaries, and nearest ErrorBoundary error info.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
        direction: { type: 'string', enum: ['up', 'down'], description: 'Walk .return ("up", default) or .child/.sibling ("down").' },
        maxDepth: { type: 'number', description: 'Max fiber steps (default 20, max 50).' },
        includeErrorBoundary: { type: 'boolean', description: 'Extract stateNode.state.error if present (default true).' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_probe_css',
    description: 'Inject, list, or remove temporary <style id="wallie-probe*"> tags without shell escaping. Always remove probes after testing.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['set', 'remove', 'list'] },
        id: { type: 'string', description: 'Style element id (default "wallie-probe"; pass "*" on remove to clear all wallie-probe* tags).' },
        css: { type: 'string', description: 'Inline CSS text when action="set".' },
        filePath: { type: 'string', description: 'Path to a local CSS file to inject when action="set" (avoids shell quoting).' },
        sliceFrom: { type: 'string', description: 'Optional substring marker in filePath to slice CSS from.' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_eval',
    description: 'Evaluate JavaScript in the target renderer with circular-safe serialization, timeout, and output capping.',
    inputSchema: {
      type: 'object',
      required: ['code'],
      properties: {
        code: { type: 'string', description: 'JS expression or statement block (async/await allowed).' },
        target: TARGET_PROP,
        timeoutMs: { type: 'number', description: 'Timeout in ms (default 10000).' },
        maxChars: { type: 'number', description: 'Output char cap (default 8000).' },
      },
    },
  },
  {
    name: 'bridge_cdp',
    description: 'Send a raw Chrome DevTools Protocol command (Input.dispatchMouseEvent, Input.dispatchKeyEvent, Emulation.setDeviceMetricsOverride, CSS.getMatchedStylesForNode, etc.).',
    inputSchema: {
      type: 'object',
      required: ['method'],
      properties: {
        method: { type: 'string' },
        params: { type: 'object' },
        target: TARGET_PROP,
        timeoutMs: { type: 'number', description: 'Timeout in ms (default 10000).' },
        maxChars: { type: 'number', description: 'Output char cap (default 8000).' },
      },
    },
  },
  {
    name: 'bridge_record',
    description: 'Record DOM mutations, flickering targets, and dragenter/dragleave/dragover/drop events via POST /record.',
    inputSchema: {
      type: 'object',
      properties: {
        durationMs: { type: 'number', description: '500..30000 ms (default 5000).' },
        filter: { type: 'string', description: 'Optional case-insensitive target descriptor substring.' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_screenshot',
    description: 'Capture a PNG screenshot to disk and return its path and dimensions (never dumps base64 into context).',
    inputSchema: {
      type: 'object',
      properties: {
        savePath: { type: 'string', description: 'Destination PNG path (recommended: artifact scratch dir).' },
        target: TARGET_PROP,
      },
    },
  },
  {
    name: 'bridge_switch_account',
    description: 'Switch the visible active WhatsApp account tab in WAllie.',
    inputSchema: {
      type: 'object',
      required: ['accountId'],
      properties: {
        accountId: { type: 'string' },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'bridge_status': {
      const res = await bridgeRequest('/status');
      return formatResult(res, 4000);
    }

    case 'bridge_console': {
      const limit = Math.min(Math.max(Number(args.limit) || 30, 1), 200);
      const maxMsgChars = Math.min(Math.max(Number(args.maxMsgChars) || 300, 40), 4000);
      const res = await bridgeRequest('/console', {
        method: 'POST',
        body: {
          level: args.level,
          search: args.search,
          accountId: args.accountId,
          limit: args.sinceMs ? 500 : limit,
          clear: Boolean(args.clear),
        },
      });
      let logs = res.logs || [];
      if (args.sinceMs) {
        logs = logs.filter((l) => l.timestamp >= args.sinceMs).slice(-limit);
      }
      const compact = logs.map((l) => ({
        ts: l.timestamp,
        acc: l.accountId,
        lvl: l.levelName,
        msg: l.message && l.message.length > maxMsgChars ? `${l.message.slice(0, maxMsgChars)}...[+${l.message.length - maxMsgChars}]` : l.message,
        src: l.source ? `${l.source.slice(-60)}:${l.line}` : undefined,
      }));
      return formatResult({ total: res.total, returned: compact.length, logs: compact });
    }

    case 'bridge_network': {
      const limit = Math.min(Math.max(Number(args.limit) || 30, 1), 200);
      const res = await bridgeRequest('/network', {
        method: 'POST',
        body: {
          resourceType: args.resourceType,
          search: args.search,
          failedOnly: Boolean(args.failedOnly),
          limit: args.partition || args.sinceMs ? 500 : limit,
          clear: Boolean(args.clear),
        },
      });
      let reqs = res.requests || [];
      if (args.partition) reqs = reqs.filter((r) => r.partition === args.partition);
      if (args.sinceMs) reqs = reqs.filter((r) => r.timestamp >= args.sinceMs);
      reqs = reqs.slice(-limit);
      const compact = reqs.map((r) => {
        const entry = {
          ts: r.timestamp,
          status: r.statusCode ?? r.error,
          method: r.method,
          type: r.resourceType,
          ms: r.durationMs,
          part: r.partition,
          url: r.url && r.url.length > 180 ? `${r.url.slice(0, 180)}...` : r.url,
        };
        if (args.includeHeaders && r.requestHeaders) entry.headers = r.requestHeaders;
        return entry;
      });
      return formatResult({ total: res.total, returned: compact.length, requests: compact });
    }

    case 'bridge_dom_outline': {
      const selector = args.selector || 'body';
      const maxDepth = Math.min(Math.max(Number(args.maxDepth) || 4, 1), 10);
      const maxNodes = Math.min(Math.max(Number(args.maxNodes) || 80, 1), 250);
      const includeRect = args.includeRect !== false;
      const includeText = args.includeText !== false;
      const includeHidden = Boolean(args.includeHidden);

      const script = `(() => {
        const root = document.querySelector(${JSON.stringify(selector)});
        if (!root) return 'ERROR: Element not found: ' + ${JSON.stringify(selector)};
        const SKIP = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'SVG', 'PATH', 'TITLE']);
        const lines = [];
        let visited = 0;
        let truncated = false;
        const walk = (el, depth) => {
          if (visited >= ${maxNodes}) { truncated = true; return; }
          if (!el || el.nodeType !== 1 || SKIP.has(el.tagName)) return;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          if (!${includeHidden} && (cs.display === 'none' || cs.visibility === 'hidden' || (r.width === 0 && r.height === 0 && el.children.length === 0))) {
            return;
          }
          visited++;
          const tid = el.getAttribute('data-testid');
          const role = el.getAttribute('role');
          const aria = el.getAttribute('aria-label');
          let label = el.tagName;
          if (el.id) label += '#' + el.id;
          if (tid) label += '[tid=' + tid + ']';
          if (role) label += '[role=' + role + ']';
          if (aria) label += '[aria=' + aria.slice(0, 32) + ']';
          const parts = [];
          if (${includeRect}) {
            parts.push('(' + Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top) + (cs.zIndex !== 'auto' ? ' z=' + cs.zIndex : '') + (cs.pointerEvents === 'none' ? ' pe=none' : '') + ')');
          }
          if (el.children.length > 0 && depth >= ${maxDepth}) {
            parts.push('[children=' + el.children.length + ']');
          }
          if (${includeText} && el.children.length === 0) {
            const txt = (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 48);
            if (txt) parts.push('"' + txt + '"');
          }
          lines.push('  '.repeat(depth) + label + (parts.length ? ' ' + parts.join(' ') : ''));
          if (depth < ${maxDepth}) {
            for (const child of el.children) {
              if (visited >= ${maxNodes}) { truncated = true; break; }
              walk(child, depth + 1);
            }
          }
        };
        walk(root, 0);
        if (truncated) lines.push('... [truncated at maxNodes=' + ${maxNodes} + ']');
        return lines.join('\\n');
      })()`;
      const out = await evalInBridge(script, args.target);
      return formatResult(out);
    }

    case 'bridge_query': {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 100);
      const styles = Array.isArray(args.styles) ? args.styles.slice(0, 25) : [];
      const includeRect = args.includeRect !== false;
      const includeAttrs = Boolean(args.includeAttrs);
      const includeHtml = Boolean(args.includeHtml);
      const maxHtmlChars = Math.min(Math.max(Number(args.maxHtmlChars) || 800, 100), 4000);

      const script = `(() => {
        const nodes = Array.from(document.querySelectorAll(${JSON.stringify(args.selector)}));
        const styleProps = ${JSON.stringify(styles)};
        return {
          total: nodes.length,
          matched: nodes.slice(0, ${limit}).map((el) => {
            const cs = styleProps.length ? getComputedStyle(el) : null;
            const item = {
              tag: el.tagName,
              id: el.id || undefined,
              tid: el.getAttribute('data-testid') || undefined,
              role: el.getAttribute('role') || undefined,
              aria: el.getAttribute('aria-label') || undefined,
              cls: typeof el.className === 'string' && el.className ? el.className.slice(0, 120) : undefined,
              text: el.innerText ? el.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200) : undefined,
            };
            if (${includeRect}) {
              const r = el.getBoundingClientRect();
              item.rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
            }
            if (cs) {
              const s = {};
              for (const p of styleProps) {
                s[p] = p.includes('-') ? cs.getPropertyValue(p) : cs[p];
              }
              item.styles = s;
            }
            if (${includeAttrs}) {
              item.attrs = Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value.slice(0, 200)]));
            }
            if (${includeHtml}) {
              item.html = el.outerHTML.slice(0, ${maxHtmlChars});
            }
            return item;
          }),
        };
      })()`;
      const out = await evalInBridge(script, args.target);
      return formatResult(out);
    }

    case 'bridge_inspect_point': {
      const maxStack = Math.min(Math.max(Number(args.maxStack) || 12, 1), 30);
      const maxAncestors = Math.min(Math.max(Number(args.maxAncestors) || 12, 1), 30);
      const script = `(() => {
        let x = ${args.x !== undefined ? Number(args.x) : 'null'};
        let y = ${args.y !== undefined ? Number(args.y) : 'null'};
        if ((x === null || y === null) && ${JSON.stringify(args.selector || null)}) {
          const selEl = document.querySelector(${JSON.stringify(args.selector || '')});
          if (!selEl) return { error: 'Selector not found' };
          const sr = selEl.getBoundingClientRect();
          x = Math.round(sr.left + sr.width / 2);
          y = Math.round(sr.top + sr.height / 2);
        }
        if (x === null || y === null) {
          x = Math.round(window.innerWidth / 2);
          y = Math.round(window.innerHeight / 2);
        }
        const desc = (el) => {
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          const reasons = [];
          if (cs.position !== 'static' && cs.zIndex !== 'auto') reasons.push('pos+z');
          if (cs.isolation === 'isolate') reasons.push('isolate');
          if (Number(cs.opacity) < 1) reasons.push('opacity=' + cs.opacity);
          if (cs.transform && cs.transform !== 'none') reasons.push('transform');
          if (cs.filter && cs.filter !== 'none') reasons.push('filter');
          if (cs.contain && cs.contain !== 'none') reasons.push('contain=' + cs.contain);
          if (cs.backdropFilter && cs.backdropFilter !== 'none') reasons.push('backdropFilter');
          return {
            tag: el.tagName,
            id: el.id || undefined,
            tid: el.getAttribute('data-testid') || undefined,
            role: el.getAttribute('role') || undefined,
            cls: typeof el.className === 'string' && el.className ? el.className.slice(0, 90) : undefined,
            pos: cs.position,
            z: cs.zIndex,
            pe: cs.pointerEvents,
            ov: cs.overflow !== 'visible' ? cs.overflow : undefined,
            rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
            stacking: reasons.length ? reasons : undefined,
          };
        };
        const stack = document.elementsFromPoint(x, y).slice(0, ${maxStack}).map(desc);
        const ancestors = [];
        let cur = document.elementFromPoint(x, y);
        while (cur && cur !== document.documentElement && ancestors.length < ${maxAncestors}) {
          ancestors.push(desc(cur));
          cur = cur.parentElement;
        }
        return { point: { x, y }, viewport: { w: window.innerWidth, h: window.innerHeight }, stack, topElementAncestors: ancestors };
      })()`;
      const out = await evalInBridge(script, args.target);
      return formatResult(out);
    }

    case 'bridge_styles': {
      const selector = args.selector || null;
      const zIndexAudit = Boolean(args.zIndexAudit);
      const minZ = args.minZ !== undefined ? Number(args.minZ) : 100;
      const cssVars = Array.isArray(args.cssVars) ? args.cssVars.slice(0, 40) : [];

      const script = `(() => {
        const rootCs = getComputedStyle(document.documentElement);
        const el = ${JSON.stringify(selector)} ? document.querySelector(${JSON.stringify(selector || '')}) : null;
        if (${JSON.stringify(selector)} && !el) return { error: 'Selector not found: ' + ${JSON.stringify(selector)} };
        const elCs = el ? getComputedStyle(el) : rootCs;
        const resolvedVars = {};
        for (const v of ${JSON.stringify(cssVars)}) resolvedVars[v] = elCs.getPropertyValue(v).trim();
        let inaccessibleSheets = 0;
        const matchedRules = [];
        const cssZRules = [];
        const visitRules = (rules, sheetName, mediaPrefix) => {
          for (const r of rules) {
            if (r.type === 1 && r.selectorText) {
              if (el) {
                try {
                  if (el.matches(r.selectorText)) {
                    const text = r.style.cssText.slice(0, 400);
                    const varMatches = text.match(/var\\((--[^,)]+)/g) || [];
                    for (const m of varMatches) {
                      const vn = m.slice(4);
                      if (!(vn in resolvedVars)) resolvedVars[vn] = elCs.getPropertyValue(vn).trim();
                    }
                    matchedRules.push({
                      sheet: sheetName,
                      media: mediaPrefix || undefined,
                      sel: r.selectorText.slice(0, 160),
                      css: text,
                    });
                  }
                } catch {}
              }
              if (${zIndexAudit} && r.style.zIndex && r.style.zIndex !== 'auto') {
                const n = Number(r.style.zIndex);
                if (Number.isNaN(n) || n >= ${minZ}) {
                  cssZRules.push({ sheet: sheetName, sel: r.selectorText.slice(0, 120), z: r.style.zIndex, prio: r.style.getPropertyPriority('z-index') || undefined });
                }
              }
            } else if (r.cssRules) {
              const label = r.conditionText ? (mediaPrefix ? mediaPrefix + ' / ' : '') + r.conditionText : mediaPrefix;
              visitRules(r.cssRules, sheetName, label);
            }
          }
        };
        for (const ss of document.styleSheets) {
          let rules;
          try { rules = ss.cssRules; } catch { inaccessibleSheets++; continue; }
          const sheetName = ss.href ? ss.href.slice(-45) : (ss.ownerNode?.id || 'inline-style');
          visitRules(rules, sheetName, '');
        }
        const liveZ = [];
        if (${zIndexAudit}) {
          for (const node of document.querySelectorAll('*')) {
            const z = getComputedStyle(node).zIndex;
            if (z !== 'auto') {
              const n = Number(z);
              if (!Number.isNaN(n) && n >= ${minZ}) {
                liveZ.push({
                  z: n,
                  tag: node.tagName,
                  id: node.id || undefined,
                  tid: node.getAttribute('data-testid') || undefined,
                  role: node.getAttribute('role') || undefined,
                  cls: typeof node.className === 'string' && node.className ? node.className.slice(0, 50) : undefined,
                });
              }
            }
          }
          liveZ.sort((a, b) => a.z - b.z);
        }
        return {
          inaccessibleSheets,
          resolvedVars: Object.keys(resolvedVars).length ? resolvedVars : undefined,
          matchedRules: matchedRules.length ? matchedRules.slice(0, 60) : undefined,
          liveZ: liveZ.length ? liveZ.slice(0, 80) : undefined,
          cssZRules: cssZRules.length ? cssZRules.slice(0, 60) : undefined,
        };
      })()`;
      const out = await evalInBridge(script, args.target);
      return formatResult(out);
    }

    case 'bridge_react_fiber': {
      const direction = args.direction === 'down' ? 'down' : 'up';
      const maxDepth = Math.min(Math.max(Number(args.maxDepth) || 20, 1), 50);
      const includeEB = args.includeErrorBoundary !== false;
      const script = `(() => {
        let el = null;
        if (${JSON.stringify(args.selector || null)}) {
          el = document.querySelector(${JSON.stringify(args.selector || '')});
        } else {
          const x = ${args.x !== undefined ? Number(args.x) : 'Math.round(window.innerWidth / 2)'};
          const y = ${args.y !== undefined ? Number(args.y) : 'Math.round(window.innerHeight / 2)'};
          el = document.elementFromPoint(x, y);
        }
        if (!el) return { error: 'Element not found' };
        const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
        if (!fk) return { error: 'No React fiber found on element', tag: el.tagName, tid: el.getAttribute('data-testid') };
        const summarizeProps = (props) => {
          if (!props || typeof props !== 'object') return undefined;
          const out = {};
          for (const k of Object.keys(props).slice(0, 25)) {
            if (k === 'children') continue;
            const v = props[k];
            if (v === null || typeof v === 'boolean' || typeof v === 'number') out[k] = v;
            else if (typeof v === 'string') out[k] = v.slice(0, 100);
            else if (typeof v === 'function') out[k] = '[fn]';
            else out[k] = Array.isArray(v) ? '[Array(' + v.length + ')]' : '[Obj]';
          }
          return Object.keys(out).length ? out : undefined;
        };
        const fiberName = (f) => {
          if (!f) return null;
          if (typeof f.type === 'string') return f.type;
          if (typeof f.type === 'function') return f.type.displayName || f.type.name || 'fn';
          if (f.type && typeof f.type === 'object') return f.type.displayName || f.type.render?.displayName || f.type.render?.name || 'obj';
          return 'unknown';
        };
        const chain = [];
        const errors = [];
        const record = (f, depth) => {
          const name = fiberName(f);
          chain.push({ depth, name, props: summarizeProps(f.memoizedProps) });
          if (${includeEB} && f.stateNode?.state?.error) {
            const e = f.stateNode.state.error;
            errors.push({
              component: name,
              name: e?.name,
              message: String(e?.message || e).slice(0, 500),
              componentStack: e?.componentStack ? String(e.componentStack).slice(0, 1000) : undefined,
            });
          }
        };
        if (${JSON.stringify(direction)} === 'up') {
          let f = el[fk];
          for (let i = 0; i < ${maxDepth} && f; i++, f = f.return) record(f, i);
        } else {
          const q = [{ f: el[fk], d: 0 }];
          while (q.length && chain.length < ${maxDepth}) {
            const { f, d } = q.shift();
            if (!f) continue;
            record(f, d);
            if (f.child) q.push({ f: f.child, d: d + 1 });
            if (d > 0 && f.sibling) q.push({ f: f.sibling, d });
          }
        }
        return { element: el.tagName + (el.id ? '#' + el.id : ''), direction: ${JSON.stringify(direction)}, chain, errors: errors.length ? errors : undefined };
      })()`;
      const out = await evalInBridge(script, args.target);
      return formatResult(out);
    }

    case 'bridge_probe_css': {
      const action = args.action;
      const id = String(args.id || 'wallie-probe');
      if (action === 'list') {
        const out = await evalInBridge(
          `Array.from(document.querySelectorAll('style[id^="wallie-probe"]')).map(s => ({ id: s.id, bytes: s.textContent.length }))`,
          args.target
        );
        return formatResult({ probes: out });
      }
      if (action === 'remove') {
        const out = await evalInBridge(
          id === '*'
            ? `(() => { const els = Array.from(document.querySelectorAll('style[id^="wallie-probe"]')); els.forEach(e => e.remove()); return { removed: els.map(e => e.id) }; })()`
            : `(() => { const el = document.getElementById(${JSON.stringify(id)}); if (el) el.remove(); return { removed: !!el, id: ${JSON.stringify(id)} }; })()`,
          args.target
        );
        return formatResult(out);
      }
      if (action === 'set') {
        let css = args.css;
        if (args.filePath) {
          const resolved = path.resolve(args.filePath);
          css = fs.readFileSync(resolved, 'utf8');
          if (args.sliceFrom) {
            const idx = css.indexOf(args.sliceFrom);
            if (idx === -1) throw new Error(`sliceFrom marker not found in ${resolved}: ${args.sliceFrom}`);
            css = css.slice(idx);
          }
        }
        if (!css || typeof css !== 'string') {
          throw new Error('Provide either "css" or "filePath" when action="set".');
        }
        const out = await evalInBridge(
          `(() => {
            let s = document.getElementById(${JSON.stringify(id)});
            if (!s) { s = document.createElement('style'); s.id = ${JSON.stringify(id)}; document.head.appendChild(s); }
            s.textContent = ${JSON.stringify(css)};
            return { id: s.id, bytes: s.textContent.length, installed: true };
          })()`,
          args.target
        );
        return formatResult(out);
      }
      throw new Error(`Unknown action: ${action}`);
    }

    case 'bridge_eval': {
      const timeoutMs = Math.min(Math.max(Number(args.timeoutMs) || DEFAULT_TIMEOUT_MS, 500), 60000);
      const maxChars = Math.min(Math.max(Number(args.maxChars) || MAX_OUTPUT_DEFAULT, 200), 50000);
      const rawCode = String(args.code || '').trim();
      let isExpression = false;
      try {
        // Parse-check only (never executes in Node) to distinguish expressions from statement blocks.
        new Function(`return (async () => { return (\n${rawCode}\n); });`);
        isExpression = true;
      } catch {
        isExpression = false;
      }
      const wrapped = isExpression ? buildSafeEvalWrapper(rawCode) : buildSafeEvalStatementWrapper(rawCode);
      const res = await evalInBridge(wrapped, args.target, timeoutMs);
      return formatResult(res, maxChars);
    }

    case 'bridge_cdp': {
      const timeoutMs = Math.min(Math.max(Number(args.timeoutMs) || DEFAULT_TIMEOUT_MS, 500), 60000);
      const maxChars = Math.min(Math.max(Number(args.maxChars) || MAX_OUTPUT_DEFAULT, 200), 50000);
      const res = await bridgeRequest('/cdp', {
        method: 'POST',
        body: { method: args.method, params: args.params || {}, ...targetPayload(args) },
        timeoutMs,
      });
      return formatResult(res, maxChars);
    }

    case 'bridge_record': {
      const durationMs = Math.min(Math.max(Number(args.durationMs) || 5000, 500), 30000);
      const res = await bridgeRequest('/record', {
        method: 'POST',
        body: { durationMs, filter: args.filter || '', ...targetPayload(args) },
        timeoutMs: durationMs + 5000,
      });
      return formatResult(res);
    }

    case 'bridge_screenshot': {
      const res = await bridgeRequest('/screenshot', {
        method: 'POST',
        body: { savePath: args.savePath, returnBase64: false, ...targetPayload(args) },
      });
      return formatResult(res);
    }

    case 'bridge_switch_account': {
      const res = await bridgeRequest('/accounts/switch', {
        method: 'POST',
        body: { accountId: args.accountId },
      });
      return formatResult(res);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;

  // Notifications have no id and require no response
  if (id === undefined || id === null) return;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'wallie-dev-bridge',
            version: '1.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      try {
        const result = await handleToolCall(params?.name, params?.arguments || {});
        send({ jsonrpc: '2.0', id, result });
      } catch (err) {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: `Error: ${err?.message || String(err)}` }],
            isError: true,
          },
        });
      }
      return;
    }

    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  } catch (err) {
    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err?.message || 'Internal error' },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    void handleMessage(msg);
  } catch {
    // Ignore malformed lines cleanly
  }
});
