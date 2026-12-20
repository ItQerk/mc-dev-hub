import { describe, expect, it } from 'vitest';
import { isPlain, parseAnsi, plainStyle } from '../src/renderer/ansi';

describe('ANSI parser', () => {
  it('leaves plain text alone', () => {
    const st = plainStyle();
    expect(parseAnsi('hello\n', st)).toEqual([{ text: 'hello\n', style: plainStyle() }]);
    expect(isPlain(st)).toBe(true);
  });

  it('colors text between codes and resets', () => {
    const st = plainStyle();
    const segs = parseAnsi('a\x1b[31mred\x1b[0mb', st);
    expect(segs.map(s => [s.text, s.style.fg])).toEqual([['a', null], ['red', '#f87171'], ['b', null]]);
    expect(isPlain(st)).toBe(true);
  });

  it('keeps the style across chunks of one console', () => {
    const st = plainStyle();
    parseAnsi('\x1b[1;32mstart', st);
    const next = parseAnsi(' more\n', st);
    expect(next[0]!.style).toMatchObject({ fg: '#4ade80', bold: true });
  });

  it('supports bright, 256-color and RGB colors', () => {
    const st = plainStyle();
    expect(parseAnsi('\x1b[93mx', st)[0]!.style.fg).toBe('#fde68a');
    expect(parseAnsi('\x1b[38;5;196mx', st)[0]!.style.fg).toBe('rgb(255,0,0)');
    expect(parseAnsi('\x1b[38;2;10;20;30mx', st)[0]!.style.fg).toBe('rgb(10,20,30)');
    expect(parseAnsi('\x1b[39mx', st)[0]!.style.fg).toBeNull();
  });

  it('drops other control sequences and a lone reset', () => {
    const st = plainStyle();
    expect(parseAnsi('\x1b[K\x1b[2Kline\x1b[m', st).map(s => s.text)).toEqual(['line']);
  });
});
