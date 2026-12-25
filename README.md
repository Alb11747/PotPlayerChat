# PotPlayerChat

PotPlayerChat is a Windows Electron desktop app (Svelte 5, TypeScript) that shows recorded Twitch chat in sync with local PotPlayer playback.

## Features

- Detects running PotPlayer instances and tracks active playback.
- Resolves stream metadata (channel and start time) from window titles, playlists, and history.
- Loads historical chat from JustLog and aligns it with video time.
- Supports fast chat search, user profile history, and expanded link/image preview windows.
- Renders Twitch emotes, badges, cheers, reply/deletion references, and sanitized link previews.
- Persists appearance, contrast, and per-video offset settings across sessions.

## Requirements

- Windows with PotPlayer installed (for live playback sync)
- Node.js 24 and pnpm 10.29.3 (for building from source)

## Configuration and Secrets

Twitch keys are loaded from the first of these that has a client ID:

1. Environment variables: `TWITCH_CLIENT_ID` (and optional `TWITCH_CLIENT_SECRET`).
2. `resources/twitch-keys.json` in a local checkout (bundled only in local builds).
3. `twitch-keys.json` in the app data folder (`%APPDATA%\potplayerchat`).
4. `Config\PotPlayerChat\twitch-keys.json` in a synced folder: `%USERPROFILE%\Sync` or OneDrive (`%OneDrive%`, `%OneDriveConsumer%`, `%OneDriveCommercial%`).

Release builds ship without keys because the installer is public, so they use the app data folder or a synced folder. A key file in a synced folder works on every machine and across updates without setup. Each file has this shape:

```json
{
  "clientId": "your-client-id",
  "clientSecret": "your-client-secret"
}
```

When no key is found, the app falls back to a built-in public client ID. A key file that cannot be read or parsed, or has no `clientId`, is skipped with a message in the main-process log naming the file.

## Releases and Updates

Every push to `main` builds the Windows installer in GitHub Actions and publishes it as a GitHub release. Versions are `1.0.<commit count>`, so every later commit sorts higher and a local build matches the CI release of the same commit.

Installed copies check for a new release 15 seconds after launch and every 4 minutes. An **Update** button appears in the toolbar when an update is available: click it to download, then **Restart** to install and relaunch. **Settings → Advanced** shows the current version and lets you check now. Development and unpacked builds do not update.

## Troubleshooting

- **No PotPlayer detected**: Verify PotPlayer is running, not blocked by elevation/permissions, and installed on Windows.
- **Chat not loading**: Check network access to your configured JustLog endpoint and confirm the detected channel and start time match the recording.
- **Emotes/badges missing**: Ensure Twitch API keys are configured and valid.

## Development

See [docs/README.md](docs/README.md) for architecture, UI/transcript internals, testing, and the [development runbook](docs/operations/00_development.md).

Quick start:

```sh
pnpm install --frozen-lockfile
pnpm run dev
```
