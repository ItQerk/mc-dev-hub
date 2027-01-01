import type { Engine } from '../shared/types';

/** Modrinth loader names a plugin may declare for each server software. */
export function loadersFor(engine: Engine): string[] {
  const map: Record<Engine, string[]> = {
    paper: ['paper', 'spigot', 'bukkit'],
    purpur: ['purpur', 'paper', 'spigot', 'bukkit'],
    folia: ['folia'],
    velocity: ['velocity'],
    bungeecord: ['bungeecord', 'waterfall'],
  };
  return map[engine];
}

export interface MrFile { url: string; filename: string; primary: boolean; size: number; hashes: { sha1?: string; sha512?: string } }
export interface MrDependency { version_id: string | null; project_id: string | null; dependency_type: string }
export interface MrVersion {
  id: string; project_id: string; name: string; version_number: string; version_type: string; date_published: string;
  files: MrFile[]; dependencies: MrDependency[];
}
export interface MrHit {
  project_id: string; slug: string; title: string; description: string; author: string; downloads: number; license?: string;
  icon_url?: string | null; display_categories?: string[]; follows?: number; date_modified?: string;
}
export interface MrSearch { hits: MrHit[]; total_hits: number }
export interface MrProject { id: string; slug: string; title: string; icon_url?: string | null }
export interface PlanItem { version: MrVersion; required: boolean }

export type ModrinthErrorCode = 'no-version' | 'no-dependency';

export class ModrinthError extends Error {
  constructor(readonly code: ModrinthErrorCode, readonly project: string) {
    super(`${code}: ${project}`);
  }
}

/** Sends one request to the Modrinth API (GET without a body, POST with one) and returns the parsed JSON. */
export type Requester = <T>(path: string, body?: unknown) => Promise<T>;

const enc = encodeURIComponent;

/** Only icons served by Modrinth's own CDN are passed on to the interface. */
export function safeIconUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try { const u = new URL(url); return u.protocol === 'https:' && u.hostname === 'cdn.modrinth.com' ? u.toString() : null; } catch { return null; }
}

/** Search filter: inner lists are OR, outer lists are AND. Proxies have no Minecraft version. */
export function searchFacets(engine: Engine, mc: string | null): string {
  const facets: string[][] = [loadersFor(engine).map(l => `categories:${l}`)];
  if (mc) facets.push([`versions:${mc}`]);
  return JSON.stringify(facets);
}

export const primaryFile = (v: MrVersion): MrFile | null => v.files.find(f => f.primary) ?? v.files[0] ?? null;

/** From a list sorted newest first: the newest release, or the newest version of any kind. */
export const pickVersion = (list: MrVersion[]): MrVersion | null => list.find(v => v.version_type === 'release') ?? list[0] ?? null;

export class Modrinth {
  constructor(private readonly req: Requester) {}

  search(query: string, engine: Engine, mc: string | null, offset = 0, limit = 20): Promise<MrSearch> {
    const index = query ? 'relevance' : 'downloads';
    return this.req<MrSearch>(`/search?query=${enc(query)}&facets=${enc(searchFacets(engine, mc))}&limit=${limit}&offset=${offset}&index=${index}`);
  }

  async latest(projectId: string, engine: Engine, mc: string | null): Promise<MrVersion | null> {
    const q = `loaders=${enc(JSON.stringify(loadersFor(engine)))}` + (mc ? `&game_versions=${enc(JSON.stringify([mc]))}` : '');
    return pickVersion(await this.req<MrVersion[]>(`/project/${enc(projectId)}/version?${q}`));
  }

  version(id: string): Promise<MrVersion> {
    return this.req<MrVersion>(`/version/${enc(id)}`);
  }

  /** Versions that match the SHA-512 of files you already have, keyed by hash. */
  async versionsByHash(hashes: string[]): Promise<Record<string, MrVersion>> {
    return hashes.length ? this.req<Record<string, MrVersion>>('/version_files', { hashes, algorithm: 'sha512' }) : {};
  }

  /** The newest compatible version for each hash (hashes without a compatible version are left out). */
  async updatesByHash(hashes: string[], engine: Engine, mc: string | null): Promise<Record<string, MrVersion>> {
    if (!hashes.length) return {};
    return this.req<Record<string, MrVersion>>('/version_files/update', {
      hashes, algorithm: 'sha512', loaders: loadersFor(engine), ...(mc ? { game_versions: [mc] } : {}),
    });
  }

  async projects(ids: string[]): Promise<MrProject[]> {
    return ids.length ? this.req<MrProject[]>(`/projects?ids=${enc(JSON.stringify(ids))}`) : [];
  }

  /**
   * What to install for a project: its newest compatible version first, then every required dependency
   * that is not installed yet (followed through a few levels, at most 12 files).
   */
  async plan(projectId: string, engine: Engine, mc: string | null, installed: ReadonlySet<string>): Promise<PlanItem[]> {
    const root = await this.latest(projectId, engine, mc);
    if (!root) throw new ModrinthError('no-version', projectId);
    const items: PlanItem[] = [{ version: root, required: false }];
    const seen = new Set([root.project_id]);
    for (let k = 0; k < items.length && items.length < 12; k++) {
      for (const dep of items[k]!.version.dependencies) {
        if (dep.dependency_type !== 'required' || !dep.project_id || seen.has(dep.project_id) || installed.has(dep.project_id)) continue;
        seen.add(dep.project_id);
        const v = dep.version_id ? await this.version(dep.version_id) : await this.latest(dep.project_id, engine, mc);
        if (!v) throw new ModrinthError('no-dependency', dep.project_id);
        items.push({ version: v, required: true });
      }
    }
    return items;
  }
}
