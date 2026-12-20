import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import YAML from 'yaml';
import type { JarInfo, PluginStatus } from '../shared/types';

/** Reads size, time, SHA-256 and the name/version from plugin.yml (or paper-plugin.yml) of a plugin jar. */
export function describeJar(jarPath: string): JarInfo | null {
  try {
    const buf = fs.readFileSync(jarPath), st = fs.statSync(jarPath);
    let name: string | null = null, version: string | null = null;
    try {
      const files = unzipSync(new Uint8Array(buf), { filter: f => f.name === 'plugin.yml' || f.name === 'paper-plugin.yml' });
      const raw = files['paper-plugin.yml'] ?? files['plugin.yml'];
      if (raw) {
        const y = YAML.parse(strFromU8(raw)) as { name?: unknown; version?: unknown } | null;
        if (typeof y?.name === 'string') name = y.name;
        if (y?.version !== undefined && y.version !== null) version = String(y.version);
      }
    } catch { /* not a readable plugin jar */ }
    return { file: path.basename(jarPath), name, version, size: st.size, mtime: st.mtimeMs, sha256: createHash('sha256').update(buf).digest('hex') };
  } catch { return null; }
}

/** Compares your build (the configured plugin jar) with the copy in the server's plugins folder. */
export function pluginStatus(pluginJar: string, pluginsDir: string): PluginStatus {
  if (!pluginJar) return { state: 'none', path: '', build: null, deployed: null };
  const build = describeJar(pluginJar);
  if (!build) return { state: 'missing-build', path: pluginJar, build: null, deployed: null };
  const deployed = describeJar(path.join(pluginsDir, path.basename(pluginJar)));
  const state = !deployed ? 'not-deployed' : deployed.sha256 === build.sha256 ? 'up-to-date' : 'different';
  return { state, path: pluginJar, build, deployed };
}
