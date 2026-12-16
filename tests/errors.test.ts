import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ErrorTracker, readPluginIdentity } from '../src/main/errors';
import type { ErrorEntry, Instance } from '../src/shared/types';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-err-'));
const jar = path.join(tmp, 'MyPlugin.jar');
fs.writeFileSync(jar, zipSync({ 'plugin.yml': strToU8('name: MyPlugin\nversion: 1.0\nmain: com.itqerk.myplugin.MyPlugin\n') }));
const inst = { id: 'a1', name: 'test', pluginJar: jar } as Instance;

describe('plugin identity', () => {
  it('reads name and package from plugin.yml', () => {
    expect(readPluginIdentity(jar)).toEqual({ name: 'MyPlugin', pkg: 'com.itqerk.myplugin', jar: 'MyPlugin.jar' });
    expect(readPluginIdentity(path.join(tmp, 'missing.jar'))).toBeNull();
  });
});

describe('error tracker', () => {
  it('detects errors, attributes them to the plugin and stores them', () => {
    const seen: ErrorEntry[] = [];
    const tracker = new ErrorTracker(path.join(tmp, 'logs'), (_id, e) => seen.push(e));
    tracker.feed(inst, '[12:00:00 INFO]: Done!\n[12:00:01 ERROR]: Error occurred while enabling MyPlugin v1.0\njava.lang.NullPointerException: x\n\tat com.itqerk.myplugin.MyPlugin.onEnable(MyPlugin.java:12)\n\tat org.bukkit.plugin.java.JavaPlugin.setEnabled(JavaPlugin.java:279)\n[12:00:02 INFO]: next\n');
    tracker.feed(inst, '[12:00:03] [Server thread/ERROR]: Could not pass event X to Other v2\njava.lang.IllegalStateException: boom\n\tat com.other.Thing.run(Thing.java:1)\n');
    tracker.feed(inst, '[12:00:04 ERROR]: [MyPlugin] Failed to load config\n[12:00:05 WARN]: only a warning\n');
    tracker.feed(inst, '[12:00:06 INFO]: part'); tracker.feed(inst, 'ial line\n');
    tracker.finish(inst);

    expect(seen.map(e => `${e.source}:${e.plugin}`)).toEqual(['plugin:MyPlugin', 'server:null', 'plugin:MyPlugin']);
    expect(seen[0]!.lines).toHaveLength(4);
    expect(tracker.list(inst)).toHaveLength(3);
    expect(tracker.count(inst)).toBe(2);
    expect(fs.readFileSync(path.join(tmp, 'logs', 'test', 'errors.log'), 'utf8')).toContain('PLUGIN MyPlugin');
    tracker.clear(inst);
    expect(tracker.list(inst)).toHaveLength(0);
  });
});

describe('attribution to other installed plugins', () => {
  const plugins = path.join(tmp, 'plugins');
  fs.mkdirSync(plugins, { recursive: true });
  fs.writeFileSync(path.join(plugins, 'Other.jar'), zipSync({ 'plugin.yml': strToU8('name: OtherPlugin\nmain: com.other.thing.Main\n') }));
  fs.writeFileSync(path.join(plugins, 'Generic.jar'), zipSync({ 'plugin.yml': strToU8('name: Generic\nmain: net.Main\n') }));
  const run = (text: string, i: Instance): ErrorEntry[] => {
    const seen: ErrorEntry[] = [];
    const tracker = new ErrorTracker(path.join(tmp, 'logs2'), (_id, e) => seen.push(e), () => plugins);
    tracker.feed(i, text);
    tracker.finish(i);
    return seen;
  };

  it('marks errors of another installed plugin as "other", not as "server"', () => {
    const [e] = run('[12:00:00 ERROR]: Could not pass event PlayerJoinEvent to OtherPlugin v2.0\njava.lang.IllegalStateException: boom\n\tat com.other.thing.Listener.onJoin(Listener.java:12)\n', inst);
    expect(e).toMatchObject({ source: 'other', plugin: 'OtherPlugin' });
  });

  it('works without a plugin under test', () => {
    const [e] = run('[12:00:00 ERROR]: oops\njava.lang.RuntimeException: x\n\tat com.other.thing.Main.onEnable(Main.java:3)\n', { ...inst, pluginJar: '' } as Instance);
    expect(e).toMatchObject({ source: 'other', plugin: 'OtherPlugin' });
  });

  it('prefers the plugin under test when both match', () => {
    const [e] = run('[12:00:00 ERROR]: [MyPlugin] failed\njava.lang.RuntimeException: x\n\tat com.itqerk.myplugin.A.run(A.java:1)\n\tat com.other.thing.Main.call(Main.java:3)\n', inst);
    expect(e).toMatchObject({ source: 'plugin', plugin: 'MyPlugin' });
  });

  it('never blames a plugin for server frames, even if its package is too generic', () => {
    expect(readPluginIdentity(path.join(plugins, 'Generic.jar'))?.pkg).toBe('');
    const [e] = run('[12:00:00 ERROR]: Exception ticking world\njava.lang.NullPointerException: x\n\tat net.minecraft.server.level.ServerLevel.tick(ServerLevel.java:100)\n', inst);
    expect(e).toMatchObject({ source: 'server', plugin: null });
  });
});

