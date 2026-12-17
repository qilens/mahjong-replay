(function (root) {
  'use strict';

  const Tiles = (typeof module !== 'undefined' && module.exports)
    ? require('./tiles.js')
    : root.Mojia.Tiles;
  const Evaluator = (typeof module !== 'undefined' && module.exports)
    ? require('./evaluator.js')
    : root.Mojia.Evaluator;

  const AI = typeof module !== 'undefined' && module.exports ? require('./ai.js') : root.Mojia.AI;

  function buildVisibleCounts(snapshot, playerIdx) {
    const counts = new Int8Array(34);
    const p = snapshot.players[playerIdx];
    for (const t of p.hand) if (t < 34) counts[t]++;
    for (let i = 0; i < 4; i++) {
      const pl = snapshot.players[i];
      for (const d of pl.discards) if (d < 34) counts[d]++;
      for (const m of pl.melds) {
        if (m.type === 'chi') {
          counts[m.tile]++;
          counts[m.tile + 1]++;
          counts[m.tile + 2]++;
        } else if (m.type === 'pon') {
          counts[m.tile] += 3;
        } else if (m.type === 'kong' || m.type === 'bukong' || (m.type === 'ankong' && i === playerIdx)) {
          counts[m.tile] += 4;
        }
      }
    }
    return counts;
  }

  function formatWaits(waits, limit) {
    if (!waits || waits.length === 0) return '无';
    const shown = waits.slice(0, limit || 6);
    const txt = shown.map((w) => `${Tiles.tileName(w.tile)}(${w.remaining})`).join('、');
    return waits.length > (limit || 6) ? `${txt} 等${waits.length}种` : txt;
  }

  function analyzeDiscardEvent(ev) {
    const snap = ev.snapshot;
    const p = snap.players[0];
    const visible = buildVisibleCounts(snap, 0);
    const meldsCount = p.melds.length;
    const evals = Evaluator.evaluateDiscards(p.hand, meldsCount, visible);
    const best = evals[0];
    const chosen = evals.find((e) => e.tile === ev.chosenTile) || evals[0];

    const shantenDiff = chosen.shanten - best.shanten;
    const ukeireDiff = best.ukeireCount - chosen.ukeireCount;

    const danger = AI.risk(chosen.tile, visible, snap, 0);
    const bestDanger = AI.risk(best.tile, visible, snap, 0);
    let recommendation = '推荐切 ' + Tiles.tileName(best.tile);

    let severity = 'perfect';
    let tag = '牌效最优';
    const reasons = [];

    if (ev.canHu) {
      severity = 'critical';
      tag = '放弃自摸';
      recommendation = '建议自摸';
      reasons.push('已经可以自摸，继续出牌会放弃本次和牌机会。');
    } else if (!best.ukeireCount) {
      severity = 'ok';
      tag = '暂无有效进张';
      recommendation = '优先考虑改良牌形或防守';
      reasons.push('按已见牌计算，当前各打法均没有直接推进向听数的进张。');
    } else if (!chosen.ukeireCount) {
      severity = 'critical';
      tag = chosen.shanten === 0 ? '死听' : '进张耗尽';
      reasons.push('所需牌已全部可见。改切 ' + Tiles.tileName(best.tile) + ' 仍有 ' + best.ukeireCount + ' 张有效进张。');
    } else if (shantenDiff === 0 && bestDanger - danger >= 2 && ukeireDiff <= 5) {
      severity = 'ok';
      tag = '兼顾防守';
      recommendation = '可保留实战打法';
      reasons.push('向听数相同，少 ' + ukeireDiff + ' 张进张，结合近期弃牌和副露，实战打法风险较低。');
    } else if (best.shanten === 0 && chosen.shanten > 0) {
      severity = 'critical';
      tag = '错失听牌';
      reasons.push(`打 ${Tiles.tileName(best.tile)} 可直接听牌（听 ${formatWaits(best.waits, 5)}，共 ${best.ukeireCount} 张），实战切 ${Tiles.tileName(chosen.tile)} 退回 ${chosen.shanten} 向听。`);
    } else if (shantenDiff > 0) {
      severity = 'critical';
      tag = '向听倒退';
      reasons.push(`切 ${Tiles.tileName(chosen.tile)} 导致向听数从 ${best.shanten} 倒退至 ${chosen.shanten}。推荐切 ${Tiles.tileName(best.tile)}（有效进张 ${best.ukeireCount} 张）。`);
    } else if (best.shanten === 0 && chosen.shanten === 0 && ukeireDiff >= 3) {
      severity = 'critical';
      tag = '漏多面听';
      reasons.push(`虽已听牌，但切 ${Tiles.tileName(best.tile)} 可听 ${formatWaits(best.waits, 5)}（${best.ukeireCount} 张），比切 ${Tiles.tileName(chosen.tile)}（${chosen.ukeireCount} 张）多出 ${ukeireDiff} 张和牌机会。`);
    } else if (ukeireDiff >= 5) {
      severity = 'critical';
      tag = '进张大亏';
      reasons.push(`切 ${Tiles.tileName(best.tile)} 有效进张 ${best.ukeireCount} 张，切 ${Tiles.tileName(chosen.tile)} 仅 ${chosen.ukeireCount} 张，少了 ${ukeireDiff} 张进张。`);
    } else if (ukeireDiff >= 2) {
      severity = 'minor';
      tag = '进张略亏';
      reasons.push(`切 ${Tiles.tileName(best.tile)} 进张 ${best.ukeireCount} 张，比实战切 ${Tiles.tileName(chosen.tile)}（${chosen.ukeireCount} 张）多 ${ukeireDiff} 张。`);
    } else if (chosen.tile === best.tile || ukeireDiff === 0) {
      severity = 'perfect';
      tag = '牌效最优';
      reasons.push(`切 ${Tiles.tileName(chosen.tile)} 保持 ${chosen.shanten === 0 ? '听牌' : chosen.shanten + '向听'}，有效进张 ${chosen.ukeireCount} 张。`);
    } else {
      severity = 'ok';
      tag = '可接受';
      reasons.push(`与最优切 ${Tiles.tileName(best.tile)} 仅差 1 张进张，属于可接受范围。`);
    }

    if (!ev.canHu && (severity === 'critical' || severity === 'minor') && best.ukeireCount) {
      // Only compare draw sets at the same distance from winning.
      const extra = best.waits.filter(w => !chosen.waits.some(c => c.tile === w.tile));
      if (shantenDiff === 0 && extra.length) {
        reasons.push('改打' + Tiles.tileName(best.tile) + '后，' + formatWaits(extra, 5) +
          (best.shanten === 0 ? '也能和牌。' : '也能让你更接近听牌。'));
      } else if (best.shanten > 0 && shantenDiff > 0) {
        reasons.push('打' + Tiles.tileName(best.tile) + '后，摸到' + formatWaits(best.waits, 4) +
          (best.shanten === 1 ? '就有机会听牌。' : '可以再减少一向听。'));
      }
    }

    if (!ev.canHu && chosen.shanten >= 1 && danger > 2) {
      const safer = evals.find(c => c.shanten === chosen.shanten && c.ukeireCount > 0 &&
        c.ukeireCount >= chosen.ukeireCount - 3 && AI.risk(c.tile, visible, snap, 0) < danger - 2);
      if (safer) {
        reasons.push('考虑防守可切 ' + Tiles.tileName(safer.tile) + '，根据各家最近的弃牌和副露估计，风险较低。');
        if (severity === 'perfect') { severity = 'ok'; tag = '牌效优先'; }
      }
    }

    return {
      turn: ev.turn,
      type: 'discard',
      chosenTile: ev.chosenTile,
      // Equally efficient cuts need no correction, even if the tie-break chose another tile.
      matchesBest: !ev.canHu && shantenDiff === 0 && ukeireDiff === 0,
      title: `第 ${ev.turn} 巡 · ${ev.timedOut ? '超时自动出牌' : '出牌'}`,
      chosenLabel: `切 ${Tiles.tileName(ev.chosenTile)}`,
      recommendedLabel: recommendation,
      severity,
      tag,
      reasons,
      shantenBefore: best.shanten,
      chosenShanten: chosen.shanten,
      chosenUkeire: chosen.ukeireCount,
      bestUkeire: best.ukeireCount,
      chosenWaits: chosen.waits,
      bestWaits: best.waits,
      candidates: evals.slice(0, 4),
      snapshot: snap
    };
  }

  function analyzeMeldEvent(ev) {
    const snap = ev.snapshot;
    const p = snap.players[0];
    const visible = buildVisibleCounts(snap, 0);
    let severity = 'ok', tag = '选择过牌', recommendation = '决策合理';
    const reasons = [];
    if (ev.canHu) {
      severity = 'critical';
      tag = '错过和牌';
      recommendation = '建议胡牌';
      reasons.push('这张牌已经可以胡，过牌后不一定再有机会。');
    } else if (ev.chosenAction === 'pass') {
      const options = [];
      if (p.hand.filter(t => t === ev.targetTile).length >= 2) options.push(['pon', null]);
      for (const opt of ev.chiOptions || []) options.push(['chi', opt]);
      const gain = options.find(([type,opt]) => AI.assessMeld(type, ev.targetTile, p.hand, p.melds, visible, opt).improved);
      if (gain) {
        tag = '保留牌形';
        reasons.push((gain[0] === 'pon' ? '碰' : '吃') + '后可以减少向听数，过牌则保留手牌和防守选择。');
      } else reasons.push('过牌保留手牌的调整空间。');
    } else {
      const option = ev.option || (ev.chosenAction === 'chi' && ev.afterMelds ? {
        consume: [0,1,2].map(n => ev.afterMelds.at(-1).tile + n).filter(t => t !== ev.targetTile)
      } : null);
      const m = AI.assessMeld(ev.chosenAction, ev.targetTile, p.hand, p.melds, visible, option);
      const kong = ev.chosenAction.endsWith('kong');
      const value = ev.chosenAction === 'pon' && (Tiles.isDragon(ev.targetTile) ||
        ev.targetTile === 27 + snap.roundWind || ev.targetTile === 27 + p.seatWind);
      reasons.push('向听数 ' + m.before.shanten + ' → ' + m.after.shanten + '，有效进张 ' +
        (m.before.ukeireCount ?? m.before.totalRemaining) + ' → ' + (m.after.ukeireCount ?? m.after.totalRemaining) + ' 张。');
      if (kong) reasons.push('按补牌前的牌形比较，杠分和补牌机会另计。');
      if (value) reasons.push('这副刻子还有番值收益。');
      if (m.worse) {
        severity = 'critical'; tag = '鸣牌损害牌形'; recommendation = '建议保留原牌形';
      } else if (m.improved) {
        severity = 'perfect'; tag = '提速鸣牌';
      } else if (m.delta < -4) {
        severity = 'minor'; tag = '鸣牌损失进张'; recommendation = '可考虑暂不鸣牌';
      } else tag = value ? '有番刻子' : kong ? '开杠取舍' : '向听不变';
    }

    return {
      turn: ev.turn,
      type: 'meld',
      title: `第 ${ev.turn} 巡 · ${ev.actionLabel || '鸣牌抉择'}`,
      chosenLabel: ev.chosenAction === 'pass' ? '过牌' : `${ev.actionLabel} ${Tiles.tileName(ev.targetTile)}`,
      recommendedLabel: recommendation,
      severity,
      tag,
      reasons,
      snapshot: snap
    };
  }

  function analyzeGame(events, settlement, sessionHistory) {
    const steps = [];
    for (const ev of events) {
      if (ev.type === 'discard') steps.push(analyzeDiscardEvent(ev));
      else if (ev.type === 'meld') steps.push(analyzeMeldEvent(ev));
    }

    const criticalSteps = steps.filter((s) => s.severity === 'critical');
    const minorSteps = steps.filter((s) => s.severity === 'minor');
    const perfectSteps = steps.filter((s) => s.severity === 'perfect' || s.severity === 'ok');

    const total = Math.max(1, steps.length);
    const penalty = criticalSteps.length * 14 + minorSteps.length * 5;
    const score = Math.max(20, Math.min(100, Math.round(100 - penalty * (10 / Math.max(8, total)))));

    const tagCounts = {};
    for (const s of criticalSteps.concat(minorSteps)) {
      tagCounts[s.tag] = (tagCounts[s.tag] || 0) + 1;
    }

    const recentHands = (sessionHistory || []).length + 1;
    const playerLost = settlement && settlement.deltas && settlement.deltas[0] < 0;
    let timingAdvice;

    if (criticalSteps.length >= 2 || (playerLost && criticalSteps.length >= 1)) {
      timingAdvice = {
        level: 'now',
        badge: '建议立刻复盘',
        headline: `本局出现 ${criticalSteps.length} 处关键失误，趁记忆清晰建议现在复盘！`,
        detail: '无需从头看到尾，直接点下方标红的“关键复盘点”，30 秒定位核心问题。'
      };
    } else if (criticalSteps.length === 1) {
      timingAdvice = {
        level: 'quick',
        badge: '快速复盘 1 处',
        headline: '本局整体不错，仅有 1 处关键转折点值得瞄一眼。',
        detail: '看完这 1 处即可开下一局，保持手感。'
      };
    } else if (recentHands % 4 === 0) {
      timingAdvice = {
        level: 'session',
        badge: '阶段集中复盘',
        headline: `你已连打 ${recentHands} 局，正好到了一个“4局小半庄”复盘节点！`,
        detail: '建议花 1 分钟看看历史记录里的高频失误标签，总结规律再开下一轮。'
      };
    } else {
      timingAdvice = {
        level: 'later',
        badge: '发挥稳健 · 可先继续',
        headline: '本局没有明显硬伤，不必刻意停下来逐手复盘。',
        detail: `保持节奏继续打，等满 4 局（当前第 ${recentHands} 局）或出现关键失误局时再集中复盘效率最高。`
      };
    }

    return {
      score,
      totalSteps: steps.length,
      criticalCount: criticalSteps.length,
      minorCount: minorSteps.length,
      perfectCount: perfectSteps.length,
      tagCounts,
      timingAdvice,
      steps
    };
  }

  // Replay the recorded actions, never ask the AI to choose again.
  function attachReplay(report, row) {
    const decisions = report.steps;
    const frames = [];
    let players = [], next = 0;
    const moves = row.replay || [];
    for (let i = 0; i < moves.length; i++) {
      while (next < decisions.length && row.events[next].position === i) frames.push(decisions[next++]);
      const move = moves[i];
      players = players.slice();
      for (const [seat, fields] of Object.entries(move.changes)) {
        players[seat] = {...players[seat], ...fields};
      }
      const snapshot = {roundWind:row.finalTable.roundWind, dealerIdx:row.finalTable.dealerIdx,
        currentPlayer:move.seat, turn:move.turn, wallRemaining:move.wallRemaining,
        lastDiscard:move.lastDiscard, players};
      frames.push({type:'move', title:'第 ' + move.turn + ' 巡', turn:move.turn,
        tag:move.action, seat:move.seat, tile:move.tile, snapshot});
    }
    frames.push(...decisions.slice(next));
    frames.push({type:'final', title:'终局', tag:row.outcome || row.result, snapshot:row.finalTable});
    report.steps = frames;
    return report;
  }

  const Review = {
    attachReplay,
    analyzeGame,
    analyzeDiscardEvent,
    analyzeMeldEvent
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Review;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.Review = Review;
  }
})(typeof window !== 'undefined' ? window : globalThis);
