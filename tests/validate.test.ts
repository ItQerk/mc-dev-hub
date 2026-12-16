import { describe, expect, it } from 'vitest';
import { kindOf, validate } from '../src/renderer/validate';

describe('editor validation', () => {
  it('picks a validator by extension', () => {
    expect(kindOf('plugins/X/config.yml')).toBe('YAML');
    expect(kindOf('a.JSON')).toBe('JSON');
    expect(kindOf('notes.txt')).toBeNull();
  });

  it('accepts valid YAML and JSON', () => {
    expect(validate('YAML', 'a: 1\nb:\n  - x\n  - y\n')).toBeNull();
    expect(validate('JSON', '{"a":[1,2,{"b":null}],"c":"\\u00e9"}')).toBeNull();
    expect(validate('JSON', '')).toBeNull();
  });

  it('reports YAML problems with a position', () => {
    expect(validate('YAML', 'a: 1\nb: [1, 2\nc: 3\n')?.line).toBeGreaterThanOrEqual(2);
    expect(validate('YAML', 'a: 1\na: 2\n')).not.toBeNull();
  });

  it('locates JSON problems', () => {
    expect(validate('JSON', '{\n  "a": 1,\n  "b": }\n')).toMatchObject({ line: 3 });
    expect(validate('JSON', '{"a": 1,}')).not.toBeNull();
    expect(validate('JSON', '[1,]')).not.toBeNull();
    expect(validate('JSON', '{"a":1} x')).not.toBeNull();
  });
});
