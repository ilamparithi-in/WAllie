#!/usr/bin/env node
/**
 * WAllie Dev Bridge CLI Helper
 *
 * SECURITY & ACCEPTABLE-USE WARNING:
 * - FOR DEVELOPMENT PURPOSES ONLY.
 * - NOT intended for userbotting, unauthorized automation, scraping, or any
 *   Terms of Service (ToS)-violating or unlawful activities.
 * - Connects strictly to the local loopback Dev Bridge (127.0.0.1:3888), which
 *   is compiled in only when ENABLE_DEV_BRIDGE=true.
 * - Never distribute bridge-enabled builds or use them as a daily driver.
 */
import fs from 'node:fs';

const LOCK_FILE = process.env.WALLIE_BRIDGE_LOCKFILE || '/tmp/wallie-dev-bridge.json';
const DEFAULT_TIMEOUT_MS = 10000;

function getBridgeCredentials() {
  if (!fs.existsSync(LOCK_FILE)) {
    console.error(`\x1b[31m[wa-bridge] Error: Dev Bridge lockfile not found at ${LOCK_FILE}\x1b[0m`);
    console.error(`\x1b[33mEnsure WAllie is currently running with the bridge enabled:\x1b[0m npm run dev:bridge`);
    console.error(`\x1b[33mNote:\x1b[0m Terminal sandboxes may hide ${LOCK_FILE} and block 127.0.0.1.`);
    process.exit(1);
  }

  try {
    return JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'));
  } catch (err) {
    console.error(`\x1b[31m[wa-bridge] Failed to parse lockfile at ${LOCK_FILE}:\x1b[0m`, err);
    process.exit(1);
  }
}

async function request(endpoint, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const { port, token } = getBridgeCredentials();
  const url = `http://127.0.0.1:${port}${endpoint}`;

  try {
    const res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'Content-Type': 'application/json',
        'x-bridge-token': token,
        ...(options.headers || {}),
      },
    });

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }

    if (!res.ok) {
      console.error(`\x1b[31mHTTP ${res.status} ${res.statusText}:\x1b[0m`, JSON.stringify(json, null, 2));
      process.exit(res.status);
    }

    return json;
  } catch (err) {
    console.error(`\x1b[31m[wa-bridge] Network error connecting to ${url}:\x1b[0m`, err.message);
    process.exit(1);
  }
}

// Extract valued flags and positional arguments in any order.
function parseArgs(rawArgs, valuedFlags = [], booleanFlags = []) {
  const flags = {};
  const positional = [];
  const valuedSet = new Set(valuedFlags);
  const boolSet = new Set(booleanFlags);

  for (let i = 0; i < rawArgs.length; i++) {
    const token = rawArgs[i];
    if (valuedSet.has(token)) {
      if (i + 1 >= rawArgs.length) {
        console.error(`Error: Missing value for ${token}`);
        process.exit(1);
      }
      flags[token] = rawArgs[++i];
    } else if (boolSet.has(token)) {
      flags[token] = true;
    } else {
      positional.push(token);
    }
  }

  const accountId = flags['--target'] ?? flags['--account'];
  const timeoutMs = flags['--timeout'] ? Math.max(500, Number(flags['--timeout'])) : DEFAULT_TIMEOUT_MS;
  return { flags, positional, accountId, timeoutMs };
}

const args = process.argv.slice(2);
const command = args[0] || 'help';
const rest = args.slice(1);

async function main() {
  switch (command) {
    case 'status':
    case 'health': {
      const { timeoutMs } = parseArgs(rest, ['--timeout']);
      const res = await request('/status', {}, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'console': {
      const { flags, accountId, timeoutMs } = parseArgs(
        rest,
        ['--level', '--search', '--limit', '--target', '--account', '--timeout'],
        ['--clear']
      );
      const level = flags['--level'];
      const search = flags['--search'];
      const limit = flags['--limit'] ? Number(flags['--limit']) : 100;
      const clear = Boolean(flags['--clear']);

      const res = await request('/console', {
        method: 'POST',
        body: JSON.stringify({ level, search, limit, clear, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'network': {
      const { flags, timeoutMs } = parseArgs(
        rest,
        ['--type', '--search', '--limit', '--timeout'],
        ['--failed', '--clear']
      );
      const resourceType = flags['--type'];
      const search = flags['--search'];
      const limit = flags['--limit'] ? Number(flags['--limit']) : 100;
      const failedOnly = Boolean(flags['--failed']);
      const clear = Boolean(flags['--clear']);

      const res = await request('/network', {
        method: 'POST',
        body: JSON.stringify({ resourceType, search, limit, failedOnly, clear }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'cdp': {
      const { positional, accountId, timeoutMs } = parseArgs(rest, ['--target', '--account', '--timeout']);
      const method = positional[0];
      if (!method) {
        console.error('Usage: node scripts/wa-bridge.mjs cdp <Method.name> [\'{"param": "val"}\'] [--target <id|main>] [--timeout ms]');
        process.exit(1);
      }
      let params = {};
      if (positional[1]) {
        try {
          params = JSON.parse(positional[1]);
        } catch {
          console.error('Error: CDP params must be valid JSON');
          process.exit(1);
        }
      }

      const res = await request('/cdp', {
        method: 'POST',
        body: JSON.stringify({ method, params, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'query': {
      const { flags, positional, accountId, timeoutMs } = parseArgs(
        rest,
        ['--limit', '--target', '--account', '--timeout'],
        ['--html']
      );
      const selector = positional[0];
      if (!selector) {
        console.error('Usage: node scripts/wa-bridge.mjs query <css-selector> [--limit N] [--html] [--target <id|main>] [--timeout ms]');
        process.exit(1);
      }
      const limit = flags['--limit'] ? Number(flags['--limit']) : 50;
      const includeHtml = Boolean(flags['--html']);

      const res = await request('/query', {
        method: 'POST',
        body: JSON.stringify({ selector, limit, includeHtml, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'eval': {
      const { positional, accountId, timeoutMs } = parseArgs(rest, ['--target', '--account', '--timeout']);
      const code = positional.join(' ');
      if (!code) {
        console.error('Usage: node scripts/wa-bridge.mjs eval <code> [--target <id|main>] [--timeout ms]');
        process.exit(1);
      }
      const res = await request('/eval', {
        method: 'POST',
        body: JSON.stringify({ code, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'dom': {
      const { flags, positional, accountId, timeoutMs } = parseArgs(
        rest,
        ['--chars', '--target', '--account', '--timeout']
      );
      const selector = positional[0] || 'html';
      const maxChars = flags['--chars'] ? Number(flags['--chars']) : 500000;

      const res = await request('/dom', {
        method: 'POST',
        body: JSON.stringify({ selector, maxChars, stripBlobs: true, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'screenshot': {
      const { positional, accountId, timeoutMs } = parseArgs(rest, ['--target', '--account', '--timeout']);
      const savePath = positional[0];
      const res = await request('/screenshot', {
        method: 'POST',
        body: JSON.stringify({ savePath, accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'record': {
      const { flags, accountId, timeoutMs } = parseArgs(
        rest,
        ['--duration', '--filter', '--target', '--account', '--timeout']
      );
      const durationMs = Math.min(Math.max(Number(flags['--duration']) || 5000, 500), 30000);
      const filter = flags['--filter'] || '';

      console.error(`\x1b[36m[wa-bridge] Recording DOM mutations and drag events for ${durationMs}ms...\x1b[0m`);
      const res = await request('/record', {
        method: 'POST',
        body: JSON.stringify({ durationMs, filter, accountId }),
      }, Math.max(timeoutMs, durationMs + 5000));
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    case 'switch': {
      const { positional, timeoutMs } = parseArgs(rest, ['--timeout']);
      const accountId = positional[0];
      if (!accountId) {
        console.error('Usage: node scripts/wa-bridge.mjs switch <accountId>');
        process.exit(1);
      }
      const res = await request('/accounts/switch', {
        method: 'POST',
        body: JSON.stringify({ accountId }),
      }, timeoutMs);
      console.log(JSON.stringify(res, null, 2));
      break;
    }

    default:
      console.log(`
\x1b[1;33mWAllie Dev Bridge CLI Helper (Development Purposes Only)\x1b[0m

Usage:
  node scripts/wa-bridge.mjs status [--timeout ms]
  node scripts/wa-bridge.mjs console [--level error|warning|info|verbose] [--search text] [--limit N] [--clear] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs network [--type xhr|fetch|websocket] [--failed] [--search text] [--limit N] [--clear] [--timeout ms]
  node scripts/wa-bridge.mjs cdp <Method.name> ['{"param": "val"}'] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs query '<selector>' [--limit N] [--html] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs eval '<code>' [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs dom ['<selector>'] [--chars N] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs screenshot [savePath] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs record [--duration ms] [--filter keyword] [--target <id|main>] [--timeout ms]
  node scripts/wa-bridge.mjs switch <accountId> [--timeout ms]
`);
      break;
  }
}

main();
