# WhatsApp Web Selectors & Dev Bridge Recipes

> [!WARNING]
> **For Development Purposes Only:** Only use these selectors and recipes against a local `ENABLE_DEV_BRIDGE=true` debug build. NOT for userbotting, unauthorized automation, scraping, or any Terms of Service (ToS)-violating or unlawful activities. Never log or commit personal messages, contact identifiers, cookies, or session tokens extracted during debugging. WhatsApp Web class hashes (`x1...`) and internal module names may change across WhatsApp Web updates — re-verify live with `bridge_dom_outline` or `bridge_query` if a selector returns empty.

---

## 1. Main Layout Hierarchy (`[data-testid="wa-web-main-screen"] > div`)

The root flex container switches between classes `.two` and `.three`:

| Index | Element / Selector | Role | Typical z-index |
| :--- | :--- | :--- | :--- |
| `c0` | `header[data-testid="chatlist-header"]` | Vertical nav rail (or bottom bar when `data-wallie-bottom-nav="true"`) | `500` |
| `c1` | `div[data-testid="drawer-fullscreen"]` | Fullscreen Status / Media drawer | `300` |
| `c2` | `div` containing `[data-testid="drawer-left"]` & `[data-testid="drawer-middle"]` | Calls/Status/Channels/Communities/Settings left drawer & Call Info/Camera/Attach Preview middle drawer | `auto` |
| `c3` | `div` containing `#pane-side` | Chats list pane | `200` |
| `c4` | `div` containing `#main` | Active conversation / channel feed | `100` |
| `c5` | `div` | Backdrop / overlay | `auto` |
| `c6` | `div[data-testid="drawer-right"]` | Contact / Group / Channel info drawer | `100` |
| `c8` | `div#wds-toast-container` (`[data-testid="main_toast_container"]`) | Toast notifications | `1100` |
| `c9` | `div#wa-list-resize-handle` | WAllie-REsponsive list resize handle (when extension active) | `350` |

### `.app-wrapper-web` Portal Siblings
- `#wa-popovers-bucket` — popover portal root.
- `#expressions-panel-container` — Emoji / GIF / Stickers flyout.
- Direct `<span>` children — portal hosts for lightboxes, modals, dropdowns, context menus, and reaction bars. **Never set `position: relative` on `.app-wrapper-web > span`.**

---

## 2. Verified Selectors & Attributes

### Navigation Rail & WAllie Root Attributes
- Tab buttons inside `header[data-testid="chatlist-header"]`: `button[aria-label="Chats"|"Calls"|"Status"|"Channels"|"Communities"|"Meta AI"|"Media"|"You"]`.
- Active tab state: `aria-pressed="true"` and `data-navbar-item-selected="true"`.
- Scroll buttons (bottom-nav mode): `button[aria-label="Scroll navigation bar left"|"Scroll navigation bar right"]`.
- WAllie-REsponsive `<html>` attributes:
  - `data-wallie-portrait`, `data-portrait-view`
  - `data-wallie-sidebar-collapsed`, `data-wallie-landscape-back`
  - `data-wallie-bottom-nav`, `data-wallie-hide-meta-ai`, `data-wallie-custom-list-width`

### Chats, Messages & Composer
- Chat list container: `#pane-side`, `[data-testid="chat-list"]`
- Chat row wrapper (76px height, 4px bottom gap): `#pane-side [role="row"]`, `[data-testid^="list-item-"]`
- Interactive chat card (72px height, `mousedown` handler): `[data-testid="cell-frame-container"]`
- Active chat area & header: `#main`, `#main header`
- Message bubble / text: `div[data-testid="msg-container"]`, `.message-in`, `.message-out`, `span.selectable-text`
- Composer / Send: `footer div[contenteditable="true"]`, `button[data-testid="send"]`
- Drop surface: `[data-testid="conversation-panel-file-drop-surface"]`

### Modals, Lightboxes, Media & Statuses
- Modal backdrop / dialog: `[data-animate-modal-backdrop="true"]`, `[role="dialog"]`
- Media viewer: `[data-animate-media-viewer="true"]`, `[data-testid="media-viewer-modal"]`
- Attach media editor: `[data-animate-attach-media] video`
- Status drawer / list: `[data-testid="status-drawer"]`, `[data-testid="status-list-file-drop-zone"] [role="listitem"]`, `[data-testid="status-row-cell"]`
- Status viewer: `[data-testid="status-player-frame"]`, `[data-testid="status-player-media"]`, `[data-testid="status-video"] video`, `[data-testid="status-image"] img`, `[data-testid="status-progress-bar-segment"]`, `[data-testid="status-player-uie"]`
- Tooltips & menus: `[role="tooltip"]`, `[role="menu"]`, `[role="menuitem"]`, `[data-menu-content="true"]`

---

## 3. Verified `window.require` Internal Modules

Verified live on `web.whatsapp.com` (check existence with `try { !!window.require?.(name) } catch { return false }`):
- `WAWebChatCollection` — active chat (`ChatCollection.getActive()`)
- `WAWebMsgCollection` — message lookup (`MsgCollection.get(key)`)
- `WAWebBuildConstants` — build constants (`WEB_PUBLIC_PATH`)
- `WAWebSWBus` & `WAWebSWBusActions` — page-to-ServiceWorker RPC bus
- `WAWebFeatureDetectionSwSupport` — `getStreamingSupported()`
- `WAWebVideoUtils` / `WAWebMediaDataGetters` / `WAWebPipVideoStreaming` — media streaming helpers (verify before use; may vary by WA Web build)

---

## 4. Common CDP Recipes

### Trigger Hover Tooltip
```bash
timeout 10 node scripts/wa-bridge.mjs cdp Input.dispatchMouseEvent '{"type":"mouseMoved","x":43,"y":822}'
sleep 0.7
# Then inspect [role="tooltip"] via bridge_query or bridge_eval
```

### Real Click (For React `onMouseDown` Rows)
```bash
timeout 10 node scripts/wa-bridge.mjs cdp Input.dispatchMouseEvent '{"type":"mousePressed","x":200,"y":256,"button":"left","clickCount":1}'
timeout 10 node scripts/wa-bridge.mjs cdp Input.dispatchMouseEvent '{"type":"mouseReleased","x":200,"y":256,"button":"left","clickCount":1}'
```

### Press `Escape`
```bash
timeout 10 node scripts/wa-bridge.mjs cdp Input.dispatchKeyEvent '{"type":"keyDown","key":"Escape","code":"Escape","windowsVirtualKeyCode":27,"nativeVirtualKeyCode":27}'
timeout 10 node scripts/wa-bridge.mjs cdp Input.dispatchKeyEvent '{"type":"keyUp","key":"Escape","code":"Escape","windowsVirtualKeyCode":27,"nativeVirtualKeyCode":27}'
```

### Emulate Portrait / Narrow Viewport (Always Reset After)
```bash
timeout 10 node scripts/wa-bridge.mjs cdp Emulation.setDeviceMetricsOverride '{"width":500,"height":850,"deviceScaleFactor":1,"mobile":false}'
# ... inspect / screenshot ...
timeout 10 node scripts/wa-bridge.mjs cdp Emulation.clearDeviceMetricsOverride '{}'
```

### Matched Styles Including Cross-Origin Sheets
```bash
timeout 10 node scripts/wa-bridge.mjs cdp DOM.enable '{}'
timeout 10 node scripts/wa-bridge.mjs cdp CSS.enable '{}'
timeout 10 node scripts/wa-bridge.mjs cdp DOM.getDocument '{"depth":1}'
timeout 10 node scripts/wa-bridge.mjs cdp DOM.querySelector '{"nodeId":1,"selector":"<css-selector>"}'
timeout 10 node scripts/wa-bridge.mjs cdp CSS.getMatchedStylesForNode '{"nodeId":<id>}'
```

### Compare ServiceWorker Activity Across Accounts (No Tab Switch)
Via MCP `bridge_eval` (or CLI `--target <accountId>`):
```js
(() => {
  const res = performance.getEntriesByType('resource');
  const sw = res.filter(e => e.workerStart > 0);
  const last = sw[sw.length - 1];
  return {
    hasController: !!navigator.serviceWorker?.controller,
    controllerState: navigator.serviceWorker?.controller?.state,
    totalResources: res.length,
    withWorkerStart: sw.length,
    lastSW: last ? { t: Math.round(last.startTime), st: last.responseStatus, name: last.name.slice(0, 80) } : null,
  };
})()
```
