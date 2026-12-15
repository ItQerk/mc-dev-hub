import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { acquireDataLock, releaseDataLock } from '../src/main/lock';

describe('data folder lock', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-lock-')), '.lock');

  it('is taken, re-taken by the same process and released', () => {
    expect(acquireDataLock(file)).toBe(true);
    expect(acquireDataLock(file)).toBe(true);
    releaseDataLock(file);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('refuses while another live process holds it and takes over a stale lock', async () => {
    const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { stdio: 'ignore' });
    fs.writeFileSync(file, String(other.pid));
    expect(acquireDataLock(file)).toBe(false);
    other.kill();
    await new Promise(r => other.once('exit', r));
    expect(acquireDataLock(file)).toBe(true);
    releaseDataLock(file);
  });
});
