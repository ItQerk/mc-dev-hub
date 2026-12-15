export interface Credit {
  name: string;
  license?: string;
  url: string;
  note?: string;
}

/** Libraries shipped inside the application. */
export const BUNDLED: Credit[] = [
  { name: 'Electron', license: 'MIT', url: 'https://www.electronjs.org' },
  { name: 'electron-updater', license: 'MIT', url: 'https://github.com/electron-userland/electron-builder' },
  { name: 'archiver', license: 'MIT', url: 'https://github.com/archiverjs/node-archiver' },
  { name: 'yaml', license: 'ISC', url: 'https://github.com/eemeli/yaml' },
  { name: 'fflate', license: 'MIT', url: 'https://github.com/101arrowz/fflate' },
  { name: 'extract-zip', license: 'BSD-2-Clause', url: 'https://github.com/max-mapper/extract-zip' },
];

/** Build tools (not shipped with the application). */
export const BUILD_TOOLS: Credit[] = [
  { name: 'electron-builder', license: 'MIT', url: 'https://www.electron.build' },
  { name: 'esbuild', license: 'MIT', url: 'https://esbuild.github.io' },
  { name: 'TypeScript', license: 'Apache-2.0', url: 'https://www.typescriptlang.org' },
  { name: 'Vitest', license: 'MIT', url: 'https://vitest.dev' },
  { name: 'Playwright', license: 'Apache-2.0', url: 'https://playwright.dev' },
];

/** Third-party software fetched on demand from the official sources. Not bundled or redistributed. */
export const DOWNLOADED: Credit[] = [
  { name: 'Paper, Folia, Velocity', url: 'https://papermc.io', note: 'PaperMC' },
  { name: 'Purpur', url: 'https://purpurmc.org' },
  { name: 'BungeeCord', url: 'https://www.spigotmc.org', note: 'SpigotMC / md_5' },
  { name: 'Zulu JDK', url: 'https://www.azul.com/downloads/', note: 'Azul Systems' },
  { name: "Aikar's JVM flags", url: 'https://docs.papermc.io/paper/aikars-flags', note: 'flag set by Aikar' },
];
