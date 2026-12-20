import { describe, expect, it } from 'vitest';
import { cleanGroups, dropUnknownGroups, moveInstance, startOrder, stopOrder } from '../src/main/groups';
import type { Instance } from '../src/shared/types';

const mk = (id: string, group?: string): Instance => ({ id, name: id, ...(group ? { group } : {}) } as Instance);
const ids = (l: Instance[]): string => l.map(i => i.id).join(',');

describe('moving instances', () => {
  it('moves before another instance', () => {
    expect(ids(moveInstance([mk('a'), mk('b'), mk('c')], 'c', null, 'a'))).toBe('c,a,b');
  });

  it('moves to the end when no target is given', () => {
    expect(ids(moveInstance([mk('a'), mk('b'), mk('c')], 'a', null, null))).toBe('b,c,a');
  });

  it('assigns and clears the group', () => {
    const list = [mk('a'), mk('b')];
    moveInstance(list, 'a', 'g1', null);
    expect(list[0]!.group).toBe('g1');
    moveInstance(list, 'a', null, null);
    expect(list[0]).not.toHaveProperty('group');
  });

  it('keeps the object identity and ignores a missing or self target', () => {
    const list = [mk('a'), mk('b')];
    const out = moveInstance(list, 'a', null, 'a');
    expect(out[1]).toBe(list[0]);
    expect(ids(out)).toBe('b,a');
    expect(() => moveInstance(list, 'zzz', null, null)).toThrow();
  });
});

describe('group validation', () => {
  it('drops duplicates and empty ids, trims and limits names', () => {
    const out = cleanGroups([
      { id: 'a', name: '  Survival  ' }, { id: 'a', name: 'dup' }, { id: '', name: 'x' },
      { id: 'b', name: 'x'.repeat(80), collapsed: true }, { id: 'c', name: '   ' },
    ]);
    expect(out.map(g => g.id)).toEqual(['a', 'b', 'c']);
    expect(out[0]!.name).toBe('Survival');
    expect(out[1]).toMatchObject({ collapsed: true });
    expect(out[1]!.name).toHaveLength(40);
    expect(out[2]!.name).toBe('Group');
  });

  it('removes the group from instances whose group was deleted', () => {
    const list = [mk('a', 'g1'), mk('b', 'gone'), mk('c')];
    expect(dropUnknownGroups(list, [{ id: 'g1', name: 'One' }])).toBe(true);
    expect(list.map(i => i.group)).toEqual(['g1', undefined, undefined]);
    expect(dropUnknownGroups(list, [{ id: 'g1', name: 'One' }])).toBe(false);
  });
});

describe('group start and stop order', () => {
  const list = [{ ...mk('proxy'), proxy: true }, mk('lobby'), mk('survival')] as Instance[];

  it('starts the servers before the proxy', () => {
    expect(ids(startOrder(list))).toBe('lobby,survival,proxy');
  });

  it('stops the proxy before the servers', () => {
    expect(ids(stopOrder(list))).toBe('proxy,lobby,survival');
  });
});
