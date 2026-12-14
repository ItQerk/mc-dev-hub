# Changelog

All notable changes to MC Dev Hub are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- The file list in the **Files** tab now scrolls when it has more entries than fit in the window.
- The **New instance** button no longer shows a doubled plus sign.

## [2.2.0] - 2026-12-14

### Added

- Update the server engine to the newest build of the same Minecraft version (Paper, Purpur, Folia, Velocity, BungeeCord) from the instance **Settings** tab. The new file is verified against the provider's checksum, an instance backup can be made first, and the previous build can be restored.
- Changelog page in the sidebar and a "What's new" dialog the first time you start a new version.
- The current build number is shown next to the server version.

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
