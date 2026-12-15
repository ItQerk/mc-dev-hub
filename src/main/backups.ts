import fs from 'node:fs';
import path from 'node:path';
import extract from 'extract-zip';
import type { BackupInfo } from '../shared/types';

/** Lists the .zip backups in a folder, newest first. */
export function listBackups(dir: string): BackupInfo[] {
  let names: string[];
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names
    .filter(n => n.toLowerCase().endsWith('.zip'))
    .map(n => { const st = fs.statSync(path.join(dir, n)); return { name: n, size: st.size, mtime: st.mtimeMs }; })
    .sort((a, b) => b.mtime - a.mtime);
}

export interface RestoreOptions {
  /** Backup archive (created by the app: contains a top-level folder named like the instance) */
  zip: string;
  /** The instance folder that gets replaced */
  instDir: string;
  /** Where the replaced folder is kept (only the most recent copy is retained) */
  holdDir: string;
}

/**
 * Restores an instance from a backup. The archive is extracted next to the instance first (so a broken
 * archive changes nothing), then the current folder is moved to `holdDir` and the restored one takes its place.
 */
export async function restoreBackup({ zip, instDir, holdDir }: RestoreOptions): Promise<void> {
  const parent = path.dirname(instDir);
  const tmp = path.join(parent, `.restore-${Date.now()}`);
  try {
    await extract(zip, { dir: tmp });
    const inner = path.join(tmp, path.basename(instDir));
    const root = fs.existsSync(inner) && fs.statSync(inner).isDirectory() ? inner : tmp;
    if (!fs.existsSync(path.join(root, 'server.jar'))) throw new Error('Not a valid instance backup (server.jar is missing)');

    fs.mkdirSync(holdDir, { recursive: true });
    for (const old of fs.readdirSync(holdDir).filter(n => n.startsWith('before-restore-'))) fs.rmSync(path.join(holdDir, old), { recursive: true, force: true });
    const held = path.join(holdDir, `before-restore-${Date.now()}`);
    fs.renameSync(instDir, held);
    try { fs.renameSync(root, instDir); }
    catch (e) { fs.renameSync(held, instDir); throw e; }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
