export let strings: Record<string, string> = {};
export let lang = 'en';

export function setStrings(s: Record<string, string>, code: string): void {
  strings = s;
  lang = code;
}

/** Translates a key, substituting {name} variables. */
export const t = (k: string, v: Record<string, string | number> = {}): string =>
  String(strings[k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(v[n] ?? ''));
