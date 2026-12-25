# Development and local builds

## Prerequisites

- **Node.js 24** (matches CI in `.github/workflows/build.yml`)
- **pnpm 10.29.3** (pinned in `packageManager` in `package.json`; managed via Corepack)
- **PotPlayer** on Windows for live playback integration (unit tests, typecheck, lint, and Playwright browser tests run on both Windows and Linux)

## First checkout

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

If Corepack prompts interactively to download the pinned `pnpm` version in a non-interactive shell, set `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` once. On Linux or headless machines without system Chrome, run `pnpm exec playwright install chromium` once before `pnpm run test:browser`.

## Worktrees and `t3.json`

`t3.json` configures T3 Code project actions (**Dev**, **Test**, **Browser Tests**, and **Setup Worktree**).

When a new worktree is created, `node scripts/setup-worktree.mts` runs automatically:

- Writes `.t3/setup-running` (containing its PID) while `pnpm install --frozen-lockfile` runs, then replaces it with `.t3/setup-done` or `.t3/setup-failed`.
- Warns if the global pnpm store is on a different filesystem from the worktree (which prevents hardlinking/cloning).
- Links local `resources/twitch-keys.json` from the main checkout (`T3CODE_PROJECT_ROOT`) when present (falling back to copying on Windows without symlink privileges).

## Twitch keys in development

Without local keys, the app uses the built-in public Twitch client ID, which is enough for development and tests. For personal keys during local runs, place `resources/twitch-keys.json` in the checkout (gitignored via `*-keys.json`), set `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`, or use the external config locations documented in [README.md](../../README.md#configuration-and-secrets).

## Checks

| Command                               | Checks                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `pnpm run check:changed`              | Fast branch check: `git diff --check`, Prettier, ESLint, affected typechecks, and related Vitest tests |
| `pnpm run typecheck`                  | TypeScript (`tsconfig.node.json` and `tsconfig.web.json`) and `svelte-check` (warnings fail)           |
| `pnpm exec eslint --max-warnings=0 .` | ESLint without rewriting files (`pnpm run lint` also autofixes)                                        |
| `pnpm test`                           | Vitest unit tests (`src/**/*.test.ts`)                                                                 |
| `pnpm run test:browser`               | Playwright fixture regressions (`docs/internals/04_testing.md`)                                        |
| `pnpm run format`                     | Prettier, including Svelte files                                                                       |

Git hooks are not installed by default; run checks explicitly before committing.

## Local Windows builds

- `pnpm run build:unpack` — builds the unpacked Electron app in `dist/win-unpacked` for isolated testing.
- `./build-and-install.ps1 -SkipInstall` — local-only Windows helper (excluded via `.git/info/exclude`) that prepares a cached Windows installer without installing it. From a git worktree, invoke the main checkout's copy:

```powershell
& <main checkout>/build-and-install.ps1 -ProjectDir . -SkipInstall
```

If the local helper is unavailable, run `pnpm run build:win`.
