---
name: wallie-dev-bridge
description: >-
  Use when inspecting, debugging, or testing the live WAllie / WhatsApp Web
  session through the local Dev Bridge (127.0.0.1:3888, scripts/wa-bridge.mjs,
  or wallie-dev-bridge MCP tools), including DOM layout, z-index/overlay bugs,
  CSS probes, React fiber inspection, CDP input/viewport emulation,
  console/network logs, ServiceWorker issues, multi-account checks, and
  screenshots.
---

# WAllie Dev Bridge Runbook

> [!CAUTION]
> **INSECURE LOCAL DEBUG INTERFACE:** The Dev Bridge (`ENABLE_DEV_BRIDGE=true`) exposes the live WhatsApp Web session, DOM, cookies, network traffic, and arbitrary JS/CDP execution on `127.0.0.1:3888`.
> - **For Development Purposes Only:** NOT for userbotting, unauthorized automation, scraping, or any Terms of Service (ToS)-violating or unlawful activities.
> - **Never** distribute or commit binaries/packages built with `ENABLE_DEV_BRIDGE=true`.
> - **Never** use a bridge-enabled build as a daily driver for personal or confidential chats.
> - **Never** dump full private chat histories, cookies, auth tokens, or full `/dom` HTML into transcripts, artifacts, or commits.
> - Keep all probing strictly local, read-minimal, and reversible.

## Prerequisites & Sandbox Rules
- **Launch:** `npm run dev:bridge` (compile-time gated by `ENABLE_DEV_BRIDGE=true`; stripped out in standard builds via `src/main/devBridgeStub.ts`).
- **Lockfile:** `/tmp/wallie-dev-bridge.json` (`0600`), overridable via `WALLIE_BRIDGE_LOCKFILE` and `WALLIE_BRIDGE_PORT`.
- **Sandbox pitfall:** Terminal sandboxes block loopback `127.0.0.1:3888` and may hide `/tmp/wallie-dev-bridge.json`. If `status` fails with `fetch failed` or lockfile not found, rerun outside the sandbox before assuming WAllie isn't running.
- **Always bound execution:** Wrap CLI calls in `timeout 10` (MCP tools enforce timeouts automatically) so a frozen renderer cannot stall your turn.
- **Tool preference:** Prefer the **`wallie-dev-bridge` MCP tools** (`bridge_*`) for token-efficient structured output; fall back to `node scripts/wa-bridge.mjs` when MCP isn't loaded.

## Standard Debugging Workflow
1. **Check status first:** Call `bridge_status` (or `timeout 10 node scripts/wa-bridge.mjs status`). Confirm `activeView.isLoading === false`, `activeAccountId`, `isAnyModalOpen`, and `activeModals`.
2. **Select the right target:**
   - Omit `target` for the currently active WhatsApp account view.
   - Pass `<accountId>` to inspect a background account **without switching tabs**.
   - Pass `"main"` (or `"renderer"`) for the Electron shell/titlebar renderer.
3. **Read DOM compactly:** Use `bridge_dom_outline` or `bridge_query` (with `styles` allowlist and `includeRect: true`). Avoid raw `dom html` dumps — WhatsApp Web's DOM is 5MB–20MB+.
4. **Choose the right diagnostic tool:**
   - **Overlay / click-blocked / wrong z-index:** `bridge_inspect_point` at element center (or viewport center) -> `bridge_styles` (matched rules or `zIndexAudit: true`) -> `bridge_probe_css` to test a fix live -> `bridge_probe_css` (`action: "remove"`).
   - **Frozen UI / ErrorBoundary / React state:** `bridge_react_fiber` (bounded primitive walk + ErrorBoundary state) + `bridge_console` (`level: "error"`) + `bridge_network` (`failedOnly: true`).
   - **Media / `/stream/video` stalls:** `bridge_network` + compare `performance.getEntriesByType('resource')` `workerStart` across accounts using `target`.
   - **Tooltips / stubborn React clicks / portrait mode:** `bridge_cdp` with `Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`, or `Emulation.setDeviceMetricsOverride` (**always** call `Emulation.clearDeviceMetricsOverride` afterward).
   - **Flicker / drag-drop event storms:** `bridge_record` (`durationMs: 5000`, optional `filter`).
   - **Visual check:** `bridge_screenshot` to `<artifact-dir>/scratch/<name>.png`, then inspect the PNG with `read_file`.

## Cleanup Checklist (Mandatory After Probing)
- Remove any injected `<style id="wallie-probe*">` tags (`bridge_probe_css` with `action: "remove"` and `id: "*"`).
- Restore any temporarily toggled `data-wallie-*` / `data-portrait-view` attributes on `<html>`.
- Clear any CDP viewport override (`Emulation.clearDeviceMetricsOverride`).
- Remove any temporary DOM elements injected for visual testing.

## Critical Pitfalls Learned
- **Large CSS/JS via bash `eval`:** Never shell-escape multi-KB CSS strings into `eval`. Use `bridge_probe_css` with `filePath` (and optional `sliceFrom`) instead.
- **Piping CLI stdout:** Avoid `node scripts/wa-bridge.mjs ... | node -e 'JSON.parse(...)'` — truncated output or shell wrappers break JSON parsing. Filter inside the MCP tool/endpoint instead.
- **`.app-wrapper-web > span`:** Never set `position: relative` on direct `<span>` portal wrappers; it creates a 0-height containing block and shoots absolute `bottom:` context menus/reaction bars off-screen.
- **Synthetic `.click()` vs React rows:** Chat list rows (`[data-testid="cell-frame-container"]`) bind `mousedown` and have a 4px bottom gap; use CDP `mousePressed` + `mouseReleased` if `.click()` fails.
- **Cross-origin stylesheets:** `sheet.cssRules` throws `SecurityError` on cross-origin sheets; `bridge_styles` catches and counts them — fall back to CDP `DOM.enable` + `CSS.enable` + `DOM.querySelector` + `CSS.getMatchedStylesForNode`.
- **Serialization in `eval`:** Never return raw DOM nodes, `Window`, or React fiber objects; `bridge_eval` uses a circular-safe serializer automatically.
- **Extension tests:** Do not commit tests for extension submodules into the main WAllie repo.

## Detailed Reference
- Verified WhatsApp Web DOM hierarchy, `data-testid`s, `window.require` modules, and copy-paste CDP/eval recipes: [selectors-and-recipes.md](./references/selectors-and-recipes.md).
- Full HTTP/CLI/MCP specification: [bridge-documentation.md](../../../bridge-documentation.md).
