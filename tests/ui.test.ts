import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Smoke tests of the real renderer bundle (out/) in headless Chromium with a mocked window.mcApi.
 * Needs `npm run build` first; skipped when no browser can be started
 * (set PW_CHROMIUM to a Chromium executable, or run `npx playwright-core install chromium`).
 */
const OUT = path.resolve('out');
const EN = fs.readFileSync('lang/en.json', 'utf8');
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

async function launch(): Promise<Browser | null> {
  try { return await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined }); } catch { return null; }
}
const browser = fs.existsSync(path.join(OUT, 'index.html')) ? await launch() : null;

const mock = (logos: boolean): string => `
const EN = ${EN};
const files = Array.from({length: 60}, (_, k) => ({name: 'file-' + k + '.yml', dir: k < 3, size: 1234 * k, mtime: Date.now()}));
const base = {proxy:false, port:25565, java:'java', javaAuto:true, xms:'1G', xmx:'2G', preset:'aikar', customFlags:'', debug:false, debugPort:5005, pluginJar:'', autoDeploy:false, running:false, pluginErrors:0, jarSha256:'ab'.repeat(32), jarVerified:true};
const list = [
  {...base, id:'a', name:'Paper-1.21.4', type:'paper', version:'1.21.4', build:'123'},
  {...base, id:'b', name:'Purpur-1.21.4', type:'purpur', version:'1.21.4', build:'7', port:25566},
];
const errs = Array.from({length: 40}, (_, k) => ({id:'e'+k, time:new Date().toISOString(), instanceId:'a', level:'ERROR', plugin:null, source:'server', message:'Error number ' + k, lines:['x','y']}));
const changelog = '## [Unreleased]\\n### Added\\n- Something new with \`code\`\\n## [2.0.0] - 2026-12-13\\n### Fixed\\n- Something old\\n';
window.mcApi = {
  invoke: async (ch) => ({
    'lang:load': {code:'en', strings: EN, list:[{code:'en', name:'English'}]},
    'list': list, 'ls': files, 'getlog': '', 'errors:list': errs, 'backups:list': [{name:'Paper-1.21.4-2026-12-14.zip', size: 5e6, mtime: Date.now()}],
    'settings:get': {autoUpdate:true, strictChecksums:false, engineLogos:${logos}, lastSeenVersion:'2.0.0'},
    'app:version': {version:'2.0.0', packaged:false}, 'changelog:get': changelog,
    'engine:check': {current:'123', latest:'123', available:false, unknown:false, canRollback:false},
    'java:list': [], 'java:needed': 21,
  })[ch],
  on: () => {}, pathFor: () => '',
};`;

describe.skipIf(!browser)('renderer in Chromium', () => {
  let base = '';
  let server: http.Server;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const file = path.join(OUT, req.url === '/' ? 'index.html' : decodeURIComponent((req.url ?? '').split('?')[0]!));
      if (!file.startsWith(OUT) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
    });
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { server.close(); await browser?.close(); });

  async function open(logos = true, logoOk = true): Promise<{ page: Page; errors: string[] }> {
    const page = await browser!.newPage({ viewport: { width: 1100, height: 600 } });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://assets.papermc.io/**', r => logoOk
      ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg>' })
      : r.abort());
    await page.addInitScript(mock(logos));
    await page.goto(base + '/index.html');
    await page.waitForSelector('.inst');
    return { page, errors };
  }

  /** Scrolls every container the user can scroll and tells whether the last matching element ends up on screen. */
  const lastReachable = (page: Page, selector: string): Promise<boolean> => page.evaluate((sel: string) => {
    const all = document.querySelectorAll(sel);
    let el: Element | null = all[all.length - 1] ?? null;
    while (el) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) el.scrollTop = el.scrollHeight;
      el = el.parentElement;
    }
    const r = all[all.length - 1]!.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight + 1;
  }, selector);

  it('lets the user scroll the whole file list', async () => {
    const { page, errors } = await open();
    await page.click('[data-t=files]');
    await page.waitForSelector('table.files tr[data-n]');
    expect(await lastReachable(page, 'table.files tr[data-n]')).toBe(true);
    expect(errors).toEqual([]);
    await page.close();
  });

  it('lets the user scroll the error list and the settings page', async () => {
    const { page } = await open();
    await page.click('[data-t=errors]');
    await page.waitForSelector('.err');
    expect(await lastReachable(page, '.err')).toBe(true);
    await page.click('[data-t=settings]');
    await page.waitForSelector('#rm');
    expect(await lastReachable(page, '#rm')).toBe(true);
    await page.close();
  });

  it('hides the update button when the engine is up to date and shows the status', async () => {
    const { page } = await open();
    await page.click('[data-t=settings]');
    await page.waitForSelector('#engStat:not([hidden])');
    expect(await page.isVisible('#engUpd')).toBe(false);
    expect(await page.isVisible('#engRoll')).toBe(false);
    expect(await page.textContent('#engStat')).toContain('up to date');
    expect(await page.textContent('#bkBox')).toContain('Paper-1.21.4-2026-12-14.zip');
    await page.close();
  });

  it('has a single plus sign on the New instance button', async () => {
    const { page } = await open();
    expect((await page.textContent('#nw'))?.trim()).toBe('New instance');
    await page.close();
  });

  it('shows the official Paper logo, letters for engines without one, and falls back offline', async () => {
    const withLogo = await open(true, true);
    expect(await withLogo.page.getAttribute('.inst[data-id=a] img.elogo', 'src')).toBe('https://assets.papermc.io/brand/papermc_logo.min.svg');
    expect(await withLogo.page.textContent('.inst[data-id=b] .av')).toBe('P');
    expect(await withLogo.page.locator('.inst[data-id=b] img').count()).toBe(0);
    await withLogo.page.close();

    const offline = await open(true, false);
    await offline.page.waitForFunction(() => document.querySelectorAll('img.elogo').length === 0);
    expect((await offline.page.textContent('.inst[data-id=a] .av'))?.trim()).toBe('P');
    await offline.page.close();

    const off = await open(false);
    expect(await off.page.locator('img.elogo').count()).toBe(0);
    await off.page.close();
  });

  it('renders the changelog page', async () => {
    const { page } = await open();
    await page.click('#navLog');
    await page.waitForSelector('.rel');
    expect(await page.locator('.rel').count()).toBe(2);
    expect(await page.textContent('.rel code')).toBe('code');
    expect(await page.textContent('.rel .tag.cur')).toBe('installed');
    await page.close();
  });
});
