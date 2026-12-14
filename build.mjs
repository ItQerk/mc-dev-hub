import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('out', { recursive: true, force: true });
mkdirSync('out');

const node = { bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], logLevel: 'info' };

await build({ ...node, entryPoints: ['src/main/main.ts'], outfile: 'out/main.js', packages: 'external' });
await build({ ...node, entryPoints: ['src/preload/preload.ts'], outfile: 'out/preload.js' });
await build({
  entryPoints: ['src/renderer/renderer.ts'], outfile: 'out/renderer.js',
  bundle: true, platform: 'browser', format: 'iife', target: 'chrome130', logLevel: 'info',
});

cpSync('src/renderer/index.html', 'out/index.html');
cpSync('lang', 'out/lang', { recursive: true });
cpSync('CHANGELOG.md', 'out/CHANGELOG.md');
