import { app, BrowserWindow, ipcMain, session, shell, dialog } from 'electron';
import { spawn, execFile } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import archiver from 'archiver';
import { randomBytes } from 'node:crypto';
import type { AppUpdater, UpdateDownloadedEvent } from 'electron-updater';
import type { InstallResult, InstalledPlugin, PluginVersionRef, AppSettings, ContributorsResult, Engine, EngineCheck, EventMap, FileEntry, Instance, InvokeMap, JavaInfo, LangEntry, UpdateState } from '../shared/types';
import { ENGINE_LABEL, REPO_NAME, REPO_OWNER, REPO_URL } from '../shared/constants';
import { listBackups, restoreBackup } from './backups';
import { ErrorTracker } from './errors';
import { Modrinth, ModrinthError, primaryFile, safeIconUrl, type MrVersion } from './modrinth';
import { backupJar, cachedSha512, hasRollback, markReplaced, placeJar, restoreBackupEntry, rollbackJar, safeJarName } from './pluginstore';
import { describeJar, pluginStatus } from './pluginjar';
import { classifyUpdateError } from './updateErrors';
import { cleanGroups, dropUnknownGroups, moveInstance, startOrder, stopOrder } from './groups';
import { acquireDataLock, releaseDataLock } from './lock';
import { configurePaperProxy, linkBungee, linkVelocity } from './proxy';
import { cleanEnv, isDownloadAllowed, isExternalAllowed, newHash, parseDigest, parseSums, sha256File, type Expected } from './security';

const fsp = fs.promises;

// A development build gets its own Chromium profile, so it cannot clash with an installed copy.
if (!app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'mc-dev-hub-dev'));

const ROOT = path.join(os.homedir(), 'MCDevHub');
const INST = path.join(ROOT, 'instances'), BK = path.join(ROOT, 'backups'), CFG = path.join(ROOT, 'instances.json');
fs.mkdirSync(INST, { recursive: true }); fs.mkdirSync(BK, { recursive: true });

let win: BrowserWindow | null = null;
let instances: Instance[] = [];
const procs: Record<string, ChildProcessWithoutNullStreams> = {};
const logs: Record<string, string> = {};
const watched: Record<string, string> = {};

try { instances = JSON.parse(fs.readFileSync(CFG, 'utf8')); } catch {}
const save = () => fs.writeFileSync(CFG, JSON.stringify(instances, null, 2));
/**
 * Returns the instance with the given id.
 * @param id
 */
const find = (id: string): Instance | undefined => instances.find(i => i.id === id);
const get = (id: string): Instance => {
  const i = find(id);
  if (!i) throw new Error(`Unknown instance: ${id}`);
  return i;
};
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errCode = (e: unknown): string | undefined => (e as NodeJS.ErrnoException).code;
/**
 * Instance directory on disk.
 * @param i
 */
const dir = (i: Instance): string => path.join(INST, i.name);
/**
 * Sends an event to the app window.
 * @param channel
 * @param args
 */
const send = <K extends keyof EventMap>(channel: K, ...args: EventMap[K]): void => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
};
/**
 * Resolves a relative path to an absolute one and makes sure it stays inside the instance directory.
 * @param id
 * @param [rel] Path relative to the instance directory
 * @throws if the path escapes the instance
 */
const safe = (id: string, rel = ''): string => {
  const base = dir(get(id)), p = path.resolve(base, rel);
  if (p !== base && !p.startsWith(base + path.sep)) throw new Error(tr('m_bad_path'));
  return p;
};
const ERR_DIR = path.join(ROOT, 'error-logs');
fs.mkdirSync(ERR_DIR, { recursive: true });
const tracker = new ErrorTracker(ERR_DIR, (id, e) => send('plugin-error', id, e), inst => path.join(dir(inst), 'plugins'));
const exists = (p: string): boolean => fs.existsSync(p);
/**
 * Replaces text in a file using a regular expression.
 * @param f
 * @param re
 * @param to
 */
const patch = async (f: string, re: RegExp, to: string): Promise<void> => fsp.writeFile(f, (await fsp.readFile(f, 'utf8')).replace(re, to));

const LANG_USER = path.join(ROOT, 'lang'); fs.mkdirSync(LANG_USER, { recursive: true });
const SET = path.join(ROOT, 'settings.json');
const readJson = <T>(f: string): T | null => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) as T; } catch { return null; } };
const settings: AppSettings = { autoUpdate: true, strictChecksums: false, engineLogos: true, pluginIcons: true, groups: [], ...(readJson<Partial<AppSettings>>(SET) ?? {}) };
const saveSettings = () => fs.writeFileSync(SET, JSON.stringify(settings, null, 2));
const langDirs = [path.join(__dirname, 'lang'), LANG_USER];
/**
 * List of available languages (built-in and user-added).
 */
function langList(): LangEntry[] {
  const m: Record<string, string> = {};
  for (const d of langDirs) {
    let fl: string[]; try { fl = fs.readdirSync(d); } catch { continue; }
    for (const f of fl) if (f.endsWith('.json') && !f.startsWith('_')) { const j = readJson<{ _name?: string }>(path.join(d, f)); if (j) m[f.slice(0, -5)] = j._name || f.slice(0, -5); }
  }
  return Object.entries(m).map(([code, name]) => ({ code, name }));
}
/**
 * Loads a language dictionary, filled in from English.
 * @param c Language code
 */
const loadLang = (c: string): Record<string, string> => {
  const g = (x: string): Record<string, string> => Object.assign({}, ...langDirs.map(d => readJson<Record<string, string>>(path.join(d, x + '.json')) ?? {}));
  return { ...g('en'), ...g(c) };
};
/**
 * Code of the currently selected language.
 */
function curLang(): string {
  const c = settings.lang || (app.getLocale().startsWith('pl') ? 'pl' : 'en');
  return langList().some(l => l.code === c) ? c : 'en';
}
let STR: Record<string, string> | null = null;
/**
 * Translates a key, substituting {name} variables.
 * @param k
 * @param [v]
 */
const tr = (k: string, v: Record<string, string | number> = {}): string => { STR ||= loadLang(curLang()); return String(STR[k] ?? k).replace(/\{(\w+)}/g, (_, n: string) => String(v[n] ?? '')); };
function handle<K extends keyof InvokeMap>(
  channel: K,
  fn: (...args: InvokeMap[K][0]) => InvokeMap[K][1] | Promise<InvokeMap[K][1]>,
): void {
  ipcMain.handle(channel, (_event, ...args) => fn(...(args as InvokeMap[K][0])));
}
handle('lang:load', (code) => {
  if (code) { settings.lang = code; saveSettings(); }
  STR = null; const c = curLang(); return { code: c, strings: loadLang(c), list: langList() };
});
handle('lang:new', (code) => {
  if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(code)) throw new Error(tr('m_lang_bad'));
  const f = path.join(LANG_USER, code + '.json');
  if (exists(f) || langList().some(l => l.code === code)) throw new Error(tr('m_lang_exists'));
  const { _name: _ignored, ...rest } = loadLang('en');
  fs.writeFileSync(f, JSON.stringify({ _name: code, ...rest }, null, 2));
  shell.showItemInFolder(f); return f;
});
handle('lang:folder', async () => { await shell.openPath(LANG_USER); });
handle('settings:get', () => settings);
handle('settings:set', (patch) => {
  if (typeof patch.autoUpdate === 'boolean') settings.autoUpdate = patch.autoUpdate;
  if (typeof patch.strictChecksums === 'boolean') settings.strictChecksums = patch.strictChecksums;
  if (typeof patch.engineLogos === 'boolean') settings.engineLogos = patch.engineLogos;
  if (typeof patch.pluginIcons === 'boolean') settings.pluginIcons = patch.pluginIcons;
  if (typeof patch.lastSeenVersion === 'string') settings.lastSeenVersion = patch.lastSeenVersion;
  saveSettings();
  return settings;
});
handle('data:open', async () => { await shell.openPath(ROOT); });
handle('open:external', async (url) => {
  if (!isExternalAllowed(url)) throw new Error(tr('m_url_blocked'));
  await shell.openExternal(url);
});

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/**
 * Appends text to the instance console (ANSI codes stripped) and forwards it to the window.
 * @param id
 * @param t
 */
function log(id: string, t: string): void {
  t = t.replace(ANSI, '');
  logs[id] = ((logs[id] || '') + t).slice(-300000);
  send('log', id, t);
}

const FILL = 'https://fill.papermc.io/v3/projects/';
/**
 * Fetches JSON from the given URL.
 * @param u
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const jget = async (u: string): Promise<any> => {
  const r = await fetch(u, { headers: { 'User-Agent': 'MCDevHub/1.0' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} – ${u}`);
  return r.json();
};
handle('versions', async (type) => {
  if (type === 'bungeecord') return ['latest'];
  let v: string[];
  if (type === 'purpur') v = (await jget('https://api.purpurmc.org/v2/purpur')).versions;
  else { const d = await jget(FILL + type); v = Array.isArray(d.versions) ? d.versions : (Object.values(d.versions) as string[][]).flat(); }
  return v.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
});
interface Source { url: string; expected: Expected | null; build: string; channel?: string }
interface DownloadResult { sha256: string; verified: boolean }

const safeHost = (u: string): string => { try { return new URL(u).hostname; } catch { return u; } };
const isHex = (v: unknown, len: number): v is string => new RegExp(`^[0-9a-f]{${len}}$`, 'i').test(String(v ?? ''));

/**
 * Resolves the download URL of the newest build and the checksum published by the provider (if any).
 */
async function jarSource(type: Engine, ver: string): Promise<Source> {
  if (type === 'bungeecord') {
    const base = 'https://ci.md-5.net/job/BungeeCord/lastSuccessfulBuild/';
    let expected: Expected | null = null;
    let build = 'latest';
    try {
      const j = await jget(base + 'api/json?tree=number,fingerprint[fileName,hash]');
      if (j.number !== undefined) build = String(j.number);
      const fp = (j.fingerprint as { fileName: string; hash: string }[] | undefined)?.find(f => f.fileName === 'BungeeCord.jar');
      if (fp && isHex(fp.hash, 32)) expected = { algo: 'md5', hex: fp.hash.toLowerCase() };
    } catch { /* the CI does not publish a fingerprint */ }
    return { url: base + 'artifact/bootstrap/target/BungeeCord.jar', expected, build };
  }
  if (type === 'purpur') {
    const b = await jget(`https://api.purpurmc.org/v2/purpur/${ver}/latest`);
    return {
      url: `https://api.purpurmc.org/v2/purpur/${ver}/${b.build}/download`,
      expected: isHex(b.md5, 32) ? { algo: 'md5', hex: String(b.md5).toLowerCase() } : null,
      build: String(b.build),
    };
  }
  const b = await jget(`${FILL}${type}/versions/${ver}/builds/latest`);
  const d = b.downloads['server:default'];
  return {
    url: d.url,
    expected: isHex(d.checksums?.sha256, 64) ? { algo: 'sha256', hex: String(d.checksums.sha256).toLowerCase() } : null,
    build: String(b.id),
    channel: typeof b.channel === 'string' ? b.channel : undefined,
  };
}

/**
 * Downloads a file from a trusted host, verifies it against the expected checksum and
 * deletes it when it does not match. Always returns the SHA-256 of the file.
 * @param url
 * @param dest
 * @param expected
 * @param label Human readable name used in messages
 */
async function download(url: string, dest: string, expected: Expected | null, label: string): Promise<DownloadResult> {
  if (!isDownloadAllowed(url)) throw new Error(tr('m_host_blocked', { host: safeHost(url) }));
  if (!expected && settings.strictChecksums) throw new Error(tr('m_checksum_required', { name: label }));
  const r = await fetch(url, { headers: { 'User-Agent': 'MCDevHub/1.0' } });
  if (!isDownloadAllowed(r.url)) throw new Error(tr('m_host_blocked', { host: safeHost(r.url) }));
  if (!r.ok || !r.body) throw new Error(tr('m_download_failed', { status: r.status }));
  const total = Number(r.headers.get('content-length')) || 0;
  let got = 0;
  const sha = newHash('sha256');
  const alt = expected && expected.algo !== 'sha256' ? newHash(expected.algo) : null;
  const out = fs.createWriteStream(dest), rd = r.body.getReader();
  try {
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      sha.update(value); alt?.update(value); out.write(value); got += value.length;
      send('progress', total ? got / total : 0);
    }
    await new Promise<void>((res, rej) => { out.on('error', rej); out.end(() => res()); });
  } catch (e) { out.destroy(); await fsp.rm(dest, { force: true }); throw e; }
  const sha256 = sha.digest('hex');
  if (expected) {
    const actual = alt ? alt.digest('hex') : sha256;
    if (actual !== expected.hex) {
      await fsp.rm(dest, { force: true });
      throw new Error(tr('m_checksum_mismatch', { name: label, algo: expected.algo.toUpperCase(), expected: expected.hex, actual }));
    }
  }
  return { sha256, verified: !!expected };
}

/** Writes the outcome of a checksum verification to the instance console. */
function reportChecksum(id: string | undefined, label: string, res: DownloadResult, expected: Expected | null): void {
  if (!id) return;
  log(id, `[MCDevHub] ${expected ? tr('m_checksum_ok', { name: label, algo: expected.algo.toUpperCase() }) : tr('m_checksum_missing', { name: label })}\n`);
}

handle('list', () => instances.map(i => ({ ...i, running: !!procs[i.id], pluginErrors: tracker.count(i) })));
handle('create', async (o) => {
  const label = ENGINE_LABEL[o.type];
  const auto = !o.name.trim();
  let name = (auto ? `${label}-${o.version}` : o.name.trim()).replace(/[^\w.-]/g, '_');
  if (!name || /^\.+$/.test(name)) throw new Error(tr('m_name_taken'));
  if (auto) { const base = name; let n = 2; while (instances.some(i => i.name === name)) name = `${base}-${n++}`; }
  else if (instances.some(i => i.name === name)) throw new Error(tr('m_name_taken'));
  const proxy = ['velocity', 'bungeecord'].includes(o.type);
  let port = proxy ? 25577 : 25565; while (instances.some(i => i.port === port)) port++;
  const inst: Instance = { id: Date.now().toString(36), name, type: o.type, version: o.version, proxy, port, java: 'java', javaAuto: true,
    xms: '1G', xmx: '2G', preset: 'aikar', customFlags: '', debug: false, debugPort: 5005 + instances.length,
    pluginJar: '', autoDeploy: false };
  const d = dir(inst); await fsp.mkdir(d, { recursive: true });
  try {
    const src = await jarSource(o.type, o.version);
    const res = await download(src.url, path.join(d, 'server.jar'), src.expected, `${label} ${o.version}`);
    inst.jarSha256 = res.sha256; inst.jarVerified = res.verified; inst.build = src.build;
    reportChecksum(inst.id, `${label} ${o.version}`, res, src.expected);
  } catch (e) { await fsp.rm(d, { recursive: true, force: true }); throw e; }
  if (!proxy) {
    await fsp.mkdir(path.join(d, 'plugins'), { recursive: true });
    await fsp.writeFile(path.join(d, 'eula.txt'), 'eula=true\n');
    await fsp.writeFile(path.join(d, 'server.properties'), `server-port=${port}\nserver-ip=127.0.0.1\nonline-mode=false\nmotd=${name}\n`);
  }
  instances.push(inst); save(); return inst;
});
handle('instances:move', (id, group, beforeId) => {
  if (group !== null && !settings.groups.some(g => g.id === group)) throw new Error('Unknown group');
  instances = moveInstance(instances, id, group, beforeId);
  save();
});

handle('groups:set', (groups) => {
  settings.groups = cleanGroups(groups);
  saveSettings();
  if (dropUnknownGroups(instances, settings.groups)) save();
});

/* ---- plugins from Modrinth ---- */

const PLUGIN_CACHE = path.join(ROOT, 'plugin-cache');
const MR_BASE = 'https://api.modrinth.com/v2';

/** Calls the Modrinth API with an identifying User-Agent, as their rules ask. */
async function mrRequest<T>(p: string, body?: unknown): Promise<T> {
  const r = await fetch(MR_BASE + p, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'User-Agent': `${REPO_OWNER}/${REPO_NAME}/${app.getVersion()} (${REPO_URL})`, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (r.status === 429) throw new Error(tr('m_mr_rate'));
  if (!r.ok) throw new Error(tr('m_mr_http', { status: r.status }));
  return (await r.json()) as T;
}
const modrinth = new Modrinth(mrRequest);

const pluginsDirOf = (i: Instance): string => path.join(dir(i), 'plugins');
const backupsDirOf = (i: Instance): string => path.join(dir(i), 'plugin-backups');
/** Proxies have no Minecraft version to match. */
const mcOf = (i: Instance): string | null => (i.proxy ? null : i.version);
const otherPluginDirs = (i: Instance): string[] => instances.filter(x => x.id !== i.id).map(pluginsDirOf);

function mrError(e: unknown, i: Instance): Error {
  if (e instanceof ModrinthError) {
    return new Error(e.code === 'no-version'
      ? tr('m_mr_novers', { engine: ENGINE_LABEL[i.type], version: i.version })
      : tr('m_mr_nodep', { project: e.project }));
  }
  return e instanceof Error ? e : new Error(String(e));
}

interface JarOnDisk { file: string; size: number; sha512: string; name: string | null; version: string | null }

async function scanJars(i: Instance): Promise<JarOnDisk[]> {
  const d = pluginsDirOf(i);
  let names: string[];
  try { names = fs.readdirSync(d).filter(n => n.toLowerCase().endsWith('.jar')); } catch { return []; }
  const out: JarOnDisk[] = [];
  for (const file of names) {
    const info = describeJar(path.join(d, file));
    if (info) out.push({ file, size: info.size, sha512: await cachedSha512(path.join(d, file)), name: info.name, version: info.version });
  }
  return out;
}

/** Puts one Modrinth version into the instance, optionally replacing (and backing up) an existing jar. */
async function installVersion(i: Instance, v: MrVersion, replace?: string): Promise<InstallResult> {
  const f = primaryFile(v);
  if (!f?.hashes.sha512) throw new Error(tr('m_mr_nofile'));
  const pd = pluginsDirOf(i), bd = backupsDirOf(i), newName = safeJarName(f.filename);
  const target = replace ?? (exists(path.join(pd, newName)) && (await cachedSha512(path.join(pd, newName))) !== f.hashes.sha512.toLowerCase() ? newName : undefined);
  if (target && (procs[i.id] || starting[i.id])) throw new Error(tr('m_plugins_running'));
  const entry = target ? backupJar(pd, bd, target) : null;
  try {
    const r = await placeJar({
      file: { url: f.url, filename: f.filename, sha512: f.hashes.sha512, size: f.size }, destDir: pd, searchDirs: otherPluginDirs(i), cacheDir: PLUGIN_CACHE,
      download: async (url, dest, sha) => { await download(url, dest, { algo: 'sha512', hex: sha }, f.filename); },
    });
    if (entry) markReplaced(bd, entry, r.file);
    const from = r.from === PLUGIN_CACHE ? 'cache' : instances.find(x => pluginsDirOf(x) === r.from)?.name;
    log(i.id, `[MCDevHub] ${tr('m_mr_installed', { file: r.file, how: r.how === 'copied' ? tr('m_mr_how_copied', { from: from ?? '?' }) : tr(`m_mr_how_${r.how}`) })}\n`);
    return { file: r.file, how: r.how, from };
  } catch (e) {
    if (entry) restoreBackupEntry(pd, bd, entry);
    throw e;
  }
}

async function installedProjectIds(i: Instance): Promise<Set<string>> {
  const hashes = (await scanJars(i)).map(j => j.sha512);
  return new Set(Object.values(await modrinth.versionsByHash(hashes)).map(v => v.project_id));
}

handle('modrinth:search', async (id, query, offset) => {
  const i = get(id);
  const r = await modrinth.search(query.trim(), i.type, mcOf(i), offset);
  return {
    total: r.total_hits,
    hits: r.hits.map(h => ({ projectId: h.project_id, slug: h.slug, title: h.title, description: h.description, author: h.author, downloads: h.downloads, license: h.license ?? null, url: `https://modrinth.com/project/${h.slug}`, iconUrl: safeIconUrl(h.icon_url), categories: (h.display_categories ?? []).slice(0, 5), follows: h.follows ?? 0, updated: h.date_modified ?? '' })),
  };
});

handle('modrinth:plan', async (id, projectId) => {
  const i = get(id);
  const have = await installedProjectIds(i).catch(() => new Set<string>());
  let items;
  try { items = await modrinth.plan(projectId, i.type, mcOf(i), have); } catch (e) { throw mrError(e, i); }
  const projects = await modrinth.projects([...new Set(items.map(x => x.version.project_id))]).catch(() => []);
  return items.map(({ version, required }): PluginVersionRef => {
    const f = primaryFile(version);
    if (!f?.hashes.sha512) throw new Error(tr('m_mr_nofile'));
    return { versionId: version.id, projectId: version.project_id, title: projects.find(p => p.id === version.project_id)?.title ?? version.name, versionNumber: version.version_number, filename: f.filename, size: f.size, required, iconUrl: safeIconUrl(projects.find(p => p.id === version.project_id)?.icon_url) };
  });
});

handle('modrinth:install', async (id, versionIds) => {
  const i = get(id), results: InstallResult[] = [];
  for (const vid of versionIds) results.push(await installVersion(i, await modrinth.version(vid)));
  return results;
});

handle('modrinth:installed', async (id, check) => {
  const i = get(id), jars = await scanJars(i);
  let matches: Record<string, MrVersion> = {}, updates: Record<string, MrVersion> = {};
  try {
    matches = await modrinth.versionsByHash(jars.map(j => j.sha512));
    if (check) updates = await modrinth.updatesByHash(Object.keys(matches), i.type, mcOf(i));
  } catch (e) { if (check) throw e; }
  const projects = await modrinth.projects([...new Set(Object.values(matches).map(v => v.project_id))]).catch(() => []);
  return jars.map((j): InstalledPlugin => {
    const m = matches[j.sha512], u = updates[j.sha512], p = m ? projects.find(x => x.id === m.project_id) : undefined;
    return {
      file: j.file, name: j.name, version: j.version, size: j.size,
      match: m ? { projectId: m.project_id, slug: p?.slug ?? m.project_id, title: p?.title ?? j.name ?? j.file, versionId: m.id, versionNumber: m.version_number, iconUrl: safeIconUrl(p?.icon_url) } : null,
      update: m && u && u.id !== m.id && u.date_published > m.date_published ? { versionId: u.id, versionNumber: u.version_number } : null,
      canRollback: hasRollback(backupsDirOf(i), j.file),
    };
  });
});

handle('modrinth:update', async (id, file) => {
  const i = get(id);
  if (procs[id] || starting[id]) throw new Error(tr('m_plugins_running'));
  const jar = (await scanJars(i)).find(j => j.file === file);
  if (!jar) throw new Error(tr('m_mr_nofile'));
  const upd = (await modrinth.updatesByHash([jar.sha512], i.type, mcOf(i)))[jar.sha512];
  const cur = (await modrinth.versionsByHash([jar.sha512]))[jar.sha512];
  if (!upd || (cur && upd.id === cur.id)) throw new Error(tr('m_mr_uptodate'));
  return installVersion(i, upd, jar.file);
});

handle('modrinth:rollback', async (id, file) => {
  const i = get(id);
  if (procs[id] || starting[id]) throw new Error(tr('m_plugins_running'));
  rollbackJar(pluginsDirOf(i), backupsDirOf(i), file);
});

handle('plugin:status', (id) => { const i = get(id); return pluginStatus(i.pluginJar, path.join(dir(i), 'plugins')); });

handle('engine:check', async (id): Promise<EngineCheck> => {
  const inst = get(id);
  const src = await jarSource(inst.type, inst.version);
  let current = inst.build ?? null;
  if (!current && src.expected?.algo === 'sha256' && inst.jarSha256 === src.expected.hex) { inst.build = current = src.build; save(); }
  return {
    current, latest: src.build, channel: src.channel, available: current !== src.build, unknown: current === null,
    canRollback: !!inst.prev && exists(path.join(dir(inst), 'server.jar.bak')),
  };
});

/** Downloads the newest build of `version`, verifies it and swaps it in. The old jar is kept as server.jar.bak. */
async function replaceJar(inst: Instance, version: string): Promise<string> {
  if (procs[inst.id] || starting[inst.id]) throw new Error(tr('m_engine_running'));
  if (!/^[\w.+-]+$/.test(version)) throw new Error(tr('m_engine_bad_version'));
  const label = `${ENGINE_LABEL[inst.type]} ${version}`;
  const src = await jarSource(inst.type, version);
  const jar = path.join(dir(inst), 'server.jar'), next = jar + '.new', bak = jar + '.bak';
  const res = await download(src.url, next, src.expected, label);
  reportChecksum(inst.id, label, res, src.expected);
  await fsp.rm(bak, { force: true });
  if (exists(jar)) await fsp.rename(jar, bak);
  await fsp.rename(next, jar);
  const before = `${inst.version} build ${inst.build ?? '?'}`;
  inst.prev = { version: inst.version, build: inst.build, sha256: inst.jarSha256, verified: inst.jarVerified };
  inst.version = version; inst.build = src.build; inst.jarSha256 = res.sha256; inst.jarVerified = res.verified;
  save();
  log(inst.id, `[MCDevHub] ${tr('m_engine_updated', { name: label, to: src.build, from: before })}\n`);
  return src.build;
}

handle('engine:update', (id) => { const inst = get(id); return replaceJar(inst, inst.version); });
handle('engine:switch', (id, version) => replaceJar(get(id), version));

handle('engine:rollback', async (id) => {
  const inst = get(id);
  if (procs[id] || starting[id]) throw new Error(tr('m_engine_running'));
  const jar = path.join(dir(inst), 'server.jar'), bak = jar + '.bak', tmp = jar + '.swap';
  if (!inst.prev || !exists(bak)) throw new Error(tr('m_no_backup_jar'));
  await fsp.rename(jar, tmp); await fsp.rename(bak, jar); await fsp.rename(tmp, bak);
  const now = { version: inst.version, build: inst.build, sha256: inst.jarSha256, verified: inst.jarVerified };
  inst.version = inst.prev.version ?? inst.version; inst.build = inst.prev.build;
  inst.jarSha256 = inst.prev.sha256; inst.jarVerified = inst.prev.verified; inst.prev = now;
  save();
  log(id, `[MCDevHub] ${tr('m_engine_rolled_back', { build: `${inst.version} build ${inst.build ?? '?'}` })}\n`);
});

const bkDir = (i: Instance): string => path.join(BK, i.name);
const bkFile = (i: Instance, file: string): string => {
  const p = path.join(bkDir(i), path.basename(file));
  if (path.basename(file) !== file || !file.toLowerCase().endsWith('.zip') || !exists(p)) throw new Error(tr('m_bk_invalid'));
  return p;
};
handle('backups:list', (id) => listBackups(bkDir(get(id))));
handle('backups:delete', async (id, file) => { await fsp.rm(bkFile(get(id), file)); });
handle('backups:restore', async (id, file) => {
  const inst = get(id);
  if (procs[id] || starting[id]) throw new Error(tr('m_engine_running'));
  const before = inst.jarSha256;
  await restoreBackup({ zip: bkFile(inst, file), instDir: dir(inst), holdDir: path.join(bkDir(inst), '_before-restore') });
  const sha = await sha256File(path.join(dir(inst), 'server.jar'));
  if (sha !== before) { inst.jarSha256 = sha; inst.jarVerified = false; inst.build = undefined; inst.prev = undefined; save(); }
  log(id, `[MCDevHub] ${tr('m_bk_restored', { file })}\n`);
});

handle('update', (id, patch) => {
  const inst = get(id);
  if (patch.xms !== undefined && !/^\d{1,5}[kKmMgG]$/.test(patch.xms)) throw new Error('Invalid Xms');
  if (patch.xmx !== undefined && !/^\d{1,5}[kKmMgG]$/.test(patch.xmx)) throw new Error('Invalid Xmx');
  const allowed = ['java', 'javaAuto', 'xms', 'xmx', 'preset', 'customFlags', 'debug', 'debugPort', 'pluginJar', 'autoDeploy'] as const;
  for (const k of allowed) if (k in patch) Object.assign(inst, { [k]: patch[k] });
  save(); watch(id);
});
handle('remove', async (id) => {
  const d = dir(get(id)); stop(id);
  instances = instances.filter(i => i.id !== id); save();
  setTimeout(() => fsp.rm(d, { recursive: true, force: true }), 2000);
});

const EXE = process.platform === 'win32' ? '.exe' : '';
const javaBin = (h: string): string => path.join(h, 'bin', 'java' + EXE);
/**
 * Searches for a JDK directory (containing bin/java) down to the given depth.
 * @param d
 * @param depth
 */
function findHome(d: string, depth: number): string | null {
  if (exists(javaBin(d))) return d;
  if (depth <= 0) return null;
  let ents: fs.Dirent[]; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
  for (const e of ents) {
    if (!(e.isDirectory() || e.isSymbolicLink()) || ['bin', 'lib', 'legal', 'conf'].includes(e.name)) continue;
    const r = findHome(path.join(d, e.name), depth - 1); if (r) return r;
  }
  return null;
}
/**
 * Directories where JDKs are usually installed.
 */
function javaRoots(): string[] {
  const h = os.homedir();
  const roots = [path.join(ROOT, 'java'), path.join(h, '.jdks'), path.join(h, '.gradle', 'jdks'), path.join(h, '.sdkman', 'candidates', 'java'),
    '/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter((p): p is string => Boolean(p));
  for (const p of pf) for (const v of ['Java', 'Eclipse Adoptium', 'Zulu', 'Microsoft', 'BellSoft', 'Amazon Corretto', 'Semeru', 'Eclipse Foundation']) roots.push(path.join(p, v));
  return roots;
}
/**
 * Java major version read from java -version.
 * @param bin
 */
const jver = (bin: string): Promise<number | null> => new Promise(res => execFile(bin, ['-version'], { timeout: 8000 }, (_e, so, se) => {
  const m = ((se || '') + (so || '')).match(/version "(\d+)(?:\.(\d+))?/);
  res(m ? (m[1] === '1' ? Number(m[2] ?? 0) : Number(m[1])) : null);
}));
let jcache: { t: number; v: JavaInfo[] } | null = null;
/**
 * Detects installed Java runtimes (result is cached for 60 s).
 * @param [force] Bypasses the cache
 */
async function detect(force?: boolean): Promise<JavaInfo[]> {
  if (jcache && !force && Date.now() - jcache.t < 60000) return jcache.v;
  const homes = new Set<string>();
  for (const r of javaRoots()) {
    let ents: fs.Dirent[]; try { ents = fs.readdirSync(r, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (!(e.isDirectory() || e.isSymbolicLink())) continue;
      const h = findHome(path.join(r, e.name), 5); if (h) homes.add(fs.realpathSync(h));
    }
  }
  const jh = process.env.JAVA_HOME; if (jh && exists(javaBin(jh))) homes.add(fs.realpathSync(jh));
  const out: JavaInfo[] = [];
  await Promise.all([...homes].map(async h => {
    const major = await jver(javaBin(h));
    if (major) out.push({ home: h, bin: javaBin(h), major, jdk: exists(path.join(h, 'bin', 'javac' + EXE)) });
  }));
  const pm = await jver('java'); if (pm) out.push({ home: 'PATH', bin: 'java', major: pm, jdk: false });
  out.sort((a, b) => b.major - a.major || Number(b.jdk) - Number(a.jdk));
  jcache = { t: Date.now(), v: out }; return out;
}
/**
 * Java version required by the instance.
 * @param i
 */
function neededJava(i: Instance): number {
  if (i.proxy) return 21;
  const p = String(i.version).split('.').map(n => parseInt(n) || 0);
  if (p[0] >= 26) return 25;
  if (p[0] === 1) {
    if (p[1] > 20 || (p[1] === 20 && p[2] >= 5)) return 21;
    return p[1] >= 17 ? 17 : 8;
  }
  return 21;
}
/**
 * Picks the best matching Java from the list.
 * @param list
 * @param need
 */
function pick(list: JavaInfo[], need: number): JavaInfo | null {
  const ok = list.filter(j => j.major === need || (need >= 17 && j.major > need));
  ok.sort((a, b) => (a.major === need ? 0 : 1) - (b.major === need ? 0 : 1) || Number(b.jdk) - Number(a.jdk) || a.major - b.major);
  return ok[0] || null;
}
/**
 * Downloads and extracts Zulu JDK.
 * @param major
 * @param logId
 * @returns Path to the java executable
 */
async function installZuluNow(major: number, logId?: string): Promise<string> {
  const base = path.join(ROOT, 'java', `zulu-${major}`);
  const have = findHome(base, 5); if (have) return javaBin(have);
  const osn = ({ win32: 'windows', darwin: 'macos', linux: 'linux' } as Record<string, string>)[process.platform] ?? 'linux';
  const ext = process.platform === 'linux' ? 'tar.gz' : 'zip';
  const q = new URLSearchParams({ java_version: String(major), os: osn, arch: process.arch === 'arm64' ? 'aarch64' : 'x64', archive_type: ext,
    java_package_type: 'jdk', javafx_bundled: 'false', latest: 'true', release_status: 'ga', availability_types: 'CA', page: '1', page_size: '1' });
  const r = await jget('https://api.azul.com/metadata/v1/zulu/packages/?' + q);
  if (!r.length) throw new Error(tr('m_azul_none', { major }));
  await fsp.mkdir(base, { recursive: true });
  const file = path.join(ROOT, 'java', `zulu-${major}.${ext}`);
  const pkg = r[0];
  let hex = '';
  try { const det = await jget('https://api.azul.com/metadata/v1/zulu/packages/' + pkg.package_uuid); hex = String(det.sha_256_hash ?? det.sha256_hash ?? ''); } catch { /* fall back below */ }
  if (!isHex(hex, 64)) hex = String(pkg.sha_256_hash ?? pkg.sha256_hash ?? '');
  const expected: Expected | null = isHex(hex, 64) ? { algo: 'sha256', hex: hex.toLowerCase() } : null;
  const res = await download(pkg.download_url, file, expected, `Zulu JDK ${major}`);
  reportChecksum(logId, `Zulu JDK ${major}`, res, expected);
  await new Promise<void>((res, rej) => spawn('tar', ['-xf', file, '-C', base]).on('error', rej)
    .on('close', c => c ? rej(new Error(tr('m_untar_fail'))) : res()));
  await fsp.rm(file, { force: true }); jcache = null;
  const home = findHome(base, 5); if (!home) throw new Error(tr('m_java_missing_archive'));
  return javaBin(home);
}
const zuluJobs = new Map<number, Promise<string>>();
/** Same as installZuluNow, but concurrent requests for one version share a single download. */
function installZulu(major: number, logId?: string): Promise<string> {
  let job = zuluJobs.get(major);
  if (!job) { job = installZuluNow(major, logId).finally(() => zuluJobs.delete(major)); zuluJobs.set(major, job); }
  return job;
}

/**
 * Determines which Java to use to start the instance (detect or download).
 * @param i
 */
async function resolveJava(i: Instance): Promise<string> {
  if (i.javaAuto === false) return i.java;
  const need = neededJava(i), found = pick(await detect(), need);
  if (found) { log(i.id, `[MCDevHub] ${tr('m_java_using', { major: found.major, home: found.home })}\n`); return found.bin; }
  log(i.id, `[MCDevHub] ${tr('m_java_downloading', { need })}\n`);
  const bin = await installZulu(need, i.id);
  log(i.id, `[MCDevHub] ${tr('m_java_installed', { need, bin })}\n`); return bin;
}
handle('java:list', (force) => detect(force));
handle('java:install', (major) => installZulu(major));
handle('java:needed', (id) => neededJava(get(id)));

const AIKAR = '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1 -Dusing.aikars.flags=https://mcflags.emc.gs -Daikars.new.flags=true';
const starting: Record<string, boolean> = {};
const stopping: Record<string, boolean> = {};
/**
 * Starts the instance server.
 * @param id
 */
async function start(id: string): Promise<void> {
  const i = get(id); if (procs[id] || starting[id]) return;
  starting[id] = true; let java: string;
  try { java = await resolveJava(i); }
  catch (e) { log(id, `[MCDevHub] ${tr('m_java_prep_err', { err: errMsg(e) })}\n`); return; }
  finally { delete starting[id]; }
  const flags = [...(i.preset === 'aikar' ? AIKAR.split(' ') : []), ...i.customFlags.split(/\s+/)].filter(Boolean);
  if (i.debug) flags.push(`-agentlib:jdwp=transport=dt_socket,server=y,suspend=n,address=*:${i.debugPort}`);
  const args = [`-Xms${i.xms}`, `-Xmx${i.xmx}`, ...flags, '-jar', 'server.jar', ...(i.proxy ? [] : ['nogui'])];
  log(id, `\n> ${java} ${args.join(' ')}\n`);
  const p = spawn(java, args, { cwd: dir(i), env: cleanEnv(), windowsHide: true }); procs[id] = p;
  const onData = (d: Buffer): void => { const text = d.toString(); tracker.feed(i, text); log(id, text); };
  p.stdout.on('data', onData); p.stderr.on('data', onData);
  p.on('error', e => log(id, `[MCDevHub] ${tr('m_java_start_fail', { java, err: e.message })}\n`));
  p.on('close', (c: number | null) => { delete procs[id]; tracker.finish(i); if (c !== 0 && c !== null && !stopping[id]) tracker.recordExit(i, c); delete stopping[id]; log(id, `\n[MCDevHub] ${tr('m_proc_exit', { code: c ?? '?' })}\n`); send('status', id, false); });
  send('status', id, true);
}
/**
 * Stops the server with the stop/end command and force-kills it after 20 s.
 * @param id
 */
function stop(id: string): void {
  const p = procs[id]; if (!p) return;
  stopping[id] = true;
  p.stdin.write((get(id).proxy ? 'end' : 'stop') + '\n');
  setTimeout(() => procs[id] === p && p.kill(), 20000);
}
handle('start', (id) => start(id));
handle('stop', (id) => stop(id));
handle('restart', async (id) => {
  const p = procs[id];
  if (!p) { await start(id); return; }
  p.once('close', () => setTimeout(() => { void start(id); }, 400));
  stop(id);
});
handle('cmd', (id, c) => { procs[id]?.stdin.write(c + '\n'); log(id, `> ${c}\n`); });
handle('getlog', (id) => logs[id] || '');
app.on('before-quit', () => Object.keys(procs).forEach(stop));

/**
 * Copies the plugin JAR into the instance plugins/ folder.
 * @param id
 */
async function deploy(id: string): Promise<void> {
  const i = get(id); if (!i.pluginJar) throw new Error(tr('m_no_plugin_jar'));
  const dest = path.join(dir(i), 'plugins', path.basename(i.pluginJar));
  await fsp.mkdir(path.dirname(dest), { recursive: true }); await fsp.copyFile(i.pluginJar, dest);
  log(id, `[MCDevHub] ${tr('m_deployed', { name: path.basename(i.pluginJar) })}\n`);
}
/**
 * Enables or disables automatic JAR deployment when the file changes.
 * @param id
 */
function watch(id: string): void {
  if (watched[id]) { fs.unwatchFile(watched[id]); delete watched[id]; }
  const i = find(id); if (!i || !i.autoDeploy || !i.pluginJar) return;
  watched[id] = i.pluginJar;
  fs.watchFile(i.pluginJar, { interval: 1000 }, (c, p) => { if (c.mtimeMs !== p.mtimeMs) deploy(id).catch(() => {}); });
}
instances.forEach(i => watch(i.id));
handle('deploy', (id) => deploy(id));
handle('pickjar', async () => {
  const opts: Electron.OpenDialogOptions = { filters: [{ name: 'JAR', extensions: ['jar'] }], properties: ['openFile'] };
  const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
  return r.canceled ? null : (r.filePaths[0] ?? null);
});

/**
 * Packs a directory into a ZIP archive.
 * @param src
 * @param dest
 * @param inner Directory name inside the archive
 */
const zipTo = (src: string, dest: string, inner: string | false): Promise<void> => new Promise((res, rej) => {
  const o = fs.createWriteStream(dest), a = archiver('zip', { zlib: { level: 6 } });
  o.on('close', () => res()); a.on('error', rej); a.pipe(o); a.directory(src, inner); a.finalize();
});
handle('ls', async (id, rel) => {
  const p = safe(id, rel), out: FileEntry[] = [];
  for (const e of await fsp.readdir(p, { withFileTypes: true })) {
    const s = await fsp.stat(path.join(p, e.name)).catch(() => null);
    out.push({ name: e.name, dir: e.isDirectory(), size: s?.size || 0, mtime: s?.mtimeMs || 0 });
  }
  return out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
});
handle('read', async (id, rel) => {
  const p = safe(id, rel), s = await fsp.stat(p);
  if (s.size > 2e6) throw new Error(tr('m_too_big'));
  const b = await fsp.readFile(p);
  if (b.includes(0)) throw new Error(tr('m_binary'));
  return b.toString('utf8');
});
handle('write', (id, rel, t) => fsp.writeFile(safe(id, rel), t));
handle('rm', (id, rel) => fsp.rm(safe(id, rel), { recursive: true, force: true }));
handle('rename', (id, rel, n) => fsp.rename(safe(id, rel), path.join(path.dirname(safe(id, rel)), path.basename(n))));
handle('mkdir', async (id, rel) => { await fsp.mkdir(safe(id, rel), { recursive: true }); });
handle('touch', (id, rel) => fsp.writeFile(safe(id, rel), '', { flag: 'a' }));
handle('import', async (id, rel, paths) => {
  const d = safe(id, rel); await fsp.mkdir(d, { recursive: true }); const ok: string[] = [], bad: string[] = [];
  for (const s of paths) {
    const n = path.basename(s);
    try { await fsp.cp(s, path.join(d, n), { recursive: true, force: true }); ok.push(n); }
    catch (e) { bad.push(`${n} (${errCode(e) === 'EBUSY' || errCode(e) === 'EPERM' ? tr('m_busy') : errCode(e) || errMsg(e)})`); }
  }
  return { ok, bad };
});
handle('zip', async (id, rel) => { const p = safe(id, rel); await zipTo(p, p + '.zip', path.basename(p)); });
handle('reveal', async (id, rel) => {
  const p = safe(id, rel);
  if ((await fsp.stat(p)).isDirectory()) await shell.openPath(p);
  else shell.showItemInFolder(p);
});

handle('backup', async (id) => {
  const i = get(id), d = path.join(BK, i.name); await fsp.mkdir(d, { recursive: true });
  if (procs[id] && !i.proxy) { procs[id].stdin.write('save-all flush\n'); await new Promise(r => setTimeout(r, 2500)); }
  const f = path.join(d, `${i.name}-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.zip`);
  await zipTo(dir(i), f, i.name); shell.showItemInFolder(f); return f;
});
handle('openbackups', (id) => { const d = path.join(BK, get(id).name); fs.mkdirSync(d, { recursive: true }); shell.openPath(d); });

/** Contents of the proxy's forwarding.secret (created when it does not exist yet). */
async function velocitySecret(proxyDir: string, toml: string): Promise<string> {
  const name = /^forwarding-secret-file\s*=\s*"([^"]+)"/m.exec(toml)?.[1] ?? 'forwarding.secret';
  const file = path.join(proxyDir, path.basename(name));
  try { const s = (await fsp.readFile(file, 'utf8')).trim(); if (s) return s; } catch { /* created below */ }
  const secret = randomBytes(9).toString('base64url');
  await fsp.writeFile(file, secret);
  return secret;
}

handle('link', async (pid, serverIds) => {
  const px = get(pid), bs = instances.filter(i => !i.proxy && serverIds.includes(i.id)), rep: string[] = [];
  if (!bs.length) return [tr('m_link_none')];
  const velocity = px.type === 'velocity';
  const cfg = path.join(dir(px), velocity ? 'velocity.toml' : 'config.yml');
  if (!exists(cfg)) return [tr('m_link_runfirst', { file: path.basename(cfg) })];
  const text = await fsp.readFile(cfg, 'utf8');
  const secret = velocity ? await velocitySecret(dir(px), text) : undefined;
  const ports: Record<string, string | number> = {};
  for (const b of bs) {
    const pr = path.join(dir(b), 'server.properties'), pg = path.join(dir(b), 'config', 'paper-global.yml'), sp = path.join(dir(b), 'spigot.yml');
    if (exists(pr)) {
      const m = (await fsp.readFile(pr, 'utf8')).match(/^server-port=(\d+)/m); ports[b.id] = m ? m[1]! : b.port;
      await patch(pr, /^online-mode=.*$/m, 'online-mode=false');
    } else ports[b.id] = b.port;
    if (exists(pg)) await fsp.writeFile(pg, configurePaperProxy(await fsp.readFile(pg, 'utf8'), { mode: velocity ? 'velocity' : 'bungee', onlineMode: false, secret }));
    else if (velocity) rep.push(tr('m_link_paperglobal', { name: b.name }));
    if (!velocity) {
      if (exists(sp)) await patch(sp, /bungeecord:\s*false/, 'bungeecord: true');
      else if (!exists(pg)) rep.push(tr('m_link_spigot', { name: b.name }));
    }
  }
  const targets = bs.map(b => ({ name: b.name, port: ports[b.id] ?? b.port }));
  await fsp.writeFile(cfg, velocity ? linkVelocity(text, targets) : linkBungee(text, targets));
  px.linked = bs.map(b => b.id);
  save();
  rep.unshift(tr('m_link_done', { n: bs.length, proxy: px.name }));
  return rep;
});

handle('group:start', async (gid) => {
  if (!settings.groups.some(g => g.id === gid)) throw new Error('Unknown group');
  for (const i of startOrder(instances.filter(x => x.group === gid))) {
    if (procs[i.id] || starting[i.id]) continue;
    await start(i.id);
    await new Promise<void>(r => setTimeout(r, 800));
  }
});

handle('group:stop', (gid) => {
  for (const i of stopOrder(instances.filter(x => x.group === gid))) stop(i.id);
});

handle('errors:list', (id) => tracker.list(get(id)));
handle('errors:clear', (id) => { tracker.clear(get(id)); });
handle('errors:open', async (id) => {
  const d = tracker.folder(get(id));
  fs.mkdirSync(d, { recursive: true });
  await shell.openPath(d);
});

let contribCache: { t: number; v: ContributorsResult } | null = null;
handle('about:contributors', async () => {
  if (contribCache && Date.now() - contribCache.t < 3_600_000) return contribCache.v;
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/contributors?per_page=50`,
      { headers: { 'User-Agent': 'MCDevHub', Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { login: string; html_url: string; avatar_url: string; contributions: number; type: string }[];
    const v: ContributorsResult = {
      ok: true,
      list: j.filter(c => c.type === 'User' && c.html_url.startsWith('https://github.com/') && c.avatar_url.startsWith('https://avatars.githubusercontent.com/'))
        .map(c => ({ login: c.login, url: c.html_url, avatar: c.avatar_url, contributions: c.contributions })),
    };
    contribCache = { t: Date.now(), v };
    return v;
  } catch { return { ok: false, list: [] }; }
});

let autoUpdater: AppUpdater | null = null;
try { autoUpdater = (require('electron-updater') as typeof import('electron-updater')).autoUpdater; } catch { /* updater not installed */ }
const upd = (s: UpdateState): void => send('update', s);
const updater = autoUpdater;

/** Updates need app-update.yml, which only installer builds contain (`npm run dist`), not `--dir` builds. */
const canUpdate = (): boolean =>
  app.isPackaged && !!updater && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));
let verifiedUpdate = false;

/** Short, actionable text for an updater error (offline, no release yet, rate limit); otherwise the raw first line. */
function updateError(e: unknown): string {
  const msg = errMsg(e).split('\n')[0] ?? '';
  const kind = classifyUpdateError(msg);
  return kind === 'other' ? msg : tr(`m_upd_err_${kind}`, { msg });
}

const GH_HEADERS = { 'User-Agent': 'MCDevHub', Accept: 'application/vnd.github+json' };

/** SHA-256 GitHub publishes for a release asset (asset digest, or the SHA256SUMS.txt asset as fallback). */
async function publishedUpdateHash(version: string, fileName: string): Promise<string | null> {
  const rel = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/tags/v${version}`, { headers: GH_HEADERS });
  if (!rel.ok) throw new Error(`GitHub API ${rel.status}`);
  const assets = ((await rel.json()) as { assets?: { name: string; digest?: string | null; browser_download_url: string }[] }).assets ?? [];
  const fromDigest = parseDigest(assets.find(a => a.name === fileName)?.digest);
  if (fromDigest) return fromDigest;
  const sums = assets.find(a => a.name === 'SHA256SUMS.txt');
  if (sums && sums.browser_download_url.startsWith(`https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/`)) {
    const r = await fetch(sums.browser_download_url, { headers: { 'User-Agent': 'MCDevHub' } });
    if (r.ok) return parseSums(await r.text()).get(fileName) ?? null;
  }
  return null;
}

/** Checks the downloaded installer against the hash published on GitHub; deletes it on mismatch. */
async function verifyUpdate(version: string, file: string): Promise<void> {
  const expected = await publishedUpdateHash(version, path.basename(file));
  if (!expected) throw new Error(tr('m_upd_nohash'));
  if ((await sha256File(file)) !== expected) {
    await fsp.rm(file, { force: true });
    throw new Error(tr('m_upd_mismatch'));
  }
}

if (updater) {
  updater.autoDownload = false; updater.autoInstallOnAppQuit = false;
  updater.on('checking-for-update', () => upd({ state: 'checking' }));
  updater.on('update-available', i => upd({ state: 'available', version: i.version }));
  updater.on('update-not-available', () => upd({ state: 'none' }));
  updater.on('download-progress', p => upd({ state: 'downloading', percent: Math.round(p.percent) }));
  updater.on('update-downloaded', (e: UpdateDownloadedEvent) => {
    verifiedUpdate = false;
    upd({ state: 'verifying' });
    verifyUpdate(e.version, e.downloadedFile)
      .then(() => { verifiedUpdate = true; upd({ state: 'ready', version: e.version }); })
      .catch(err => upd({ state: 'error', message: errMsg(err), verify: true }));
  });
  updater.on('error', e => upd({ state: 'error', message: updateError(e) }));
}
handle('changelog:get', () => { try { return fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8'); } catch { return ''; } });
handle('app:version', () => ({ version: app.getVersion(), packaged: app.isPackaged }));
handle('update:check', async () => {
  if (!canUpdate() || !updater) { upd({ state: 'dev' }); return; }
  try { await updater.checkForUpdates(); } catch (e) { upd({ state: 'error', message: updateError(e) }); }
});
handle('update:download', async () => { try { await updater?.downloadUpdate(); } catch (e) { upd({ state: 'error', message: updateError(e) }); } });
handle('update:install', async () => {
  if (!verifiedUpdate) throw new Error(tr('m_upd_unverified'));
  const ids = Object.keys(procs);
  if (ids.length) {
    ids.forEach(stop); const t0 = Date.now();
    await new Promise<void>(r => { const iv = setInterval(() => { if (!Object.keys(procs).length || Date.now() - t0 > 20000) { clearInterval(iv); r(); } }, 300); });
  }
  updater?.quitAndInstall();
});

const LOCK_FILE = path.join(ROOT, '.lock');
app.on('will-quit', () => releaseDataLock(LOCK_FILE));
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

if (gotLock) app.whenReady().then(() => {
  if (!acquireDataLock(LOCK_FILE)) { dialog.showErrorBox('MC Dev Hub', tr('m_already_running')); app.quit(); return; }
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
  const w = new BrowserWindow({
    width: 1280, height: 820, backgroundColor: '#0d0f12', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true,
      devTools: !app.isPackaged,
    },
  });
  win = w;
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.on('devtools-opened', () => { if (app.isPackaged) w.webContents.closeDevTools(); });
  void w.loadFile(path.join(__dirname, 'index.html'));
  if (canUpdate() && updater && settings.autoUpdate) setTimeout(() => { updater.checkForUpdates().catch(() => {}); }, 4000);
});
app.on('window-all-closed', () => app.quit());
