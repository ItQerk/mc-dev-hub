import { describe, expect, it } from 'vitest';
import { isPlain, plainStyle } from '../src/renderer/ansi';
import { colorizeLine, minecraftSegments, renderConsoleLine, tagColor } from '../src/renderer/consolecolors';

const join = (line: string): string => colorizeLine(line).map(s => s.text).join('');
const find = (line: string, text: string) => colorizeLine(line).find(s => s.text === text);

describe('console line colors', () => {
  it('never changes the text of a line', () => {
    for (const l of [
      '[19:02:14 INFO]: Starting minecraft server version 1.21.4\n', '[19:02:11] [Server thread/WARN]: Slow tick\n', '[MyPlugin] hello\n',
      '\tat com.x.Y.z(Y.java:1)\n', 'plain text', '> list\n', '', '[12:00:00 ERROR]: [A][B] x\n',
    ]) expect(join(l)).toBe(l);
  });

  it('only removes Minecraft color codes from the text', () => {
    expect(join('[19:02:20 INFO]: [MyPlugin] \u00a7aEnabled\u00a7r!\n')).toBe('[19:02:20 INFO]: [MyPlugin] Enabled!\n');
  });

  it('colors the level and dims the timestamp (Paper and vanilla formats)', () => {
    expect(find('[19:02:14 INFO]: hi\n', 'INFO')).toMatchObject({ color: '#4ade80', bold: true });
    expect(find('[19:02:14 WARN]: hi\n', 'WARN')?.color).toBe('#fbbf24');
    expect(find('[19:02:14 ERROR]: hi\n', 'ERROR')?.color).toBe('#f87171');
    expect(find('[19:02:14] [Server thread/ERROR]: hi\n', 'ERROR')?.color).toBe('#f87171');
    expect(colorizeLine('[19:02:14 INFO]: hi\n')[0]).toMatchObject({ text: '[19:02:14 ', color: '#6b7a89' });
  });

  it('gives each plugin tag its own stable color', () => {
    const a = find('[19:02:14 INFO]: [MyPlugin] Loading\n', '[MyPlugin]');
    expect(a?.color).toBe(tagColor('MyPlugin'));
    expect(tagColor('MyPlugin')).toBe(tagColor('MyPlugin'));
    expect(new Set(['MyPlugin', 'Vault', 'WorldEdit', 'Essentials', 'LuckPerms'].map(tagColor)).size).toBeGreaterThan(2);
    expect(find('[MyPlugin] hello\n', '[MyPlugin]')?.color).toBe(tagColor('MyPlugin'));
  });

  it('colors error and warning messages and stack traces', () => {
    expect(colorizeLine('[19:02:14 ERROR]: boom\n').find(s => s.text === 'boom')?.color).toBe('#f87171');
    expect(colorizeLine('[19:02:14 WARN]: careful\n').find(s => s.text === 'careful')?.color).toBe('#fbbf24');
    expect(colorizeLine('\tat com.x.Y.z(Y.java:1)\n')[0]).toMatchObject({ cls: 'e' });
    expect(colorizeLine('java.lang.NullPointerException: x\n')[0]).toMatchObject({ cls: 'e' });
  });

  it('marks app messages and command echoes', () => {
    expect(colorizeLine('[MCDevHub] Using Java 21\n')[0]).toMatchObject({ cls: 'm' });
    expect(colorizeLine('> list\n')[0]).toMatchObject({ cls: 'm' });
  });

  it('colors join and leave messages', () => {
    expect(colorizeLine('[19:02:40 INFO]: Steve joined the game\n').find(s => s.text === 'Steve joined the game')?.color).toBe('#4ade80');
    expect(colorizeLine('[19:02:41 INFO]: Steve left the game\n').find(s => s.text === 'Steve left the game')?.color).toBe('#fbbf24');
  });
});

describe('Minecraft color codes', () => {
  it('colors text after a code and resets', () => {
    const segs = minecraftSegments('\u00a7aGreen\u00a7r plain \u00a7c\u00a7lbold red');
    expect(segs.map(s => [s.text, s.color, s.bold])).toEqual([['Green', '#4ade80', false], [' plain ', undefined, false], ['bold red', '#f87171', true]]);
  });

  it('keeps text without codes untouched', () => {
    expect(minecraftSegments('nothing special')).toEqual([{ text: 'nothing special', color: undefined, bold: false, italic: false, underline: false }]);
  });
});

describe('console line rendering with server colors', () => {
  const ESC = '\x1b';
  const run = (line: string, state = plainStyle(), highlight = true) => renderConsoleLine(line, state, highlight);

  it('keeps the colors the server sends', () => {
    const segs = run(`${ESC}[31;1m[12:00:00 ERROR]: boom\n`);
    expect(segs[0]).toMatchObject({ color: '#f87171', bold: true });
  });

  it('colors plain lines even when they carry only a reset code', () => {
    const segs = run(`${ESC}[m[12:00:01 INFO]: [MyPlugin] hi\n`);
    expect(segs.find(s => s.text === 'INFO')?.color).toBe('#4ade80');
    expect(segs.find(s => s.text === '[MyPlugin]')?.color).toBe(tagColor('MyPlugin'));
  });

  it('never lets a color the server forgot to reset leak into the next lines', () => {
    const state = plainStyle();
    run(`${ESC}[31;1m[12:00:00 ERROR]: boom\n`, state);
    const next = run('[12:00:01 INFO]: [MyPlugin] hi\n', state);
    expect(next.find(s => s.text === 'INFO')?.color).toBe('#4ade80');
    expect(isPlain(state)).toBe(true);
  });

  it('continues a color across chunks that end in the middle of a line', () => {
    const state = plainStyle();
    run(`${ESC}[32mgre`, state);
    expect(run('en text\n', state)[0]).toMatchObject({ text: 'en text\n', color: '#4ade80' });
    expect(isPlain(state)).toBe(true);
  });

  it('falls back to red and yellow classes when highlighting is off', () => {
    expect(run('[12:00:00 ERROR]: x\n', plainStyle(), false)).toEqual([{ text: '[12:00:00 ERROR]: x\n', cls: 'e' }]);
    expect(run('[12:00:00 WARN]: x\n', plainStyle(), false)[0]).toMatchObject({ cls: 'w' });
    expect(run('[12:00:00 INFO]: x\n', plainStyle(), false)[0]!.cls).toBeUndefined();
  });
});
