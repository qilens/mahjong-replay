(function (root) {
  'use strict';

  const Tiles = (typeof module !== 'undefined' && module.exports)
    ? require('./tiles.js')
    : root.Mojia.Tiles;
  const Evaluator = (typeof module !== 'undefined' && module.exports)
    ? require('./evaluator.js')
    : root.Mojia.Evaluator;

  function removeOne(arr, val) {
    const out = arr.slice();
    const idx = out.indexOf(val);
    if (idx !== -1) out.splice(idx, 1);
    return out;
  }

  function removeN(arr, val, n) {
    let out = arr.slice();
    for (let i = 0; i < n; i++) out = removeOne(out, val);
    return out;
  }

  // Relative danger from public information only. A discard is never guaranteed safe.
  function risk(tile, visible, state, seat) {
    if (!state) return 0;
    const late = (state.wallRemaining ?? state.wall?.length ?? 80) < 26;
    let danger = 0;
    state.players.forEach((other, i) => {
      if (i === seat) return;
      const pressure = (late ? 1 : 0) + Math.max(0, other.melds.length - 1);
      if (!pressure) return;
      const recent = other.discards.slice(-5).includes(tile);
      const middle = tile < 27 && tile % 9 >= 2 && tile % 9 <= 6;
      const shape = Tiles.isHonor(tile) ? Math.max(0, 4 - visible[tile]) / 3 : middle ? 1.25 : .8;
      danger += pressure * shape * (recent ? .4 : 1);
    });
    return danger;
  }

  // One step deeper for close one-away decisions: average live waits after improving.
  function futureWaits(hand, melds, visible, candidate) {
    const rest = removeOne(hand, candidate.tile);
    const seen = new Int8Array(visible);
    let sum = 0;
    for (const w of candidate.waits) {
      seen[w.tile]++;
      const next = Evaluator.evaluateDiscards(rest.concat(w.tile), melds, seen)[0];
      if (next?.shanten === 0) sum += next.ukeireCount * w.remaining;
      seen[w.tile]--;
    }
    return sum / Math.max(1, candidate.ukeireCount);
  }

  function chooseDiscard(hand, melds, visible, state, seat) {
    const list = Evaluator.evaluateDiscards(hand, melds.length, visible);
    if (!list.length) return hand.at(-1);
    const best = list[0];
    const peers = list.filter(c => c.shanten === best.shanten && !!c.ukeireCount === !!best.ukeireCount);
    const level = state?.difficulty || 'normal';
    if (level === 'easy') {
      const pool = peers.filter(c => c.ukeireCount >= .6 * best.ukeireCount).slice(0,4);
      return pool[Math.floor(Math.random() * pool.length)].tile;
    }
    if (level !== 'hard') return best.tile;
    const shortlist = peers.filter(c => c.ukeireCount >= best.ukeireCount - 6);
    let high = -Infinity, pick = best.tile;
    for (const c of shortlist) {
      const future = c.shanten === 1 && shortlist.length > 1 && shortlist.indexOf(c) < 4
        ? futureWaits(hand, melds.length, visible, c) : 0;
      const penalty = risk(c.tile, visible, state, seat) * (c.shanten === 0 ? .35 : 1.25);
      const score = c.ukeireCount + .55 * future - penalty;
      if (score > high) { high = score; pick = c.tile; }
    }
    return pick;
  }

  function assessMeld(action, tile, hand, melds, visible, option) {
    const self = action === 'ankong' || action === 'bukong';
    const before = self ? Evaluator.evaluateDiscards(hand, melds.length, visible)[0]
      : Evaluator.calcUkeire(Tiles.toCounts(hand), melds.length, visible);
    const n = {pon:2, kong:3, ankong:4, bukong:1}[action];
    const rest = action === 'chi' ? option.consume.reduce(removeOne, hand) : removeN(hand, tile, n);
    const count = melds.length + (action === 'bukong' ? 0 : 1);
    const after = action === 'chi' || action === 'pon'
      ? Evaluator.evaluateDiscards(rest, count, visible)[0]
      : Evaluator.calcUkeire(Tiles.toCounts(rest), count, visible);
    const live = x => x.ukeireCount ?? x.totalRemaining;
    const delta = live(after) - live(before);
    const worse = after.shanten > before.shanten || (live(before) > 0 && !live(after));
    return {before, after, delta, worse, improved: !worse && after.shanten < before.shanten};
  }

  function decideMeld(action, tile, options, hand, melds, visible, state, seat) {
    const assess = opt => assessMeld(action, tile, hand, melds, visible, opt);
    if (action === 'chi') {
      let best = null, high = -Infinity;
      for (const opt of options) {
        const m = assess(opt);
        if (m.improved && m.delta > high) { high = m.delta; best = opt; }
      }
      return best;
    }
    const m = assess();
    if (m.worse) return false;
    if (m.improved) return true;
    if (action !== 'pon') return m.delta >= (state.difficulty === 'hard' ? -2 : -5);
    const bonus = Tiles.isDragon(tile) || tile === 27 + state.roundWind || tile === 27 + state.players[seat].seatWind;
    return (bonus && m.delta >= -1) || (state.difficulty === 'hard' && m.delta >= 5);
  }

  const AI = {
    assessMeld, risk,
    chooseDiscard,
    decideMeld
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AI;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.AI = AI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
