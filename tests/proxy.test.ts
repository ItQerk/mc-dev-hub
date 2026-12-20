import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { configurePaperProxy, linkBungee, linkVelocity } from '../src/main/proxy';

const VELOCITY = `config-version = "2.7"
bind = "0.0.0.0:25577"
motd = "<#09add3>A Velocity Server"
online-mode = true
player-info-forwarding-mode = "NONE"

[servers]
# Configure your servers here.
lobby = "127.0.0.1:30066"
factions = "127.0.0.1:30067"

# In what order we should try servers when a player logs in.
try = [
    "lobby"
]

[forced-hosts]
"lobby.example.com" = [
    "lobby"
]

[advanced]
compression-threshold = 256
`;

const BUNGEE = `server_connect_timeout: 5000
online_mode: true
disabled_commands:
- disabledcommandhere
servers:
  lobby:
    motd: '&1Just another BungeeCord - Forced Host'
    address: localhost:25565
    restricted: false
listeners:
- query_port: 25577
  forced_hosts:
    pvp.md-5.net: pvp
  priorities:
  - lobby
  host: 0.0.0.0:25577
ip_forward: false
groups:
  md_5:
  - admin
`;

const targets = [{ name: 'Paper-1.21.4', port: 25565 }, { name: 'Purpur-1.21.4', port: '25566' }];

describe('velocity.toml linking', () => {
  const out = linkVelocity(VELOCITY, targets);

  it('lists exactly the chosen servers with quoted names (dots are valid)', () => {
    expect(out).toContain('"Paper-1.21.4" = "127.0.0.1:25565"');
    expect(out).toContain('"Purpur-1.21.4" = "127.0.0.1:25566"');
    expect(out).not.toContain('factions');
    expect(out).toContain('try = ["Paper-1.21.4"]');
  });

  it('sets modern forwarding and offline mode, clears forced hosts and keeps the rest', () => {
    expect(out).toContain('player-info-forwarding-mode = "modern"');
    expect(out).toContain('online-mode = false');
    expect(out).not.toContain('lobby.example.com');
    expect(out).toContain('[advanced]\ncompression-threshold = 256');
    expect(out).toContain('bind = "0.0.0.0:25577"');
  });

  it('uses only the servers it is given', () => {
    expect(linkVelocity(VELOCITY, [targets[1]!])).toContain('try = ["Purpur-1.21.4"]');
  });
});

describe('BungeeCord config.yml linking', () => {
  const out = linkBungee(BUNGEE, targets);

  it('lists exactly the chosen servers and makes the first one the default', () => {
    expect(out).toContain('  "Paper-1.21.4":\n    motd: "Paper-1.21.4"\n    address: "127.0.0.1:25565"');
    expect(out).toContain('  "Purpur-1.21.4":');
    expect(out).not.toContain('localhost:25565');
    expect(out).toContain('priorities:\n  - "Paper-1.21.4"\n');
  });

  it('enables IP forwarding, disables online mode and keeps the rest', () => {
    expect(out).toContain('ip_forward: true');
    expect(out).toContain('online_mode: false');
    expect(out).toContain('listeners:\n- query_port: 25577');
    expect(out).toContain('groups:\n  md_5:\n  - admin');
  });
});

const PAPER_GLOBAL = `_version: 29
proxies:
  bungee-cord:
    # Whether to enable BungeeCord support. This enables receiving forwarded player data and source IPs, and binding
    # to unix domain sockets.
    enabled: false
    # Instructs the server how to handle player UUIDs and data when behind BungeeCord. Always set to match your
    # proxy's \`online-mode\` setting.
    online-mode: true
  # Whether the server should process PROXY Protocol messages.
  proxy-protocol: false
  velocity:
    # Whether the server should accept Velocity Modern Forwarding.
    enabled: true
    online-mode: true
    # The secret string that is shared by your Velocity proxy and this server.
    secret: ''
timings:
  enabled: true
`;

describe('config/paper-global.yml', () => {
  it('enables Velocity modern forwarding with the shared secret and keeps comments and other settings', () => {
    const out = configurePaperProxy(PAPER_GLOBAL, { mode: 'velocity', onlineMode: false, secret: '123456' });
    const y = YAML.parse(out) as { proxies: { velocity: Record<string, unknown>; 'bungee-cord': Record<string, unknown>; 'proxy-protocol': boolean }; timings: { enabled: boolean } };
    expect(y.proxies.velocity).toEqual({ enabled: true, 'online-mode': false, secret: '123456' });
    expect(y.proxies['bungee-cord'].enabled).toBe(false);
    expect(y.proxies['proxy-protocol']).toBe(false);
    expect(y.timings.enabled).toBe(true);
    expect(out).toContain('# The secret string that is shared by your Velocity proxy and this server.');
    expect(out).toContain("secret: '123456'");
  });

  it('enables BungeeCord support and switches Velocity off', () => {
    const y = YAML.parse(configurePaperProxy(PAPER_GLOBAL, { mode: 'bungee', onlineMode: false })) as { proxies: { velocity: { enabled: boolean }; 'bungee-cord': Record<string, unknown> } };
    expect(y.proxies['bungee-cord']).toEqual({ enabled: true, 'online-mode': false });
    expect(y.proxies.velocity.enabled).toBe(false);
  });

  it('creates the proxies section when the file has none', () => {
    const y = YAML.parse(configurePaperProxy('_version: 29\n', { mode: 'velocity', onlineMode: false, secret: 'abc' })) as { proxies: { velocity: { secret: string } } };
    expect(y.proxies.velocity.secret).toBe('abc');
  });
});
