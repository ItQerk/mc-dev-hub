import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import archiver from 'archiver';
import { describe, expect, it } from 'vitest';
import { listBackups, restoreBackup } from '../src/main/backups';

function zipDir(src: string, dest: string, inner: string): Promise<void> {
  return new Promise((res, rej) => {
    const out = fs.createWriteStream(dest), a = archiver('zip');
    out.on('close', () => res()); a.on('error', rej); a.pipe(out); a.directory(src, inner); void a.finalize();
  });
}

function setup(): { root: string; inst: string; bk: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-bk-'));
  const inst = path.join(root, 'instances', 'Paper-1');
  const bk = path.join(root, 'backups', 'Paper-1');
  fs.mkdirSync(path.join(inst, 'plugins'), { recursive: true });
  fs.mkdirSync(bk, { recursive: true });
  fs.writeFileSync(path.join(inst, 'server.jar'), 'jar-v1');
  fs.writeFileSync(path.join(inst, 'plugins', 'a.yml'), 'v: 1');
  return { root, inst, bk };
}

describe('backups', () => {
  it('lists zip files newest first', () => {
    const { bk } = setup();
    fs.writeFileSync(path.join(bk, 'old.zip'), 'x'); fs.utimesSync(path.join(bk, 'old.zip'), 1, 1);
    fs.writeFileSync(path.join(bk, 'new.zip'), 'x');
    fs.writeFileSync(path.join(bk, 'note.txt'), 'x');
    expect(listBackups(bk).map(b => b.name)).toEqual(['new.zip', 'old.zip']);
    expect(listBackups(path.join(bk, 'missing'))).toEqual([]);
  });

  it('restores an instance and keeps the replaced folder', async () => {
    const { inst, bk } = setup();
    const zip = path.join(bk, 'b.zip');
    await zipDir(inst, zip, 'Paper-1');
    fs.writeFileSync(path.join(inst, 'server.jar'), 'jar-v2');
    fs.writeFileSync(path.join(inst, 'plugins', 'a.yml'), 'v: 2');
    fs.writeFileSync(path.join(inst, 'extra.txt'), 'new file');

    await restoreBackup({ zip, instDir: inst, holdDir: path.join(bk, '_before-restore') });

    expect(fs.readFileSync(path.join(inst, 'server.jar'), 'utf8')).toBe('jar-v1');
    expect(fs.readFileSync(path.join(inst, 'plugins', 'a.yml'), 'utf8')).toBe('v: 1');
    expect(fs.existsSync(path.join(inst, 'extra.txt'))).toBe(false);
    const held = fs.readdirSync(path.join(bk, '_before-restore'));
    expect(held).toHaveLength(1);
    expect(fs.readFileSync(path.join(bk, '_before-restore', held[0]!, 'server.jar'), 'utf8')).toBe('jar-v2');
    expect(fs.readdirSync(path.dirname(inst)).filter(n => n.startsWith('.restore-'))).toEqual([]);
  });

  it('leaves the instance untouched when the archive is broken', async () => {
    const { inst, bk } = setup();
    const zip = path.join(bk, 'bad.zip');
    fs.writeFileSync(zip, 'this is not a zip');
    await expect(restoreBackup({ zip, instDir: inst, holdDir: path.join(bk, '_before-restore') })).rejects.toThrow();
    expect(fs.readFileSync(path.join(inst, 'server.jar'), 'utf8')).toBe('jar-v1');
    expect(fs.readdirSync(path.dirname(inst)).filter(n => n.startsWith('.restore-'))).toEqual([]);
  });

  it('rejects archives that are not instance backups', async () => {
    const { root, inst, bk } = setup();
    const other = path.join(root, 'other'); fs.mkdirSync(other); fs.writeFileSync(path.join(other, 'readme.txt'), 'x');
    const zip = path.join(bk, 'other.zip');
    await zipDir(other, zip, 'other');
    await expect(restoreBackup({ zip, instDir: inst, holdDir: path.join(bk, '_before-restore') })).rejects.toThrow(/server\.jar/);
    expect(fs.existsSync(path.join(inst, 'server.jar'))).toBe(true);
  });
});
