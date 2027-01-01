import crypto from 'node:crypto';
import fs from 'node:fs';
import { DOWNLOAD_HOSTS, EXTERNAL_HOSTS } from '../shared/constants';

export type HashAlgo = 'sha256' | 'sha512' | 'sha1' | 'md5';

export interface Expected {
  algo: HashAlgo;
  hex: string;
}

const hostIn = (host: string, list: readonly string[]): boolean =>
  list.some(s => host === s || host.endsWith('.' + s));

/** True for https URLs on a host we trust to download files from. */
export function isDownloadAllowed(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && hostIn(u.hostname, DOWNLOAD_HOSTS); } catch { return false; }
}

/** True for https URLs the app may open in the system browser. */
export function isExternalAllowed(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && hostIn(u.hostname, EXTERNAL_HOSTS); } catch { return false; }
}

export const newHash = (algo: HashAlgo): crypto.Hash => crypto.createHash(algo);

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('error', reject).on('end', () => resolve(h.digest('hex')));
  });
}

/** Parses "sha256:abcd..." as returned in GitHub's asset "digest" field. */
export function parseDigest(digest: unknown): string | null {
  const m = /^sha256:([0-9a-f]{64})$/i.exec(String(digest ?? ''));
  return m ? m[1]!.toLowerCase() : null;
}

/** Parses a sha256sum-style file ("<hex>  <name>") into a name -> hash map. */
export function parseSums(text: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (m) map.set(m[2]!, m[1]!.toLowerCase());
  }
  return map;
}

const ENV_ALLOW = new Set(['path', 'pathext', 'systemroot', 'windir', 'comspec', 'temp', 'tmp', 'home', 'homedrive', 'homepath',
  'userprofile', 'lang', 'lc_all', 'java_home', 'processor_architecture', 'number_of_processors', 'os']);

/** Environment passed to server processes: only what Java needs, so tokens and secrets are not inherited. */
export function cleanEnv(): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (ENV_ALLOW.has(k.toLowerCase())) out[k] = v;
  return out;
}
