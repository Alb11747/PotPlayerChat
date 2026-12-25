# Testing

## Test data policy

- Use fictional chat participant names, synthetic chat text, and fictional stream titles in committed tests and fixtures.
- Albert's own username and display name and real channel names are allowed.
- When adapting real bug data, preserve only the structural details needed to reproduce the bug.
- Keep standalone mock galleries and development evidence outside the repository.

## Unit tests (Vitest)

Run `pnpm test` (or `pnpm exec vitest run <file>` for focused runs). Unit tests live beside their modules (`src/**/*.test.ts`) and run in Node (`vitest.config.ts`).

Keep regression coverage focused on settings migration/reset, cross-window notifications, popup ownership, activation modifiers, URL actions, targeted retry, PotPlayer recovery/rate limits, and chat parsing/windowing.

## Browser regressions (Playwright)

Run `pnpm run test:browser` for transcript, search, popup, media, or layout changes.

- **Browser selection**: `tests/browser/playwright.config.ts` uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` when set, otherwise system Chrome when installed, and falls back to Playwright's bundled Chromium (for Linux/CI/headless hosts without system Chrome).
- **Parallel worktrees**: Temp build/cache/result directories and the Vite preview port are derived from the checkout path (override with `POTPLAYERCHAT_BROWSER_PORT`), so parallel worktrees do not collide.
- **Harness**: The Vite fixture (`tests/browser/vite.config.ts`) builds and serves production versions of the real chat, search, profile, message, and virtual transcript components. PotPlayer IPC, Twitch services, preview metadata, and image responses are deterministic fixtures. Tests never launch the installed app or touch its settings.

### What the browser suites enforce

- **Geometry & input (`transcript.spec.ts`, `interactions.spec.ts`)**: Row recycling, replaced message windows, removed anchors, native scrolling, DOM-only media resizing, wheel/keyboard survival across appends, unattributed offset preservation, held scrollbar leaving follow mode, and jumps holding their target until next input.
- **Scroll stability (`scroll-stability.spec.ts`)**: Samples painted positions of visible rows on every frame under real wheel and scrollbar input at 1x, 1.25x, and 1.5x display scaling while media and background estimates resolve mid-scroll. Fails on content moving against scroll direction, unpinned/uncovered frames, post-input drift, or any page error (a layout loop surfaces as a Svelte update-depth error). Synthetic fixed-height rows hold within `0.5px`; real rows hold within `2px` during media resolution.
- **Media (`media.spec.ts`, `youtube-preview.spec.ts`)**: Sampling anchors and bottom following while assets resolve, whitespace, selection, badges, cheers, overlays, cache clearing, viewport widths, density, and timestamps.
- **Popups & main chat (`popups.spec.ts`, `main.spec.ts`, `link-colors.spec.ts`, `username-contrast.spec.ts`)**: Older history resolution after scrolling, settings restoration, Return to playback, contrast thresholds, and link color rules.
- **Search performance & sharing (`shared-search.spec.ts`, `early-search.spec.ts`)**:
  - Mounts 10,000 and 100,000 source-owned messages through the real `openSearchPopup` / `takeSearchContext` handoff, asserting array/object/text-cache/prepared-snapshot identity across three windows and sibling-close resilience.
  - 10,000-row opener heartbeat budget is `< 100ms` (fixture setup finishes before timing starts); missed 100,000-row or 300ms first-chat targets are annotated in test attachments. Heap usage is diagnostic evidence, not a brittle numeric assertion.
  - Preview regressions hold full snapshot preparation for >1s while verifying readable, interactive rows with warm source assets, cold-asset/no-match/retry/cache-clear states, and reading-position preservation.

### Open issues

- **TODO: two search responsiveness tests miss their budget.** With 10,000 messages, `popups.spec.ts` ("large search histories keep their opener responsive") and `shared-search.spec.ts` ("Search shares 10000 source messages") allow 100 ms between opener heartbeats and measured about 200 to 500 ms on the Windows PC on December 25, 2026. Both failed 3 of 3 runs, also on `b18da45`. Nobody has checked yet whether `main` became slower or the PC was busy. Check this before the next change to Search performance.
- **TODO: `check:changed` misses some changes.** `scripts/check-changed.mts` ignores deleted files, treats a failed Git command as no changes, and looks for whitespace errors and conflict markers only in uncommitted changes. CI runs the full lint, types and unit tests. Fix this before relying on the script alone.
- **TODO: browser tests can pick a port Chrome blocks.** The port `tests/browser/env.ts` derives from the checkout path can be one such as 6000 or 6566. If every browser test in a checkout fails to load, set `POTPLAYERCHAT_BROWSER_PORT`.

## Manual unpacked verification

For Electron window startup, native framing, or Windows PotPlayer integration, inspect real components across supported palette/layout/width combinations (360, 420, 600px), including empty/error states and keyboard focus. Verify the actual unpacked executable (`pnpm run build:unpack`) with isolated test settings, and clearly distinguish fixture-backed UI checks from live PotPlayer/service integration.
