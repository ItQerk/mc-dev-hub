import { describe, expect, it } from 'vitest';
import { Modrinth, ModrinthError, loadersFor, pickVersion, primaryFile, searchFacets, type MrVersion, type Requester } from '../src/main/modrinth';

const ver = (id: string, project: string, extra: Partial<MrVersion> = {}): MrVersion => ({
  id, project_id: project, name: id, version_number: '1.0', version_type: 'release', date_published: '2026-01-01T00:00:00Z',
  files: [{ url: `https://cdn.modrinth.com/data/${project}/${id}.jar`, filename: `${id}.jar`, primary: true, size: 10, hashes: { sha512: id.repeat(8) } }],
  dependencies: [], ...extra,
});

/** A fake API: routes by path prefix and records every request. */
function fake(routes: Record<string, unknown>): { req: Requester; calls: { path: string; body?: unknown }[] } {
  const calls: { path: string; body?: unknown }[] = [];
  const req: Requester = async <T,>(path: string, body?: unknown): Promise<T> => {
    calls.push({ path, body });
    const key = Object.keys(routes).find(k => path.startsWith(k));
    if (!key) throw new Error(`unexpected request ${path}`);
    return routes[key] as T;
  };
  return { req, calls };
}

describe('Modrinth helpers', () => {
  it('maps each engine to loaders (Purpur also runs Paper plugins; proxies have their own)', () => {
    expect(loadersFor('paper')).toEqual(['paper', 'spigot', 'bukkit']);
    expect(loadersFor('purpur')).toContain('paper');
    expect(loadersFor('folia')).toEqual(['folia']);
    expect(loadersFor('velocity')).toEqual(['velocity']);
  });

  it('builds search facets: loaders OR-ed, Minecraft version AND-ed, no version for proxies', () => {
    expect(JSON.parse(searchFacets('paper', '1.21.4'))).toEqual([['categories:paper', 'categories:spigot', 'categories:bukkit'], ['versions:1.21.4']]);
    expect(JSON.parse(searchFacets('velocity', null))).toEqual([['categories:velocity']]);
  });

  it('prefers a release over newer betas and uses the primary file', () => {
    const list = [ver('beta', 'p', { version_type: 'beta' }), ver('rel', 'p')];
    expect(pickVersion(list)?.id).toBe('rel');
    expect(pickVersion([ver('beta', 'p', { version_type: 'beta' })])?.id).toBe('beta');
    expect(pickVersion([])).toBeNull();
    const v = ver('x', 'p'); v.files.unshift({ ...v.files[0]!, filename: 'sources.jar', primary: false });
    expect(primaryFile(v)?.filename).toBe('x.jar');
  });
});

describe('Modrinth client', () => {
  it('searches with the facets and paging', async () => {
    const { req, calls } = fake({ '/search': { hits: [], total_hits: 0 } });
    await new Modrinth(req).search('vault', 'paper', '1.21.4', 40);
    const url = new URL('https://x' + calls[0]!.path);
    expect(url.searchParams.get('query')).toBe('vault');
    expect(url.searchParams.get('offset')).toBe('40');
    expect(JSON.parse(url.searchParams.get('facets')!)[1]).toEqual(['versions:1.21.4']);
  });

  it('asks for updates by SHA-512 with loaders and the Minecraft version', async () => {
    const { req, calls } = fake({ '/version_files/update': {} });
    await new Modrinth(req).updatesByHash(['aa', 'bb'], 'purpur', '1.21.4');
    expect(calls[0]!.body).toEqual({ hashes: ['aa', 'bb'], algorithm: 'sha512', loaders: loadersFor('purpur'), game_versions: ['1.21.4'] });
    expect(await new Modrinth(req).updatesByHash([], 'paper', null)).toEqual({});
    expect(calls).toHaveLength(1);
  });

  it('plans the plugin plus the required dependencies that are not installed yet', async () => {
    const root = ver('root', 'P', { dependencies: [
      { project_id: 'LIB', version_id: null, dependency_type: 'required' },
      { project_id: 'HAVE', version_id: null, dependency_type: 'required' },
      { project_id: 'OPT', version_id: null, dependency_type: 'optional' },
      { project_id: 'PINNED', version_id: 'pinned1', dependency_type: 'required' },
    ] });
    const { req, calls } = fake({
      '/project/P/version': [root],
      '/project/LIB/version': [ver('lib1', 'LIB', { dependencies: [{ project_id: 'P', version_id: null, dependency_type: 'required' }] })],
      '/version/pinned1': ver('pinned1', 'PINNED'),
    });
    const plan = await new Modrinth(req).plan('P', 'paper', '1.21.4', new Set(['HAVE']));
    expect(plan.map(i => [i.version.id, i.required])).toEqual([['root', false], ['lib1', true], ['pinned1', true]]);
    expect(calls.some(c => c.path.startsWith('/project/HAVE') || c.path.startsWith('/project/OPT'))).toBe(false);
  });

  it('fails clearly when nothing is compatible', async () => {
    const none = fake({ '/project/P/version': [] });
    await expect(new Modrinth(none.req).plan('P', 'paper', '1.21.4', new Set())).rejects.toMatchObject({ code: 'no-version' });
    const dep = fake({ '/project/P/version': [ver('r', 'P', { dependencies: [{ project_id: 'L', version_id: null, dependency_type: 'required' }] })], '/project/L/version': [] });
    const err = await new Modrinth(dep.req).plan('P', 'paper', null, new Set()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ModrinthError);
    expect(err).toMatchObject({ code: 'no-dependency', project: 'L' });
  });
});
