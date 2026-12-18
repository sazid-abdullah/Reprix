# FitDash — Architecture & Invariants

FitDash is a local-first fitness, nutrition, and AI coaching PWA packaged for Android via Capacitor 8.

## Architecture
- **Vanilla JS global scripts**: Classic `<script src="js/...">` tags loaded in order by `index.html`. No bundler, transpiler, or TypeScript.
- **Single stylesheet**: All styling lives in `css/style.css` (no Tailwind or CSS-in-JS).
- **Static build**: `scripts/build-www.mjs` copies only shipped runtime files (`index.html`, `privacy.html`, `manifest.webmanifest`, `service-worker.js`, `css/`, `js/`, `icons/`) into `www/`. Dev tools, `tests/`, docs, and `GEMINI.md` are never shipped in the APK/AAB.

## Locked Invariants

### Security & Privacy
- **No inline JS string interpolation**: Never interpolate user or LLM strings into `onclick="..."` or `onkeydown="..."` attributes. Always store values in `data-*` attributes (escaped with `escapeHtml()`) and read via `this.dataset.*`.
- **Escape all dynamic HTML**: Escape user and LLM fields with `escapeHtml()` before `innerHTML` insertion. Coerce numeric values (`String(val)`) before `escapeHtml()` so `0` is preserved (since `escapeHtml(0)` returns `''`).
- **Sensitive keys stay local**: Never export (`BACKUP_EXCLUDED_KEYS` in `js/ui.js`) or cloud-sync (`CLOUD_NEVER_SYNC` in `js/firebase-sync.js`) `fitdash_ai_config`, `fitdash_firebase_config`, or `fitdash_sync_meta`.
- **No global `aiConfig` mutation**: Pass `{ config, apiKey }` overrides to `callAI()` / `callAIRequest()` / `callAIRequestDetailed()` / `callAIWithWebSearch()`. Never reassign global `aiConfig` across `await`.

### Theme & Canvas Parity
- **Dark + Light parity**: Every new or updated UI rule in `css/style.css` must work in both `:root` (Dark) and `[data-theme="light"]`, using semantic CSS tokens (`--bg`, `--surface`, `--card`, `--card2`, `--border`, `--text`, `--muted`, `--red`, `--green`, etc.).
- **Canvas 2D theming**: All Canvas charts (`renderWeightChart`, `renderCircChart`, `renderPRVolumeChart`, `renderBFChart`) must resolve colors via `getChartTheme()`. Never pass `'var(--*)'` strings or hardcoded dark hex colors to Canvas 2D APIs, and redraw on theme toggle via `renderAllVisibleCharts()`.

### Android WebView Smoothness & Safe Areas
- **Zero `backdrop-filter`**: Do not use `backdrop-filter: blur(...)` anywhere in `css/style.css` or inline `js/*.js` styles; use solid or high-opacity backgrounds instead.
- **Safe-area & z-index discipline**: Preserve `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)` padding on fixed nav, drawers, overlays, mobile action bar, and chat input. Keep `#mobile-action-bar` (`z-index: 95`) and `#ai-chat-bubble` (`z-index: 140`) below `#workout-overlay` (`160`) and `.modal-backdrop` (`200`).
- **Single `AudioContext`**: `playSound()` in `js/state.js` must reuse module-level `_fitdashAudioCtx` and resume it when `suspended`.

### Local Dates & AI Chat Persistence
- **Local calendar dates**: Always use `getLocalDateStr()` and `parseLocalDate()` for `YYYY-MM-DD` dates — never `.toISOString().split('T')[0]` (UTC shifts dates in non-UTC timezones).
- **IndexedDB AI chat & synchronous actions**: Multi-thread AI chats persist in IndexedDB (`fitdash_ai_chats_v1`) with non-destructive JSON export/import. Action buttons are attached synchronously inside `renderChatMessages()` via `attachAIActions(msgEl, content)` using unique `data-ai-action` keys.

## Verification Commands
Run all three before concluding any change:
- `npm.cmd test` — runs `tests/fitdash.test.mjs` (syntax, static guardrails, and isolated VM unit tests)
- `npm.cmd run check:glyphs` — verifies valid UTF-8 and no broken/private-use glyphs
- `npm.cmd run build` — builds `www/` via `scripts/build-www.mjs`
