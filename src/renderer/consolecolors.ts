import { isPlain, parseAnsi, plainStyle, type AnsiStyle } from './ansi';

export interface ColoredSegment {
  text: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Existing console class (e = error, m = app message) used instead of an explicit color */
  cls?: 'e' | 'w' | 'm';
}

const DIM = '#6b7a89';
const LEVEL_COLOR: Record<string, string> = {
  INFO: '#4ade80', WARN: '#fbbf24', WARNING: '#fbbf24', ERROR: '#f87171', SEVERE: '#f87171', FATAL: '#f87171', DEBUG: '#9ca3af', TRACE: '#9ca3af',
};
/** Cool colors only, so a plugin name is never confused with a level color (green, yellow, red). */
const TAG_COLORS = ['#22d3ee', '#f0abfc', '#60a5fa', '#c4b5fd', '#5eead4', '#f9a8d4', '#a5b4fc', '#7dd3fc'];
const MC_COLORS: Record<string, string> = {
  '0': '#6b7280', '1': '#3b82f6', '2': '#16a34a', '3': '#06b6d4', '4': '#ef4444', '5': '#a855f7', '6': '#f59e0b', '7': '#d1d5db',
  '8': '#6b7280', '9': '#60a5fa', a: '#4ade80', b: '#67e8f9', c: '#f87171', d: '#f0abfc', e: '#fde68a', f: '#ffffff',
};
const LEVEL = /\b(INFO|WARN(?:ING)?|ERROR|SEVERE|FATAL|DEBUG|TRACE)\b/;
const STACK = /^\s+at\s|^Caused by:|^\s*\.\.\. \d+ more|^(?:[\w$]+\.)+[\w$]*(?:Exception|Error)\b/;

/** The same plugin name always gets the same color. */
export function tagColor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TAG_COLORS[h % TAG_COLORS.length]!;
}

/** Minecraft formatting codes (section sign + 0-9a-f, l, o, n, r) to colored segments; other text keeps `base`. */
export function minecraftSegments(text: string, base?: string): ColoredSegment[] {
  const out: ColoredSegment[] = [];
  let color = base, bold = false, italic = false, underline = false, last = 0;
  const push = (t: string): void => { if (t) out.push({ text: t, color, bold, italic, underline }); };
  for (const m of text.matchAll(/§([0-9a-fk-or])/gi)) {
    push(text.slice(last, m.index));
    const code = m[1]!.toLowerCase();
    if (MC_COLORS[code]) { color = MC_COLORS[code]; bold = italic = underline = false; }
    else if (code === 'l') bold = true;
    else if (code === 'o') italic = true;
    else if (code === 'n') underline = true;
    else if (code === 'r') { color = base; bold = italic = underline = false; }
    last = (m.index ?? 0) + m[0].length;
  }
  push(text.slice(last));
  return out;
}

/**
 * Colors one console line that has no ANSI codes: timestamp dim, level in its color, every [PluginName]
 * in its own color, errors and warnings in red and yellow, Minecraft color codes, join/leave messages.
 * The segment texts always add up to the original line.
 */
export function colorizeLine(line: string): ColoredSegment[] {
  const nl = line.endsWith('\n') ? '\n' : '';
  const text = nl ? line.slice(0, -1) : line;
  if (/^(>|\[MCDevHub\])/.test(text)) return [{ text: line, cls: 'm' }];
  if (STACK.test(text)) return [{ text: line, cls: 'e' }];

  const m = /^((?:\[[^\]]*\]|[ \t]+|:)+)(.*)$/.exec(text);
  if (!m || !m[1]!.includes('[')) return minecraftSegments(line);
  const segs: ColoredSegment[] = [];
  let level = '';
  for (const tok of m[1]!.matchAll(/\[[^\]]*\]|\s+|:/g)) {
    const g = tok[0];
    if (!g.startsWith('[')) { segs.push({ text: g, color: g === ':' ? DIM : undefined }); continue; }
    const found = LEVEL.exec(g);
    if (found) {
      level = level || found[1]!;
      const at = found.index;
      segs.push({ text: g.slice(0, at), color: DIM }, { text: found[0], color: LEVEL_COLOR[found[1]!], bold: true }, { text: g.slice(at + found[0].length), color: DIM });
    } else if (/^\[\d{1,2}:\d{2}/.test(g) || g.includes('/')) segs.push({ text: g, color: DIM });
    else segs.push({ text: g, color: tagColor(g.slice(1, -1)) });
  }
  let rest = m[2]!;
  const base = level === 'ERROR' || level === 'SEVERE' || level === 'FATAL' ? LEVEL_COLOR.ERROR : level.startsWith('WARN') ? LEVEL_COLOR.WARN : undefined;
  for (let tag = /^\[([^\]]+)\](\s?)/.exec(rest); tag; tag = /^\[([^\]]+)\](\s?)/.exec(rest)) {
    segs.push({ text: tag[0].trimEnd(), color: tagColor(tag[1]!) });
    if (tag[2]) segs.push({ text: tag[2] });
    rest = rest.slice(tag[0].length);
  }
  const mood = /\bjoined the game\b|^Done \(/.test(rest) ? LEVEL_COLOR.INFO : /\bleft the game\b/.test(rest) ? LEVEL_COLOR.WARN : base;
  segs.push(...minecraftSegments(rest, mood));
  if (nl) segs.push({ text: nl });
  return segs.filter(s => s.text !== '');
}

/** Class-based fallback coloring (errors red, warnings yellow) used when line highlighting is switched off. */
function levelClass(line: string): ColoredSegment['cls'] | undefined {
  if (/ERROR|Exception|SEVERE|\tat /.test(line)) return 'e';
  if (/WARN/.test(line)) return 'w';
  if (/^(>|\[MCDevHub\])/.test(line)) return 'm';
  return undefined;
}

/**
 * Turns one console line into colored segments.
 * - Colors sent by the server (ANSI) are kept. A line whose ANSI codes set no color at all (for example only a reset)
 *   counts as plain and gets the app's own coloring.
 * - `state` carries the ANSI style across chunks that end in the middle of a line, and is reset at every line end,
 *   so a color that the server forgets to reset can never leak into the following lines.
 */
export function renderConsoleLine(line: string, state: AnsiStyle, highlight: boolean): ColoredSegment[] {
  const segs = parseAnsi(line, state);
  let out: ColoredSegment[];
  if (segs.some(s => !isPlain(s.style))) {
    out = segs.map(s => ({ text: s.text, color: s.style.fg ?? undefined, bold: s.style.bold, italic: s.style.italic, underline: s.style.underline }));
  } else {
    const text = segs.map(s => s.text).join('');
    out = highlight ? colorizeLine(text) : [{ text, cls: levelClass(text) }];
  }
  if (line.endsWith('\n')) Object.assign(state, plainStyle());
  return out;
}
