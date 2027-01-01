import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { backupJar, hasRollback, markReplaced, placeJar, readBackups, rollbackJar, safeJarName, type PlaceOptions } from '../src/main/pluginstore';

const sha512 = (b: Buffer | string): string => createHash('sha512').update(b).digest('hex');
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-ps-'));

function setup(content = 'plugin-bytes') {
  const root = tmp();
  const dirs = { dest: path.join(root, 'a', 'plugins'), other: path.join(root, 'b', 'plugins'), cache: path.join(root, 'cache') };
  fs.mkdirSync(dirs.other, { recursive: true });
  const downloads: string[] = [];
  const opts = (body: string = content, extra: Partial<PlaceOptions> = {}): PlaceOptions => ({
    file: { url: 'https://cdn.modrinth.com/x.jar', filename: 'X-1.0.jar', sha512: sha512(content), size: Buffer.byteLength(content) },
    destDir: dirs.dest, searchDirs: [dirs.other], cacheDir: dirs.cache,
    download: async (url, dest) => { downloads.push(url); fs.writeFileSync(dest, body); },
    ...extra,
  });
  return { dirs, downloads, opts };
}

describe('file names', () => {
  it('never escapes the plugins folder and always ends in .jar', () => {
    expect(safeJarName('../../evil.jar')).toBe('evil.jar');
    expect(safeJarName('C:\\x\\y\\Plugin 1.2.jar')).toBe('Plugin_1.2.jar');
    expect(safeJarName('noext')).toBe('noext.jar');
    expect(safeJarName('.hidden.jar')).toBe('_hidden.jar');
  });
});

describe('placing a plugin jar', () => {
  it('downloads once, verifies it and stores a copy in the shared cache', async () => {
    const s = setup();
    const r = await placeJar(s.opts());
    expect(r).toEqual({ file: 'X-1.0.jar', how: 'downloaded', from: undefined });
    expect(s.downloads).toHaveLength(1);
    expect(fs.existsSync(path.join(s.dirs.cache, `${sha512('plugin-bytes')}.jar`))).toBe(true);
    expect(fs.readdirSync(s.dirs.dest)).toEqual(['X-1.0.jar']);
  });

  it('copies an identical file from another instance instead of downloading', async () => {
    const s = setup();
    fs.writeFileSync(path.join(s.dirs.other, 'Renamed.jar'), 'plugin-bytes');
    fs.writeFileSync(path.join(s.dirs.other, 'Different.jar'), 'other content!');
    const r = await placeJar(s.opts());
    expect(r).toMatchObject({ how: 'copied', from: s.dirs.other });
    expect(s.downloads).toHaveLength(0);
    expect(fs.readFileSync(path.join(s.dirs.dest, 'X-1.0.jar'), 'utf8')).toBe('plugin-bytes');
  });

  it('copies from the shared cache after the plugin was removed everywhere', async () => {
    const s = setup();
    await placeJar(s.opts());
    fs.rmSync(path.join(s.dirs.dest, 'X-1.0.jar'));
    const again = await placeJar(s.opts());
    expect(again).toMatchObject({ how: 'copied', from: s.dirs.cache });
    expect(s.downloads).toHaveLength(1);
  });

  it('does nothing when the identical file is already in place', async () => {
    const s = setup();
    await placeJar(s.opts());
    expect((await placeJar(s.opts())).how).toBe('present');
  });

  it('rejects a download with the wrong checksum and leaves nothing behind', async () => {
    const s = setup();
    await expect(placeJar(s.opts('tampered content'))).rejects.toThrow(/Checksum/);
    expect(fs.existsSync(s.dirs.dest) ? fs.readdirSync(s.dirs.dest) : []).toEqual([]);
    expect(fs.existsSync(s.dirs.cache) ? fs.readdirSync(s.dirs.cache) : []).toEqual([]);
  });

  it('ignores a damaged cache entry and downloads again', async () => {
    const s = setup();
    fs.mkdirSync(s.dirs.cache, { recursive: true });
    fs.writeFileSync(path.join(s.dirs.cache, `${sha512('plugin-bytes')}.jar`), 'corrupt');
    expect((await placeJar(s.opts())).how).toBe('downloaded');
  });
});

describe('replacing a plugin and rolling back', () => {
  it('keeps the old jar and brings it back on request', () => {
    const root = tmp(), plugins = path.join(root, 'plugins'), backups = path.join(root, 'plugin-backups');
    fs.mkdirSync(plugins);
    fs.writeFileSync(path.join(plugins, 'Old-1.0.jar'), 'old');
    const entry = backupJar(plugins, backups, 'Old-1.0.jar');
    expect(fs.existsSync(path.join(plugins, 'Old-1.0.jar'))).toBe(false);
    fs.writeFileSync(path.join(plugins, 'New-2.0.jar'), 'new');
    markReplaced(backups, entry, 'New-2.0.jar');
    expect(hasRollback(backups, 'New-2.0.jar')).toBe(true);
    expect(hasRollback(backups, 'Other.jar')).toBe(false);

    rollbackJar(plugins, backups, 'New-2.0.jar');
    expect(fs.readFileSync(path.join(plugins, 'Old-1.0.jar'), 'utf8')).toBe('old');
    expect(fs.existsSync(path.join(plugins, 'New-2.0.jar'))).toBe(false);
    expect(fs.readdirSync(backups).some(n => n.startsWith('New-2.0.jar.undone.'))).toBe(true);
    expect(readBackups(backups)).toEqual([]);
    expect(() => rollbackJar(plugins, backups, 'New-2.0.jar')).toThrow();
  });
});
