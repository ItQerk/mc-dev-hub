import { esc } from './dom';

export type Syntax = 'JSON' | 'YAML' | 'PROPERTIES';

/** Which highlighter applies to a file name (null: plain text). */
export function syntaxOf(file: string): Syntax | null {
  const ext = file.split('.').pop()?.toLowerCase();
  return ext === 'json' ? 'JSON' : ext === 'yml' || ext === 'yaml' ? 'YAML' : ext === 'properties' ? 'PROPERTIES' : null;
}

const span = (cls: string, text: string): string => `<span class="${cls}">${esc(text)}</span>`;

const JSON_TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[{}[\],:]/g;

function jsonLine(line: string): string {
  let out = '', last = 0;
  for (const m of line.matchAll(JSON_TOKEN)) {
    const at = m.index ?? 0, tok = m[0];
    out += esc(line.slice(last, at));
    if (m[1] !== undefined) out += m[2] !== undefined ? span('sy-key', m[1]) + span('sy-pun', m[2]) : span('sy-str', m[1]);
    else if (/^(?:true|false|null)$/.test(tok)) out += span('sy-kw', tok);
    else if (/^[{}[\],:]$/.test(tok)) out += span('sy-pun', tok);
    else out += span('sy-num', tok);
    last = at + tok.length;
  }
  return out + esc(line.slice(last));
}

/** Splits "value # comment" at the first # that starts a comment (not inside quotes). */
function splitComment(line: string): [string, string] {
  let quote = '';
  for (let k = 0; k < line.length; k++) {
    const c = line[k]!;
    if (quote) {
      if (c === '\\' && quote === '"') k++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      if (k === 0 || /[\s:\-[{,]/.test(line[k - 1]!)) quote = c;
    } else if (c === '#' && (k === 0 || /\s/.test(line[k - 1]!))) return [line.slice(0, k), line.slice(k)];
  }
  return [line, ''];
}

function yamlScalar(value: string): string {
  const m = /^(\s*)(.*?)(\s*)$/.exec(value)!;
  const lead = m[1]!, body = m[2]!, trail = m[3]!;
  if (!body) return esc(value);
  let html: string;
  if (/^"(?:\\.|[^"\\])*"$/.test(body) || /^'(?:[^']|'')*'$/.test(body)) html = span('sy-str', body);
  else if (/^(?:true|false|yes|no|on|off|null|~)$/i.test(body)) html = span('sy-kw', body);
  else if (/^[-+]?\d[\d_]*(?:\.\d+)?(?:[eE][-+]?\d+)?$|^0x[0-9a-fA-F]+$/.test(body)) html = span('sy-num', body);
  else if (/^[&*!]/.test(body)) html = span('sy-anchor', body);
  else if (/^[|>][-+0-9]*$/.test(body)) html = span('sy-pun', body);
  else if (/^[[{]/.test(body)) html = jsonLine(body);
  else html = esc(body);
  return esc(lead) + html + esc(trail);
}

const YAML_KEY = /^(\s*)((?:-\s+)*)("(?:\\.|[^"\\])*"|'(?:[^']|'')*'|[^\s#'"[{-][^#]*?|-[^\s#][^#]*?)(\s*:)(?=\s|$)(.*)$/;
const YAML_ITEM = /^(\s*)((?:-\s+)+)(.*)$/;

function yamlLine(line: string, state: { block: number | null }): string {
  if (state.block !== null) {
    if (!line.trim()) return esc(line);
    const indent = /^\s*/.exec(line)![0].length;
    if (indent > state.block) return span('sy-str', line);
    state.block = null;
  }
  const [code, comment] = splitComment(line);
  const tail = comment ? span('sy-com', comment) : '';
  if (/^(?:---|\.\.\.)\s*$/.test(code)) return span('sy-pun', code) + tail;
  const key = YAML_KEY.exec(code);
  if (key) {
    const rest = key[5]!;
    if (/^\s*[|>][-+0-9]*\s*$/.test(rest)) state.block = key[1]!.length;
    return esc(key[1]!) + (key[2] ? span('sy-pun', key[2]) : '') + span('sy-key', key[3]!) + span('sy-pun', key[4]!) + yamlScalar(rest) + tail;
  }
  const item = YAML_ITEM.exec(code);
  if (item) return esc(item[1]!) + span('sy-pun', item[2]!) + yamlScalar(item[3]!) + tail;
  return yamlScalar(code) + tail;
}

function propertiesLine(line: string): string {
  if (/^\s*[#!]/.test(line)) return span('sy-com', line);
  const m = /^(\s*)([^=:\s][^=:]*?)(\s*[=:]\s*)(.*)$/.exec(line);
  if (!m) return esc(line);
  const v = m[4]!;
  const value = /^(?:true|false)$/i.test(v) ? span('sy-kw', v) : /^-?\d+(?:\.\d+)?$/.test(v) ? span('sy-num', v) : esc(v);
  return esc(m[1]!) + span('sy-key', m[2]!) + span('sy-pun', m[3]!) + value;
}

/**
 * Returns HTML for the text with syntax colors, line by line (so the markup of a line never leaks into the next).
 * `errorLine` (1-based) gets a red background.
 */
export function highlight(syntax: Syntax, text: string, errorLine?: number): string {
  const state = { block: null as number | null };
  const lines = text.split('\n').map((l, k) => {
    const line = l.endsWith('\r') ? l.slice(0, -1) : l;
    const html = syntax === 'JSON' ? jsonLine(line) : syntax === 'YAML' ? yamlLine(line, state) : propertiesLine(line);
    return errorLine === k + 1 ? `<span class="eline">${html || ' '}</span>` : html;
  });
  return lines.join('\n') + '\n';
}
