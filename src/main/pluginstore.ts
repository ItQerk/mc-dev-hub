import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** A file name that is safe to create inside the plugins folder (no path parts, always .jar). */
export function safeJarName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '').replace(/[^\w.+()-]/g, '_').replace(/^\.+/, '_') || 'plugin';
  return base.toLowerCase().endsWith('.jar') ? base : `${base}.jar`;
}

export function sha512File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha512');
    fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

const hashCache = new Map<string, { mtime: number; size: number; hash: string }>();

/** SHA-512 of a file, remembered while the file's size and modification time stay the same. */
export async function cachedSha512(file: string): Promise<string> {
  const st = fs.statSync(file);
  const hit = hashCache.get(file);
  if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.hash;
  const hash = await sha512File(file);
  hashCache.set(file, { mtime: st.mtimeMs, size: st.size, hash });
  return hash;
}

export interface PlaceOptions {
  file: { url: string; filename: string; sha512: string; size?: number };
  destDir: string;
  /** Plugin folders of other instances that may already hold the same file */
  searchDirs: string[];
  /** Shared cache of every plugin file downloaded so far, named <sha512>.jar */
  cacheDir: string;
  /** Downloads `url` to `dest` (the real one checks the host and the SHA-512 itself) */
  download: (url: string, dest: string, sha512: string) => Promise<void>;
}

export interface PlaceResult {
  file: string;
  how: 'present' | 'copied' | 'downloaded';
  /** Folder the file was copied from */
  from?: string;
}

async function findSource(o: PlaceOptions, want: string): Promise<string | null> {
  const cached = path.join(o.cacheDir, `${want}.jar`);
  if (fs.existsSync(cached) && (await cachedSha512(cached)) === want) return cached;
  for (const dir of o.searchDirs) {
    let names: string[];
    try { names = fs.readdirSync(dir).filter(n => n.toLowerCase().endsWith('.jar')); } catch { continue; }
    for (const n of names) {
      const p = path.join(dir, n);
      try {
        if (o.file.size !== undefined && fs.statSync(p).size !== o.file.size) continue;
        if ((await cachedSha512(p)) === want) return p;
      } catch { /* unreadable file, skip it */ }
    }
  }
  return null;
}

/**
 * Puts a plugin jar into `destDir`. An identical file that already exists on this computer (shared cache or another
 * instance) is copied instead of downloaded. Whatever ends up on disk is checked against the expected SHA-512
 * before it replaces anything; on a mismatch nothing is left behind.
 */
export async function placeJar(o: PlaceOptions): Promise<PlaceResult> {
  const name = safeJarName(o.file.filename), dest = path.join(o.destDir, name), part = `${dest}.part`;
  const want = o.file.sha512.toLowerCase();
  fs.mkdirSync(o.destDir, { recursive: true });
  if (fs.existsSync(dest) && (await cachedSha512(dest)) === want) return { file: name, how: 'present' };

  let how: PlaceResult['how'] = 'downloaded', from: string | undefined;
  try {
    const source = await findSource(o, want);
    if (source) {
      fs.copyFileSync(source, part);
      if ((await sha512File(part)) === want) { how = 'copied'; from = path.dirname(source); }
      else fs.rmSync(part, { force: true });
    }
    if (how !== 'copied') {
      await o.download(o.file.url, part, want);
      if ((await sha512File(part)) !== want) throw new Error('Checksum mismatch');
    }
    fs.renameSync(part, dest);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw e;
  }
  if (how === 'downloaded') {
    fs.mkdirSync(o.cacheDir, { recursive: true });
    const cached = path.join(o.cacheDir, `${want}.jar`);
    if (!fs.existsSync(cached)) fs.copyFileSync(dest, cached);
  }
  return { file: name, how, from };
}

export interface BackupEntry {
  /** File name inside the backup folder */
  backup: string;
  /** Name the jar had in plugins/ */
  original: string;
  /** Name of the jar that replaced it */
  replacedBy?: string;
  time: number;
}

const indexOf = (dir: string): string => path.join(dir, 'index.json');

export function readBackups(dir: string): BackupEntry[] {
  try { return JSON.parse(fs.readFileSync(indexOf(dir), 'utf8')) as BackupEntry[]; } catch { return []; }
}

function writeBackups(dir: string, list: BackupEntry[]): void {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(indexOf(dir), JSON.stringify(list, null, 2));
}

/** Moves a jar out of plugins/ into the backup folder so a newer one can take its place. */
export function backupJar(pluginsDir: string, backupDir: string, file: string): BackupEntry {
  const time = Date.now();
  const entry: BackupEntry = { backup: `${file}.${time}`, original: file, time };
  fs.mkdirSync(backupDir, { recursive: true });
  fs.renameSync(path.join(pluginsDir, file), path.join(backupDir, entry.backup));
  writeBackups(backupDir, [...readBackups(backupDir), entry]);
  return entry;
}

export function markReplaced(backupDir: string, entry: BackupEntry, replacedBy: string): void {
  writeBackups(backupDir, readBackups(backupDir).map(e => (e.backup === entry.backup ? { ...e, replacedBy } : e)));
}

/** Undoes backupJar when the replacement failed. */
export function restoreBackupEntry(pluginsDir: string, backupDir: string, entry: BackupEntry): void {
  fs.renameSync(path.join(backupDir, entry.backup), path.join(pluginsDir, entry.original));
  writeBackups(backupDir, readBackups(backupDir).filter(e => e.backup !== entry.backup));
}

const latestFor = (backupDir: string, current: string): BackupEntry | undefined =>
  readBackups(backupDir).filter(e => e.replacedBy === current && fs.existsSync(path.join(backupDir, e.backup))).sort((a, b) => b.time - a.time)[0];

export const hasRollback = (backupDir: string, current: string): boolean => latestFor(backupDir, current) !== undefined;

/** Brings back the jar that `current` replaced. The current jar is kept in the backup folder, not deleted. */
export function rollbackJar(pluginsDir: string, backupDir: string, current: string): BackupEntry {
  const entry = latestFor(backupDir, current);
  if (!entry) throw new Error('Nothing to restore');
  fs.renameSync(path.join(pluginsDir, current), path.join(backupDir, `${current}.undone.${Date.now()}`));
  fs.renameSync(path.join(backupDir, entry.backup), path.join(pluginsDir, entry.original));
  writeBackups(backupDir, readBackups(backupDir).filter(e => e.backup !== entry.backup));
  return entry;
}
