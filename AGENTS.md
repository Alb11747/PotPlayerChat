# PotPlayerChat

PotPlayerChat is a Windows Electron desktop app (Svelte 5, TypeScript, pnpm) that shows recorded Twitch chat in sync with PotPlayer playback.

## Ways to hurt yourself

1. **Pushing unvalidated commits to `main`.** Every push to `main` publishes a GitHub release offered to installed copies through the toolbar Update button. Versions are `1.0.<commit count>` (`scripts/app-version.mts`), so keep `main` append-only and never build from a shallow clone.
2. **Shipping secrets in `resources/`.** Everything under `resources/` is bundled into the public installer. `resources/twitch-keys.json` is local-only and gitignored; release builds read personal keys from outside the install (`src/main/storage.ts`).
3. **Touching live installs or real user data.** Packaged builds (including `dist/win-unpacked`) check the real release feed—never install an update from a test run or test against `%APPDATA%\potplayerchat`. Use fictional chat participant names, synthetic chat text, and fictional stream titles in committed tests and fixtures (Albert's own username/display name and real channel names are allowed).

## Hit every surface

Before calling UI or cross-window work done, check which of these apply:

- **Windows**: Main chat (`index.html`), Search (`search.html`), user profile (`user.html`), and expanded preview (`preview.html`).
- **Layouts, palettes, and widths**: Streamlined and Comfort layouts; Graphite, Blue, and Lavender palettes; usable at 360, 420, and 600px wide.
- **Cross-window state**: Settings hydration/migration without write-back loops; appearance and username-contrast updates broadcast to all open windows.
- **Transcript & scroll anchoring**: Never break Chromium scroll anchoring (no toggling `position` on mounted message content) or write scroll offsets outside the three allowed cases in [03_transcript-and-search.md](docs/internals/03_transcript-and-search.md).
- **Docs**: Check whether the change makes existing guidance inaccurate. Follow [Documentation](#documentation).

## Worktrees and dev setup

See [00_development.md](docs/operations/00_development.md) for prerequisites, keys, and local Windows builds.

- **Worktree setup**: Wait while `.t3/setup-running` names a live PID; do not run `pnpm install` concurrently. If no `.t3/setup-*` marker exists, run `pnpm install --frozen-lockfile` yourself (with `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` if Corepack prompts).
- **Browser tests**: `tests/browser/playwright.config.ts` scopes temp dirs and preview ports per checkout and falls back to Playwright's bundled Chromium when system Chrome is absent.

## Verifying

- Iterate quickly with `pnpm run check:changed` (diff check, Prettier, ESLint, affected typechecks, and related Vitest tests).
- Before committing, ensure `pnpm run typecheck` passes with zero warnings.
- Run `pnpm exec eslint --max-warnings=0 .` and `pnpm test` for full lint/unit coverage.
- Run `pnpm run test:browser` for transcript, search, popup, media, or layout changes (see [04_testing.md](docs/internals/04_testing.md)).
- After implementation, validation, and review are complete on Windows, prepare a Windows installer with `./build-and-install.ps1 -SkipInstall` (from a worktree: `& <main checkout>/build-and-install.ps1 -ProjectDir . -SkipInstall`, or `pnpm run build:win` if the local helper is unavailable) and report the installer path.

## Documentation

Most code changes do not need an internal documentation update. Agents can read the code.

- `docs/internals/` is for architectural decisions, approved UI behavior, cross-component constraints, and traps that are hard to discover from source. Before adding text, ask what a maintainer would get wrong without it.
- Do not enumerate fields, methods, constants, or file catalogs that will drift; link to source instead.
- When a documented decision or constraint changes, rewrite or remove the affected text rather than appending.
- `docs/operations/` holds maintainer setup, build, and release runbooks.
- `README.md` is the end-user guide (features, key setup, updates, troubleshooting).
- Keep standalone mock galleries, implementation plans, and development evidence outside the repository.

## Where code lives

- `src/main/` — Electron main process: window lifecycle, PotPlayer polling/recovery, link previews/bloom filters, storage/keys, security headers, auto-updater.
- `src/preload/` — Curated `window.api` IPC bridge and `electron-conf` preload.
- `src/renderer/` — Svelte 5 UI across main chat, Search, user profile, and preview windows.
- `src/core/` — JustLog/Twitch chat loading, IRC parsing, PotPlayer metadata, Windows native adapters.
- `src/utils/`, `src/types/` — Shared helpers, data structures, and TypeScript definitions.
- `tests/browser/` — Playwright fixture harness for real production renderer components.
- `scripts/` — Release versioning (`app-version.mts`), worktree setup (`setup-worktree.mts`), and branch checks (`check-changed.mts`).

### Internal docs by area

Read the matching doc before changing code in that area:

| Area                                                   | Read first                                                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Domain terms & process/IPC/PotPlayer architecture      | [00_glossary.md](docs/internals/00_glossary.md), [01_architecture.md](docs/internals/01_architecture.md) |
| Approved UI appearance, settings, contrast & popups    | [02_ui-and-popups.md](docs/internals/02_ui-and-popups.md)                                                |
| Virtual transcript, Pretext, scroll anchoring & Search | [03_transcript-and-search.md](docs/internals/03_transcript-and-search.md)                                |
| Unit tests, Playwright harness & test data rules       | [04_testing.md](docs/internals/04_testing.md)                                                            |
| Local setup, worktrees & Windows builds                | [00_development.md](docs/operations/00_development.md)                                                   |
| Versioning, CI releases & in-app updater               | [01_release.md](docs/operations/01_release.md)                                                           |

## Taste

- Keep privileged OS, filesystem, and sanitization logic in `src/main/` behind the preload boundary.
- Use shared CSS density/palette tokens in the renderer rather than hardcoded dimensions or colors.
- Fix nearby spelling errors when safe.
- Write comments only for non-obvious constraints, external quirks (such as Chromium scroll-anchoring rules), or invariants the code cannot show.
