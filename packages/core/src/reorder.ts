/**
 * Reordering as a draft (Reorder → Save): the moves that turn the saved order into
 * the draft, applied one by one through the normal move endpoint. Items already in
 * the right relative order (the longest increasing run) stay put, so the fewest
 * items move. Each move names its neighbours in the order as it will be by then.
 */
export interface PlannedMove {
  id: string;
  after: string | null;
  before: string | null;
}

export function planMoves(saved: readonly string[], draft: readonly string[]): PlannedMove[] {
  const known = new Set(saved);
  // Items added or removed meanwhile are left as they are.
  const target = draft.filter((id) => known.has(id));
  const pos = new Map(saved.map((id, i) => [id, i]));
  const keep = longestIncreasing(target.map((id) => pos.get(id)!));
  const stay = new Set(keep.map((i) => target[i]!));

  const order = [...saved];
  const moves: PlannedMove[] = [];
  target.forEach((id, i) => {
    if (stay.has(id)) return;
    order.splice(order.indexOf(id), 1);
    // Right after the item that precedes it in the draft (already in place).
    const prev = i > 0 ? target[i - 1]! : null;
    const at = prev ? order.indexOf(prev) + 1 : 0;
    order.splice(at, 0, id);
    moves.push({ id, after: order[at - 1] ?? null, before: order[at + 1] ?? null });
  });
  return moves;
}

/** Indexes (into xs) of one longest strictly increasing subsequence. */
function longestIncreasing(xs: number[]): number[] {
  const tails: number[] = [];
  const prev = new Array<number>(xs.length).fill(-1);
  xs.forEach((x, i) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[tails[mid]!]! < x) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) prev[i] = tails[lo - 1]!;
    tails[lo] = i;
  });
  const out: number[] = [];
  for (let i = tails.length ? tails[tails.length - 1]! : -1; i >= 0; i = prev[i]!) out.push(i);
  return out.reverse();
}
