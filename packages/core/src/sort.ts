/**
 * How a list of songs is shown (Songs, a playlist): the saved custom order, or by
 * name, artist or duration either way. A view setting synced to the account; it
 * never changes the custom order (round 2, #9).
 */
import type { Track } from './api/types';

export const LIST_SORTS = ['custom', 'name_asc', 'name_desc', 'artist_asc', 'artist_desc', 'duration_asc', 'duration_desc'] as const;
export type ListSort = (typeof LIST_SORTS)[number];

/** Unknown or missing (an older server) reads as the custom order. */
export function asListSort(v: string | undefined | null): ListSort {
  return (LIST_SORTS as readonly string[]).includes(v ?? '') ? (v as ListSort) : 'custom';
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * The tracks, given in custom order, in the chosen order. Case and accents don't
 * matter; songs without an artist go last whichever way artists are sorted; ties
 * keep the custom order.
 */
export function sortTracks(tracks: Track[], sort: ListSort, artistName: (t: Track) => string | undefined): Track[] {
  if (sort === 'custom') return tracks;
  const dir = sort.endsWith('_desc') ? -1 : 1;
  const rank = new Map(tracks.map((t, i) => [t.id, i]));
  const by = (a: Track, b: Track): number => {
    if (sort.startsWith('name')) return dir * collator.compare(a.name, b.name);
    if (sort.startsWith('duration')) return dir * (a.duration_ms - b.duration_ms);
    const x = artistName(a);
    const y = artistName(b);
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    return dir * collator.compare(x, y);
  };
  return [...tracks].sort((a, b) => by(a, b) || rank.get(a.id)! - rank.get(b.id)!);
}
