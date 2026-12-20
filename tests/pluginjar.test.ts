import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { describeJar, pluginStatus } from '../src/main/pluginjar';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mcdh-pj-'));
const jar = (file: string, yml: string): string => {
  const p = path.join(tmp, file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, zipSync({ 'plugin.yml': strToU8(yml) }));
  return p;
};

describe('plugin jar info', () => {
  it('reads name, version and a checksum', () => {
    const p = jar('MyPlugin.jar', 'name: MyPlugin\nversion: 1.4.0\nmain: a.b.C\n');
    expect(describeJar(p)).toMatchObject({ file: 'MyPlugin.jar', name: 'MyPlugin', version: '1.4.0' });
    expect(describeJar(p)!.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('turns a numeric version into text and survives files that are not plugins', () => {
    expect(describeJar(jar('Num.jar', 'name: N\nversion: 2\n'))!.version).toBe('2');
    fs.writeFileSync(path.join(tmp, 'plain.jar'), 'not a zip');
    expect(describeJar(path.join(tmp, 'plain.jar'))).toMatchObject({ name: null, version: null });
    expect(describeJar(path.join(tmp, 'missing.jar'))).toBeNull();
  });
});

describe('plugin status', () => {
  const plugins = path.join(tmp, 'server', 'plugins');

  it('has no state without a configured jar and reports a missing build', () => {
    expect(pluginStatus('', plugins).state).toBe('none');
    expect(pluginStatus(path.join(tmp, 'nope.jar'), plugins).state).toBe('missing-build');
  });

  it('tells whether the build is deployed, identical or different', () => {
    const build = jar('Build.jar', 'name: Build\nversion: 1.1\n');
    expect(pluginStatus(build, plugins).state).toBe('not-deployed');
    fs.mkdirSync(plugins, { recursive: true });
    fs.copyFileSync(build, path.join(plugins, 'Build.jar'));
    expect(pluginStatus(build, plugins).state).toBe('up-to-date');
    jar('Build.jar', 'name: Build\nversion: 1.2\n');
    const st = pluginStatus(build, plugins);
    expect(st.state).toBe('different');
    expect(st.build!.version).toBe('1.2');
    expect(st.deployed!.version).toBe('1.1');
  });
});
