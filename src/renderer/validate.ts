import YAML from 'yaml';

export type Kind = 'YAML' | 'JSON';

export interface Problem {
  line: number;
  col: number;
  message: string;
}

/** Which validator applies to a file name (null: plain text, nothing to validate). */
export function kindOf(file: string): Kind | null {
  const ext = file.split('.').pop()?.toLowerCase();
  return ext === 'yml' || ext === 'yaml' ? 'YAML' : ext === 'json' ? 'JSON' : null;
}

function posToLineCol(text: string, pos: number): { line: number; col: number } {
  const before = text.slice(0, pos).split('\n');
  return { line: before.length, col: (before[before.length - 1] ?? '').length + 1 };
}

interface Located { pos: number; message: string }

/** Minimal strict JSON scanner that reports where and why the text is invalid (V8 messages vary in detail). */
function locateJson(text: string): Located {
  let i = 0;
  const fail = (message: string, at = i): never => { throw { pos: at, message } satisfies Located; };
  const ws = (): void => { while (i < text.length && ' \t\n\r'.includes(text[i]!)) i++; };
  const str = (): void => {
    i++;
    while (i < text.length) {
      const c = text[i]!;
      if (c === '"') { i++; return; }
      if (c === '\\') i += 2;
      else if (c < ' ') fail('Control character inside a string');
      else i++;
    }
    fail('Unterminated string', text.length);
  };
  const value = (): void => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; ws();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws();
        if (text[i] !== '"') fail('Expected a property name in double quotes');
        str(); ws();
        if (text[i] !== ':') fail("Expected ':' after the property name");
        i++; value(); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; return; }
        fail("Expected ',' or '}'");
      }
    }
    if (c === '[') {
      i++; ws();
      if (text[i] === ']') { i++; return; }
      for (;;) {
        value(); ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; return; }
        fail("Expected ',' or ']'");
      }
    }
    if (c === '"') { str(); return; }
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i));
    if (!m) fail(i >= text.length ? 'Unexpected end of the file' : `Unexpected character '${c}'`);
    i += m![0].length;
  };
  try {
    value(); ws();
    if (i < text.length) fail('Unexpected data after the end of the JSON value');
  } catch (e) { return e as Located; }
  return { pos: 0, message: 'Invalid JSON' };
}

/** Returns the first syntax problem or null when the text is valid. */
export function validate(kind: Kind, text: string): Problem | null {
  if (kind === 'JSON') {
    if (!text.trim()) return null;
    try { JSON.parse(text); return null; } catch {
      const { pos, message } = locateJson(text);
      return { ...posToLineCol(text, pos), message };
    }
  }
  const err = YAML.parseDocument(text).errors[0];
  if (!err) return null;
  const lp = err.linePos?.[0];
  return { line: lp?.line ?? 1, col: lp?.col ?? 1, message: (err.message.split('\n')[0] ?? '').trim() };
}
