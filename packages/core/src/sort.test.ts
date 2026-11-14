import { describe, expect, it } from 'vitest';
import type { Track } from './api/types';
import { asListSort, sortTracks } from './sort';

const tr = (id: string, name: string, artist: string | null, sec: number) => ({ id, name, artist_id: artist, duration_ms: sec * 1000 }) as unknown as Track;
// Custom order: a, b, c, d, e.
const list = [tr('a', 'bravo', 'Zeta', 200), tr('b', 'Álpha', null, 90), tr('c', 'charlie', 'alpha', 300), tr('d', 'alpha', 'Zeta', 90), tr('e', 'track 10', 'Beta', 120)];
const artist = (t: Track) => t.artist_id ?? undefined;
const ids = (s: Parameters<typeof sortTracks>[1]) => sortTracks(list, s, artist).map((t) => t.id);

describe('sortTracks', () => {
  it('keeps the custom order', () => expect(ids('custom')).toEqual(['a', 'b', 'c', 'd', 'e']));
  it('sorts by name without case or accents, ties in custom order', () => {
    expect(ids('name_asc')).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(ids('name_desc')).toEqual(['e', 'c', 'a', 'b', 'd']);
  });
  it('sorts by artist, songs without one last both ways', () => {
    expect(ids('artist_asc')).toEqual(['c', 'e', 'a', 'd', 'b']);
    expect(ids('artist_desc')).toEqual(['a', 'd', 'e', 'c', 'b']);
  });
  it('sorts by duration, ties in custom order', () => {
    expect(ids('duration_asc')).toEqual(['b', 'd', 'e', 'a', 'c']);
    expect(ids('duration_desc')).toEqual(['c', 'a', 'e', 'b', 'd']);
  });
  it('reads unknown values as custom', () => {
    expect(asListSort('loudest')).toBe('custom');
    expect(asListSort(undefined)).toBe('custom');
    expect(asListSort('artist_desc')).toBe('artist_desc');
  });
});
