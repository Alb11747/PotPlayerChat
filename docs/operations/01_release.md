# Releases and updates

## Versioning

Versions are `<major>.<minor>.<commit count>` computed by `scripts/app-version.mts` and applied by `electron-builder.ts`.

- Keep `main`'s history append-only so every later commit produces a strictly higher version and local builds match the CI release of the same commit.
- Bump the minor version in `package.json` only for deliberate milestones.
- Builds require full Git history (`fetch-depth: 0`); `scripts/app-version.mts` rejects shallow clones because they undercount commits.

## CI and GitHub releases

CI (`.github/workflows/build.yml`) runs on every pull request and push to `main`:

1. **Build job (`windows-latest`)**: Installs with `pnpm install --frozen-lockfile`, runs ESLint, builds the Windows installer (`pnpm run build:win --publish never`, which runs `typecheck` first), runs `pnpm test`, verifies `dist/latest.yml`, `.exe`, and `.blockmap`, and uploads the artifacts.
2. **Release job (`ubuntu-latest`, `main` only)**: Uploads the installer artifacts to a draft GitHub release (`v<version>`) and publishes it last so `latest.yml` is never missing. Re-running an older workflow publishes without stealing `latest` from a newer release.

Pushing to `main` immediately ships to installed users; only push validated work.

## In-app updater

`src/main/update.ts` uses `electron-updater` against the GitHub release feed:

- Checks 15 seconds after launch and every 4 minutes thereafter.
- Never downloads or installs automatically—the user clicks **Update** in the toolbar, then **Restart**.
- `build/installer.nsh` relaunches the app with its previous elevation.
- Development builds (`pnpm run dev`) have no update feed and show updates as unavailable.
- Packaged builds, including `dist/win-unpacked`, check the real release feed; do not trigger an update install from a test run.

## Secrets boundary

Everything under `resources/` ships inside the public Windows installer. Never commit or embed Twitch client secrets under `resources/`; CI builds without keys, and release installs read personal keys from `%APPDATA%\potplayerchat\twitch-keys.json` or `Config\PotPlayerChat\twitch-keys.json` in `~/Sync` or OneDrive.
