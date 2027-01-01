# Third-party notices and sources

MC Dev Hub itself is licensed under GPL-3.0-or-later (see `LICENSE`). All libraries listed below use licenses
(MIT, ISC) that are compatible with it.

MC Dev Hub is an unofficial tool. It is not approved by or associated with Mojang Studios or Microsoft.
Minecraft is a trademark of Mojang Studios.

## Assets

- All icons are original inline SVG drawings made for this project (`src/renderer/dom.ts`).
- The application icon (`build/icon.png`) was generated for this project.
- No third-party images, fonts or sounds are bundled. The interface uses system fonts. The only third-party artwork are the logos listed below.
- Contributor avatars are loaded from GitHub (`avatars.githubusercontent.com`) only while the About page is open.

**Rule for contributors:** do not add images, fonts, icons or sounds unless they are your own work or their license
allows redistribution. If you add one, list its author, source URL and license in this file.

## Logos

| Logo | Owner | Where it is used | Terms |
| --- | --- | --- | --- |
| PaperMC logomark | PaperMC | Next to Paper instances | https://docs.papermc.io/misc/assets - allowed "to represent Paper-Server in downloads, server selectors, and similar places"; must not be recolored, resized out of proportion, made transparent or modified, and not used as our own branding |
| Velocity logo | PaperMC / Velocity | Next to Velocity instances | https://docs.papermc.io/misc/assets - not edited or recolored (the project's own blue and white variants are chosen by theme); not used in a way that suggests endorsement |

The logos are **not bundled**. They are loaded unmodified from `https://assets.papermc.io/brand/` (the CDN the project
recommends) while the app is open, and can be turned off in Settings. They are shown on a transparent background,
without any branding of ours added to them. Purpur, Folia and BungeeCord have no published logo terms, so the app uses its own
letter icons for them until their owners allow more.

## Libraries shipped with the application

| Package | License | Source |
| --- | --- | --- |
| Electron | MIT | https://www.electronjs.org |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |
| archiver | MIT | https://github.com/archiverjs/node-archiver |
| yaml | ISC | https://github.com/eemeli/yaml |
| fflate | MIT | https://github.com/101arrowz/fflate |
| extract-zip | BSD-2-Clause | https://github.com/max-mapper/extract-zip |

Transitive dependencies keep their own licenses (see `node_modules/*/LICENSE` after `npm install`).

## Build tools (not shipped)

electron-builder (MIT), esbuild (MIT), TypeScript (Apache-2.0), Vitest (MIT), Playwright (Apache-2.0).

## Software downloaded on demand (not bundled or redistributed)

The application downloads these from their official sources when you ask for them. Their own licenses apply.

- Paper, Folia, Velocity - https://papermc.io
- Purpur - https://purpurmc.org
- BungeeCord - https://www.spigotmc.org
- Zulu JDK - https://www.azul.com/downloads/
- Aikar's JVM flags (flag set used as a startup preset) - https://docs.papermc.io/paper/aikars-flags
- Plugins from Modrinth - https://modrinth.com (only plugins you pick in the Plugins tab, downloaded through their public API with an identifying User-Agent and verified against the published SHA-512; each plugin has its own license shown in the search results; project icons are shown straight from cdn.modrinth.com while the Plugins tab is open: they are never stored or bundled, only icons from that host are accepted, and they can be turned off in Settings)
