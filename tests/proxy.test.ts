import { describe, expect, it } from 'vitest';
import { linkBungee, linkVelocity } from '../src/main/proxy';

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

  it('sets legacy forwarding and offline mode, clears forced hosts and keeps the rest', () => {
    expect(out).toContain('player-info-forwarding-mode = "legacy"');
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
