import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanEnv, isDownloadAllowed, isExternalAllowed, parseDigest, parseSums, sha256File } from '../src/main/security';

describe('security helpers', () => {
  it('allows only https downloads from trusted hosts', () => {
    expect(isDownloadAllowed('https://fill-data.papermc.io/v1/objects/x/paper.jar')).toBe(true);
    expect(isDownloadAllowed('https://cdn.azul.com/zulu/x.zip')).toBe(true);
    expect(isDownloadAllowed('http://fill.papermc.io/x')).toBe(false);
    expect(isDownloadAllowed('https://evilpapermc.io/x')).toBe(false);
    expect(isDownloadAllowed('https://papermc.io.evil.com/x')).toBe(false);
  });

  it('limits external links to the allowlist', () => {
    expect(isExternalAllowed('https://github.com/ItQerk')).toBe(true);
    expect(isExternalAllowed('https://githubx.com/')).toBe(false);
    expect(isExternalAllowed('file:///c:/windows/system32/calc.exe')).toBe(false);
  });

  it('parses GitHub digests and sha256sum files', () => {
    expect(parseDigest('sha256:' + 'a'.repeat(64))).toBe('a'.repeat(64));
    expect(parseDigest('md5:abc')).toBeNull();
    expect(parseDigest(undefined)).toBeNull();
    const sums = parseSums(`${'b'.repeat(64)}  Setup-1.exe\n${'C'.repeat(64)} *other.exe\n`);
    expect(sums.get('Setup-1.exe')).toBe('b'.repeat(64));
    expect(sums.get('other.exe')).toBe('c'.repeat(64));
  });

  it('does not pass secrets to server processes', () => {
    process.env.GH_TOKEN = 'secret';
    const env = cleanEnv();
    expect(env).not.toHaveProperty('GH_TOKEN');
    expect(Object.keys(env).map(k => k.toLowerCase())).toContain('path');
  });

  it('hashes files with SHA-256', async () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-')), 'h.txt');
    fs.writeFileSync(f, 'hello');
    expect(await sha256File(f)).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  });
});
