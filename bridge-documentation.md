# WAllie Dev Bridge: Agent & Debugger Reference

> [!CAUTION]
> ### 🚨 CRITICAL SECURITY & ACCEPTABLE-USE WARNING
> **The WAllie Dev Bridge, CLI helper (`scripts/wa-bridge.mjs`), and MCP server (`scripts/wa-bridge-mcp.mjs`) are strictly FOR DEVELOPMENT PURPOSES ONLY.**
>
> - **⛔ NOT FOR USERBOTTING OR ABUSE:** Do **not** use the Dev Bridge or MCP server for userbotting, unauthorized automation, scraping, spam, or any Terms of Service (ToS)-violating or unlawful activities.
> - **⚠️ NEVER DISTRIBUTE OR RELEASE** any binary, `.deb`, `.pacman`, `.snap`, or AppImage package built with `ENABLE_DEV_BRIDGE=true`.
> - **⚠️ NEVER USE THIS BUILD AS A DAILY DRIVER** for personal or confidential communication.
> - **⚠️ FULL DOM & CODE EXECUTION EXPOSURE:** Any local process with access to loopback (`127.0.0.1`) and the ephemeral token file (`/tmp/wallie-dev-bridge.json`) can inspect messages, active chats, contacts, network traffic, cookies, and execute arbitrary JavaScript via `/eval` and `/cdp`.
> - **⚠️ STRICTLY FOR LOCAL DEBUGGING** on a trusted, single-user workstation between the developer and a local debugging tool/agent.

The **WAllie Dev Bridge** is a private, internal HTTP loopback service embedded in the Electron main process of [WAllie](https://github.com/ilamparithi-in/WAllie) when compiled with `ENABLE_DEV_BRIDGE=true`. Standard builds substitute [src/main/devBridgeStub.ts](src/main/devBridgeStub.ts), removing all bridge code.

---

## 1. Quick Start

### Launch WAllie with the Bridge Enabled
```bash
npm run dev:bridge
```

### Verify Connection
```bash
timeout 10 node scripts/wa-bridge.mjs status
```
> **Sandbox note:** Terminal sandboxes often block `127.0.0.1:3888` and hide `/tmp/wallie-dev-bridge.json`. If `status` reports `fetch failed` or lockfile not found, rerun outside the sandbox before assuming WAllie isn't running.

---

## 2. Authentication, Environment & Security Architecture

1. **Loopback Only:** Listens strictly on `127.0.0.1` (default port `3888`; rejects non-loopback addresses with `403 Forbidden`).
2. **Ephemeral Token Lockfile:** Generated via `crypto.randomUUID()` on launch with `0600` permissions:
   - Default path: `/tmp/wallie-dev-bridge.json`
   - Environment overrides:
     - `WALLIE_BRIDGE_PORT` — override listening port (default `3888`)
     - `WALLIE_BRIDGE_LOCKFILE` — override lockfile path (default `/tmp/wallie-dev-bridge.json`)
   - Schema:
     ```json
     {
       "pid": 128979,
       "port": 3888,
       "token": "7f3ebac1-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
       "startedAt": "2026-10-18T02:09:47.000Z"
     }
     ```
3. **Auth Header:** All requests must send `x-bridge-token: <TOKEN>` or `Authorization: Bearer <TOKEN>`.
4. **Target Selection (`accountId` / `--target`):**
   - Omit for the currently active WhatsApp account view.
   - Pass `<accountId>` (from `/status`) to inspect a background account **without switching tabs**.
   - Pass `"main"` (or `"renderer"`) to target the Electron shell/titlebar renderer.
5. **Automatic Cleanup:** On `before-quit`, `SIGINT`, `SIGTERM`, or `exit`, the server closes and removes the lockfile.

---

## 3. Token-Efficient MCP Server (`scripts/wa-bridge-mcp.mjs`)

For AI-assisted debugging, WAllie ships a **zero-dependency Node.js stdio MCP server** at `scripts/wa-bridge-mcp.mjs` that avoids raw HTML dumps and ad-hoc `eval` boilerplate.

### Setup (`~/.gemini/config/mcp_config.json`)
```json
{
  "mcpServers": {
    "wallie-dev-bridge": {
      "command": "node",
      "args": ["/path/to/walinux/scripts/wa-bridge-mcp.mjs"]
    }
  }
}
```
The MCP server reads `/tmp/wallie-dev-bridge.json` on each call, so restarting WAllie does not require restarting the MCP server.

### Available MCP Tools
| Tool | Purpose |
| :--- | :--- |
| `bridge_status` | Bridge health, accounts, `activeModals`, `isAnyModalOpen`, active view |
| `bridge_console` | Filtered console logs with `sinceMs` and message truncation |
| `bridge_network` | Filtered network logs (omits `requestHeaders` by default) |
| `bridge_dom_outline` | Compact indented DOM skeleton (replaces huge `/dom` dumps) |
| `bridge_query` | Selector query with computed style allowlist, rects, optional attrs/HTML |
| `bridge_inspect_point` | `elementsFromPoint(x, y)` + top-element ancestor stacking-context chain |
| `bridge_styles` | Matched CSS rules (`@media`/`@layer`/`@supports`), CSS var resolution, z-index audit |
| `bridge_react_fiber` | Safe circular-proof `__reactFiber$` walk + ErrorBoundary error extraction |
| `bridge_probe_css` | Inject/list/remove `<style id="wallie-probe*">` directly from a CSS file or string |
| `bridge_eval` | Circular-safe JS evaluation with timeout and output capping |
| `bridge_cdp` | Raw CDP command with `target`, timeout, and output capping |
| `bridge_record` | Live DOM mutation, flicker, and drag-event recording via `POST /record` |
| `bridge_screenshot` | Saves PNG screenshot to disk (returns path + size, never base64) |
| `bridge_switch_account` | Switches active account tab |

See also the workspace agent skill at [.agents/skills/wallie-dev-bridge/SKILL.md](.agents/skills/wallie-dev-bridge/SKILL.md) for full runbooks, verified WhatsApp Web DOM maps, and CDP recipes.

---

## 4. CLI Helper (`scripts/wa-bridge.mjs`)

All commands enforce a default `10000ms` timeout (overridable via `--timeout <ms>`), and target-aware commands accept `--target <id|main>` (alias `--account <id>`) in any argument position.

```bash
# Status & active view
node scripts/wa-bridge.mjs status

# Console logs (filter by level, search, target, limit, or clear)
node scripts/wa-bridge.mjs console --level error --limit 20
node scripts/wa-bridge.mjs console --search "WebSocket" --target acc_1785179322816

# Network requests
node scripts/wa-bridge.mjs network --failed --limit 30
node scripts/wa-bridge.mjs network --type websocket

# Query DOM elements (supports flags before or after selector)
node scripts/wa-bridge.mjs query '[data-testid="chat-list"] [role="listitem"]' --limit 10
node scripts/wa-bridge.mjs query --target main 'button' --limit 10 --html

# Evaluate JavaScript
node scripts/wa-bridge.mjs eval 'document.title'
node scripts/wa-bridge.mjs eval 'location.href' --target main

# Dump sanitized DOM subtree (prefer query/dom_outline over full html)
node scripts/wa-bridge.mjs dom '#main' --chars 50000

# Record DOM mutations, flicker targets, and drag events
node scripts/wa-bridge.mjs record --duration 5000 --filter drop

# Execute CDP commands
node scripts/wa-bridge.mjs cdp Page.getLayoutMetrics
node scripts/wa-bridge.mjs cdp Emulation.setDeviceMetricsOverride '{"width":500,"height":850,"deviceScaleFactor":1,"mobile":false}'
node scripts/wa-bridge.mjs cdp Emulation.clearDeviceMetricsOverride '{}'

# Screenshot (writes PNG to disk)
node scripts/wa-bridge.mjs screenshot /tmp/wa-current.png
node scripts/wa-bridge.mjs screenshot /tmp/wa-main.png --target main

# Switch active account tab
node scripts/wa-bridge.mjs switch acc_1785179322816
```

---

## 5. Direct REST API Specification

**Base URL:** `http://127.0.0.1:3888`  
**Headers:** `Content-Type: application/json`, `x-bridge-token: <TOKEN>`

### `GET /status` (or `GET /health`)
Returns bridge telemetry, accounts, active view state, and modal tracking:
```json
{
  "bridge": { "status": "online", "port": 3888, "pid": 128979, "uptime": 123.4 },
  "telemetry": { "consoleLogsCount": 12, "networkLogsCount": 250 },
  "activeAccountId": "acc_1794652325024",
  "activeModals": [],
  "isAnyModalOpen": false,
  "accounts": [
    { "id": "acc_1794652325024", "name": "Personal", "partition": "persist:account_acc_1794652325024", "isLoaded": true }
  ],
  "activeView": { "accountId": "acc_1794652325024", "url": "https://web.whatsapp.com/", "title": "WhatsApp", "isLoading": false }
}
```

### `GET /console` or `POST /console`
Options: `level` (`"verbose" | "info" | "warning" | "error"`), `search`, `accountId`, `limit` (default `100`, max `500`), `clear` (`boolean`).

### `GET /network` or `POST /network`
Options: `resourceType`, `search`, `failedOnly` (`boolean`), `limit` (default `100`, max `500`), `clear` (`boolean`).

### `POST /query`
Options: `selector` (required), `limit` (default `50`, max `500`), `includeHtml` (`boolean`), `attributes` (`boolean`, default `true`), `accountId`.

### `POST /eval`
Options: `code` (required), `accountId`. Executes via `webContents.executeJavaScript()`.

### `POST /dom`
Options: `selector` (default `"html"`), `stripBlobs` (`boolean`, default `true`), `maxChars` (default `500000`), `accountId`.

### `POST /record`
Records DOM mutations, detects flickering targets (`count >= 2`), and captures capture-phase `dragenter`, `dragleave`, `dragover`, and `drop` events.

Options: `durationMs` (`500`–`30000`, default `5000`), `filter` (case-insensitive substring), `accountId`.

Response includes `{ success, result: { durationMs, totalMutations, totalEvents, flickering, eventsSummary, recentMutations, recentEvents } }`.

### `POST /screenshot`
Options: `savePath`, `returnBase64` (`boolean`, default `false`), `accountId`.

### `POST /cdp`
Options: `method` (required), `params` (`object`), `accountId`.

### `POST /accounts/switch`
Options: `accountId` (required).

---

## 6. Agent Best Practices
1. **Verify status first:** Confirm `activeView.isLoading === false`, `activeAccountId`, and `isAnyModalOpen`.
2. **Stay token-efficient:** Prefer `bridge_dom_outline` / `bridge_query` / `bridge_inspect_point` over full `/dom` HTML dumps.
3. **Never dump sensitive user data:** Do not print private messages, contacts, cookies, or full network headers into logs or commits.
4. **Always clean up probes:** Remove temporary `<style id="wallie-probe*">` tags, test DOM nodes, temporary `data-wallie-*` attributes, and CDP viewport overrides after verification.
5. **Respect acceptable use:** Strictly for local WAllie development and debugging — never userbotting or ToS-violating automation.
