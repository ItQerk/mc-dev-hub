import type { Instance, InstanceGroup } from '../shared/types';

/**
 * Moves an instance into `group` (null = no group) and in front of `beforeId` (null = to the end).
 * Returns the new order; the instance object itself is updated in place.
 */
export function moveInstance(list: Instance[], id: string, group: string | null, beforeId: string | null): Instance[] {
  const inst = list.find(i => i.id === id);
  if (!inst) throw new Error('Unknown instance');
  if (group === null) delete inst.group; else inst.group = group;
  const rest = list.filter(i => i !== inst);
  const at = beforeId && beforeId !== id ? rest.findIndex(i => i.id === beforeId) : -1;
  if (at < 0) rest.push(inst); else rest.splice(at, 0, inst);
  return rest;
}

/** Validates groups coming from the UI: unique non-empty ids, trimmed names of at most 40 characters. */
export function cleanGroups(input: InstanceGroup[]): InstanceGroup[] {
  const seen = new Set<string>();
  const out: InstanceGroup[] = [];
  for (const g of input) {
    const id = typeof g.id === 'string' ? g.id.trim() : '';
    if (!id || id.length > 64 || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: String(g.name ?? '').trim().slice(0, 40) || 'Group', collapsed: g.collapsed === true });
  }
  return out;
}

/** Clears the group of instances whose group no longer exists. Returns true when something changed. */
export function dropUnknownGroups(list: Instance[], groups: InstanceGroup[]): boolean {
  const ids = new Set(groups.map(g => g.id));
  let changed = false;
  for (const i of list) if (i.group !== undefined && !ids.has(i.group)) { delete i.group; changed = true; }
  return changed;
}

/** Servers first, proxies last: the order in which a group is started. */
export function startOrder(list: Instance[]): Instance[] {
  return [...list.filter(i => !i.proxy), ...list.filter(i => i.proxy)];
}

/** Proxies first, servers last: the order in which a group is stopped. */
export function stopOrder(list: Instance[]): Instance[] {
  return [...list.filter(i => i.proxy), ...list.filter(i => !i.proxy)];
}
