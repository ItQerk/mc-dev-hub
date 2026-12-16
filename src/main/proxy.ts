export interface LinkTarget {
  name: string;
  port: string | number;
}

/** A JSON string is also a valid TOML basic string and YAML double-quoted scalar. */
const q = (s: string): string => JSON.stringify(s);

/**
 * Rewrites velocity.toml so the proxy connects to exactly these servers (the first one is the default),
 * with legacy forwarding and offline mode for local development. Names are quoted because they may contain dots.
 */
export function linkVelocity(text: string, servers: LinkTarget[]): string {
  const list = servers.map(s => `${q(s.name)} = ${q(`127.0.0.1:${s.port}`)}`).join('\n');
  return text
    .replace(/\[servers][\s\S]*?(?=\n\[)/, () => `[servers]\n${list}\n\ntry = [${q(servers[0]!.name)}]\n`)
    .replace(/\[forced-hosts][\s\S]*?(?=\n\[)/, () => '[forced-hosts]\n')
    .replace(/^player-info-forwarding-mode\s*=.*$/m, () => 'player-info-forwarding-mode = "legacy"')
    .replace(/^online-mode\s*=.*$/m, () => 'online-mode = false');
}

/** Same for BungeeCord's config.yml. */
export function linkBungee(text: string, servers: LinkTarget[]): string {
  const list = servers.map(s => `  ${q(s.name)}:\n    motd: ${q(s.name)}\n    address: ${q(`127.0.0.1:${s.port}`)}\n    restricted: false\n`).join('');
  return text
    .replace(/^servers:[\s\S]*?(?=^\S)/m, () => 'servers:\n' + list)
    .replace(/priorities:\s*\n(\s*- .*\n?)+/, () => `priorities:\n  - ${q(servers[0]!.name)}\n`)
    .replace(/ip_forward:\s*\w+/, () => 'ip_forward: true')
    .replace(/online_mode:\s*\w+/, () => 'online_mode: false');
}
