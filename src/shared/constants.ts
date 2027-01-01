import type { Engine } from './types';

export const REPO_OWNER = 'ItQerk';
export const REPO_NAME = 'mc-dev-hub';
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
export const AUTHOR = { name: 'ItQerk', url: 'https://github.com/ItQerk' } as const;

/** Hosts (and their subdomains) files may be downloaded from. Everything else is refused. */
export const DOWNLOAD_HOSTS: readonly string[] = ['papermc.io', 'purpurmc.org', 'md-5.net', 'azul.com', 'modrinth.com'];

/** Hosts (and their subdomains) the app may open in the system browser. */
export const EXTERNAL_HOSTS: readonly string[] = [
  'github.com', 'aka.ms', 'modrinth.com', 'papermc.io', 'purpurmc.org', 'azul.com', 'md-5.net', 'spigotmc.org',
  'electronjs.org', 'typescriptlang.org', 'esbuild.github.io', 'nodejs.org',
];

export const ENGINE_LABEL: Record<Engine, string> = {
  paper: 'Paper', purpur: 'Purpur', folia: 'Folia', velocity: 'Velocity', bungeecord: 'BungeeCord',
};
