(function (root) {
  'use strict';

  const Tiles = (typeof module !== 'undefined' && module.exports)
    ? require('./tiles.js')
    : root.Mojia.Tiles;

  // Standard 4-meld + 1-pair decomposition finder
  // counts: Int8Array(34), meldsNeeded: 4 - exposedMeldsCount
  function findMeldsRecursive(counts, startIdx, meldsNeeded, currentMelds, results) {
    if (meldsNeeded === 0) {
      results.push(currentMelds.slice());
      return;
    }
    let idx = startIdx;
    while (idx < 34 && counts[idx] === 0) idx++;
    if (idx >= 34) return;

    // Try triplet
    if (counts[idx] >= 3) {
      counts[idx] -= 3;
      currentMelds.push({ type: 'tri', tile: idx, concealed: true });
      findMeldsRecursive(counts, idx, meldsNeeded - 1, currentMelds, results);
      currentMelds.pop();
      counts[idx] += 3;
    }

    // Try sequence (only for suited tiles 0..26, rank 1..7)
    if (idx < 27 && (idx % 9) <= 6 && counts[idx + 1] > 0 && counts[idx + 2] > 0) {
      counts[idx]--;
      counts[idx + 1]--;
      counts[idx + 2]--;
      currentMelds.push({ type: 'seq', tile: idx, concealed: true });
      findMeldsRecursive(counts, idx, meldsNeeded - 1, currentMelds, results);
      currentMelds.pop();
      counts[idx]++;
      counts[idx + 1]++;
      counts[idx + 2]++;
    }
  }

  function getDecompositions(countsInput, exposedMeldsCount) {
    const counts = new Int8Array(countsInput);
    const meldsNeeded = 4 - exposedMeldsCount;
    const decomps = [];

    for (let i = 0; i < 34; i++) {
      if (counts[i] >= 2) {
        counts[i] -= 2;
        const meldLists = [];
        findMeldsRecursive(counts, 0, meldsNeeded, [], meldLists);
        for (let k = 0; k < meldLists.length; k++) {
          decomps.push({ pair: i, melds: meldLists[k] });
        }
        counts[i] += 2;
      }
    }
    return decomps;
  }

  function isSevenPairs(counts, exposedMeldsCount) {
    if (exposedMeldsCount > 0) return false;
    let pairs = 0;
    let total = 0;
    for (let i = 0; i < 34; i++) {
      const c = counts[i];
      total += c;
      if (c === 2) pairs += 1;
      else if (c === 4) pairs += 2; // 龙七对允许四张作两对
      else if (c !== 0) return false;
    }
    return total === 14 && pairs === 7;
  }

  function isStandardWin(counts, exposedMeldsCount) {
    const c = new Int8Array(counts);
    const meldsNeeded = 4 - exposedMeldsCount;
    for (let i = 0; i < 34; i++) {
      if (c[i] >= 2) {
        c[i] -= 2;
        if (canFormMelds(c, 0, meldsNeeded)) {
          c[i] += 2;
          return true;
        }
        c[i] += 2;
      }
    }
    return false;
  }

  function canFormMelds(c, startIdx, meldsNeeded) {
    if (meldsNeeded === 0) return true;
    let idx = startIdx;
    while (idx < 34 && c[idx] === 0) idx++;
    if (idx >= 34) return false;

    if (c[idx] >= 3) {
      c[idx] -= 3;
      if (canFormMelds(c, idx, meldsNeeded - 1)) {
        c[idx] += 3;
        return true;
      }
      c[idx] += 3;
    }
    if (idx < 27 && (idx % 9) <= 6 && c[idx + 1] > 0 && c[idx + 2] > 0) {
      c[idx]--;
      c[idx + 1]--;
      c[idx + 2]--;
      if (canFormMelds(c, idx, meldsNeeded - 1)) {
        c[idx]++;
        c[idx + 1]++;
        c[idx + 2]++;
        return true;
      }
      c[idx]++;
      c[idx + 1]++;
      c[idx + 2]++;
    }
    return false;
  }

  const ORPHAN_TILES = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

  function isThirteenOrphans(counts, exposedMeldsCount) {
    if (exposedMeldsCount > 0) return false;
    let hasPair = false;
    let total = 0;
    for (let i = 0; i < 34; i++) total += counts[i];
    if (total !== 14) return false;
    for (let k = 0; k < ORPHAN_TILES.length; k++) {
      const c = counts[ORPHAN_TILES[k]];
      if (c === 0) return false;
      if (c === 2) hasPair = true;
      else if (c > 2) return false;
    }
    return hasPair;
  }

  function calcThirteenOrphansShanten(counts, exposedMeldsCount) {
    if (exposedMeldsCount > 0) return 99;
    let unique = 0;
    let hasPair = false;
    for (let k = 0; k < ORPHAN_TILES.length; k++) {
      const c = counts[ORPHAN_TILES[k]];
      if (c >= 1) unique++;
      if (c >= 2) hasPair = true;
    }
    return 13 - unique - (hasPair ? 1 : 0);
  }

  function isWinningHand(counts, exposedMeldsCount) {
    return isStandardWin(counts, exposedMeldsCount)
      || isSevenPairs(counts, exposedMeldsCount)
      || isThirteenOrphans(counts, exposedMeldsCount);
  }

  // Exact Shanten calculation (Standard + Seven Pairs)
  // Standard formula: shanten = 8 - 2*melds - tatsu - hasPair (bounded so melds + tatsu <= 4)
  function calcStandardShanten(countsInput, exposedMeldsCount) {
    const c = new Int8Array(countsInput);
    let best = 8 - exposedMeldsCount * 2;

    function searchTaatsu(idx, melds, taatsu, hasPair) {
      // Prune
      const maxTaatsu = 4 - melds;
      const effectiveTaatsu = taatsu > maxTaatsu ? maxTaatsu : taatsu;
      const current = 8 - melds * 2 - effectiveTaatsu - (hasPair ? 1 : 0);
      if (current < best) best = current;
      if (melds + taatsu >= 4) return;

      while (idx < 34 && c[idx] === 0) idx++;
      if (idx >= 34) return;

      // Upper bound remaining possible taatsu
      if (8 - melds * 2 - maxTaatsu - (hasPair ? 1 : 0) >= best) return;

      // Pair as taatsu
      if (c[idx] >= 2) {
        c[idx] -= 2;
        searchTaatsu(idx, melds, taatsu + 1, hasPair);
        c[idx] += 2;
      }
      // Adjacent (ryamen/penchan)
      if (idx < 27 && (idx % 9) <= 7 && c[idx + 1] > 0) {
        c[idx]--;
        c[idx + 1]--;
        searchTaatsu(idx, melds, taatsu + 1, hasPair);
        c[idx]++;
        c[idx + 1]++;
      }
      // Kanchan (gap 1)
      if (idx < 27 && (idx % 9) <= 6 && c[idx + 2] > 0) {
        c[idx]--;
        c[idx + 2]--;
        searchTaatsu(idx, melds, taatsu + 1, hasPair);
        c[idx]++;
        c[idx + 2]++;
      }
      // Skip this tile
      searchTaatsu(idx + 1, melds, taatsu, hasPair);
    }

    function searchMelds(idx, melds, hasPair) {
      while (idx < 34 && c[idx] === 0) idx++;
      if (idx >= 34) {
        searchTaatsu(0, melds, 0, hasPair);
        return;
      }
      if (melds < 4) {
        // Triplet
        if (c[idx] >= 3) {
          c[idx] -= 3;
          searchMelds(idx, melds + 1, hasPair);
          c[idx] += 3;
        }
        // Sequence
        if (idx < 27 && (idx % 9) <= 6 && c[idx + 1] > 0 && c[idx + 2] > 0) {
          c[idx]--;
          c[idx + 1]--;
          c[idx + 2]--;
          searchMelds(idx, melds + 1, hasPair);
          c[idx]++;
          c[idx + 1]++;
          c[idx + 2]++;
        }
      }
      // Skip extracting meld at idx
      searchMelds(idx + 1, melds, hasPair);
    }

    // Try without dedicated pair
    searchMelds(0, exposedMeldsCount, false);

    // Try with each possible pair
    for (let i = 0; i < 34; i++) {
      if (c[i] >= 2) {
        c[i] -= 2;
        searchMelds(0, exposedMeldsCount, true);
        c[i] += 2;
      }
    }

    return best;
  }

  function calcSevenPairsShanten(counts, exposedMeldsCount) {
    if (exposedMeldsCount > 0) return 99;
    let pairs = 0;
    for (let i = 0; i < 34; i++) {
      pairs += Math.floor(counts[i] / 2);
    }
    return 6 - pairs;
  }

  function calcShanten(counts, exposedMeldsCount) {
    const std = calcStandardShanten(counts, exposedMeldsCount);
    const sp = calcSevenPairsShanten(counts, exposedMeldsCount);
    const ko = calcThirteenOrphansShanten(counts, exposedMeldsCount);
    return Math.min(std, sp, ko);
  }

  // Get all tiles (0..33) that win a 13-3*m hand
  function getWaitingTiles(countsInput, exposedMeldsCount) {
    const c = new Int8Array(countsInput);
    const waits = [];
    for (let t = 0; t < 34; t++) {
      if (c[t] >= 4) continue;
      c[t]++;
      if (isWinningHand(c, exposedMeldsCount)) {
        waits.push(t);
      }
      c[t]--;
    }
    return waits;
  }

  // Compute ukeire (effective tiles that strictly decrease shanten) for a 13-3*m hand
  function calcUkeire(countsInput, exposedMeldsCount, visibleCounts) {
    const c = new Int8Array(countsInput);
    const baseShanten = calcShanten(c, exposedMeldsCount);
    const waits = [];
    let totalRemaining = 0;

    for (let t = 0; t < 34; t++) {
      if (c[t] >= 4) continue;
      const used = visibleCounts ? visibleCounts[t] : c[t];
      const rem = Math.max(0, 4 - used);
      if (!rem) continue;
      c[t]++;
      const nextShanten = (baseShanten === 0)
        ? (isWinningHand(c, exposedMeldsCount) ? -1 : 0)
        : calcShanten(c, exposedMeldsCount);
      c[t]--;

      if (nextShanten < baseShanten) {
        waits.push({ tile: t, remaining: rem });
        totalRemaining += rem;
      }
    }
    return {
      shanten: baseShanten,
      waits,
      totalRemaining
    };
  }

  // Evaluate every unique discard from a 14-3*m hand
  function evaluateDiscards(handTiles, exposedMeldsCount, visibleCounts) {
    const counts = Tiles.toCounts(handTiles);
    const results = [];
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 0) continue;
      counts[t]--;
      const info = calcUkeire(counts, exposedMeldsCount, visibleCounts);
      counts[t]++;
      results.push({
        tile: t,
        shanten: info.shanten,
        ukeireCount: info.totalRemaining,
        waits: info.waits,
        isTenpai: info.shanten === 0
      });
    }
    results.sort((a, b) => {
      // Avoid dead waits when a live route exists.
      if (!!a.ukeireCount !== !!b.ukeireCount) return a.ukeireCount ? -1 : 1;
      if (a.shanten !== b.shanten) return a.shanten - b.shanten;
      if (b.ukeireCount !== a.ukeireCount) return b.ukeireCount - a.ukeireCount;
      // Tie-breaker: prefer discarding isolated honors/terminals over middle tiles
      const scoreA = discardKeepValue(a.tile);
      const scoreB = discardKeepValue(b.tile);
      return scoreA - scoreB;
    });
    return results;
  }

  // Lower value = better to discard when tied
  function discardKeepValue(tile) {
    if (Tiles.isWind(tile)) return 1;
    if (Tiles.isDragon(tile)) return 2;
    const r = Tiles.getRank(tile);
    if (r === 1 || r === 9) return 3;
    if (r === 2 || r === 8) return 4;
    return 5;
  }

  const Evaluator = {
    getDecompositions,
    isSevenPairs,
    isThirteenOrphans,
    isStandardWin,
    isWinningHand,
    calcStandardShanten,
    calcSevenPairsShanten,
    calcThirteenOrphansShanten,
    calcShanten,
    getWaitingTiles,
    calcUkeire,
    evaluateDiscards
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Evaluator;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.Evaluator = Evaluator;
  }
})(typeof window !== 'undefined' ? window : globalThis);
