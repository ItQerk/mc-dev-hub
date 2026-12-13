# Third-party notices and sources

MC Dev Hub itself is licensed under GPL-3.0-or-later (see `LICENSE`). All libraries listed below use licenses
(MIT, ISC) that are compatible with it.

MC Dev Hub is an unofficial tool. It is not approved by or associated with Mojang Studios or Microsoft.
Minecraft is a trademark of Mojang Studios.

## Assets

- All icons are original inline SVG drawings made for this project (`src/renderer/dom.ts`).
- The application icon (`build/icon.png`) was generated for this project.
- No third-party images, fonts or sounds are bundled. The interface uses system fonts.
- Contributor avatars are loaded from GitHub (`avatars.githubusercontent.com`) only while the About page is open.

**Rule for contributors:** do not add images, fonts, icons or sounds unless they are your own work or their license
allows redistribution. If you add one, list its author, source URL and license in this file.

## Libraries shipped with the application

| Package | License | Source |
| --- | --- | --- |
| Electron | MIT | https://www.electronjs.org |
| electron-updater | MIT | https://github.com/electron-userland/electron-builder |
| archiver | MIT | https://github.com/archiverjs/node-archiver |
| yaml | ISC | https://github.com/eemeli/yaml |
| fflate | MIT | https://github.com/101arrowz/fflate |

Transitive dependencies keep their own licenses (see `node_modules/*/LICENSE` after `npm install`).

## Build tools (not shipped)

electron-builder (MIT), esbuild (MIT), TypeScript (Apache-2.0).

## Software downloaded on demand (not bundled or redistributed)

The application downloads these from their official sources when you ask for them. Their own licenses apply.

- Paper, Folia, Velocity - https://papermc.io
- Purpur - https://purpurmc.org
- BungeeCord - https://www.spigotmc.org
- Zulu JDK - https://www.azul.com/downloads/
- Aikar's JVM flags (flag set used as a startup preset) - https://docs.papermc.io/paper/aikars-flags
