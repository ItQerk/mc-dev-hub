// Regenerates docs/screenshots/*.png from the built interface with sample data (no real servers needed).
// Usage:  npm run build && node scripts/screenshots.mjs
// Needs a Chromium: `npx playwright-core install chromium` or set PW_CHROMIUM to an executable.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const OUT = path.resolve('out');
const DOCS = path.resolve('docs/screenshots');
const EN = JSON.parse(fs.readFileSync('lang/en.json', 'utf8'));
fs.mkdirSync(DOCS, { recursive: true });

const LOG = [
  '[19:02:11] [ServerMain/INFO]: Environment: Environment[sessionHost=https://sessionserver.mojang.com, name=PROD]',
  '[19:02:14 INFO]: Starting minecraft server version 1.21.4',
  '[19:02:15 INFO]: Default game type: SURVIVAL',
  '[19:02:17 INFO]: [MyPlugin] Loading MyPlugin v1.4.0',
  '[19:02:17 INFO]: [WorldTools] Enabling WorldTools v2.1.0',
  '[19:02:18 INFO]: Preparing level "world"',
  "[19:02:20 WARN]: [MyPlugin] config.yml is missing the key 'welcome.message', using the default",
  '[19:02:21 ERROR]: [MyPlugin] Could not load data/players.json',
  'java.io.FileNotFoundException: plugins/MyPlugin/data/players.json',
  '\tat com.example.myplugin.storage.JsonStore.load(JsonStore.java:41)',
  '\tat com.example.myplugin.MyPlugin.onEnable(MyPlugin.java:28)',
  '[19:02:23 INFO]: Done (5.412s)! For help, type "help"',
  '[MCDevHub] Using Java 21 (C:\\Users\\dev\\MCDevHub\\java\\zulu-21)',
  '[19:02:40 INFO]: Steve joined the game',
  '[19:02:41 INFO]: [MyPlugin] \u00a7aWelcome \u00a7eback\u00a7r, Steve!',
  '> list',
  '[19:03:02 INFO]: There are 1 of a max of 20 players online: Steve',
].join('\n') + '\n';
const STACK = ['[19:02:21 ERROR]: [MyPlugin] Could not load data/players.json', 'java.io.FileNotFoundException: plugins/MyPlugin/data/players.json',
  '\tat com.example.myplugin.storage.JsonStore.load(JsonStore.java:41)', '\tat com.example.myplugin.MyPlugin.onEnable(MyPlugin.java:28)',
  '\tat org.bukkit.plugin.java.JavaPlugin.setEnabled(JavaPlugin.java:279)'];

const now = Date.now();
const base = { proxy: false, java: 'java', javaAuto: true, xms: '2G', xmx: '4G', preset: 'aikar', customFlags: '', debug: true, debugPort: 5005,
  pluginJar: 'C:\\dev\\MyPlugin\\target\\MyPlugin.jar', autoDeploy: true, jarVerified: true, running: false, pluginErrors: 0,
  jarSha256: '4f2a9c1e7b3d5a60c8e1f9b2d4a7c3e5f1b8a6d2c9e0f3a7b5d1c8e4f2a6b9d0' };
const data = {
  EN, LOG,
  instances: [
    { ...base, id: 'a', name: 'Dev-Paper-1.21.4', type: 'paper', version: '1.21.4', build: '232', port: 25565, running: true, pluginErrors: 3 },
    { ...base, id: 'p', name: 'Velocity-3.4.0', type: 'velocity', version: '3.4.0', build: '478', port: 25577, proxy: true, running: true, group: 'g1', pluginJar: '', autoDeploy: false },
    { ...base, id: 'l', name: 'Lobby', type: 'paper', version: '1.21.4', build: '232', port: 25566, group: 'g1', pluginJar: '', autoDeploy: false },
    { ...base, id: 's', name: 'Survival', type: 'purpur', version: '1.21.4', build: '2290', port: 25567, running: true, group: 'g1', pluginJar: '', autoDeploy: false },
  ],
  groups: [{ id: 'g1', name: 'Network' }],
  rootFiles: [['plugins', 1], ['logs', 1], ['config', 1], ['world', 1], ['world_nether', 1], ['world_the_end', 1], ['bukkit.yml', 0, 1200], ['eula.txt', 0, 60], ['server.jar', 0, 52e6], ['server.properties', 0, 1400], ['spigot.yml', 0, 5300]]
    .map(([n, d, s]) => ({ name: n, dir: !!d, size: s || 0, mtime: now - 86400000 })),
  pluginFiles: [['MyPlugin', 1], ['WorldTools', 1], ['MyPlugin.jar', 0, 148e3], ['WorldTools.jar', 0, 860e3]].map(([n, d, s]) => ({ name: n, dir: !!d, size: s || 0, mtime: now - 3600000 })),
  errors: [
    { id: '1', time: new Date(now - 60000).toISOString(), instanceId: 'a', level: 'ERROR', plugin: 'MyPlugin', source: 'plugin', message: '[MyPlugin] Could not load data/players.json', lines: STACK },
    { id: '2', time: new Date(now - 3600000).toISOString(), instanceId: 'a', level: 'ERROR', plugin: 'MyPlugin', source: 'plugin', message: 'Error occurred while enabling MyPlugin v1.3.9 (Is it up to date?)', lines: ['[18:01:02 ERROR]: Error occurred while enabling MyPlugin v1.3.9 (Is it up to date?)', 'java.lang.NullPointerException: Cannot invoke "String.length()" because "name" is null', '\tat com.example.myplugin.MyPlugin.onEnable(MyPlugin.java:31)'] },
    { id: '3', time: new Date(now - 7200000).toISOString(), instanceId: 'a', level: 'ERROR', plugin: 'WorldTools', source: 'other', message: 'Could not pass event PlayerJoinEvent to WorldTools v2.1.0', lines: ['[17:02:44 ERROR]: Could not pass event PlayerJoinEvent to WorldTools v2.1.0', 'java.lang.IllegalStateException: not ready', '\tat com.example.worldtools.Listener.onJoin(Listener.java:12)'] },
  ],
  backups: [{ name: 'Dev-Paper-1.21.4-2026-12-14-18-30-02.zip', size: 84e6, mtime: now - 7200000 }, { name: 'Dev-Paper-1.21.4-2026-12-13-21-10-45.zip', size: 80e6, mtime: now - 86400000 }],
  jar: (v, t) => ({ file: 'MyPlugin.jar', name: 'MyPlugin', version: v, size: 148e3, mtime: t, sha256: 'x' }),
};

/** Runs in the page: a fake window.mcApi that answers from `d`. */
function installMock(d) {
  const jar = (v, t) => ({ file: 'MyPlugin.jar', name: 'MyPlugin', version: v, size: 148e3, mtime: t, sha256: 'x' });
  window.mcApi = {
    invoke: async (ch, ...a) => ({
      'lang:load': { code: 'en', strings: d.EN, list: [{ code: 'en', name: 'English' }] },
      list: d.instances, getlog: d.LOG, 'errors:list': d.errors, ls: a[1] === 'plugins' ? d.pluginFiles : d.rootFiles,
      'backups:list': d.backups,
      'settings:get': { autoUpdate: true, strictChecksums: false, engineLogos: false, groups: d.groups, lastSeenVersion: '2.4.0' },
      'app:version': { version: '2.4.0', packaged: true }, 'changelog:get': '',
      'engine:check': { current: '232', latest: '240', available: true, unknown: false, canRollback: true },
      'plugin:status': { state: 'different', path: 'C:\\dev\\MyPlugin\\target\\MyPlugin.jar', build: jar('1.4.0', Date.now() - 600000), deployed: jar('1.3.9', Date.now() - 86400000) },
      'java:list': [{ home: 'C:\\Users\\dev\\MCDevHub\\java\\zulu-21', bin: 'x', major: 21, jdk: true }], 'java:needed': 21,
    })[ch],
    on: () => {}, pathFor: () => '',
  };
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(OUT, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(OUT) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' })).newPage();
await page.addInitScript(installMock, data);
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
await page.waitForSelector('.inst');
await page.waitForTimeout(400);
const shot = name => page.screenshot({ path: path.join(DOCS, name) });

await shot('console.png');
await page.click('[data-t=files]'); await page.waitForSelector('table.files');
await page.click('[data-q=plugins]'); await page.waitForTimeout(300); await shot('files.png');
await page.click('[data-t=errors]'); await page.waitForSelector('.err');
await page.click('.err summary'); await page.waitForTimeout(200); await shot('errors.png');
await page.click('[data-t=settings]'); await page.waitForSelector('#engStat:not([hidden])'); await page.waitForTimeout(300);
await page.evaluate(() => { document.querySelector('#engCheck').scrollIntoView({ block: 'start' }); document.querySelector('#body').scrollBy(0, -130); });
await page.waitForTimeout(200); await shot('engine-and-backups.png');

await browser.close();
server.close();
console.log('Screenshots written to', DOCS);
