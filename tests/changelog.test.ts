import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseChangelog } from '../src/shared/changelog';

describe('changelog parser', () => {
  it('parses releases, sections, continuation lines and ignores link definitions', () => {
    const r = parseChangelog('# C\n\n## [Unreleased]\n- loose item\n  continued\n### Fixed\n- a\n\n## [1.0.0] - 2026-01-01\n### Added\n- x\n\n[1.0.0]: https://example.com\n');
    expect(r.map(x => x.version)).toEqual(['Unreleased', '1.0.0']);
    expect(r[0]!.sections[0]).toEqual({ title: 'Changes', items: ['loose item continued'] });
    expect(r[1]).toMatchObject({ date: '2026-01-01', sections: [{ title: 'Added', items: ['x'] }] });
  });

  it('parses the real CHANGELOG.md', () => {
    const r = parseChangelog(fs.readFileSync('CHANGELOG.md', 'utf8'));
    expect(r[0]!.version).toBe('Unreleased');
    expect(r.length).toBeGreaterThanOrEqual(2);
  });
});

describe('release scripts', () => {
  const run = (cwd: string, script: string, ...args: string[]): string =>
    execFileSync('node', [path.resolve('scripts', script), ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const project = (changelog: string, version: string): string => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-cl-'));
    fs.writeFileSync(path.join(d, 'CHANGELOG.md'), changelog);
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ version }));
    return d;
  };
  const base = '# Changelog\n\n## [Unreleased]\n\n### Added\n\n- New thing\n\n## [1.0.0] - 2026-01-01\n\n### Added\n\n- Old thing\n';

  it('stamps Unreleased into the new version and keeps older entries', () => {
    const d = project(base, '1.1.0');
    run(d, 'stamp-changelog.mjs');
    const text = fs.readFileSync(path.join(d, 'CHANGELOG.md'), 'utf8');
    expect(text).toMatch(/## \[Unreleased\]\n\n## \[1\.1\.0\] - \d{4}-\d{2}-\d{2}\n\n### Added\n\n- New thing/);
    expect(text).toContain('## [1.0.0] - 2026-01-01');
  });

  it('refuses a release with an empty Unreleased section', () => {
    const d = project(base.replace('- New thing', ''), '1.1.0');
    expect(() => run(d, 'stamp-changelog.mjs', '--check')).toThrow();
  });

  it('prints the notes of one version', () => {
    const d = project(base, '1.0.0');
    expect(run(d, 'release-notes.mjs', '1.0.0').trim()).toBe('### Added\n\n- Old thing');
    expect(() => run(d, 'release-notes.mjs', '9.9.9')).toThrow();
  });
});
