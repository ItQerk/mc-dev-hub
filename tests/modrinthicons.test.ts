import { describe, expect, it } from 'vitest';
import { safeIconUrl } from '../src/main/modrinth';

describe('plugin icon URLs', () => {
  it('accepts only https icons from Modrinth\'s CDN', () => {
    expect(safeIconUrl('https://cdn.modrinth.com/data/AABBCCDD/icon.png')).toBe('https://cdn.modrinth.com/data/AABBCCDD/icon.png');
    expect(safeIconUrl('http://cdn.modrinth.com/data/x/icon.png')).toBeNull();
    expect(safeIconUrl('https://evil.example.com/icon.png')).toBeNull();
    expect(safeIconUrl('https://cdn.modrinth.com.evil.example.com/icon.png')).toBeNull();
    expect(safeIconUrl('javascript:alert(1)')).toBeNull();
    expect(safeIconUrl('')).toBeNull();
    expect(safeIconUrl(null)).toBeNull();
    expect(safeIconUrl(undefined)).toBeNull();
  });
});
