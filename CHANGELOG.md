# Changelog

All notable changes to MC Dev Hub are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

- Plugin search results look like on Modrinth: icon, description, author, categories, downloads, followers, last update and license. Icons are shown straight from Modrinth's servers (never saved) and can be turned off in **Settings**.

## [2.5.0] - 2026-12-20

### Added

- Start or stop a whole group at once from the group's right-click menu or the buttons that appear when you hover over the group. Servers start first and the proxy last; stopping goes the other way round.
- The plugin development card shows how your plugin build compares with the copy in `plugins/` (version, time, size). **Deploy plugin** is highlighted when they differ.

### Changed

- Linking a proxy now configures `config/paper-global.yml` of each server (Paper, Purpur, Folia 1.19+): Velocity uses modern forwarding with the proxy's `forwarding.secret` (created if missing), BungeeCord enables `proxies.bungee-cord`. Comments in the file are kept. Link existing proxies again to switch them to modern forwarding.
- Update errors are explained in plain words: no internet connection, no published release, GitHub rate limit.

### Fixed

- Starting several servers at once no longer downloads the same Java twice.

## [2.4.0] - 2026-12-16

### Added

- Update the server engine to the newest build of the same Minecraft version (Paper, Purpur, Folia, Velocity, BungeeCord) from the instance **Settings** tab. The new file is verified against the provider's checksum, an instance backup can be made first, and the previous build can be restored.
- Changelog page in the sidebar and a "What's new" dialog the first time you start a new version.
- The current build number is shown next to the server version.
- Change the Minecraft version of an existing instance (for example 1.21.4 to 1.21.8) from the engine card, with an optional backup first. Going to an older version shows a warning, and the previous jar can be restored.
- A **Backups** card in the instance settings lists your backups and restores one with a click. The replaced instance folder is kept in `backups/_before-restore`, and a broken archive changes nothing.
- Official Paper and Velocity logos next to matching instances, loaded unmodified from PaperMC's servers under their art-asset terms. They can be turned off in **Settings**.
- Screenshots in the README and automated tests for the core logic and the interface.
- Drag instances in the sidebar to put them in the order you like. Right-click an instance for a menu: open, start/stop, open folder, settings, and move to top, up, down or bottom.
- Syntax colors in the editor for JSON, YAML and `.properties` files; the line with a syntax error is highlighted.
- Choose which servers a proxy links to instead of linking all of them. The choice is remembered.

### Changed

- The **Start** and **Stop** buttons follow the server state: while it runs, Stop is red and Start is greyed out; while it is stopped, Start is green and Stop is greyed out.
- In the **Errors** tab every error is marked red by severity and is attributed to any installed plugin (orange tag), not only to the plugin under test (red tag). Errors that cannot be attributed keep a grey tag.

### Fixed

- Linking a proxy no longer breaks `velocity.toml` when an instance name contains a dot, such as `Paper-1.21.4`.
- Starting a second copy of the app on the same data folder (for example an installed copy and a development build) is refused with a clear message instead of risking damaged instance data and Chromium cache errors.
- The file list in the **Files** tab now scrolls when it has more entries than fit in the window.
- The **New instance** button no longer shows a doubled plus sign.

## [2.0.0] - 2026-12-13

### Added

- Server instances (Paper, Purpur, Folia) and proxies (Velocity, BungeeCord), each with its own console.
- Choose the engine and version; an empty name becomes `Paper-1.21.8`.
- File browser with a context menu, drag and drop of plugins, and backups of whole instances.
- Editor with live syntax checking for YAML and JSON files.
- Plugin deploy (manual or automatic copy of your build), error tracking attributed to your plugin, JVM flag presets and a remote debug port.
- Automatic Java detection or download of Zulu JDK.
- English and Polish interface, with support for custom languages.
- Updates from GitHub Releases.

### Security

- Downloads only over HTTPS from trusted hosts and verified against the provider's checksum.
- Updates are verified against the checksum GitHub publishes for the release.
- Sandboxed window, DevTools disabled in installed builds, limited external links.
