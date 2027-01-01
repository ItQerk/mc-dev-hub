import type { AppSettings, Engine, ErrorEntry, FileEntry, InstallResult, InstalledPlugin, InstanceGroup, InstanceInfo, LangEntry, ModrinthHit, PluginStatus, PluginVersionRef, UpdateState } from '../shared/types';
import { parseChangelog, type ChangelogRelease } from '../shared/changelog';
import { AUTHOR, ENGINE_LABEL, REPO_URL } from '../shared/constants';
import { BUILD_TOOLS, BUNDLED, DOWNLOADED, type Credit } from '../shared/credits';
import { api } from './api';
import { $, ask, esc, guard, ico, menu, modal, toast, type IconName, type MenuEntry, type MenuItem } from './dom';
import { lang, setStrings, t } from './i18n';
import { highlight, syntaxOf } from './highlight';
import { kindOf, validate, type Problem } from './validate';

type View = 'instance' | 'settings' | 'about' | 'changelog';
type Tab = 'console' | 'files' | 'plugins' | 'errors' | 'settings';

let L: InstanceInfo[] = [];
let sel: string | null = null;
let view: View = 'instance';
let tab: Tab = 'console';
let cwd = '';
let langs: LangEntry[] = [];
let logos = true;
let iconsOn = true;
let groups: InstanceGroup[] = [];
const run: Record<string, boolean> = {};
const errOnly: Record<string, boolean> = {};
const hist: string[] = [];
let hi = 0;

const cur = (): InstanceInfo | undefined => L.find(i => i.id === sel);
const join = (a: string, b: string): string => (a ? a + '/' + b : b);
const fmtSize = (n: number): string => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : n > 1e3 ? (n / 1e3).toFixed(0) + ' kB' : n + ' B');
const noEmoji = (s: string): string => s.replace(/^\S+\s/, '');

api.on('progress', p => document.querySelectorAll<HTMLProgressElement>('progress.pg').forEach(e => { e.value = p; }));

document.addEventListener('click', e => {
  const el = e.target as HTMLElement;
  if (!el.closest('.menu') && !el.closest('.more') && !el.closest('#langBtn')) document.querySelector('.menu')?.remove();
  const a = el.closest<HTMLElement>('a.ext');
  if (a?.dataset.url) { e.preventDefault(); const url = a.dataset.url; void guard(() => api.invoke('open:external', url))(); }
});

$('.logo').innerHTML = ico('cube', 'lg');
$('#nw').insertAdjacentHTML('afterbegin', ico('plus'));

async function loadLang(code?: string): Promise<void> {
  const r = await api.invoke('lang:load', code);
  setStrings(r.strings, r.code);
  langs = r.list;
  document.documentElement.lang = r.code;
  $('#nw span').textContent = t('new_instance').replace(/^\+\s*/, '');
  $('#secInst').textContent = t('instances');
  $('#newGroup').title = t('grp_new');
  $('#navSet').innerHTML = ico('sliders') + t('nav_settings');
  $('#navAbout').innerHTML = ico('info') + t('nav_about');
  $('#navLog').innerHTML = ico('file') + t('nav_changelog');
  updUI();
}

const redraw = (): void => { side(); main(); };

async function refresh(): Promise<void> {
  L = await api.invoke('list');
  L.forEach(i => { run[i.id] = i.running; });
  if (!L.find(i => i.id === sel)) sel = L[0]?.id ?? null;
  redraw();
}

const dark = window.matchMedia('(prefers-color-scheme: dark)');

/** Official logomarks the projects allow for server selectors; hot-linked from their CDN, never modified or bundled. */
function engineLogo(type: Engine): string | null {
  if (type === 'paper') return 'https://assets.papermc.io/brand/papermc_logo.min.svg';
  if (type === 'velocity') return `https://assets.papermc.io/brand/velocity_logo_${dark.matches ? 'white' : 'blue'}.min.svg`;
  return null;
}

function avatar(type: Engine): string {
  const letter = esc(type[0]!.toUpperCase()), url = logos ? engineLogo(type) : null;
  return url
    ? `<div class="av logo ${type}" data-letter="${letter}"><img class="elogo" src="${url}" alt="" width="28" height="28"></div>`
    : `<div class="av ${type}">${letter}</div>`;
}

document.addEventListener('error', e => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.classList.contains('pimg')) {
    const box = img.parentElement!;
    box.textContent = box.dataset.letter ?? '?';
  } else if (img instanceof HTMLImageElement && img.classList.contains('elogo')) {
    const box = img.parentElement!;
    box.classList.remove('logo');
    box.textContent = box.dataset.letter ?? '?';
  }
}, true);
dark.addEventListener('change', () => side());

const groupOf = (i: InstanceInfo): InstanceGroup | undefined => groups.find(g => g.id === i.group);
const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const saveGroups = (): Promise<void> => api.invoke('groups:set', groups);

function instHtml(i: InstanceInfo, inGroup: boolean): string {
  return `<div class="inst ${inGroup ? 'in-group ' : ''}${i.id === sel && view === 'instance' ? 'on' : ''}" data-id="${esc(i.id)}" draggable="true">${avatar(i.type)}<div class="tx"><b>${esc(i.name)}</b><small>${i.type} ${esc(i.version)} · ${t('port')} ${i.port}</small></div><span class="dot ${run[i.id] ? 'up' : ''}"></span></div>`;
}

function side(): void {
  const parts = L.filter(i => !groupOf(i)).map(i => instHtml(i, false));
  for (const g of groups) {
    const members = L.filter(i => i.group === g.id);
    parts.push(`<div class="grp ${g.collapsed ? 'closed' : ''}" data-g="${esc(g.id)}">${ico('chevd', 'chev')}<span class="gname">${esc(g.name)}</span>${members.some(i => run[i.id]) ? '<span class="dot up"></span>' : ''}<span class="gcount">${members.length}</span><span class="gact"><button class="ghost icon" data-act="start" title="${esc(t('grp_start_all'))}">${ico('play')}</button><button class="ghost icon" data-act="stop" title="${esc(t('grp_stop_all'))}">${ico('stop')}</button></span></div>`);
    if (!g.collapsed) parts.push(...members.map(i => instHtml(i, true)));
  }
  $('#list').innerHTML = parts.join('') || `<p class="mut" style="padding:10px">${t('no_instances')}</p>`;
  $('#navSet').classList.toggle('on', view === 'settings');
  $('#navAbout').classList.toggle('on', view === 'about');
  $('#navLog').classList.toggle('on', view === 'changelog');
}

$('#list').onclick = e => {
  const target = e.target as HTMLElement;
  const gh = target.closest<HTMLElement>('.grp');
  const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
  if (gh?.dataset.g && act) { void guard(() => api.invoke(act === 'start' ? 'group:start' : 'group:stop', gh.dataset.g!))(); return; }
  if (gh?.dataset.g) {
    const g = groups.find(x => x.id === gh.dataset.g);
    if (g) { g.collapsed = !g.collapsed; side(); void saveGroups(); }
    return;
  }
  const el = target.closest<HTMLElement>('.inst');
  if (el?.dataset.id) { sel = el.dataset.id; view = 'instance'; cwd = ''; redraw(); }
};
/* ---- groups, drag and drop and context menus of the instance list ---- */

async function moveTo(id: string, group: string | null, before: string | null): Promise<void> {
  await api.invoke('instances:move', id, group, before);
  L = await api.invoke('list');
  side();
}
const siblings = (i: InstanceInfo): InstanceInfo[] => L.filter(x => (x.group ?? null) === (i.group ?? null));
const proxyOf = (i: InstanceInfo): InstanceInfo | undefined => (i.proxy ? i : i.group ? L.find(x => x.proxy && x.group === i.group) : undefined);

async function openProxySettings(px: InstanceInfo): Promise<void> {
  const g = groupOf(px);
  const servers = L.filter(x => !x.proxy && (!g || x.group === g.id));
  if (!servers.length) { toast(g ? t('link_no_servers_group', { group: g.name }) : t('link_no_servers')); return; }
  const ids = await pickServers(px, servers, g?.name);
  if (!ids) return;
  if (!ids.length) { toast(t('link_none_selected')); return; }
  toast((await api.invoke('link', px.id, ids)).join('\n'));
  L = await api.invoke('list');
}

function pickGroup(i: InstanceInfo): Promise<{ group: string | null; newName: string } | null> {
  return new Promise(res => {
    const opts = [{ id: '', name: t('grp_none') }, ...groups.map(g => ({ id: g.id, name: g.name }))];
    const d = modal(`<form method="dialog"><h3>${esc(t('grp_pick_title', { name: i.name }))}</h3><div class="stack">
      ${opts.map(o => `<label class="chk"><input type="radio" name="g" value="${esc(o.id)}" ${(i.group ?? '') === o.id ? 'checked' : ''}>${esc(o.name)}</label>`).join('')}
      <label class="chk"><input type="radio" name="g" value="__new"><input type="text" id="gnew" placeholder="${esc(t('grp_new_ph'))}" maxlength="40"></label></div>
      <div class="row"><button value="ok" class="pri">${t('ok')}</button><button value="no">${t('cancel')}</button></div></form>`);
    const field = d.querySelector<HTMLInputElement>('#gnew')!;
    field.addEventListener('input', () => { d.querySelector<HTMLInputElement>('input[value="__new"]')!.checked = true; });
    d.addEventListener('close', () => {
      if (d.returnValue !== 'ok') { res(null); return; }
      const v = d.querySelector<HTMLInputElement>('input[name=g]:checked')?.value ?? '';
      res({ group: v === '' || v === '__new' ? null : v, newName: v === '__new' ? field.value.trim() : '' });
    });
  });
}

async function assignGroup(i: InstanceInfo): Promise<void> {
  const r = await pickGroup(i);
  if (!r) return;
  let group = r.group;
  if (r.newName) { const g: InstanceGroup = { id: newId(), name: r.newName }; groups.push(g); await saveGroups(); group = g.id; }
  await moveTo(i.id, group, null);
}

function groupMenu(x: number, y: number, g: InstanceGroup): void {
  const at = groups.indexOf(g), px = L.find(i => i.proxy && i.group === g.id);
  const shift = (by: number): void => { groups.splice(at, 1); groups.splice(at + by, 0, g); side(); void saveGroups(); };
  const entries: MenuEntry[] = [
    { label: t('grp_start_all'), icon: 'play', action: () => void guard(() => api.invoke('group:start', g.id))() },
    { label: t('grp_stop_all'), icon: 'stop', danger: true, action: () => void guard(() => api.invoke('group:stop', g.id))() },
    { label: t('grp_rename'), icon: 'edit', action: () => void guard(async () => { const n = await ask(t('grp_name_prompt'), g.name); if (n?.trim()) { g.name = n.trim().slice(0, 40); side(); await saveGroups(); } })() },
  ];
  if (px) entries.push({ label: t('ctx_proxy'), icon: 'link', action: () => void guard(() => openProxySettings(px))() });
  entries.push({ label: t('grp_delete'), icon: 'trash', danger: true, action: () => void guard(async () => {
    if (!confirm(t('grp_delete_confirm', { name: g.name }))) return;
    groups = groups.filter(x => x !== g);
    await saveGroups();
    L = await api.invoke('list');
    side();
  })() });
  const row: MenuItem[] = [];
  if (at > 0) row.push({ label: t('ctx_up'), icon: 'up', action: () => shift(-1) });
  if (at < groups.length - 1) row.push({ label: t('ctx_down'), icon: 'down', action: () => shift(1) });
  if (row.length) entries.push({ sep: true }, { row });
  menu(x, y, entries);
}

function instanceMenu(x: number, y: number, i: InstanceInfo): void {
  const up = run[i.id] === true, px = proxyOf(i);
  const open = (tb: Tab): void => { sel = i.id; view = 'instance'; tab = tb; cwd = ''; redraw(); };
  const entries: MenuEntry[] = [
    { label: t('ctx_open'), icon: 'terminal', action: () => open('console') },
    up ? { label: noEmoji(t('btn_stop')), icon: 'stop', danger: true, action: () => { void api.invoke('stop', i.id); } }
       : { label: noEmoji(t('btn_start')), icon: 'play', action: () => { void api.invoke('start', i.id); } },
    { label: t('ctx_folder'), icon: 'folder', action: () => { void api.invoke('reveal', i.id, ''); } },
    { label: t('ctx_settings'), icon: 'sliders', action: () => open('settings') },
  ];
  if (px) entries.push({ label: t('ctx_proxy'), icon: 'link', action: () => void guard(() => openProxySettings(px))() });
  entries.push({ label: t('ctx_group'), icon: 'folder', action: () => void guard(() => assignGroup(i))() });
  const sib = siblings(i), at = sib.indexOf(i), last = sib.length - 1;
  const move = (label: string, icon: IconName, before: string | null): MenuItem => ({ label, icon, action: () => void guard(() => moveTo(i.id, i.group ?? null, before))() });
  const row: MenuItem[] = [];
  if (at > 0) row.push(move(t('ctx_top'), 'top', sib[0]!.id), move(t('ctx_up'), 'up', sib[at - 1]!.id));
  if (at < last) row.push(move(t('ctx_down'), 'down', sib[at + 2]?.id ?? null), move(t('ctx_bottom'), 'bottom', null));
  if (row.length) entries.push({ sep: true }, { row });
  menu(x, y, entries);
}

let dragId: string | null = null;
const clearDropMarks = (): void => document.querySelectorAll('.drop-before, .drop-after, .dragging, .drop-into').forEach(e => e.classList.remove('drop-before', 'drop-after', 'dragging', 'drop-into'));
const instAt = (e: Event): HTMLElement | null => (e.target as HTMLElement).closest<HTMLElement>('.inst');
const grpAt = (e: Event): HTMLElement | null => (e.target as HTMLElement).closest<HTMLElement>('.grp');

$('#list').addEventListener('dragstart', e => {
  const el = instAt(e);
  if (!el?.dataset.id || !e.dataTransfer) return;
  dragId = el.dataset.id;
  e.dataTransfer.setData('application/x-mcdh-instance', dragId);
  e.dataTransfer.effectAllowed = 'move';
  el.classList.add('dragging');
});
$('#list').addEventListener('dragend', () => { dragId = null; clearDropMarks(); });
$('#list').addEventListener('dragover', e => {
  if (!dragId) return;
  e.preventDefault();
  document.querySelectorAll('.drop-before, .drop-after, .drop-into').forEach(x => x.classList.remove('drop-before', 'drop-after', 'drop-into'));
  const el = instAt(e), gh = grpAt(e);
  if (el && el.dataset.id !== dragId) {
    const r = el.getBoundingClientRect();
    el.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  } else if (gh) gh.classList.add('drop-into');
});
$('#list').addEventListener('drop', e => {
  if (!dragId) return;
  e.preventDefault();
  const id = dragId, el = instAt(e), gh = grpAt(e);
  dragId = null;
  const half = el ? el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 : 0;
  clearDropMarks();
  if (el && el.dataset.id !== id) {
    const target = L.find(i => i.id === el.dataset.id);
    if (!target) return;
    const sib = siblings(target).filter(x => x.id !== id), pos = sib.findIndex(x => x.id === target.id);
    const before = e.clientY >= half ? (sib[pos + 1]?.id ?? null) : target.id;
    void guard(() => moveTo(id, target.group ?? null, before))();
  } else if (gh?.dataset.g) {
    const g = gh.dataset.g;
    void guard(() => moveTo(id, g, null))();
  } else if (!el) {
    void guard(() => moveTo(id, null, null))();
  }
});

$('#list').addEventListener('contextmenu', e => {
  const gh = grpAt(e), el = instAt(e);
  const g = groups.find(x => x.id === gh?.dataset.g), i = L.find(x => x.id === el?.dataset.id);
  if (g) { e.preventDefault(); groupMenu(e.clientX, e.clientY, g); }
  else if (i) { e.preventDefault(); instanceMenu(e.clientX, e.clientY, i); }
});

$('#newGroup').innerHTML = ico('folderPlus');
$('#newGroup').onclick = () => void guard(async () => {
  const n = await ask(t('grp_name_prompt'));
  if (!n?.trim()) return;
  groups.push({ id: newId(), name: n.trim().slice(0, 40) });
  await saveGroups();
  side();
})();

$('#nw').onclick = newInst;
$('#navSet').onclick = () => { view = 'settings'; redraw(); };
$('#navAbout').onclick = () => { view = 'about'; redraw(); };
$('#navLog').onclick = () => { view = 'changelog'; redraw(); };

function main(): void {
  if (view === 'settings') { void settingsPage(); return; }
  if (view === 'about') { void aboutPage(); return; }
  if (view === 'changelog') { void changelogPage(); return; }
  instanceView();
}

/* ------------------------------------------------------------ instance view */

function instanceView(): void {
  const i = cur(), m = $('#main');
  if (!i) { m.innerHTML = `<div class="empty">${ico('cube', 'xl')}<div>${t('empty_main')}</div></div>`; return; }
  const tabs: [Tab, string, IconName][] = [['console', 'tab_console', 'terminal'], ['files', 'tab_files', 'folder'], ['plugins', 'tab_plugins', 'puzzle'], ['errors', 'tab_errors', 'alert'], ['settings', 'tab_settings', 'sliders']];
  m.innerHTML = `<header><div><h2>${esc(i.name)}<span id="badge" class="pill"></span></h2>
  <div class="meta"><span class="chip">${i.type}${i.proxy ? ' · ' + t('proxy') : ''}</span><span class="chip">${esc(i.version)}</span>${i.build ? `<span class="chip">${esc(t('engine_build', { build: i.build }))}</span>` : ''}<span class="chip">${t('port')} ${i.port}</span></div></div>
  <div class="tb"><button id="bStart" class="pri">${ico('play')}${noEmoji(t('btn_start'))}</button><button id="bStop">${ico('stop')}${noEmoji(t('btn_stop'))}</button><button id="bRe">${ico('restart')}${noEmoji(t('btn_restart'))}</button><span class="sep"></span>
  ${i.proxy ? `<button id="bLink">${ico('link')}${noEmoji(t('btn_link'))}</button>` : `<button id="bDep" title="${esc(t('deploy_title'))}">${ico('upload')}${noEmoji(t('btn_deploy'))}</button><button id="bDepRe" title="${esc(t('deploy_restart_title'))}">${ico('restart')}${noEmoji(t('btn_deploy_restart'))}</button>`}
  <button id="bBk" title="${esc(t('backup_title'))}">${ico('archive')}${noEmoji(t('btn_backup'))}</button></div></header>
  <nav class="tabs">${tabs.map(([k, n, ic]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${ico(ic)}${t(n)}${k === 'errors' ? `<span class="cnt" id="errBadge" ${i.pluginErrors ? '' : 'hidden'}>${i.pluginErrors}</span>` : ''}</button>`).join('')}</nav>
  <section id="body" class="${tab === 'console' || tab === 'files' ? 'fill' : ''}"></section>`;
  badge();
  $('#bStart').onclick = () => { void api.invoke('start', i.id); };
  $('#bStop').onclick = () => { void api.invoke('stop', i.id); };
  $('#bRe').onclick = () => { void api.invoke('restart', i.id); };
  $('#bBk').onclick = () => void guard(async () => { toast(t('backup_creating')); toast(t('backup_saved', { file: await api.invoke('backup', i.id) })); })();
  $('#bBk').oncontextmenu = e => { e.preventDefault(); void api.invoke('openbackups', i.id); };
  if (i.proxy) $('#bLink').onclick = () => void guard(() => openProxySettings(i))();
  else {
    const markDeploy = async (): Promise<void> => {
      if (!i.pluginJar) return;
      const st = await api.invoke('plugin:status', i.id);
      const need = st.state === 'different' || st.state === 'not-deployed';
      document.querySelector('#bDep')?.classList.toggle('pri', need);
    };
    void markDeploy().catch(() => undefined);
    $('#bDep').onclick = () => void guard(async () => { await api.invoke('deploy', i.id); toast(t('plugin_deployed')); await markDeploy(); })();
    $('#bDepRe').onclick = () => void guard(async () => { await api.invoke('deploy', i.id); await markDeploy(); await api.invoke('restart', i.id); })();
  }
  document.querySelector<HTMLElement>('.tabs')!.onclick = e => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-t]')?.dataset.t as Tab | undefined;
    if (k) { tab = k; instanceView(); }
  };
  const views: Record<Tab, (x: InstanceInfo) => unknown> = { console: tabConsole, files: tabFiles, plugins: tabPlugins, errors: tabErrors, settings: tabSettings };
  void views[tab](i);
}

function badge(): void {
  const b = document.querySelector<HTMLElement>('#badge');
  if (!b || !sel) return;
  const up = run[sel] === true;
  b.innerHTML = `<span class="dot ${up ? 'up' : ''}"></span>${t(up ? 'status_running' : 'status_stopped')}`;
  b.className = 'pill' + (up ? ' up' : '');
  const start = document.querySelector<HTMLButtonElement>('#bStart'), stop = document.querySelector<HTMLButtonElement>('#bStop');
  if (start) { start.disabled = up; start.classList.toggle('pri', !up); }
  if (stop) { stop.disabled = !up; stop.classList.toggle('stop', up); }
}

/* ------------------------------------------------------------------ console */

function append(text: string): void {
  const con = document.querySelector<HTMLElement>('#con');
  if (!con) return;
  const near = con.scrollHeight - con.scrollTop - con.clientHeight < 60;
  for (const l of text.split(/(?<=\n)/)) {
    const span = document.createElement('span');
    span.textContent = l;
    span.className = /ERROR|Exception|SEVERE|\tat /.test(l) ? 'e' : /WARN/.test(l) ? 'w' : /^(>|\[MCDevHub])/.test(l) ? 'm' : '';
    con.appendChild(span);
  }
  while (con.childElementCount > 4000) con.firstChild!.remove();
  if (near) con.scrollTop = con.scrollHeight;
}

async function tabConsole(i: InstanceInfo): Promise<void> {
  $('#body').innerHTML = `<div class="term"><div class="term-bar">${ico('terminal')}<span>${esc(i.name)}</span><span class="grow"></span><button id="clr" class="ghost">${ico('x')}${t('clear_view')}</button></div>
  <pre id="con"></pre><div class="cmd">${ico('chev')}<input id="cin" placeholder="${esc(t('cmd_placeholder'))}" autocomplete="off" spellcheck="false"></div></div>`;
  append(await api.invoke('getlog', i.id));
  $('#con').scrollTop = 1e9;
  const inp = $<HTMLInputElement>('#cin');
  inp.onkeydown = e => {
    if (e.key === 'Enter' && inp.value.trim()) { hist.push(inp.value); hi = hist.length; void api.invoke('cmd', i.id, inp.value); inp.value = ''; }
    else if (e.key === 'ArrowUp' && hi > 0) inp.value = hist[--hi] ?? '';
    else if (e.key === 'ArrowDown') inp.value = hist[++hi] ?? '';
  };
  $('#clr').onclick = () => { $('#con').innerHTML = ''; };
  inp.focus();
}

api.on('log', (id, text) => { if (id === sel && view === 'instance' && tab === 'console') append(text); });
api.on('status', (id, r) => { run[id] = r; side(); badge(); });
api.on('plugin-error', (id, entry) => {
  const i = L.find(x => x.id === id);
  if (i && entry.source === 'plugin') {
    i.pluginErrors++;
    if (id === sel && view === 'instance') {
      const b = document.querySelector<HTMLElement>('#errBadge');
      if (b) { b.textContent = String(i.pluginErrors); b.hidden = false; }
    }
  }
  if (id === sel && view === 'instance' && tab === 'errors') void tabErrors(i ?? cur()!);
});

/* -------------------------------------------------------------------- files */

const extCls = (f: FileEntry): string => {
  if (f.dir) return 'x-dir';
  const e = f.name.split('.').pop()?.toLowerCase() ?? '';
  return e === 'jar' ? 'x-jar' : ['yml', 'yaml', 'json', 'toml', 'properties', 'conf', 'cfg', 'ini', 'xml'].includes(e) ? 'x-cfg' : ['log', 'txt', 'md'].includes(e) ? 'x-log' : 'x-def';
};

async function filesView(i: InstanceInfo): Promise<void> {
  let items: FileEntry[];
  try { items = await api.invoke('ls', i.id, cwd); } catch { if (cwd) { cwd = ''; return filesView(i); } throw new Error(t('dir_read_error')); }
  const parts = cwd ? cwd.split('/') : [];
  $('#body').innerHTML = `<div class="fbar"><div class="crumbs">${ico('folder')}<a data-p="">${esc(i.name)}</a>${parts.map((p, k) => `<i>/</i><a data-p="${esc(parts.slice(0, k + 1).join('/'))}">${esc(p)}</a>`).join('')}</div>
  <div class="chips">${['plugins', 'logs', 'config', 'world'].map(q => `<button class="chipb" data-q="${q}">${q}</button>`).join('')}</div>
  <div class="acts"><button id="nf">${ico('plus')}${t('new_file').replace(/^\+\s*/, '')}</button><button id="nd">${ico('plus')}${t('new_folder').replace(/^\+\s*/, '')}</button><button id="ox">${ico('ext')}${noEmoji(t('explorer'))}</button></div></div>
  <div class="card flush"><table class="files">${cwd ? `<tr data-up="1"><td colspan="4"><div class="fn">${ico('folder', 'x-dir')}..</div></td></tr>` : ''}${items.map(f => `<tr data-n="${esc(f.name)}" data-d="${f.dir ? 1 : ''}"><td><div class="fn">${ico(f.dir ? 'folder' : 'file', extCls(f))}<span>${esc(f.name)}</span></div></td><td>${f.dir ? '' : fmtSize(f.size)}</td><td>${new Date(f.mtime).toLocaleString(lang)}</td><td><button class="ghost icon more">${ico('more')}</button></td></tr>`).join('')}</table></div>`;
  const b = $('#body');
  b.onclick = e => {
    const el = e.target as HTMLElement;
    const a = el.closest<HTMLElement>('[data-p]');
    if (a) { cwd = a.dataset.p ?? ''; void tabFiles(i); return; }
    const q = el.closest<HTMLElement>('[data-q]');
    if (q) { cwd = q.dataset.q ?? ''; void tabFiles(i); return; }
    const mb = el.closest<HTMLElement>('.more'), tr = el.closest<HTMLTableRowElement>('tr[data-n]');
    if (mb && tr) { const r = mb.getBoundingClientRect(); rowMenu(i, tr, r.left - 150, r.bottom + 4); }
  };
  b.ondblclick = e => {
    const tr = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr');
    if (!tr) return;
    if (tr.dataset.up) { cwd = cwd.split('/').slice(0, -1).join('/'); void tabFiles(i); return; }
    const n = tr.dataset.n;
    if (!n) return;
    if (tr.dataset.d) { cwd = join(cwd, n); void tabFiles(i); } else void edit(join(cwd, n));
  };
  b.oncontextmenu = e => {
    const tr = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-n]');
    if (tr) { e.preventDefault(); rowMenu(i, tr, e.clientX, e.clientY); }
  };
  $('#nf').onclick = () => void guard(async () => { const n = await ask(t('file_name_prompt')); if (n) { await api.invoke('touch', i.id, join(cwd, n)); void tabFiles(i); } })();
  $('#nd').onclick = () => void guard(async () => { const n = await ask(t('folder_name_prompt')); if (n) { await api.invoke('mkdir', i.id, join(cwd, n)); void tabFiles(i); } })();
  $('#ox').onclick = () => { void api.invoke('reveal', i.id, cwd); };
}
const tabFiles = guard(filesView);

function rowMenu(i: InstanceInfo, tr: HTMLTableRowElement, x: number, y: number): void {
  const n = tr.dataset.n ?? '', d = !!tr.dataset.d, rel = join(cwd, n), re = (): void => { void tabFiles(i); };
  const items: MenuItem[] = [
    d ? { label: t('menu_open'), icon: 'folder', action: () => { cwd = rel; re(); } } : { label: t('menu_edit'), icon: 'edit', action: () => { void edit(rel); } },
    { label: t('menu_reveal'), icon: 'ext', action: () => { void api.invoke('reveal', i.id, rel); } },
  ];
  if (d) items.push({ label: t('menu_zip'), icon: 'archive', action: () => void guard(async () => { await api.invoke('zip', i.id, rel); toast(t('zip_created', { name: n })); re(); })() });
  items.push(
    { label: t('menu_rename'), icon: 'edit', action: () => void guard(async () => { const v = await ask(t('new_name'), n); if (v && v !== n) { await api.invoke('rename', i.id, rel, v); re(); } })() },
    { label: t('menu_delete'), icon: 'trash', danger: true, action: () => void guard(async () => { if (confirm(t('confirm_delete', { name: n }))) { await api.invoke('rm', i.id, rel); re(); } })() },
  );
  menu(x, y, items);
}

const edit = guard(async (rel: string): Promise<void> => {
  const id = sel;
  if (!id) return;
  const text = await api.invoke('read', id, rel);
  const kind = kindOf(rel);
  const d = modal(`<h3>${esc(rel)}</h3><div class="code"><pre class="hl" aria-hidden="true"></pre><textarea spellcheck="false" wrap="off"></textarea></div>${kind ? '<div class="vbar" id="vbar"></div>' : ''}<div class="row"><button class="pri" id="es">${t('save_ctrl_s')}</button><button id="ec">${t('close')}</button></div>`);
  d.classList.add('ed');
  const ta = d.querySelector('textarea')!;
  ta.value = text;
  let problem: Problem | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const syn = syntaxOf(rel);
  const hl = d.querySelector<HTMLElement>('.hl')!, code = d.querySelector<HTMLElement>('.code')!;
  let raf = 0;
  const paint = (): void => {
    if (!syn || ta.value.length > 400_000) { code.classList.add('plain'); return; }
    code.classList.remove('plain');
    hl.innerHTML = highlight(syn, ta.value, problem?.line);
  };
  const schedulePaint = (): void => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
  ta.addEventListener('scroll', () => { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; });

  const goto = (): void => {
    const p = problem;
    if (!p) return;
    const lines = ta.value.split('\n');
    let off = 0;
    for (let k = 0; k < p.line - 1; k++) off += (lines[k]?.length ?? 0) + 1;
    off += p.col - 1;
    ta.focus();
    ta.setSelectionRange(off, Math.min(off + 1, ta.value.length));
    ta.scrollTop = Math.max(0, (p.line - 4) * 19.5);
  };
  const check = (): void => {
    if (!kind) { paint(); return; }
    problem = validate(kind, ta.value);
    const bar = d.querySelector<HTMLElement>('#vbar')!;
    if (!problem) { bar.className = 'vbar ok'; bar.innerHTML = `${ico('check')}<span class="grow">${esc(t('ed_valid', { kind }))}</span>`; paint(); return; }
    bar.className = 'vbar bad';
    bar.innerHTML = `${ico('alert')}<span class="grow">${esc(t('ed_invalid', { kind, line: problem.line, col: problem.col, msg: problem.message }))}</span><button id="goto" class="ghost">${t('ed_goto')}</button>`;
    d.querySelector<HTMLElement>('#goto')!.onclick = goto;
    paint();
  };
  const save = guard(async (): Promise<void> => {
    if (problem && !confirm(t('ed_confirm_save'))) return;
    await api.invoke('write', id, rel, ta.value);
    toast(t('saved_file', { file: rel }));
  });

  d.querySelector<HTMLElement>('#es')!.onclick = () => { void save(); };
  d.querySelector<HTMLElement>('#ec')!.onclick = () => d.close();
  ta.oninput = () => { schedulePaint(); clearTimeout(timer); timer = setTimeout(check, 250); };
  ta.onkeydown = e => {
    if (e.ctrlKey && e.key === 's') { e.preventDefault(); void save(); }
    if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); }
  };
  check();
  ta.focus();
});

/* ------------------------------------------------------------------- errors */

async function errorsView(i: InstanceInfo): Promise<void> {
  const all = await api.invoke('errors:list', i.id);
  const only = errOnly[i.id] ?? !!i.pluginJar;
  const list: ErrorEntry[] = (only ? all.filter(e => e.source === 'plugin') : all).slice().reverse();
  $('#body').innerHTML = `<div class="fbar"><label class="chk"><input type="checkbox" id="eonly" ${only ? 'checked' : ''}>${t('err_only_plugin')}</label><span class="grow" style="flex:1"></span>
  <button id="eopen">${ico('folder')}${t('err_open_folder')}</button><button id="eclr" class="danger">${ico('trash')}${t('err_clear')}</button></div>
  <p class="mut" style="margin:0">${t('err_hint')}</p>
  <div class="errs">${list.length ? list.map(e => `<details class="err"><summary>${ico('alert', 'lvl')}<span class="tag ${e.source}">${esc(e.plugin ?? t('err_server'))}</span><span class="msg">${esc(e.message)}</span><time>${new Date(e.time).toLocaleString(lang)}</time></summary><pre>${esc(e.lines.join('\n'))}</pre></details>`).join('') : `<p class="mut">${t('err_empty')}</p>`}</div>`;
  $<HTMLInputElement>('#eonly').onchange = ev => { errOnly[i.id] = (ev.target as HTMLInputElement).checked; void tabErrors(i); };
  $('#eopen').onclick = () => { void api.invoke('errors:open', i.id); };
  $('#eclr').onclick = () => void guard(async () => {
    if (!confirm(t('err_confirm_clear'))) return;
    await api.invoke('errors:clear', i.id);
    i.pluginErrors = 0;
    const b = document.querySelector<HTMLElement>('#errBadge');
    if (b) b.hidden = true;
    void tabErrors(i);
  })();
}
const tabErrors = guard(errorsView);

/* ---------------------------------------------------- plugins from Modrinth */

/** A plugin icon straight from Modrinth's CDN (never saved), or the first letter when icons are off or fail to load. */
function pic(url: string | null, name: string, size: 'lg' | 'sm' = 'lg'): string {
  const letter = esc((name[0] ?? '?').toUpperCase());
  return `<div class="pic ${size}" data-letter="${letter}">${iconsOn && url ? `<img class="pimg" src="${esc(url)}" alt="" loading="lazy">` : letter}</div>`;
}

const howText = (r: InstallResult): string =>
  r.how === 'copied' ? t('pl_how_copied', { from: r.from ?? '?' }) : r.how === 'present' ? t('pl_how_present') : t('pl_how_downloaded');

function confirmPlan(plan: PluginVersionRef[]): Promise<boolean> {
  return new Promise(res => {
    const d = modal(`<form method="dialog"><h3>${esc(t('pl_plan_title', { name: plan[0]!.title }))}</h3><p class="mut" style="margin-top:0">${esc(t('pl_plan_text'))}</p>
      <ul class="clist">${plan.map(p => `<li>${pic(p.iconUrl, p.title, 'sm')}<span class="mono" style="flex:1">${esc(p.title)} ${esc(p.versionNumber)}<small>${esc(p.filename)} · ${fmtSize(p.size)}${p.required ? ' · ' + esc(t('pl_required')) : ''}</small></span></li>`).join('')}</ul>
      <div class="row"><button value="ok" class="pri">${t('pl_install')}</button><button value="no">${t('cancel')}</button></div></form>`);
    d.addEventListener('close', () => res(d.returnValue === 'ok'));
  });
}

async function pluginsView(i: InstanceInfo): Promise<void> {
  $('#body').innerHTML = `<div class="cards">
  <section class="card"><h4>${t('pl_installed')}</h4><div class="stack">
    <div class="hrow"><button id="plCheck">${ico('restart')}${t('pl_check')}</button><button id="plFolder">${ico('folder')}${t('pl_open_folder')}</button></div>
    <div id="plList"><span class="mut">${t('ni_loading')}</span></div></div></section>
  <section class="card"><h4>${t('pl_search_title')}</h4><div class="stack">
    <div class="hrow"><input id="plQ" placeholder="${esc(t('pl_search_ph'))}" autocomplete="off"><button id="plGo" class="pri">${ico('search')}${t('pl_search')}</button></div>
    <p class="mut" style="margin:0">${esc(t('pl_source_note'))}</p>
    <progress class="pg" id="plPg" value="0" max="1" hidden></progress>
    <div id="plHits"></div></div></section></div>`;
  const list = $('#plList'), hitsBox = $('#plHits'), pg = $<HTMLProgressElement>('#plPg');
  const hits: ModrinthHit[] = [];
  let total = 0, query = '';

  const renderInstalled = (items: InstalledPlugin[]): void => {
    list.innerHTML = items.length
      ? `<ul class="clist">${items.map(p => `<li data-f="${esc(p.file)}">${pic(p.match?.iconUrl ?? null, p.name ?? p.file, 'sm')}<span class="mono" style="flex:1">${esc(p.name ?? p.file)} ${esc(p.version ?? '')}<small>${esc(p.file)} · ${fmtSize(p.size)} · ${esc(p.match ? t('pl_from', { title: p.match.title, version: p.match.versionNumber }) : t('pl_not_modrinth'))}</small></span><span class="hrow">${p.update ? `<button class="pri plUpd">${ico('upload')}${esc(t('pl_update_to', { version: p.update.versionNumber }))}</button>` : ''}${p.canRollback ? `<button class="plRb">${ico('archive')}${t('pl_restore')}</button>` : ''}</span></li>`).join('')}</ul>`
      : `<span class="mut">${t('pl_none')}</span>`;
  };
  const load = async (check: boolean): Promise<InstalledPlugin[]> => { const items = await api.invoke('modrinth:installed', i.id, check); renderInstalled(items); return items; };

  const renderHits = (): void => {
    hitsBox.innerHTML = hits.length
      ? `<ul class="clist">${hits.map(h => `<li class="hit" data-p="${esc(h.projectId)}">${pic(h.iconUrl, h.title)}<span class="info"><a class="ext title" data-url="${esc(h.url)}">${esc(h.title)}</a> <small class="mut">${esc(t('pl_by', { author: h.author }))}</small><div class="mut desc">${esc(h.description)}</div><div class="meta"><span>${esc(t('pl_downloads', { n: h.downloads.toLocaleString(lang) }))}</span>${h.follows ? `<span>${esc(t('pl_follows', { n: h.follows.toLocaleString(lang) }))}</span>` : ''}${h.updated ? `<span>${esc(t('pl_updated_on', { date: new Date(h.updated).toLocaleDateString(lang) }))}</span>` : ''}${h.license ? `<span>${esc(h.license)}</span>` : ''}</div>${h.categories.length ? `<div class="tags">${h.categories.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : ''}</span><span class="hrow"><button class="pri plInstall">${ico('upload')}${t('pl_install')}</button></span></li>`).join('')}</ul>${hits.length < total ? `<button id="plMore">${t('pl_more')}</button>` : ''}`
      : `<span class="mut">${t(query || total ? 'pl_no_results' : 'pl_search_hint')}</span>`;
  };
  const search = async (more: boolean): Promise<void> => {
    if (!more) { query = $<HTMLInputElement>('#plQ').value; hits.length = 0; }
    const r = await api.invoke('modrinth:search', i.id, query, hits.length);
    total = r.total; hits.push(...r.hits);
    renderHits();
  };

  $('#plCheck').onclick = () => void guard(async () => {
    const items = await load(true);
    if (!items.some(p => p.update)) toast(t('pl_uptodate'));
  })();
  $('#plFolder').onclick = () => { void api.invoke('reveal', i.id, 'plugins'); };
  $('#plGo').onclick = () => void guard(() => search(false))();
  $<HTMLInputElement>('#plQ').onkeydown = e => { if (e.key === 'Enter') void guard(() => search(false))(); };

  hitsBox.onclick = e => void guard(async () => {
    const el = e.target as HTMLElement;
    if (el.closest('#plMore')) { await search(true); return; }
    const projectId = el.closest('.plInstall') ? el.closest<HTMLElement>('li')?.dataset.p : undefined;
    if (!projectId) return;
    const plan = await api.invoke('modrinth:plan', i.id, projectId);
    if (!(await confirmPlan(plan))) return;
    pg.hidden = false; pg.value = 0;
    try {
      const done = await api.invoke('modrinth:install', i.id, plan.map(p => p.versionId));
      toast(done.map(r => `${r.file}: ${howText(r)}`).join('\n') + (run[i.id] ? '\n' + t('drop_restart') : ''));
      await load(false);
    } finally { pg.hidden = true; }
  })();

  list.onclick = e => void guard(async () => {
    const el = e.target as HTMLElement, file = el.closest<HTMLElement>('li')?.dataset.f;
    if (!file) return;
    if (el.closest('.plUpd')) {
      toast(t('pl_updating'));
      pg.hidden = false; pg.value = 0;
      try { await api.invoke('modrinth:update', i.id, file); toast(t('pl_updated', { file })); } finally { pg.hidden = true; }
      await load(true);
    } else if (el.closest('.plRb')) {
      await api.invoke('modrinth:rollback', i.id, file);
      toast(t('pl_restored', { file }));
      await load(false);
    }
  })();

  renderHits();
  void load(false).catch(() => renderInstalled([]));
}
const tabPlugins = guard(pluginsView);

/* ----------------------------------------------------- instance settings tab */

/** Shows how your plugin build compares with the copy in the server's plugins folder. */
function renderPluginStatus(box: HTMLElement, st: PluginStatus): void {
  const label = (j: { name: string | null; version: string | null; file: string }): string => `${j.name ?? j.file} ${j.version ?? ''}`.trim();
  const when = (ms: number): string => new Date(ms).toLocaleString(lang);
  let text = '', ok = false;
  if (st.state === 'missing-build') text = t('pl_status_missing', { path: st.path });
  else if (st.build && st.state === 'not-deployed') text = t('pl_status_new', { plugin: label(st.build), size: fmtSize(st.build.size), time: when(st.build.mtime) });
  else if (st.build && st.state === 'up-to-date') { text = t('pl_status_same', { plugin: label(st.build), time: when(st.build.mtime) }); ok = true; }
  else if (st.build && st.deployed) text = t('pl_status_diff', { plugin: label(st.build), time: when(st.build.mtime), old: st.deployed.version ?? '?', oldTime: when(st.deployed.mtime) });
  box.hidden = !text;
  box.className = 'vbar' + (ok ? ' ok' : '');
  box.innerHTML = text ? `${ico(ok ? 'check' : 'alert')}<span class="grow">${esc(text)}</span>` : '';
}

function tabSettings(i: InstanceInfo): void {
  const f = (k: 'java' | 'xms' | 'xmx' | 'customFlags' | 'debugPort' | 'pluginJar', label: string, extra = ''): string =>
    `<label>${label}<input name="${k}" value="${esc(i[k])}" ${extra}></label>`;
  $('#body').innerHTML = `<div class="cards">
  <section class="card"><h4>${t('sec_java')}</h4><div class="stack">
    <label class="chk"><input type="checkbox" name="javaAuto" ${i.javaAuto !== false ? 'checked' : ''}>${t('java_auto')}</label>
    <small class="mut" id="jneed"></small>
    <div class="hrow"><select id="jl"></select><button id="jr">${ico('restart')}${t('java_detect_again')}</button></div>
    <div class="hrow"><select id="jz" style="width:92px">${[8, 11, 17, 21, 25].map(v => `<option>${v}</option>`).join('')}</select><button id="jd">${ico('upload')}${t('java_download')}</button></div>
    <progress class="pg" value="0" max="1" hidden></progress>
    ${f('java', t('java_manual'))}</div></section>
  <section class="card"><h4>${t('sec_memory')}</h4><div class="grid2">
    ${f('xms', t('xms'))}${f('xmx', t('xmx'))}
    <label>${t('jvm_flags')}<select name="preset"><option value="aikar">Aikar's flags</option><option value="none">${t('preset_none')}</option></select></label>
    ${f('debugPort', t('debug_port'), 'type="number"')}
    <label class="full">${t('extra_flags')}<input name="customFlags" value="${esc(i.customFlags)}" placeholder="-Dcom.mojang.eula.agree=true"></label>
    <label class="chk full"><input type="checkbox" name="debug" ${i.debug ? 'checked' : ''}>${t('debug')}</label></div></section>
  ${i.proxy ? '' : `<section class="card"><h4>${t('sec_dev')}</h4><div class="stack">
    <div class="vbar" id="plStat" hidden></div>
    <label>${t('plugin_jar')}<div class="hrow"><input name="pluginJar" value="${esc(i.pluginJar)}" placeholder="C:\\projects\\MyPlugin\\target\\MyPlugin.jar"><button id="pk">${ico('folder')}${t('browse')}</button></div></label>
    <label class="chk"><input type="checkbox" name="autoDeploy" ${i.autoDeploy ? 'checked' : ''}>${t('auto_deploy')}</label></div></section>`}
  <section class="card"><h4>${t('sec_engine')}</h4><div class="stack">
    <div><b>${ENGINE_LABEL[i.type]} ${esc(i.version)}</b> <span class="mut">· ${esc(i.build ? t('engine_build', { build: i.build }) : t('engine_unknown'))}</span></div>
    ${i.jarSha256 ? `<p class="mono mut" style="margin:0">${esc(t(i.jarVerified ? 'file_verified' : 'file_unverified', { hash: i.jarSha256 }))}</p>` : ''}
    <div class="hrow"><button id="engCheck">${ico('restart')}${t('engine_check')}</button><button id="engUpd" class="pri" hidden></button><button id="engRoll" hidden>${ico('archive')}${t('engine_rollback')}</button></div>
    ${i.type === 'bungeecord' ? '' : `<details id="engSw"><summary>${t('engine_switch_title')}</summary><p class="mut" style="margin:8px 0">${esc(t('engine_switch_hint'))}</p><div class="hrow"><select id="engVer"></select><button id="engGo" class="pri"></button></div></details>`}
    <progress class="pg" id="engPg" value="0" max="1" hidden></progress>
    <div class="vbar" id="engStat" hidden></div></div></section>
  <section class="card"><h4>${t('sec_backups')}</h4><div class="stack">
    <div class="hrow"><button id="bkNew">${ico('archive')}${noEmoji(t('btn_backup'))}</button><button id="bkOpen">${ico('folder')}${t('bk_open')}</button></div>
    <div id="bkBox"></div></div></section>
  <div class="hrow"><button id="sv" class="pri">${t('save_settings')}</button></div>
  <p class="mut" style="margin:0">${t('settings_note')}</p>
  <section class="card danger-card"><h4>${t('sec_danger')}</h4><button id="rm" class="danger">${ico('trash')}${t('delete_instance')}</button></section>
  </div>`;
  const field = (n: string): HTMLInputElement => document.querySelector<HTMLInputElement>(`#body [name=${n}]`)!;
  const stat = $('#engStat'), bUpd = $<HTMLButtonElement>('#engUpd'), bRoll = $<HTMLButtonElement>('#engRoll'), bChk = $<HTMLButtonElement>('#engCheck');
  const engLabel = `${ENGINE_LABEL[i.type]} ${i.version}`;
  const showStat = (cls: 'ok' | '', html: string): void => { stat.hidden = !html; stat.className = 'vbar ' + cls; stat.innerHTML = html; };
  const checkEngine = async (): Promise<void> => {
    bChk.disabled = true;
    showStat('', esc(t('engine_checking')));
    try {
      const r = await api.invoke('engine:check', i.id);
      bRoll.hidden = !r.canRollback;
      bUpd.hidden = !r.available;
      const stable = !r.channel || ['STABLE', 'RECOMMENDED'].includes(r.channel.toUpperCase());
      const note = stable ? '' : ` (${t('engine_channel', { channel: r.channel ?? '' })})`;
      if (r.available) {
        bUpd.innerHTML = ico('upload') + esc(t('engine_update', { latest: r.latest }));
        showStat('', `${ico('alert')}<span class="grow">${esc((r.unknown ? t('engine_available_unknown', { latest: r.latest }) : t('engine_available', { latest: r.latest, current: r.current ?? '?' })) + note)}</span>`);
      } else showStat('ok', `${ico('check')}<span class="grow">${esc(t('engine_up_to_date', { name: engLabel, build: r.latest }))}</span>`);
    } catch (e) { showStat('', ''); throw e; } finally { bChk.disabled = false; }
  };
  bChk.onclick = () => void guard(checkEngine)();
  const runJob = async (title: string, text: string, job: () => Promise<string>, done: string): Promise<void> => {
    const choice = await confirmEngine(title, text);
    if (!choice) return;
    const pg = $<HTMLProgressElement>('#engPg');
    const lock = (v: boolean): void => { bUpd.disabled = bRoll.disabled = bChk.disabled = v; };
    lock(true);
    try {
      if (choice.backup) { showStat('', esc(t('backup_creating'))); await api.invoke('backup', i.id); }
      showStat('', esc(t('engine_updating')));
      pg.hidden = false; pg.value = 0;
      const build = await job();
      L = await api.invoke('list');
      instanceView();
      toast(t(done, { build }));
    } catch (e) { lock(false); pg.hidden = true; showStat('', ''); throw e; }
  };
  bUpd.onclick = () => void guard(() => runJob(t('engine_confirm_title'), t('engine_confirm_text', { name: engLabel }), () => api.invoke('engine:update', i.id), 'engine_updated'))();
  const sw = document.querySelector<HTMLDetailsElement>('#engSw');
  if (sw) {
    const verSel = $<HTMLSelectElement>('#engVer'), go = $<HTMLButtonElement>('#engGo');
    const refreshGo = (): void => { go.textContent = t('engine_switch_btn', { version: verSel.value }); go.disabled = !verSel.value || verSel.value === i.version; };
    refreshGo();
    verSel.onchange = refreshGo;
    sw.addEventListener('toggle', () => void guard(async () => {
      if (!sw.open || verSel.options.length) return;
      const list = await api.invoke('versions', i.type);
      verSel.innerHTML = list.map(v => `<option${v === i.version ? ' selected' : ''}>${esc(v)}</option>`).join('');
      refreshGo();
    })());
    go.onclick = () => void guard(() => {
      const to = verSel.value;
      const older = to.localeCompare(i.version, undefined, { numeric: true }) < 0;
      const text = t('engine_switch_confirm', { name: ENGINE_LABEL[i.type], from: i.version, to }) + (older ? '\n\n' + t('engine_downgrade_warning') : '');
      return runJob(t('engine_switch_title'), text, () => api.invoke('engine:switch', i.id, to), 'engine_switched');
    })();
  }
  bRoll.onclick = () => void guard(async () => {
    await api.invoke('engine:rollback', i.id);
    L = await api.invoke('list');
    instanceView();
    toast(t('engine_rolled_back'));
  })();
  void checkEngine().catch(() => showStat('', ''));
  const renderBackups = async (): Promise<void> => {
    const list = await api.invoke('backups:list', i.id);
    $('#bkBox').innerHTML = list.length
      ? `<ul class="clist">${list.map(b => `<li data-f="${esc(b.name)}"><span class="mono">${esc(b.name)}<small>${fmtSize(b.size)} · ${new Date(b.mtime).toLocaleString(lang)}</small></span><span class="hrow"><button class="bkR">${ico('restart')}${t('bk_restore')}</button><button class="ghost icon danger bkD" title="${esc(t('menu_delete'))}">${ico('trash')}</button></span></li>`).join('')}</ul>`
      : `<span class="mut">${t('bk_empty')}</span>`;
  };
  $('#bkNew').onclick = () => void guard(async () => { toast(t('backup_creating')); toast(t('backup_saved', { file: await api.invoke('backup', i.id) })); await renderBackups(); })();
  $('#bkOpen').onclick = () => { void api.invoke('openbackups', i.id); };
  $('#bkBox').onclick = e => void guard(async () => {
    const el = e.target as HTMLElement, file = el.closest<HTMLElement>('li')?.dataset.f;
    if (!file) return;
    if (el.closest('.bkR')) {
      if (!confirm(t('bk_restore_confirm', { file }))) return;
      await api.invoke('backups:restore', i.id, file);
      L = await api.invoke('list');
      instanceView();
      toast(t('bk_restored', { file }));
    } else if (el.closest('.bkD')) {
      if (!confirm(t('bk_delete_confirm', { file }))) return;
      await api.invoke('backups:delete', i.id, file);
      await renderBackups();
    }
  })();
  void renderBackups().catch(() => undefined);
  $<HTMLSelectElement>('[name=preset]').value = i.preset;
  const jl = $<HTMLSelectElement>('#jl');
  const loadJ = guard(async (force?: boolean): Promise<void> => {
    const l = await api.invoke('java:list', !!force);
    jl.innerHTML = l.length
      ? `<option value="">${esc(t('java_pick'))}</option>` + l.map(j => `<option value="${esc(j.bin)}">${esc(t('java_label', { major: j.major, kind: j.jdk ? 'JDK' : 'JRE', home: j.home }))}</option>`).join('')
      : `<option value="">${esc(t('java_none'))}</option>`;
  });
  void api.invoke('java:needed', i.id).then(n => {
    const need = document.querySelector<HTMLElement>('#jneed'), z = document.querySelector<HTMLSelectElement>('#jz');
    if (need) need.textContent = t('java_needed', { n });
    if (z) z.value = String(n);
  });
  void loadJ();
  $('#jr').onclick = () => { void loadJ(true); };
  jl.onchange = () => { if (jl.value) { field('java').value = jl.value; field('javaAuto').checked = false; } };
  $('#jd').onclick = () => void guard(async () => {
    const b = $<HTMLButtonElement>('#jd'), pg = $<HTMLProgressElement>('#body progress.pg');
    b.disabled = true; pg.hidden = false; pg.value = 0;
    try {
      const bin = await api.invoke('java:install', Number($<HTMLSelectElement>('#jz').value));
      field('java').value = bin;
      toast(t('zulu_installed', { path: bin }));
      await loadJ(true);
    } finally { b.disabled = false; pg.hidden = true; }
  })();
  const plStat = document.querySelector<HTMLElement>('#plStat');
  if (plStat) void api.invoke('plugin:status', i.id).then(st => renderPluginStatus(plStat, st)).catch(() => undefined);
  const pk = document.querySelector<HTMLElement>('#pk');
  if (pk) pk.onclick = () => void guard(async () => { const p = await api.invoke('pickjar'); if (p) field('pluginJar').value = p; })();
  $('#sv').onclick = () => void guard(async () => {
    const v = (n: string): HTMLInputElement | null => document.querySelector<HTMLInputElement>(`#body [name=${n}]`);
    await api.invoke('update', i.id, {
      javaAuto: v('javaAuto')!.checked, java: v('java')!.value, xms: v('xms')!.value, xmx: v('xmx')!.value,
      preset: $<HTMLSelectElement>('[name=preset]').value === 'none' ? 'none' : 'aikar',
      customFlags: v('customFlags')!.value, debug: v('debug')!.checked, debugPort: Number(v('debugPort')!.value),
      ...(i.proxy ? {} : { pluginJar: v('pluginJar')!.value, autoDeploy: v('autoDeploy')!.checked }),
    });
    toast(t('saved'));
    L = await api.invoke('list');
  })();
  $('#rm').onclick = () => void guard(async () => {
    if (confirm(t('confirm_remove', { name: i.name }))) { await api.invoke('remove', i.id); setTimeout(() => { void refresh(); }, 100); }
  })();
}

/* --------------------------------------------------------- application pages */

async function settingsPage(): Promise<void> {
  const s: AppSettings = await api.invoke('settings:get');
  const current = langs.find(l => l.code === lang)?.name ?? lang;
  const row = (title: string, hint: string, control: string): string =>
    `<div class="setrow"><div>${esc(title)}<small>${esc(hint)}</small></div><div>${control}</div></div>`;
  $('#main').innerHTML = `<div class="page"><h1>${t('nav_settings')}</h1>
  <section class="card"><h4>${t('set_general')}</h4>
    ${row(t('set_language'), t('set_language_hint'), `<div class="lang-ctl"><button id="langBtn"><span>${esc(current)}</span>${ico('chevd')}</button><button id="la" class="ghost icon" title="${esc(t('lang_add'))}">${ico('plus')}</button><button id="lr" class="ghost icon" title="${esc(t('lang_reload'))}">${ico('restart')}</button><button id="lf" class="ghost icon" title="${esc(t('lang_folder'))}">${ico('folder')}</button></div>`)}
    ${row(t('set_auto_update'), t('set_auto_update_hint'), `<input type="checkbox" id="sAuto" ${s.autoUpdate ? 'checked' : ''}>`)}
    ${row(t('set_logos'), t('set_logos_hint'), `<input type="checkbox" id="sLogos" ${s.engineLogos ? 'checked' : ''}>`)}
    ${row(t('set_plugin_icons'), t('set_plugin_icons_hint'), `<input type="checkbox" id="sIcons" ${s.pluginIcons !== false ? 'checked' : ''}>`)}
  </section>
  <section class="card"><h4>${t('set_security')}</h4>
    ${row(t('set_strict'), t('set_strict_hint'), `<input type="checkbox" id="sStrict" ${s.strictChecksums ? 'checked' : ''}>`)}
  </section>
  <section class="card"><h4>${t('set_data')}</h4>
    ${row(t('set_data'), t('set_data_hint'), `<button id="sData">${ico('folder')}${t('set_open_data')}</button>`)}
  </section></div>`;
  $('#langBtn').onclick = e => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    menu(r.left, r.bottom + 6, langs.map(l => ({
      label: l.name, icon: l.code === lang ? 'check' : 'blank', current: l.code === lang,
      action: () => void guard(async () => { await loadLang(l.code); redraw(); })(),
    })));
  };
  $('#lr').onclick = () => void guard(async () => { await loadLang(); redraw(); })();
  $('#lf').onclick = () => { void api.invoke('lang:folder'); };
  $('#la').onclick = () => void guard(async () => {
    const c = await ask(t('lang_add_prompt'));
    if (!c) return;
    const f = await api.invoke('lang:new', c.trim());
    await loadLang();
    redraw();
    toast(t('lang_added', { file: f }));
  })();
  $<HTMLInputElement>('#sAuto').onchange = e => { void api.invoke('settings:set', { autoUpdate: (e.target as HTMLInputElement).checked }); };
  $<HTMLInputElement>('#sIcons').onchange = e => { iconsOn = (e.target as HTMLInputElement).checked; void api.invoke('settings:set', { pluginIcons: iconsOn }); };
  $<HTMLInputElement>('#sLogos').onchange = e => { logos = (e.target as HTMLInputElement).checked; void api.invoke('settings:set', { engineLogos: logos }); side(); };
  $<HTMLInputElement>('#sStrict').onchange = e => { void api.invoke('settings:set', { strictChecksums: (e.target as HTMLInputElement).checked }); };
  $('#sData').onclick = () => { void api.invoke('data:open'); };
}

const creditList = (list: Credit[]): string => `<ul class="clist">${list.map(c => `<li><span><a class="ext" data-url="${esc(c.url)}">${esc(c.name)}</a>${c.note ? `<small>${esc(c.note)}</small>` : ''}</span><small>${esc(c.license ?? '')}</small></li>`).join('')}</ul>`;

async function aboutPage(): Promise<void> {
  const v = await api.invoke('app:version');
  $('#main').innerHTML = `<div class="page"><h1>${t('nav_about')}</h1>
  <section class="card"><div class="setrow" style="border:0;padding:0"><div><b style="font-size:17px">MC Dev Hub</b><small>${esc(t('about_version', { version: v.version }))}</small></div>
    <a class="ext" data-url="${esc(REPO_URL)}">${ico('ext')} ${t('about_repo')}</a></div></section>
  <section class="card"><h4>${t('about_author')}</h4><div class="people" id="author"></div></section>
  <section class="card"><h4>${t('about_contributors')}</h4><div class="people" id="people"><span class="mut">${t('about_contrib_loading')}</span></div></section>
  <section class="card"><h4>${t('about_sources')}</h4><p class="mut" style="margin-top:0">${t('about_assets')}</p>
    <h4>${t('about_bundled')}</h4>${creditList(BUNDLED)}
    <h4 style="margin-top:16px">${t('about_tools')}</h4>${creditList(BUILD_TOOLS)}
    <h4 style="margin-top:16px">${t('about_downloaded')}</h4>${creditList(DOWNLOADED)}</section>
  <section class="card"><p class="mut" style="margin:0 0 8px">${t('about_disclaimer')}</p><p class="mut" style="margin:0">${t('about_license')}</p></section></div>`;
  const person = (login: string, url: string, avatar: string | null, sub: string): string =>
    `<div class="person">${avatar ? `<img src="${esc(avatar)}" alt="" width="38" height="38">` : `<div class="ph">${esc(login[0]!.toUpperCase())}</div>`}<div><a class="ext" data-url="${esc(url)}">${esc(login)}</a><small>${esc(sub)}</small></div></div>`;
  $('#author').innerHTML = person(AUTHOR.name, AUTHOR.url, null, 'GitHub');
  const res = await api.invoke('about:contributors');
  if (view !== 'about') return;
  const box = document.querySelector<HTMLElement>('#people');
  if (!box) return;
  const me = res.list.find(c => c.login.toLowerCase() === AUTHOR.name.toLowerCase());
  if (me) $('#author').innerHTML = person(me.login, me.url, me.avatar + (me.avatar.includes('?') ? '&' : '?') + 's=76', `${me.contributions} commits`);
  const others = res.list.filter(c => c !== me);
  box.innerHTML = !res.ok ? `<span class="mut">${t('about_contrib_fail')}</span>`
    : others.length ? others.map(c => person(c.login, c.url, c.avatar + (c.avatar.includes('?') ? '&' : '?') + 's=76', `${c.contributions} commits`)).join('')
    : `<span class="mut">${t('about_contrib_none')}</span>`;
}

function pickServers(px: InstanceInfo, servers: InstanceInfo[], groupName?: string): Promise<string[] | null> {
  return new Promise(res => {
    const chosen = new Set((px.linked ?? servers.map(s => s.id)).filter(id => servers.some(s => s.id === id)));
    const hint = groupName ? t('link_hint_group', { group: groupName }) : t('link_hint');
    const d = modal(`<form method="dialog"><h3>${esc(t('proxy_settings_title', { name: px.name }))}</h3><p class="mut" style="margin-top:0">${esc(hint)}</p>
      <div class="stack">${servers.map(s => `<label class="chk"><input type="checkbox" value="${esc(s.id)}" ${chosen.has(s.id) ? 'checked' : ''}><span>${esc(s.name)} <small class="mut">${esc(s.type)} ${esc(s.version)} · ${t('port')} ${s.port}</small></span></label>`).join('')}</div>
      <div class="row"><button value="ok" class="pri">${t('link_apply')}</button><button value="no">${t('cancel')}</button></div></form>`);
    d.addEventListener('close', () => res(d.returnValue === 'ok' ? [...d.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map(x => x.value) : null));
  });
}

function confirmEngine(title: string, text: string): Promise<{ backup: boolean } | null> {
  return new Promise(res => {
    const d = modal(`<form method="dialog"><h3>${esc(title)}</h3><p class="mut" style="margin-top:0;white-space:pre-line">${esc(text)}</p>
      <label class="chk"><input type="checkbox" id="bk" checked>${esc(t('engine_backup_first'))}</label>
      <div class="row"><button value="ok" class="pri">${t('ok')}</button><button value="no">${t('cancel')}</button></div></form>`);
    d.addEventListener('close', () => res(d.returnValue === 'ok' ? { backup: d.querySelector<HTMLInputElement>('#bk')!.checked } : null));
  });
}

/* --------------------------------------------------------------- changelog */

const SECTION_LABEL: Record<string, string> = { added: 'cl_added', changed: 'cl_changed', fixed: 'cl_fixed', security: 'cl_security', removed: 'cl_removed', deprecated: 'cl_deprecated' };

/** Escapes text and renders `code`, **bold** and [links](https://...) (links still pass the host allowlist when clicked). */
function inline(text: string): string {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a class="ext" data-url="$2">$1</a>');
}

function sectionsHtml(r: ChangelogRelease): string {
  return r.sections.map(s => {
    const key = s.title.toLowerCase();
    const label = SECTION_LABEL[key] ? t(SECTION_LABEL[key]!) : s.title;
    return `<h5 class="ct ct-${esc(key.replace(/[^a-z]/g, ''))}">${esc(label)}</h5><ul>${s.items.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`;
  }).join('');
}

async function changelogPage(): Promise<void> {
  const [md, v] = await Promise.all([api.invoke('changelog:get'), api.invoke('app:version')]);
  const rels = parseChangelog(md);
  $('#main').innerHTML = `<div class="page"><h1>${t('cl_title')}</h1>${rels.length ? rels.map(r => {
    const unreleased = r.version.toLowerCase() === 'unreleased';
    return `<section class="card rel"><div class="relhead"><h3>${unreleased ? esc(t('cl_unreleased')) : 'v' + esc(r.version)}</h3>${r.date ? `<span class="mut">${esc(r.date)}</span>` : ''}${r.version === v.version ? `<span class="tag cur">${t('cl_current')}</span>` : ''}</div>${sectionsHtml(r)}</section>`;
  }).join('') : `<p class="mut">${t('cl_empty')}</p>`}</div>`;
}

/** Shows the notes of the running version once after an update (nothing on the very first start). */
async function whatsNew(): Promise<void> {
  const [s, v] = await Promise.all([api.invoke('settings:get'), api.invoke('app:version')]);
  if (s.lastSeenVersion === v.version) return;
  await api.invoke('settings:set', { lastSeenVersion: v.version });
  if (!s.lastSeenVersion) return;
  const rel = parseChangelog(await api.invoke('changelog:get')).find(r => r.version === v.version);
  if (!rel) return;
  const d = modal(`<h3>${esc(t('cl_whats_new', { version: v.version }))}</h3><div style="max-height:55vh;overflow:auto;min-width:380px">${sectionsHtml(rel)}</div>
    <div class="row"><button class="pri" id="wnClose">${t('close')}</button><button id="wnOpen">${t('cl_open')}</button></div>`);
  d.querySelector<HTMLElement>('#wnClose')!.onclick = () => d.close();
  d.querySelector<HTMLElement>('#wnOpen')!.onclick = () => { d.close(); view = 'changelog'; redraw(); };
}

/* ------------------------------------------------------------ new instance */

function newInst(): void {
  const engines: Engine[] = ['paper', 'purpur', 'folia', 'velocity', 'bungeecord'];
  const d = modal(`<h3>${t('ni_title')}</h3><div class="grid">
    <label>${t('ni_name')}<input id="n" autofocus></label>
    <label>${t('ni_engine')}<select id="t">${engines.map(e => `<option value="${e}">${ENGINE_LABEL[e]}${e === 'velocity' || e === 'bungeecord' ? ` (${t('proxy')})` : ''}</option>`).join('')}</select></label>
    <label>${t('ni_version')}<select id="v"></select></label>
    <label class="chk"><input type="checkbox" id="eula"><span>${t('eula_accept')} <a class="ext" data-url="https://aka.ms/MinecraftEULA">${t('eula_link')}</a> ${t('eula_note')}</span></label>
    <progress class="pg" id="pg" value="0" max="1" hidden></progress></div>
    <div class="row"><button class="pri" id="ok">${t('ni_create')}</button><button id="cx">${t('cancel')}</button></div>`);
  const name = d.querySelector<HTMLInputElement>('#n')!, ty = d.querySelector<HTMLSelectElement>('#t')!, v = d.querySelector<HTMLSelectElement>('#v')!;
  const hint = (): void => { name.placeholder = t('ni_name_default', { name: `${ENGINE_LABEL[ty.value as Engine]}-${v.value}` }); };
  const loadV = async (): Promise<void> => {
    v.innerHTML = `<option>${t('ni_loading')}</option>`;
    hint();
    try { v.innerHTML = (await api.invoke('versions', ty.value as Engine)).map(x => `<option>${esc(x)}</option>`).join(''); }
    catch (e) { v.innerHTML = ''; toast(t('ni_versions_fail', { err: e instanceof Error ? e.message : String(e) })); }
    hint();
  };
  ty.onchange = () => { void loadV(); };
  v.onchange = hint;
  void loadV();
  d.querySelector<HTMLElement>('#cx')!.onclick = () => d.close();
  const ok = d.querySelector<HTMLButtonElement>('#ok')!;
  ok.onclick = () => void guard(async () => {
    const proxy = ty.value === 'velocity' || ty.value === 'bungeecord';
    if (!proxy && !d.querySelector<HTMLInputElement>('#eula')!.checked) { toast(t('eula_required')); return; }
    d.querySelector<HTMLElement>('#pg')!.hidden = false;
    ok.disabled = true;
    try {
      const i = await api.invoke('create', { name: name.value, type: ty.value as Engine, version: v.value });
      sel = i.id; view = 'instance'; d.close(); await refresh();
    } catch (e) { ok.disabled = false; throw e; }
  })();
}

/* ------------------------------------------------------------------ updates */

type UiUpdate = UpdateState | { state: 'idle' };
let appVer = '';
let upd: UiUpdate = { state: 'idle' };
let manualCheck = false;

function updUI(): void {
  const e = document.querySelector<HTMLElement>('#upd');
  if (!e) return;
  const s = upd;
  const ver = `<div class="ver"><span>MC Dev Hub v${esc(appVer)}</span><button id="uc" class="ghost icon" title="${esc(t('update_check'))}">${ico('restart')}</button></div>`;
  e.innerHTML = s.state === 'checking' ? `<div class="ver"><span>${t('update_checking')}</span></div>`
    : s.state === 'verifying' ? `<div class="ver"><span>${t('update_verifying')}</span></div>`
    : s.state === 'available' ? `<div class="updcard"><b>${t('update_available', { version: s.version })}</b><button id="ud" class="pri">${ico('upload')}${t('update_download')}</button></div>`
    : s.state === 'downloading' ? `<div class="updcard"><b>${t('update_downloading', { percent: s.percent })}</b><progress value="${s.percent}" max="100"></progress></div>`
    : s.state === 'ready' ? `<div class="updcard"><b>${t('update_ready', { version: s.version })}</b><small>${t('update_stopping')}</small><button id="ui" class="pri">${ico('restart')}${t('update_install')}</button></div>`
    : ver;
}
$('#upd').onclick = e => {
  const el = e.target as HTMLElement;
  if (el.closest('#uc')) { manualCheck = true; upd = { state: 'checking' }; updUI(); void api.invoke('update:check'); }
  else if (el.closest('#ud')) void api.invoke('update:download');
  else if (el.closest('#ui')) void guard(() => api.invoke('update:install'))();
};
api.on('update', s => {
  if (s.state === 'none') { if (manualCheck) toast(t('update_uptodate')); upd = { state: 'idle' }; manualCheck = false; }
  else if (s.state === 'error') {
    if (manualCheck || s.verify) toast(t(s.verify ? 'update_verify_failed' : 'update_error', { msg: s.message }));
    upd = { state: 'idle' }; manualCheck = false;
  }
  else if (s.state === 'dev') { toast(t('update_dev')); upd = { state: 'idle' }; manualCheck = false; }
  else { upd = s; if (s.state !== 'checking') manualCheck = false; }
  updUI();
});
void api.invoke('app:version').then(v => { appVer = v.version; updUI(); });

/* -------------------------------------------------------- dropping files in */

let dragDepth = 0;
const hasFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes('Files');
const dropTarget = (): string => (view === 'instance' && tab === 'files' ? cwd : 'plugins');

addEventListener('dragenter', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  const i = cur(), o = $('#drop');
  o.innerHTML = ico('upload', 'xl') + `<div>${esc(i ? t('drop_to', { path: `${i.name}/${dropTarget()}` }) : t('drop_need_instance'))}</div>`;
  o.style.display = 'flex';
});
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
addEventListener('dragleave', e => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; $('#drop').style.display = 'none'; } });
addEventListener('drop', e => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#drop').style.display = 'none';
  void guard(async () => {
    const i = cur();
    if (!i || view !== 'instance') { toast(t('drop_need_instance')); return; }
    const paths = Array.from(e.dataTransfer?.files ?? []).map(f => api.pathFor(f)).filter(Boolean);
    if (!paths.length) { toast(t('drop_no_paths')); return; }
    if (tab !== 'files' && !paths.every(p => /\.jar$/i.test(p))) { toast(t('drop_jar_only')); return; }
    const target = dropTarget(), res = await api.invoke('import', i.id, target, paths);
    if (res.ok.length) toast(t('drop_copied', { dest: target || '/', names: res.ok.join(', ') }) + (run[i.id] && target === 'plugins' ? '\n' + t('drop_restart') : ''));
    if (res.bad.length) toast(t('drop_error', { list: res.bad.join(', ') }));
    if (tab === 'files') void tabFiles(i);
  })();
});

void Promise.all([loadLang(), api.invoke('settings:get').then(x => { logos = x.engineLogos; iconsOn = x.pluginIcons !== false; groups = x.groups ?? []; })]).then(refresh).then(() => whatsNew()).catch(() => undefined);
