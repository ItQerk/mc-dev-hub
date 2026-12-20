export interface AnsiStyle {
  fg: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

export interface AnsiSegment {
  text: string;
  style: AnsiStyle;
}

export const plainStyle = (): AnsiStyle => ({ fg: null, bold: false, italic: false, underline: false });
export const isPlain = (s: AnsiStyle): boolean => s.fg === null && !s.bold && !s.italic && !s.underline;

/** Colors tuned for the dark console background (index 0-7 normal, 8-15 bright). */
const PALETTE = ['#6b7280', '#f87171', '#4ade80', '#fbbf24', '#60a5fa', '#e879f9', '#22d3ee', '#e5e7eb',
  '#9ca3af', '#fca5a5', '#86efac', '#fde68a', '#93c5fd', '#f0abfc', '#67e8f9', '#ffffff'];
const LEVELS = [0, 95, 135, 175, 215, 255];

function color256(n: number): string | null {
  if (n < 0 || n > 255) return null;
  if (n < 16) return PALETTE[n]!;
  if (n < 232) { const k = n - 16; return `rgb(${LEVELS[Math.floor(k / 36)]},${LEVELS[Math.floor(k / 6) % 6]},${LEVELS[k % 6]})`; }
  const g = 8 + (n - 232) * 10;
  return `rgb(${g},${g},${g})`;
}

/** Applies one SGR parameter list ("1;31", "38;5;208", ...) to the style. */
function applySgr(style: AnsiStyle, params: string): void {
  const codes = params === '' ? [0] : params.split(';').map(Number);
  for (let k = 0; k < codes.length; k++) {
    const c = codes[k]!;
    if (c === 0) Object.assign(style, plainStyle());
    else if (c === 1) style.bold = true;
    else if (c === 3) style.italic = true;
    else if (c === 4) style.underline = true;
    else if (c === 22) style.bold = false;
    else if (c === 23) style.italic = false;
    else if (c === 24) style.underline = false;
    else if (c >= 30 && c <= 37) style.fg = PALETTE[c - 30]!;
    else if (c >= 90 && c <= 97) style.fg = PALETTE[c - 90 + 8]!;
    else if (c === 39) style.fg = null;
    else if (c === 38 || c === 48) {
      const mode = codes[k + 1];
      let color: string | null = null;
      if (mode === 5) { color = color256(codes[k + 2] ?? -1); k += 2; }
      else if (mode === 2) { color = `rgb(${codes[k + 2] ?? 0},${codes[k + 3] ?? 0},${codes[k + 4] ?? 0})`; k += 4; }
      if (c === 38) style.fg = color;
    }
  }
}

const CSI = /\x1b\[([0-9;]*)m|\x1b\[[0-9;?]*[A-Za-z]/g;

/**
 * Splits text with ANSI escape codes into styled segments. `state` is the style at the start of the text
 * and is updated in place, so consecutive chunks of one console continue correctly.
 * Colors, bold, italic and underline are supported; other control sequences (cursor moves, clears) are dropped.
 */
export function parseAnsi(text: string, state: AnsiStyle): AnsiSegment[] {
  const out: AnsiSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(CSI)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at), style: { ...state } });
    if (m[1] !== undefined) applySgr(state, m[1]);
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), style: { ...state } });
  return out;
}
