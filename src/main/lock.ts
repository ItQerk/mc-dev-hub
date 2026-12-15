import fs from 'node:fs';

const alive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
};

/**
 * Takes a lock file in the data folder so that only one running copy (installed or development build)
 * uses it. Returns false when another live process already holds the lock.
 */
export function acquireDataLock(file: string): boolean {
  try {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid > 0 && pid !== process.pid && alive(pid)) return false;
  } catch { /* no lock file yet */ }
  fs.writeFileSync(file, String(process.pid));
  return true;
}

export function releaseDataLock(file: string): void {
  try { if (Number(fs.readFileSync(file, 'utf8')) === process.pid) fs.rmSync(file); } catch { /* already gone */ }
}
