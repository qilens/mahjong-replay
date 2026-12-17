'use strict';

const assert = require('assert');
const Tiles = require('./src/tiles.js');
const Evaluator = require('./src/evaluator.js');
const Scoring = require('./src/scoring.js');
const AI = require('./src/ai.js');
const Review = require('./src/review.js');
const Engine = require('./src/engine.js');

// 1. 144-tile deck check
const deck = Tiles.createFullDeck();
assert.strictEqual(deck.length, 144, 'Deck must have 144 tiles');
assert.strictEqual(deck.filter(Tiles.isFlower).length, 8, 'Deck must have 8 flower tiles');

// 2. User example hand: 123万 | 456万 | 789筒 | 777条 | 东东
// 万: 0..8, 筒: 9..17 (789筒 = 15,16,17), 条: 18..26 (7条 = 24), 东 = 27
const userExampleHand = [0, 1, 2, 3, 4, 5, 15, 16, 17, 24, 24, 24, 27, 27];
assert.strictEqual(Evaluator.isWinningHand(Tiles.toCounts(userExampleHand), 0), true, 'User example hand must win');
const exWinDiscard = Scoring.evaluateWin(userExampleHand, [], { isSelfDraw: false, winTile: 27, roundWind: 0, seatWind: 1, flowersCount: 0 });
assert.strictEqual(exWinDiscard.canWin, true, 'Ordinary Dazhong hand must be able to win on discard without 8-fan minimum');

// 3. Seven Pairs (七对)
const sevenPairs = [0, 0, 2, 2, 4, 4, 10, 10, 14, 14, 20, 20, 31, 31];
assert.strictEqual(Evaluator.isSevenPairs(Tiles.toCounts(sevenPairs), 0), true, 'Seven pairs must be recognized');
const spScore = Scoring.evaluateWin(sevenPairs, [], { isSelfDraw: false, winTile: 31, roundWind: 0, seatWind: 0, flowersCount: 0 });
assert.ok(spScore.fans.some((f) => f.name === '七对'), 'Seven pairs fan must be detected');

// 4. Thirteen Orphans (十三幺)
const orphans = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33, 33];
assert.strictEqual(Evaluator.isThirteenOrphans(Tiles.toCounts(orphans), 0), true, 'Thirteen orphans must be recognized');
const koScore = Scoring.evaluateWin(orphans, [], { isSelfDraw: true, winTile: 33, roundWind: 0, seatWind: 0, flowersCount: 0 });
assert.ok(koScore.fans.some((f) => f.name === '十三幺'), 'Thirteen orphans fan must be detected');

// 5. Shanten check (tenpai = 0)
const tenpai13 = [0, 1, 2, 3, 4, 5, 15, 16, 17, 24, 24, 24, 27];
assert.strictEqual(Evaluator.calcShanten(Tiles.toCounts(tenpai13), 0), 0, 'Tenpai hand should have 0 shanten');
const waits = Evaluator.getWaitingTiles(Tiles.toCounts(tenpai13), 0);
assert.deepStrictEqual(waits, [27], 'Wait should be 东 (27)');

// 6. 扎鸟 (drawBirds) check
const mockWall = [1, 2, 3, 0, 31]; // tail two are 31 (中, hit) and 0 (一万, hit)
const birdInfo = Scoring.drawBirds(mockWall, 2);
assert.strictEqual(birdInfo.birds.length, 2);
assert.strictEqual(birdInfo.hits, 2, '中 and 一万 should both hit birds');

// Regression examples: live waits, meld value, no trading shanten for raw counts.
{
  const game = new Engine({aiDelayMs:0});
  game.startNewHand();
  const snap = game.state;
  const [me, right, across, left] = snap.players;
  me.hand = [0,1,2,3,4,5,6,7,8,9,10,11,27,28];
  right.discards = [27,27,27,28,28,28];
  const dead = Review.analyzeDiscardEvent({snapshot:snap, chosenTile:27});
  assert.strictEqual(dead.tag, '死听');
  assert.ok(dead.bestUkeire > 0 && dead.chosenUkeire === 0);
  assert.ok(dead.candidates[0].waits.every(w => w.remaining > 0));
  assert.notStrictEqual(Review.analyzeDiscardEvent({snapshot:snap, chosenTile:0}).tag, '错失听牌');

  me.hand = [4,4,5,6,6,8,14,16,20,21,27,30,31,33];
  right.discards = [];
  for (const level of ['easy','normal','hard']) {
    snap.difficulty = level;
    const pick = AI.chooseDiscard(me.hand, [], game.buildVisibleCounts(0), snap, 0);
    const remaining = me.hand.slice();
    remaining.splice(remaining.indexOf(pick),1);
    assert.strictEqual(Evaluator.calcShanten(Tiles.toCounts(remaining),0),3);
  }
  me.hand = [0,1,2,3,4,5,6,7,8,9,10,31,31];
  right.discards = [31];
  assert.ok(AI.decideMeld('pon',31,null,me.hand,[],game.buildVisibleCounts(0),snap,0));
  const pon = Review.analyzeMeldEvent({snapshot:snap, chosenAction:'pon', targetTile:31});
  assert.strictEqual(pon.tag,'有番刻子');
  assert.strictEqual(Review.analyzeMeldEvent({snapshot:snap,chosenAction:'pass',canHu:true}).severity,'critical');

  // A player farther from the discarder wins before a nearer player can pon.
  right.discards = [];
  right.hand = [0,1,2,3,4,5,6,7,8,9,10,11,31];
  across.hand = [12,13,14,15,16,17,18,19,20,21,22,23,24,31];
  left.hand = [0,2,4,6,8,11,13,15,17,21,25,28,30];
  game.executeDiscard(2,31);
  assert.strictEqual(snap.phase,'ENDED');
  assert.strictEqual(snap.settlement.winnerIdx,1);
  assert.strictEqual(me.melds.length,0);
}

// Capture scheduled actions without waiting on real time or running AI turns.
{
  const game = new Engine({discardMs:8000, landingMs:690});
  let due;
  game.schedule = (fn, ms) => { due = {fn, ms}; };
  game.startNewHand();
  const state = game.state;
  const me = state.players[0];
  const opening = me.hand.at(-1);
  assert.strictEqual(due.ms,8000);
  due.fn();
  assert.strictEqual(me.discards[0], opening);
  assert.ok(state.reviewEvents[0].timedOut);

  // A newly drawn one must stay at the far right even below all sorted tiles.
  me.hand = [1,2,3,4,5,6,7,8,9,10,11,12,13];
  state.wall.unshift(0);
  game.drawForPlayer(0,false);
  assert.strictEqual(me.hand.at(-1),0);
  due.fn();
  assert.strictEqual(me.discards.at(-1),0);
  assert.strictEqual(due.ms,690);
}

// 7. Full 10-hand simulation (human plays via AI helper, verifying no deadlocks & valid review report)
const engine = new Engine({ birdCount: 2, aiDelayMs: 0 });
let handsCompleted = 0;
let totalReviewSteps = 0;

for (let h = 0; h < 10; h++) {
  engine.options.difficulty = ['easy','normal','hard'][h % 3];
  engine.startNewHand();
  assert.strictEqual(engine.state.difficulty,engine.options.difficulty);
  let guard = 0;
  while (engine.state.phase !== 'ENDED' && guard < 400) {
    guard++;
    if (engine.state.phase === 'PLAYER_DISCARD') {
      const sa = engine.state.pendingSelfActions;
      if (sa.canHu) {
        engine.humanSelfHu();
      } else if (sa.anKongs.length > 0) {
        engine.humanAnKong(sa.anKongs[0]);
      } else {
        const p0 = engine.state.players[0];
        const vis = engine.buildVisibleCounts(0);
        const discard = AI.chooseDiscard(p0.hand, p0.melds, vis, engine.state, 0);
        engine.humanDiscard(discard);
      }
    } else if (engine.state.phase === 'PLAYER_CLAIM') {
      const c = engine.state.pendingClaim;
      if (c.canHu) engine.humanClaim('hu');
      else if (c.canPon) engine.humanClaim('pon');
      else engine.humanClaim('pass');
    }
  }
  assert.strictEqual(engine.state.phase, 'ENDED', `Hand ${h + 1} must reach ENDED cleanly`);
  assert.deepStrictEqual(engine.state.settlement.deltas,
    engine.state.players.map((p,i) => p.score - engine.state.openingScores[i]));
  assert.ok(engine.state.settlement, 'Settlement must exist');
  assert.ok(engine.state.reviewReport, 'Review report must exist');
  assert.ok(engine.state.reviewReport.timingAdvice.badge, 'Timing advice badge must exist');
  handsCompleted++;
  const saved = JSON.parse(JSON.stringify(engine.sessionHistory.at(-1)));
  const report = Review.analyzeGame(saved.events, {deltas:[saved.delta]}, []);
  Review.attachReplay(report, saved);
  assert.deepStrictEqual(report.steps, engine.state.reviewReport.steps);
  assert.strictEqual(report.steps[0].tag, '发牌');
  assert.strictEqual(report.steps.at(-1).type, 'final');
  assert.strictEqual(report.steps.length, saved.events.length + saved.replay.length + 1);
  for (const frame of report.steps) {
    if (frame.type !== 'move') continue;
    const actor = frame.snapshot.players[frame.seat];
    if (frame.tag === '打出') assert.strictEqual(actor.discards.at(-1), frame.tile);
    if (['摸牌','补牌'].includes(frame.tag)) assert.strictEqual(actor.hand.at(-1), frame.tile);
    const count = frame.snapshot.players.reduce((n,p) => n + p.hand.length + p.flowers.length +
      p.discards.length + p.melds.reduce((m,x) => m + (x.type.endsWith('kong') ? 4 : 3),0),0);
    assert.strictEqual(count + frame.snapshot.wallRemaining, frame.tag === '尝试补杠' ? 143 : 144);
  }
  totalReviewSteps += report.totalSteps;
}

console.log(`ALL TESTS PASSED! Simulated ${handsCompleted} complete 144-tile Dazhong hands (${totalReviewSteps} reviewed human decisions).`);
