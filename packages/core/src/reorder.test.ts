import { describe, expect, it } from 'vitest';
import { planMoves } from './reorder';

/** Applies the moves the way the server does: each item goes between its neighbours. */
function apply(saved: string[], moves: ReturnType<typeof planMoves>): string[] {
  const order = [...saved];
  for (const m of moves) {
    order.splice(order.indexOf(m.id), 1);
    const at = m.after ? order.indexOf(m.after) + 1 : m.before ? order.indexOf(m.before) : 0;
    if (m.before && m.after) expect(order.indexOf(m.before), `${m.id} between ${m.after} and ${m.before}`).toBe(at);
    order.splice(at, 0, m.id);
  }
  return order;
}

describe('planMoves', () => {
  it('does nothing when the order is unchanged', () => {
    expect(planMoves(['a', 'b', 'c'], ['a', 'b', 'c'])).toEqual([]);
  });

  it('moves one item with its new neighbours', () => {
    expect(planMoves(['a', 'b', 'c', 'd'], ['a', 'c', 'b', 'd'])).toHaveLength(1);
    expect(planMoves(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual([{ id: 'c', after: null, before: 'a' }]);
    expect(planMoves(['a', 'b', 'c'], ['b', 'c', 'a'])).toEqual([{ id: 'a', after: 'c', before: null }]);
  });

  it('reaches any draft with the fewest moves', () => {
    const saved = 'abcdefghij'.split('');
    for (let run = 0; run < 200; run++) {
      const draft = [...saved].sort(() => Math.random() - 0.5);
      const moves = planMoves(saved, draft);
      expect(apply(saved, moves)).toEqual(draft);
      expect(moves.length).toBeLessThan(saved.length);
    }
    // Reversed: everything but one item moves.
    expect(planMoves(saved, [...saved].reverse())).toHaveLength(saved.length - 1);
  });

  it('ignores items added or removed while the draft was open', () => {
    const moves = planMoves(['a', 'b', 'c', 'n'], ['c', 'x', 'a', 'b']);
    expect(apply(['a', 'b', 'c', 'n'], moves)).toEqual(['c', 'a', 'b', 'n']);
  });
});
