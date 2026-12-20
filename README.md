# MC Dev Hub

Desktop app (Electron + TypeScript) that makes developing Minecraft plugins easier: run several server
instances (Paper, Purpur, Folia) and proxies (Velocity, BungeeCord) side by side, each with its own console.

> Unofficial tool. Not approved by or associated with Mojang Studios or Microsoft.
> Polish version: [README.pl.md](README.pl.md)

## Features

- Pick engine and version, downloads are verified (see Security). An empty name becomes `Paper-1.21.8`.
- One console per instance, command history, several instances at once, proxy linking.
- File browser with a context menu (edit, rename, delete, zip, show in Explorer), drag and drop of plugins.
- Editor with live syntax checking for `.yml`/`.yaml` and `.json`.
- Error tracking: errors and stack traces from the server output are attributed to your plugin (by its
  `plugin.yml` name, jar name or package) and saved to `~/MCDevHub/error-logs/<instance>/`.
- Update the engine to the newest build, or switch to another Minecraft version, with backup and rollback.
- Backups list with one-click restore.
- Instance groups (collapsible, drag and drop) and a proxy settings dialog that offers the servers of the proxy's group.
- Changelog inside the app and a "What's new" dialog after updates.
- Plugin deploy (copy or auto-copy your build, restart), backups, Aikar's flags, remote debug port.
- Automatic Java detection or download of Zulu JDK.
- Languages: English and Polish, add your own from Settings.
- Updates from GitHub Releases.

## Screenshots

| | |
| --- | --- |
| ![Console](docs/screenshots/console.png) | ![Files](docs/screenshots/files.png) |
| ![Errors](docs/screenshots/errors.png) | ![Engine and backups](docs/screenshots/engine-and-backups.png) |

## Development

Requires Node.js 22+ and Java.

```
npm install
npm start          # builds and starts the app
npm run typecheck  # TypeScript checks
npm test           # unit tests (+ UI smoke tests when a Chromium is available, see below)
```

UI tests run the built interface (`npm run build` first) in headless Chromium. Install one with
`npx playwright-core install chromium`, or point `PW_CHROMIUM` at an existing executable; without a browser they are skipped.

Layout: `src/main` (Electron main process), `src/preload`, `src/renderer` (UI), `src/shared` (types shared by both).
IPC channels are typed in `src/shared/types.ts` (`InvokeMap`, `EventMap`).

## Building and releasing

```
npm run pack       # unpacked app in dist/win-unpacked
npm run dist       # installer in dist/
```

Before releasing, describe the changes under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md). On release the entries are
moved to the new version automatically (`npm version` runs `scripts/stamp-changelog.mjs`; a release with an empty
Unreleased section is refused), shown inside the app, and used as the GitHub release description.

Releases are automated by `.github/workflows/release.yml`. Either click **Actions -> Release -> Run workflow**
(choose patch, minor or major: the version is bumped, committed and tagged for you), or do it locally:

```
npm version patch
git push --follow-tags
```

The workflow builds the installer on Windows, publishes the GitHub release and uploads `SHA256SUMS.txt`.
Installed apps pick the release up on their next update check.

## Security

**Downloads.** Only `https` and only from `papermc.io`, `purpurmc.org`, `md-5.net` and `azul.com` (final URL after redirects is checked too).
Files are verified against the checksum the provider publishes: SHA-256 for Paper/Folia/Velocity and Zulu,
MD5 for Purpur (weaker, that is all its API offers), a Jenkins fingerprint for BungeeCord when available.
A mismatch deletes the file. If a provider publishes no checksum the console says so; enable *Strict checksum mode*
in Settings to refuse such downloads. The SHA-256 of each server jar is stored with the instance.

**Updates.** `electron-updater` checks the SHA-512 from `latest.yml`. In addition the app compares the SHA-256 of the
downloaded installer with the digest GitHub publishes for the release asset (fallback: `SHA256SUMS.txt`) and
refuses to install anything it could not verify. The installer is not code-signed yet, so Windows SmartScreen may warn;
a compromised release would also change its own checksums, so code signing is the next step for real authenticity.

**Application.** Renderer is sandboxed with context isolation and a strict CSP, DevTools are disabled in packaged
builds, navigation and new windows are blocked, permission requests are denied, external links are limited to a
list of hosts, only one instance of the app can run, and the settings the UI can change are whitelisted and validated.

**Servers are not sandboxed.** Plugins are Java code and run with your user rights. The app passes servers a minimal
environment (no tokens or secrets), binds new servers to `127.0.0.1` and hides console windows, but real isolation
needs a container or virtual machine. Only run plugins you trust.

## License

Copyright (C) 2026 ItQerk. Licensed under the **GNU General Public License v3.0 or later** (GPL-3.0-or-later), see [LICENSE](LICENSE).

You may use, study, modify and share the code, and even sell copies, but anyone who distributes the program or a
modified version must provide the complete source code under the same license. Closed-source forks and
resale without source are therefore not allowed. Contributions are accepted under the same license.

Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
