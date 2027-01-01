import { t } from './i18n';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => document.querySelector(sel) as T;

const ENT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
/** Escapes text for safe use in HTML. */
export const esc = (s: unknown): string => String(s).replace(/[&<>"]/g, c => ENT[c] ?? c);

const ICONS = {
  play: '<polygon points="6 4 20 12 6 20"/>', stop: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  restart: '<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  terminal: '<path d="M4 17l6-6-6-6"/><path d="M12 19h8"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/>',
  ext: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12l5 5L20 7"/>', blank: '',
  chevd: '<path d="M6 9l6 6 6-6"/>', chev: '<path d="M9 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/>',
  puzzle: '<path d="M10 4a2 2 0 1 1 4 0v1h3a1 1 0 0 1 1 1v3h-1a2 2 0 1 0 0 4h1v3a1 1 0 0 1-1 1h-3v-1a2 2 0 1 0-4 0v1H7a1 1 0 0 1-1-1v-3h1a2 2 0 1 0 0-4H6V6a1 1 0 0 1 1-1h3z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>',
  up: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>', down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  top: '<path d="M5 4h14"/><path d="M12 20V9"/><path d="M6 14l6-6 6 6"/>', bottom: '<path d="M5 20h14"/><path d="M12 4v11"/><path d="M6 10l6 6 6-6"/>',
} as const;
export type IconName = keyof typeof ICONS;

/** Returns an icon as inline SVG. */
export const ico = (n: IconName, c = ''): string =>
  `<svg class="i ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Shows a short notification at the bottom of the window. */
export function toast(message: string): void {
  const e = $('#toast');
  e.textContent = message;
  e.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove('show'), 4800);
}

/** Wraps an async function so that errors are shown as a notification. */
export function guard<A extends unknown[], R>(f: (...a: A) => Promise<R>): (...a: A) => Promise<R | undefined> {
  return async (...a: A) => {
    try { return await f(...a); } catch (e) {
      toast((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '.*?': (Error: )?/, ''));
      return undefined;
    }
  };
}

/** Opens a dialog with the given HTML. */
export function modal(html: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.innerHTML = html;
  document.body.appendChild(d);
  d.showModal();
  d.addEventListener('close', () => d.remove());
  return d;
}

/** Dialog with a text field. Resolves to null when cancelled. */
export function ask(title: string, value = ''): Promise<string | null> {
  return new Promise(res => {
    const d = modal(`<form method="dialog"><h3>${esc(title)}</h3><input value="${esc(value)}" autofocus><div class="row"><button value="ok" class="pri">${t('ok')}</button><button value="no">${t('cancel')}</button></div></form>`);
    d.addEventListener('close', () => res(d.returnValue === 'ok' ? d.querySelector('input')!.value : null));
  });
}

export interface MenuItem {
  label: string;
  action: () => void;
  danger?: boolean;
  icon?: IconName;
  current?: boolean;
}
/** A menu entry: a normal item, a row of icon-only buttons, or a separator. */
export type MenuEntry = MenuItem | { row: MenuItem[] } | { sep: true };

/** Compact context menu at the given screen position (kept inside the window). */
export function menu(x: number, y: number, entries: MenuEntry[]): void {
  document.querySelector('.menu')?.remove();
  const m = document.createElement('div');
  m.className = 'menu';
  m.style.visibility = 'hidden';
  const button = (it: MenuItem, iconOnly: boolean): HTMLButtonElement => {
    const b = document.createElement('button');
    if (it.current) b.classList.add('cur');
    if (it.danger) b.classList.add('danger');
    b.innerHTML = ico(it.icon ?? 'file') + (iconOnly ? '' : `<span>${esc(it.label)}</span>`);
    if (iconOnly) { b.title = it.label; b.setAttribute('aria-label', it.label); }
    b.onclick = () => { m.remove(); it.action(); };
    return b;
  };
  for (const e of entries) {
    if ('sep' in e) m.appendChild(document.createElement('hr'));
    else if ('row' in e) {
      const r = document.createElement('div');
      r.className = 'mrow';
      e.row.forEach(it => r.appendChild(button(it, true)));
      m.appendChild(r);
    } else m.appendChild(button(e, false));
  }
  document.body.appendChild(m);
  const box = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - box.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - box.height - 8)) + 'px';
  m.style.visibility = '';
}
