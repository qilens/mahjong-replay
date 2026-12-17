(function (root) {
  'use strict';

  const Tiles = (typeof module !== 'undefined' && module.exports)
    ? require('./tiles.js')
    : root.Mojia.Tiles;
  const Evaluator = (typeof module !== 'undefined' && module.exports)
    ? require('./evaluator.js')
    : root.Mojia.Evaluator;

  function getAllTilesFromHandAndMelds(handTiles, exposedMelds) {
    const all = handTiles.slice();
    for (const m of exposedMelds) {
      if (m.type === 'chi') {
        all.push(m.tile, m.tile + 1, m.tile + 2);
      } else if (m.type === 'pon') {
        all.push(m.tile, m.tile, m.tile);
      } else {
        all.push(m.tile, m.tile, m.tile, m.tile);
      }
    }
    return all;
  }

  function isMeldYaojiu(meld) {
    if (meld.type === 'seq') {
      const r = Tiles.getRank(meld.tile);
      return r === 1 || r === 7;
    }
    return Tiles.isTerminalOrHonor(meld.tile);
  }

  function isMeldPureTerminal(meld) {
    if (meld.type === 'seq') {
      const r = Tiles.getRank(meld.tile);
      return r === 1 || r === 7;
    }
    return Tiles.isTerminal(meld.tile);
  }

  function appendCommonContextFans(fans, ctx, exposedMelds) {
    // 门清 (暗杠不破门清)
    const isMenqing = exposedMelds.every((m) => m.type === 'ankong');
    if (isMenqing && !ctx.skipMenqing) {
      fans.push({ name: '门前清', fan: 2 });
    }

    // 杠牌番
    let anKongCount = 0;
    let mingKongCount = 0;
    for (const em of exposedMelds) {
      if (em.type === 'ankong') anKongCount++;
      else if (em.type === 'kong' || em.type === 'bukong') mingKongCount++;
    }
    if (anKongCount > 0) fans.push({ name: anKongCount > 1 ? `暗杠×${anKongCount}` : '暗杠', fan: 2 * anKongCount });
    if (mingKongCount > 0) fans.push({ name: mingKongCount > 1 ? `明杠×${mingKongCount}` : '明杠', fan: 1 * mingKongCount });

    // 花牌加番 (每张花牌 +1番)
    const fc = ctx.flowersCount || 0;
    if (fc > 0) {
      fans.push({ name: `花牌×${fc}`, fan: fc });
    }

    // 特殊和牌情境番
    if (ctx.isGangKai) fans.push({ name: '杠上开花', fan: 8 });
    if (ctx.isMiaoShou) {
      fans.push({ name: '妙手回春', fan: 8 });
    } else if (ctx.isSelfDraw) {
      fans.push({ name: '自摸', fan: 1 });
    }
    if (ctx.isHaiDi) fans.push({ name: '海底捞月', fan: 8 });
    if (ctx.isQiangGang) fans.push({ name: '抢杠和', fan: 8 });
  }

  function scoreDecomposition(decomp, handTiles, exposedMelds, ctx) {
    const fans = [];

    const allMelds = [];
    for (const m of decomp.melds) {
      allMelds.push({ type: m.type, tile: m.tile, concealed: true });
    }
    for (const em of exposedMelds) {
      if (em.type === 'chi') allMelds.push({ type: 'seq', tile: em.tile, concealed: false });
      else if (em.type === 'pon') allMelds.push({ type: 'tri', tile: em.tile, concealed: false });
      else if (em.type === 'ankong') allMelds.push({ type: 'tri', tile: em.tile, concealed: true });
      else allMelds.push({ type: 'tri', tile: em.tile, concealed: false });
    }

    let concealedTriCount = allMelds.filter((m) => m.type === 'tri' && m.concealed).length;
    if (!ctx.isSelfDraw && ctx.winTile !== undefined) {
      const pairMatchesWin = decomp.pair === ctx.winTile;
      const hasConcTriWin = decomp.melds.some((m) => m.type === 'tri' && m.tile === ctx.winTile);
      if (hasConcTriWin && !pairMatchesWin) concealedTriCount = Math.max(0, concealedTriCount - 1);
    }

    const allTiles = getAllTilesFromHandAndMelds(handTiles, exposedMelds);
    const allCounts = Tiles.toCounts(allTiles);

    const suitsPresent = new Set();
    let hasHonor = false;
    let hasYaojiu = false;
    for (const t of allTiles) {
      if (Tiles.isHonor(t)) {
        hasHonor = true;
        hasYaojiu = true;
      } else {
        suitsPresent.add(Tiles.getSuit(t));
        const r = Tiles.getRank(t);
        if (r === 1 || r === 9) hasYaojiu = true;
      }
    }

    const allTriplets = allMelds.every((m) => m.type === 'tri');
    const allSequences = allMelds.every((m) => m.type === 'seq');
    const isQingYiSe = !hasHonor && suitsPresent.size === 1;
    const isHunYiSe = hasHonor && suitsPresent.size === 1;
    const isZiYiSe = hasHonor && suitsPresent.size === 0;

    let dragonTriCount = 0;
    let windTriCount = 0;
    for (const m of allMelds) {
      if (m.type === 'tri') {
        if (Tiles.isDragon(m.tile)) dragonTriCount++;
        if (Tiles.isWind(m.tile)) windTriCount++;
      }
    }
    const dragonPair = Tiles.isDragon(decomp.pair);
    const windPair = Tiles.isWind(decomp.pair);

    // 高番牌型（国标体系）
    if (windTriCount === 4) fans.push({ name: '大四喜', fan: 88 });
    else if (windTriCount === 3 && windPair) fans.push({ name: '小四喜', fan: 64 });

    if (dragonTriCount === 3) fans.push({ name: '大三元', fan: 88 });
    else if (dragonTriCount === 2 && dragonPair) fans.push({ name: '小三元', fan: 64 });

    if (isZiYiSe) fans.push({ name: '字一色', fan: 64 });
    else if (isQingYiSe) fans.push({ name: '清一色', fan: 24 });
    else if (isHunYiSe) fans.push({ name: '混一色', fan: 6 });

    if (allTriplets) {
      const allTermOrHonor = allTiles.every((t) => Tiles.isTerminalOrHonor(t));
      if (allTermOrHonor && !isZiYiSe) fans.push({ name: '混幺九', fan: 32 });
      else if (!isZiYiSe) fans.push({ name: '碰碰胡', fan: 6 });
    }

    if (allSequences && !hasHonor) {
      fans.push({ name: '平和', fan: 2 });
    }

    if (!hasYaojiu) fans.push({ name: '断幺九', fan: 2 });

    const allMeldYao = allMelds.every(isMeldYaojiu) && Tiles.isTerminalOrHonor(decomp.pair);
    const allMeldPure = !hasHonor && allMelds.every(isMeldPureTerminal) && Tiles.isTerminal(decomp.pair);
    if (allMeldPure) fans.push({ name: '纯全带幺', fan: 12 });
    else if (allMeldYao && !isZiYiSe) fans.push({ name: '全带幺', fan: 4 });

    // 顺子组合番
    const seqs = allMelds.filter((m) => m.type === 'seq');
    let yiBanGao = false;
    let xiXiangFeng = false;
    let lianLiu = false;
    let laoShaoFu = false;
    for (let i = 0; i < seqs.length; i++) {
      for (let j = i + 1; j < seqs.length; j++) {
        const a = seqs[i].tile;
        const b = seqs[j].tile;
        const sa = Tiles.getSuit(a);
        const sb = Tiles.getSuit(b);
        const ra = Tiles.getRank(a);
        const rb = Tiles.getRank(b);
        if (a === b) yiBanGao = true;
        if (sa !== sb && ra === rb) xiXiangFeng = true;
        if (sa === sb && Math.abs(ra - rb) === 3) lianLiu = true;
        if (sa === sb && ((ra === 1 && rb === 7) || (ra === 7 && rb === 1))) laoShaoFu = true;
      }
    }
    if (yiBanGao) fans.push({ name: '一般高', fan: 1 });
    if (xiXiangFeng) fans.push({ name: '喜相逢', fan: 1 });
    if (lianLiu) fans.push({ name: '连六', fan: 1 });
    if (laoShaoFu) fans.push({ name: '老少副', fan: 1 });

    // 箭刻 / 圈风刻 / 门风刻
    if (dragonTriCount > 0 && dragonTriCount < 3 && !(dragonTriCount === 2 && dragonPair)) {
      fans.push({ name: dragonTriCount > 1 ? `箭刻×${dragonTriCount}` : '箭刻', fan: 2 * dragonTriCount });
    }
    const roundWindTile = 27 + ((ctx.roundWind || 0) % 4);
    const seatWindTile = 27 + ((ctx.seatWind || 0) % 4);
    if (windTriCount < 3) {
      for (const m of allMelds) {
        if (m.type === 'tri') {
          if (m.tile === roundWindTile) fans.push({ name: '圈风刻', fan: 2 });
          if (m.tile === seatWindTile) fans.push({ name: '门风刻', fan: 2 });
        }
      }
    }

    if (concealedTriCount >= 3) fans.push({ name: '三暗刻', fan: 16 });
    else if (concealedTriCount === 2) fans.push({ name: '双暗刻', fan: 2 });

    // 四归一
    const kongTiles = new Set(exposedMelds.filter((m) => m.type === 'kong' || m.type === 'ankong' || m.type === 'bukong').map((m) => m.tile));
    for (let t = 0; t < 34; t++) {
      if (allCounts[t] === 4 && !kongTiles.has(t)) {
        fans.push({ name: '四归一', fan: 2 });
        break;
      }
    }

    appendCommonContextFans(fans, ctx, exposedMelds);

    if (fans.length === 0) {
      fans.push({ name: '鸡胡(平胡)', fan: 1 });
    }

    const totalFan = Math.max(1, fans.reduce((sum, f) => sum + f.fan, 0));
    return {
      canWin: true, // 普通大众场成牌就能胡（自摸、点炮皆可，无需8番）
      totalFan,
      fans
    };
  }

  function scoreSevenPairs(handTiles, ctx) {
    const fans = [];
    const counts = Tiles.toCounts(handTiles);
    let hasFour = false;
    let hasHonor = false;
    const suits = new Set();
    for (let t = 0; t < 34; t++) {
      if (counts[t] === 4) hasFour = true;
      if (counts[t] > 0) {
        if (Tiles.isHonor(t)) hasHonor = true;
        else suits.add(Tiles.getSuit(t));
      }
    }

    if (hasFour) fans.push({ name: '龙七对', fan: 32 });
    else fans.push({ name: '七对', fan: 24 });

    if (!hasHonor && suits.size === 1) fans.push({ name: '清一色', fan: 24 });
    else if (hasHonor && suits.size === 1) fans.push({ name: '混一色', fan: 6 });
    else if (hasHonor && suits.size === 0) fans.push({ name: '字一色', fan: 64 });

    appendCommonContextFans(fans, Object.assign({}, ctx, { skipMenqing: true }), []);
    const totalFan = Math.max(1, fans.reduce((sum, f) => sum + f.fan, 0));
    return { canWin: true, totalFan, fans };
  }

  function scoreThirteenOrphans(ctx) {
    const fans = [{ name: '十三幺', fan: 88 }];
    appendCommonContextFans(fans, Object.assign({}, ctx, { skipMenqing: true }), []);
    const totalFan = fans.reduce((sum, f) => sum + f.fan, 0);
    return { canWin: true, totalFan, fans };
  }

  function evaluateWin(handTiles, exposedMelds, ctx) {
    const counts = Tiles.toCounts(handTiles);
    const meldsCount = exposedMelds.length;
    if (!Evaluator.isWinningHand(counts, meldsCount)) return null;

    let best = null;

    if (Evaluator.isThirteenOrphans(counts, meldsCount)) {
      best = scoreThirteenOrphans(ctx);
    }
    if (Evaluator.isSevenPairs(counts, meldsCount)) {
      const sp = scoreSevenPairs(handTiles, ctx);
      if (!best || sp.totalFan > best.totalFan) best = sp;
    }
    const decomps = Evaluator.getDecompositions(counts, meldsCount);
    for (const d of decomps) {
      const res = scoreDecomposition(d, handTiles, exposedMelds, ctx);
      if (!best || res.totalFan > best.totalFan) best = res;
    }
    return best;
  }

  // 扎鸟（抓鸟）：从剩余牌墙抓 N 张（默认 2 张），1/5/9 序数牌或东风/红中计为中鸟
  function isBirdHit(tile) {
    if (Tiles.isSuit(tile)) {
      const r = Tiles.getRank(tile);
      return r === 1 || r === 5 || r === 9;
    }
    return tile === 27 || tile === 31; // 东、中
  }

  function drawBirds(wall, birdCount) {
    const count = Math.min(birdCount || 0, wall.length);
    const birds = [];
    let hits = 0;
    for (let i = 0; i < count; i++) {
      const t = wall[wall.length - 1 - i];
      const hit = isBirdHit(t);
      if (hit) hits++;
      birds.push({ tile: t, hit });
    }
    return { birds, hits };
  }

  // 计算结算分数（含扎鸟加成：每中 1 只鸟，赢分多加 1 倍基础番分）
  function computeScoreTransfers(winnerIdx, loserIdx, totalFan, dealerIdx, isSelfDraw, birdHits) {
    const deltas = [0, 0, 0, 0];
    const birdMult = 1 + (birdHits || 0);
    const effectiveFan = totalFan * birdMult;

    if (isSelfDraw) {
      for (let i = 0; i < 4; i++) {
        if (i === winnerIdx) continue;
        const mult = (winnerIdx === dealerIdx || i === dealerIdx) ? 2 : 1;
        const pay = effectiveFan * mult;
        deltas[i] -= pay;
        deltas[winnerIdx] += pay;
      }
    } else if (loserIdx >= 0 && loserIdx < 4) {
      const mult = (winnerIdx === dealerIdx || loserIdx === dealerIdx) ? 2 : 1;
      const pay = effectiveFan * mult;
      deltas[loserIdx] -= pay;
      deltas[winnerIdx] += pay;
    }
    return deltas;
  }

  function computeKongTransfers(playerIdx, fromIdx, kongType, dealerIdx) {
    const deltas = [0, 0, 0, 0];
    if (kongType === 'kong' && fromIdx >= 0 && fromIdx !== playerIdx) {
      const mult = (playerIdx === dealerIdx || fromIdx === dealerIdx) ? 2 : 1;
      const pay = 2 * mult;
      deltas[fromIdx] -= pay;
      deltas[playerIdx] += pay;
    } else if (kongType === 'bukong') {
      for (let i = 0; i < 4; i++) {
        if (i === playerIdx) continue;
        const mult = (playerIdx === dealerIdx || i === dealerIdx) ? 2 : 1;
        const pay = 1 * mult;
        deltas[i] -= pay;
        deltas[playerIdx] += pay;
      }
    } else if (kongType === 'ankong') {
      for (let i = 0; i < 4; i++) {
        if (i === playerIdx) continue;
        const mult = (playerIdx === dealerIdx || i === dealerIdx) ? 2 : 1;
        const pay = 2 * mult;
        deltas[i] -= pay;
        deltas[playerIdx] += pay;
      }
    }
    return deltas;
  }

  const Scoring = {
    evaluateWin,
    isBirdHit,
    drawBirds,
    computeScoreTransfers,
    computeKongTransfers
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Scoring;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.Scoring = Scoring;
  }
})(typeof window !== 'undefined' ? window : globalThis);
