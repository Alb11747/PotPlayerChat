# Architecture

PotPlayerChat is a Windows-focused Electron app (Svelte 5, TypeScript, pnpm) that displays recorded Twitch chat in sync with local PotPlayer playback.

## Process boundaries

- **Main process (`src/main/`)**: Owns native Windows/PotPlayer integration, `BrowserWindow` lifecycle and placement, Twitch key loading and data persistence, URL seen/clicked bloom filters and link-preview fetching, HTML sanitization, security headers, and auto-updates.
- **Preload (`src/preload/index.ts`)**: Exposes a curated `window.api` IPC bridge (`ipcRenderer.invoke` + `on*`/`off*` event subscriptions) and `electron-conf` preload integration.
- **Renderers (`src/renderer/`)**: Contain no direct Node or Electron privileges. Four renderer entry points share the virtual transcript and appearance layer: main chat (`index.html`), Search (`search.html`), user profile (`user.html`), and expanded link/image previews (`preview.html`).
- **Shared core (`src/core/`, `src/utils/`, `src/types/`)**: Domain logic for JustLog/Twitch chat loading, IRC parsing, PotPlayer metadata extraction, Windows native adapters (`koffi`, `regedit`, `tasklist`), and reusable data structures.

```mermaid
flowchart LR
  user[User] --> mainWin[MainWindow]
  user --> popups[Search / Profile / Preview Windows]

  mainWin --> preload[PreloadBridge]
  popups --> preload

  preload --> ipc[ElectronIPC]
  ipc --> mainProc[MainProcess]

  mainProc --> potAdapter[PotPlayerAdapters]
  mainProc --> linkSvc[LinkPreviewAndUrlState]
  mainProc --> storageSvc[StorageAndKeys]
  mainProc --> updateSvc[AutoUpdater]

  mainWin --> chatSvc[ChatService]
  chatSvc --> justlog[JustLogAPI]
  chatSvc --> twitchSvc[TwitchUserService]
```

## PotPlayer synchronization invariants

Main-process polling loops (`src/main/potplayer.ts` and `src/main/potplayer-manager.ts`) track PotPlayer instances, current playback time, and foreground window focus:

- Full topology verification and live-title synchronization use independent 5-second and 1-second leading-plus-trailing rate limiters.
- Discovery must never treat the `tasklist` window caption as authoritative. Title-sensitive operations synchronize the selected window caption directly via native calls before resolving stream metadata.
- Failed or default playback-time responses queue rate-limited topology verification; timeline discontinuities queue rate-limited live-title synchronization.

## Caching and resilience

- **Chat cache**: Per-day TTL cache in `ChatService` (`src/core/chat/twitch-chat.ts`) with lock-based deduplication (`async-lock`) and incremental prefetch around playback time.
- **Link state**: Short-TTL preview cache in `src/main/links.ts`; seen and clicked URL sets use scalable bloom filters persisted in config.
- **Twitch keys**: In-memory cache backed by env vars, local `resources/twitch-keys.json`, app data, and synced config folders (`src/main/storage.ts`).
- **Soft-fail bias**: Network and native OS calls generally return `null` and log warnings rather than throwing so playback sync stays responsive; inspect main-process logs when diagnosing silent fallbacks.

## Security model

- Privileged OS, filesystem, and network-sanitization work stays in `src/main/`.
- Link previews and message HTML pass through `sanitize-html` before reaching the renderer.
- External URLs open only through the controlled main-process handler.
- `src/main/security.ts` injects security headers for descendant windows.
- Popup windows (`src/main/popup-windows.ts`) allow only exact packaged or development renderer routes, and their lifetime belongs to the source window.
