import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import YAML from 'yaml';
import type { ErrorEntry, Instance } from '../shared/types';

export interface PluginIdentity {
  name: string;
  /** Package prefix of the plugin's main class (first three segments) */
  pkg: string;
  jar: string;
}

const identCache = new Map<string, { mtime: number; ident: PluginIdentity | null }>();

/** Reads name and main class package from plugin.yml / paper-plugin.yml inside a plugin jar. */
const SERVER_PACKAGES = /^(?:net\.minecraft|org\.bukkit|org\.spigotmc|io\.papermc|com\.mojang|com\.destroystokyo|ca\.spottedleaf|java|javax|jdk|sun)(?:\.|$)/;
/** A package prefix is only usable for attribution when it is specific to the plugin. */
const usablePackage = (pkg: string): string => (pkg.includes('.') && !SERVER_PACKAGES.test(pkg) ? pkg : '');

export function readPluginIdentity(jarPath: string): PluginIdentity | null {
  try {
    const st = fs.statSync(jarPath);
    const hit = identCache.get(jarPath);
    if (hit && hit.mtime === st.mtimeMs) return hit.ident;
    const files = unzipSync(new Uint8Array(fs.readFileSync(jarPath)), {
      filter: f => f.name === 'plugin.yml' || f.name === 'paper-plugin.yml',
    });
    const raw = files['paper-plugin.yml'] ?? files['plugin.yml'];
    let ident: PluginIdentity | null = null;
    if (raw) {
      const y = YAML.parse(strFromU8(raw)) as { name?: unknown; main?: unknown } | null;
      if (y && typeof y.name === 'string') {
        const parts = String(y.main ?? '').split('.'); parts.pop();
        ident = { name: y.name, pkg: usablePackage(parts.slice(0, 3).join('.')), jar: path.basename(jarPath) };
      }
    }
    identCache.set(jarPath, { mtime: st.mtimeMs, ident });
    return ident;
  } catch { return null; }
}

const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const LEVEL = /\b(ERROR|SEVERE|FATAL)\b/;
const PREFIX = /^(?:\[[^\]]*]\s*)+:?\s?/;
const FRAME = /^\s+at\s|^Caused by:|^\s*\.\.\. \d+ more|^\s*Suppressed:/;
const EXC = /^(?:[\w$]+\.)*[\w$]*(?:Exception|Error|Throwable)\b/;
const MAX_LINES = 150;
const MAX_FILE = 5 * 1024 * 1024;
const reEsc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface Pending { time: string; level: ErrorEntry['level']; lines: string[] }

/**
 * Detects errors and stack traces in server output, attributes them to the plugin under test
 * (by name, jar file name or package of its main class) and stores them per instance.
 */
export class ErrorTracker {
  private pending = new Map<string, Pending>();
  private partial = new Map<string, string>();
  private timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly dir: string,
    private readonly emit: (id: string, e: ErrorEntry) => void,
    private readonly pluginsDir: (inst: Instance) => string = () => '',
  ) {}

  /** Feeds a chunk of raw server output. */
  feed(inst: Instance, chunk: string): void {
    const lines = ((this.partial.get(inst.id) ?? '') + chunk).split(/\r?\n/);
    this.partial.set(inst.id, lines.pop() ?? '');
    for (const l of lines) this.line(inst, l.replace(ANSI, ''));
  }

  /** Flushes anything still buffered (call when the process ends). */
  finish(inst: Instance): void {
    const rest = this.partial.get(inst.id);
    if (rest) this.line(inst, rest.replace(ANSI, ''));
    this.partial.delete(inst.id);
    this.flush(inst);
  }

  /** Records that the server process died unexpectedly. */
  recordExit(inst: Instance, code: number | null): void {
    this.store(inst, { time: new Date().toISOString(), level: 'FATAL', lines: [`Server process exited with code ${code ?? '?'}`] }, null);
  }

  private line(inst: Instance, line: string): void {
    const cur = this.pending.get(inst.id);
    const hasPrefix = PREFIX.test(line);
    if (cur && !hasPrefix && (FRAME.test(line) || EXC.test(line) || /^\s/.test(line))) {
      if (cur.lines.length < MAX_LINES) cur.lines.push(line);
      this.arm(inst); return;
    }
    this.flush(inst);
    const level = hasPrefix ? LEVEL.exec(PREFIX.exec(line)![0])?.[1] : undefined;
    if (level) this.start(inst, level as ErrorEntry['level'], line);
    else if (!hasPrefix && EXC.test(line)) this.start(inst, 'ERROR', line);
  }

  private start(inst: Instance, level: ErrorEntry['level'], line: string): void {
    this.pending.set(inst.id, { time: new Date().toISOString(), level, lines: [line] });
    this.arm(inst);
  }

  private arm(inst: Instance): void {
    clearTimeout(this.timers.get(inst.id));
    this.timers.set(inst.id, setTimeout(() => this.flush(inst), 600));
  }

  private flush(inst: Instance): void {
    clearTimeout(this.timers.get(inst.id));
    const p = this.pending.get(inst.id);
    if (!p) return;
    this.pending.delete(inst.id);
    this.store(inst, p, this.attribute(inst, p.lines.join('\n')));
  }

  /** Finds the plugin an error belongs to: the plugin under test first, then any other installed plugin. */
  private attribute(inst: Instance, text: string): { name: string; mine: boolean } | null {
    const matches = (i: PluginIdentity): boolean =>
      text.includes(`[${i.name}]`) ||
      new RegExp(`\\b${reEsc(i.name)}\\b(?: v?\\d|\\.jar)`).test(text) ||
      text.includes(i.jar) ||
      (i.pkg !== '' && text.includes(`at ${i.pkg}.`));
    const mine = inst.pluginJar ? readPluginIdentity(inst.pluginJar) : null;
    if (mine && matches(mine)) return { name: mine.name, mine: true };
    for (const other of this.installed(inst)) if (other.name !== mine?.name && matches(other)) return { name: other.name, mine: false };
    return null;
  }

  private installed(inst: Instance): PluginIdentity[] {
    const dir = this.pluginsDir(inst);
    if (!dir) return [];
    try {
      return fs.readdirSync(dir).filter(f => f.toLowerCase().endsWith('.jar'))
        .map(f => readPluginIdentity(path.join(dir, f))).filter((i): i is PluginIdentity => i !== null);
    } catch { return []; }
  }

  private store(inst: Instance, p: Pending, found: { name: string; mine: boolean } | null): void {
    const message = (p.lines[0] ?? '').replace(PREFIX, '').trim().slice(0, 300) || 'Error';
    const entry: ErrorEntry = {
      id: crypto.randomUUID(), time: p.time, instanceId: inst.id, level: p.level,
      plugin: found?.name ?? null, source: found ? (found.mine ? 'plugin' : 'other') : 'server', message, lines: p.lines,
    };
    const d = this.folder(inst);
    fs.mkdirSync(d, { recursive: true });
    const jsonl = path.join(d, 'errors.jsonl');
    try { if (fs.statSync(jsonl).size > MAX_FILE) fs.renameSync(jsonl, jsonl + '.old'); } catch { /* no file yet */ }
    fs.appendFileSync(jsonl, JSON.stringify(entry) + '\n');
    fs.appendFileSync(path.join(d, 'errors.log'),
      `[${entry.time}] [${entry.level}] [${found ? (found.mine ? 'PLUGIN ' : 'OTHER PLUGIN ') + found.name : 'SERVER'}]\n${p.lines.join('\n')}\n\n`);
    this.emit(inst.id, entry);
  }

  folder(inst: Instance): string { return path.join(this.dir, inst.name); }

  list(inst: Instance, limit = 500): ErrorEntry[] {
    try {
      const lines = fs.readFileSync(path.join(this.folder(inst), 'errors.jsonl'), 'utf8').split('\n').filter(Boolean);
      return lines.slice(-limit).map(l => JSON.parse(l) as ErrorEntry);
    } catch { return []; }
  }

  /** Number of stored errors attributed to the plugin. */
  count(inst: Instance): number {
    try {
      const t = fs.readFileSync(path.join(this.folder(inst), 'errors.jsonl'), 'utf8');
      return (t.match(/"source":"plugin"/g) ?? []).length;
    } catch { return 0; }
  }

  clear(inst: Instance): void {
    for (const f of ['errors.jsonl', 'errors.jsonl.old', 'errors.log']) fs.rmSync(path.join(this.folder(inst), f), { force: true });
  }
}
