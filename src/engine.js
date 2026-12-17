(function (root) {
  'use strict';

  const Tiles = (typeof module !== 'undefined' && module.exports)
    ? require('./tiles.js')
    : root.Mojia.Tiles;
  const Evaluator = (typeof module !== 'undefined' && module.exports)
    ? require('./evaluator.js')
    : root.Mojia.Evaluator;
  const Scoring = (typeof module !== 'undefined' && module.exports)
    ? require('./scoring.js')
    : root.Mojia.Scoring;
  const AI = (typeof module !== 'undefined' && module.exports)
    ? require('./ai.js')
    : root.Mojia.AI;
  const Review = (typeof module !== 'undefined' && module.exports)
    ? require('./review.js')
    : root.Mojia.Review;

  function removeOne(arr, val) {
    const idx = arr.indexOf(val);
    if (idx !== -1) arr.splice(idx, 1);
  }

  function removeN(arr, val, n) {
    for (let i = 0; i < n; i++) removeOne(arr, val);
  }

  function cloneSnapshot(state) {
    return {
      roundWind: state.roundWind,
      dealerIdx: state.dealerIdx,
      turn: state.turn,
      currentPlayer: state.currentPlayer,
      wallRemaining: state.wall.length,
      lastDiscard: state.lastDiscard ? Object.assign({}, state.lastDiscard) : null,
      players: state.players.map((p) => ({
        name: p.name,
        seatWind: p.seatWind,
        score: p.score,
        hand: p.hand.slice(),
        melds: p.melds.map((m) => Object.assign({}, m)),
        flowers: p.flowers.slice(),
        discards: p.discards.slice()
      }))
    };
  }

  class MahjongEngine {
    constructor(options) {
      this.options = Object.assign({
        birdCount: 0, // 默认不扎鸟 (可设 0 / 2 / 4)
        aiDelayMs: 420
      }, options || {});

      this.scores = [1000, 1000, 1000, 1000];
      this.dealerIdx = 0;
      this.roundWind = 0;
      this.handNumber = 0;
      this.sessionHistory = [];
      this.listeners = [];
      this.timer = null;

      this.state = null;
    }

    onUpdate(fn) {
      this.listeners.push(fn);
    }

    emit(eventName, payload) {
      for (const fn of this.listeners) {
        fn(eventName, payload, this.state);
      }
    }

    schedule(action, delay) {
      this.pendingAction = action;
      this.due = Date.now() + delay;
      this.timer = setTimeout(() => {
        this.pendingAction = null;
        this.timer = null;
        action();
      }, delay);
    }

    pause() {
      if (!this.pendingAction) return;
      clearTimeout(this.timer);
      this.timer = null;
      this.remaining = Math.max(0, this.due - Date.now());
    }

    resume() {
      if (this.pendingAction && !this.timer) this.schedule(this.pendingAction, this.remaining);
    }

    clearTimer() {
      this.pendingAction = null;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
    }

    buildVisibleCounts(playerIdx) {
      const counts = new Int8Array(34);
      const s = this.state;
      for (const t of s.players[playerIdx].hand) if (t < 34) counts[t]++;
      for (let i = 0; i < 4; i++) {
        const pl = s.players[i];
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

    startNewHand() {
      this.clearTimer();
      this.handNumber++;
      const wall = Tiles.shuffle(Tiles.createFullDeck());

      const names = ['你', '下家 (AI)', '对家 (AI)', '上家 (AI)'];
      const players = [];
      for (let i = 0; i < 4; i++) {
        const seatWind = (i - this.dealerIdx + 4) % 4;
        players.push({
          id: i,
          name: names[i],
          isHuman: i === 0,
          seatWind,
          score: this.scores[i],
          hand: [],
          melds: [],
          flowers: [],
          discards: []
        });
      }

      // Deal 13 tiles to each, +1 to dealer
      for (let r = 0; r < 13; r++) {
        for (let p = 0; p < 4; p++) {
          players[(this.dealerIdx + p) % 4].hand.push(wall.shift());
        }
      }
      players[this.dealerIdx].hand.push(wall.shift());

      this.state = {
        phase: 'PLAYING', // 'PLAYING' | 'PLAYER_DISCARD' | 'PLAYER_CLAIM' | 'ENDED'
        difficulty: this.options.difficulty || 'normal',
        handNumber: this.handNumber,
        openingScores: this.scores.slice(),
        roundWind: this.roundWind,
        dealerIdx: this.dealerIdx,
        currentPlayer: this.dealerIdx,
        turn: 1,
        wall,
        players,
        lastDrawnTile: null,
        lastDiscard: null,
        isAfterKong: false,
        pendingClaim: null,
        pendingSelfActions: null,
        actionLog: [],
        replay: [],
        reviewEvents: [],
        settlement: null,
        reviewReport: null
      };

      this.previousFrame = null;
      this.recordMove('发牌', this.dealerIdx);
      // Opening flowers replacement from wall tail
      for (let p = 0; p < 4; p++) {
        const idx = (this.dealerIdx + p) % 4;
        this.replaceFlowersInHand(idx, true);
        this.state.players[idx].hand = Tiles.sortTiles(this.state.players[idx].hand);
      }

      this.log(`第 ${this.handNumber} 局开始，${players[this.dealerIdx].name}坐庄（144张大众麻将，成牌即胡）`);
      this.recordMove('起手', this.dealerIdx);
      this.emit('handStart');

      // Start dealer's turn (already has 14 tiles)
      this.beginTurnAfterDraw(this.dealerIdx, false);
    }

    recordDecision(event) {
      event.position = this.state.replay.length;
      this.state.reviewEvents.push(event);
    }

    // Store changed seat fields only. Claims can also change the discarder's river.
    recordMove(action, seat, tile = null) {
      const snap = cloneSnapshot(this.state);
      const changes = {};
      snap.players.forEach((player, i) => {
        const old = this.previousFrame?.players[i];
        for (const key of Object.keys(player)) {
          if (!old || JSON.stringify(player[key]) !== JSON.stringify(old[key])) {
            (changes[i] ??= {})[key] = player[key];
          }
        }
      });
      this.state.replay.push({action, seat, tile, changes, turn:snap.turn,
        wallRemaining:snap.wallRemaining, lastDiscard:snap.lastDiscard});
      this.previousFrame = snap;
    }

    log(msg) {
      this.state.actionLog.unshift(msg);
      if (this.state.actionLog.length > 40) this.state.actionLog.pop();
    }

    replaceFlowersInHand(playerIdx, isOpening) {
      const p = this.state.players[playerIdx];
      let replaced = false;
      for (let i = p.hand.length - 1; i >= 0; i--) {
        if (Tiles.isFlower(p.hand[i])) {
          const fl = p.hand.splice(i, 1)[0];
          p.flowers.push(fl);
          replaced = true;
          if (!isOpening) {
            this.log(`${p.name} 亮花「${Tiles.tileName(fl)}」并从牌尾补牌`);
          }
          if (this.state.wall.length > 0) {
            const replacement = this.state.wall.pop();
            p.hand.push(replacement);
            this.recordMove('补花', playerIdx, fl);
            // Loop again in case replacement is also a flower
            i = p.hand.length;
          }
        }
      }
      return replaced;
    }

    drawForPlayer(playerIdx, fromTail) {
      if (this.state.wall.length === 0) {
        this.finishDrawGame();
        return;
      }

      const p = this.state.players[playerIdx];
      let drawn = fromTail ? this.state.wall.pop() : this.state.wall.shift();
      let drewFlower = false;

      while (Tiles.isFlower(drawn)) {
        p.flowers.push(drawn);
        drewFlower = true;
        this.recordMove('亮花', playerIdx, drawn);
        this.log(`${p.name} 摸到花牌「${Tiles.tileName(drawn)}」亮出补牌`);
        if (this.state.wall.length === 0) {
          this.finishDrawGame();
          return;
        }
        drawn = this.state.wall.pop();
      }

      p.hand.push(drawn);
      this.state.currentPlayer = playerIdx;
      this.state.lastDrawnTile = drawn;
      this.state.isAfterKong = Boolean(fromTail || drewFlower);
      this.recordMove(fromTail || drewFlower ? '补牌' : '摸牌', playerIdx, drawn);
      this.beginTurnAfterDraw(playerIdx, true);
    }

    getSelfActions(playerIdx) {
      const p = this.state.players[playerIdx];
      const counts = Tiles.toCounts(p.hand);
      const canHu = Evaluator.isWinningHand(counts, p.melds.length);

      const anKongs = [];
      const buKongs = [];
      if (this.state.wall.length > 0) {
        for (let t = 0; t < 34; t++) {
          if (counts[t] === 4) anKongs.push(t);
        }
        for (const m of p.melds) {
          if (m.type === 'pon' && counts[m.tile] >= 1) {
            buKongs.push(m.tile);
          }
        }
      }
      return { canHu, anKongs, buKongs };
    }

    beginTurnAfterDraw(playerIdx, keepLastDrawnUnsorted) {
      const p = this.state.players[playerIdx];
      if (playerIdx === 0 && !keepLastDrawnUnsorted) {
        p.hand = Tiles.sortTiles(p.hand);
      } else if (playerIdx !== 0) {
        p.hand = Tiles.sortTiles(p.hand);
      }

      const selfActions = this.getSelfActions(playerIdx);

      if (playerIdx === 0) {
        this.state.phase = 'PLAYER_DISCARD';
        this.state.pendingSelfActions = selfActions;
        if (this.options.discardMs > 0) {
          this.schedule(() => {
            if (this.state.phase !== 'PLAYER_DISCARD' || this.state.currentPlayer !== 0) return;
            this.humanDiscard(this.state.lastDrawnTile ?? p.hand.at(-1), true);
          }, this.options.discardMs);
        }
        this.emit('stateChange');
        return;
      }

      // AI turn
      this.state.phase = 'PLAYING';
      this.state.pendingSelfActions = null;
      this.emit('stateChange');

      const runAI = () => {
        if (!this.state || this.state.phase === 'ENDED') return;
        if (selfActions.canHu) {
          this.executeWin(playerIdx, -1, this.state.lastDrawnTile, true, false);
          return;
        }
        const visible = this.buildVisibleCounts(playerIdx);
        for (const [type, tiles] of [['ankong',selfActions.anKongs], ['bukong',selfActions.buKongs]]) {
          for (const t of tiles) {
            if (!AI.decideMeld(type, t, null, p.hand, p.melds, visible, this.state, playerIdx)) continue;
            if (type === 'ankong') this.executeAnKong(playerIdx, t);
            else this.executeBuKong(playerIdx, t);
            return;
          }
        }
        const discardTile = AI.chooseDiscard(p.hand, p.melds, visible, this.state, playerIdx);
        this.executeDiscard(playerIdx, discardTile);
      };

      if (this.options.aiDelayMs > 0) {
        this.schedule(runAI, this.options.aiDelayMs);
      } else {
        runAI();
      }
    }

    // Human triggers discard
    humanDiscard(tile, timedOut = false) {
      if (this.state.phase !== 'PLAYER_DISCARD' || this.state.currentPlayer !== 0) return false;
      const p = this.state.players[0];
      if (p.hand.indexOf(tile) === -1) return false;

      this.clearTimer();
      if (timedOut) this.log('出牌超时，自动打出' + Tiles.tileName(tile));
      // Record snapshot BEFORE discard for review analyzer
      this.recordDecision({
        type: 'discard',
        turn: this.state.turn,
        chosenTile: tile,
        timedOut,
        canHu: this.state.pendingSelfActions?.canHu,
        snapshot: cloneSnapshot(this.state)
      });

      this.state.pendingSelfActions = null;
      this.executeDiscard(0, tile);
      return true;
    }

    humanSelfHu() {
      if (this.state.phase !== 'PLAYER_DISCARD' || this.state.currentPlayer !== 0) return false;
      if (!this.state.pendingSelfActions || !this.state.pendingSelfActions.canHu) return false;
      this.state.pendingSelfActions = null;
      const winTile = this.state.lastDrawnTile !== null
        ? this.state.lastDrawnTile
        : this.state.players[0].hand[this.state.players[0].hand.length - 1];
      this.executeWin(0, -1, winTile, true, false);
      return true;
    }

    humanAnKong(tile) {
      if (this.state.phase !== 'PLAYER_DISCARD' || this.state.currentPlayer !== 0) return false;
      this.clearTimer();
      this.recordDecision({
        type: 'meld',
        turn: this.state.turn,
        chosenAction: 'ankong',
        actionLabel: '暗杠',
        targetTile: tile,
        snapshot: cloneSnapshot(this.state)
      });
      this.state.pendingSelfActions = null;
      this.executeAnKong(0, tile);
      return true;
    }

    humanBuKong(tile) {
      if (this.state.phase !== 'PLAYER_DISCARD' || this.state.currentPlayer !== 0) return false;
      this.clearTimer();
      this.recordDecision({
        type: 'meld',
        turn: this.state.turn,
        chosenAction: 'bukong',
        actionLabel: '补杠',
        targetTile: tile,
        snapshot: cloneSnapshot(this.state)
      });
      this.state.pendingSelfActions = null;
      this.executeBuKong(0, tile);
      return true;
    }

    executeAnKong(playerIdx, tile) {
      const p = this.state.players[playerIdx];
      removeN(p.hand, tile, 4);
      p.melds.push({ type: 'ankong', tile });
      p.hand = Tiles.sortTiles(p.hand);
      this.applyKongScore(playerIdx, -1, 'ankong');
      this.log(`${p.name} 暗杠「${Tiles.tileName(tile)}」`);
      this.recordMove('暗杠', playerIdx, tile);
      this.drawForPlayer(playerIdx, true);
    }

    executeBuKong(playerIdx, tile) {
      const p = this.state.players[playerIdx];
      removeOne(p.hand, tile);
      const meld = p.melds.find((m) => m.type === 'pon' && m.tile === tile);

      p.hand = Tiles.sortTiles(p.hand);

      this.recordMove('尝试补杠', playerIdx, tile);
      // Check 抢杠和 from other 3 players
      for (let offset = 1; offset <= 3; offset++) {
        const other = (playerIdx + offset) % 4;
        const op = this.state.players[other];
        const testCounts = Tiles.toCounts(op.hand.concat([tile]));
        if (Evaluator.isWinningHand(testCounts, op.melds.length)) {
          if (other === 0) {
            this.state.phase = 'PLAYER_CLAIM';
            this.state.pendingClaim = {
              fromPlayer: playerIdx,
              tile,
              isRobKong: true,
              canHu: true,
              canKong: false,
              canPon: false,
              chiOptions: []
            };
            this.emit('stateChange');
            return;
          } else {
            op.hand.push(tile);
            this.executeWin(other, playerIdx, tile, false, true);
            return;
          }
        }
      }

      if (meld) meld.type = 'bukong';
      this.applyKongScore(playerIdx, -1, 'bukong');
      this.recordMove('补杠', playerIdx, tile);
      this.log(`${p.name} 补杠「${Tiles.tileName(tile)}」`);
      this.drawForPlayer(playerIdx, true);
    }

    applyKongScore(playerIdx, fromIdx, kongType) {
      const deltas = Scoring.computeKongTransfers(playerIdx, fromIdx, kongType, this.state.dealerIdx);
      for (let i = 0; i < 4; i++) {
        this.scores[i] += deltas[i];
        this.state.players[i].score = this.scores[i];
      }
    }

    getChiOptions(playerIdx, tile) {
      if (!Tiles.isSuit(tile)) return [];
      const p = this.state.players[playerIdx];
      const counts = Tiles.toCounts(p.hand);
      const suitStart = Math.floor(tile / 9) * 9;
      const r = tile % 9;
      const opts = [];

      // tile as first (tile, tile+1, tile+2)
      if (r <= 6 && counts[tile + 1] > 0 && counts[tile + 2] > 0) {
        opts.push({ startTile: tile, consume: [tile + 1, tile + 2] });
      }
      // tile as middle (tile-1, tile, tile+1)
      if (r >= 1 && r <= 7 && counts[tile - 1] > 0 && counts[tile + 1] > 0) {
        opts.push({ startTile: tile - 1, consume: [tile - 1, tile + 1] });
      }
      // tile as third (tile-2, tile-1, tile)
      if (r >= 2 && counts[tile - 2] > 0 && counts[tile - 1] > 0 && (tile - 2) >= suitStart) {
        opts.push({ startTile: tile - 2, consume: [tile - 2, tile - 1] });
      }
      return opts;
    }

    executeDiscard(playerIdx, tile) {
      const p = this.state.players[playerIdx];
      removeOne(p.hand, tile);
      p.hand = Tiles.sortTiles(p.hand);
      p.discards.push(tile);
      this.state.lastDiscard = { playerIdx, tile };
      this.state.lastDrawnTile = null;
      this.state.isAfterKong = false;

      if (playerIdx === this.state.dealerIdx) {
        // turn increments naturally when cycle returns
      }
      this.log(`${p.name} 打出「${Tiles.tileName(tile)}」`);

      this.recordMove('打出', playerIdx, tile);
      // Resolve by action priority, then clockwise distance from the discarder.
      if (playerIdx !== 0) {
        const p = this.state.players[0];
        const count = Tiles.toCounts(p.hand)[tile];
        const canWin = Evaluator.isWinningHand(Tiles.toCounts(p.hand.concat(tile)), p.melds.length);
        const options = playerIdx === 3 ? this.getChiOptions(0, tile) : [];
        if (canWin || count >= 2 || options.length) {
          const rival = this.bestAIClaim(playerIdx, tile);
          const allowed = priority => !rival || priority > rival.priority ||
            (priority === rival.priority && 4 - playerIdx < rival.offset);
          const canHu = canWin && allowed(3);
          const canPon = count >= 2 && allowed(2);
          const canKong = canPon && count >= 3 && this.state.wall.length > 0;
          const chiOptions = allowed(1) ? options : [];
          if (canHu || canPon || chiOptions.length) {
            this.state.phase = 'PLAYER_CLAIM';
            this.state.pendingClaim = {fromPlayer: playerIdx, tile, isRobKong:false, canHu, canKong, canPon, chiOptions};
            this.emit('stateChange');
            return;
          }
        }
      }

      // Let the discard land before an automatic claim removes it.
      if (this.options.landingMs > 0) {
        this.state.phase = 'PLAYING';
        this.emit('discard');
        this.schedule(() => this.resolveAIClaimsAndContinue(playerIdx, tile), this.options.landingMs);
      } else {
        this.resolveAIClaimsAndContinue(playerIdx, tile);
      }
    }

    humanClaim(action, chiIndex) {
      if (this.state.phase !== 'PLAYER_CLAIM' || !this.state.pendingClaim) return false;
      const claim = this.state.pendingClaim;
      const snapBefore = cloneSnapshot(this.state);
      this.state.pendingClaim = null;

      if (action === 'hu' && claim.canHu) {
        if (!claim.isRobKong) {
          this.state.players[claim.fromPlayer].discards.pop();
          this.state.lastDiscard = null;
        }
        this.state.players[0].hand.push(claim.tile);
        this.executeWin(0, claim.fromPlayer, claim.tile, false, claim.isRobKong);
        return true;
      }

      if (claim.isRobKong) {
        this.recordDecision({type:'meld', turn:this.state.turn, chosenAction:'pass',
          actionLabel:'过牌', canHu:true, targetTile:claim.tile, snapshot:snapBefore});
        // Later seats may still win after the human passes.
        for (let idx = 1; idx < claim.fromPlayer; idx++) {
          const p = this.state.players[idx];
          if (Evaluator.isWinningHand(Tiles.toCounts(p.hand.concat(claim.tile)), p.melds.length)) {
            p.hand.push(claim.tile);
            this.executeWin(idx, claim.fromPlayer, claim.tile, false, true);
            return true;
          }
        }
        const pon = this.state.players[claim.fromPlayer].melds.find(m => m.type === 'pon' && m.tile === claim.tile);
        if (pon) pon.type = 'bukong';
        this.applyKongScore(claim.fromPlayer, -1, 'bukong');
        this.recordMove('补杠', claim.fromPlayer, claim.tile);
        this.log(`${this.state.players[claim.fromPlayer].name} 补杠「${Tiles.tileName(claim.tile)}」`);
        this.drawForPlayer(claim.fromPlayer, true);
        return true;
      }

      if (action === 'kong' && claim.canKong) {
        this.recordDecision({
          type: 'meld',
          turn: this.state.turn,
          chosenAction: 'kong',
          canHu: claim.canHu,
          actionLabel: '明杠',
          targetTile: claim.tile,
          snapshot: snapBefore
        });
        this.state.players[claim.fromPlayer].discards.pop();
        this.state.lastDiscard = null;
        removeN(this.state.players[0].hand, claim.tile, 3);
        this.state.players[0].melds.push({ type: 'kong', tile: claim.tile, from: claim.fromPlayer });
        this.applyKongScore(0, claim.fromPlayer, 'kong');
        this.recordMove('明杠', 0, claim.tile);
        this.log(`你 明杠「${Tiles.tileName(claim.tile)}」`);
        this.drawForPlayer(0, true);
        return true;
      }

      if (action === 'pon' && claim.canPon) {
        this.state.players[claim.fromPlayer].discards.pop();
        this.state.lastDiscard = null;
        removeN(this.state.players[0].hand, claim.tile, 2);
        this.state.players[0].melds.push({ type: 'pon', tile: claim.tile, from: claim.fromPlayer });
        this.recordDecision({
          type: 'meld',
          turn: this.state.turn,
          chosenAction: 'pon',
          canHu: claim.canHu,
          actionLabel: '碰',
          targetTile: claim.tile,
          afterHand: this.state.players[0].hand.slice(),
          afterMelds: this.state.players[0].melds.map((m) => Object.assign({}, m)),
          snapshot: snapBefore
        });
        this.state.currentPlayer = 0;
        this.state.lastDrawnTile = null;
        this.recordMove('碰', 0, claim.tile);
        this.log(`你 碰「${Tiles.tileName(claim.tile)}」`);
        this.beginTurnAfterDraw(0, false);
        return true;
      }

      if (action === 'chi' && claim.chiOptions.length > 0) {
        const opt = claim.chiOptions[chiIndex || 0] || claim.chiOptions[0];
        this.state.players[claim.fromPlayer].discards.pop();
        this.state.lastDiscard = null;
        removeOne(this.state.players[0].hand, opt.consume[0]);
        removeOne(this.state.players[0].hand, opt.consume[1]);
        this.state.players[0].melds.push({ type: 'chi', tile: opt.startTile, claimed: claim.tile, from: claim.fromPlayer });
        this.recordDecision({
          type: 'meld',
          turn: this.state.turn,
          chosenAction: 'chi',
          canHu: claim.canHu,
          option: opt,
          actionLabel: '吃',
          targetTile: claim.tile,
          afterHand: this.state.players[0].hand.slice(),
          afterMelds: this.state.players[0].melds.map((m) => Object.assign({}, m)),
          snapshot: snapBefore
        });
        this.state.currentPlayer = 0;
        this.state.lastDrawnTile = null;
        this.recordMove('吃', 0, claim.tile);
        this.log(`你 吃「${Tiles.tileName(opt.startTile)}-${Tiles.tileName(opt.startTile + 2)}」`);
        this.beginTurnAfterDraw(0, false);
        return true;
      }

      // Pass
      if (claim.canHu || claim.canPon || claim.chiOptions.length > 0) {
        this.recordDecision({
          type: 'meld',
          turn: this.state.turn,
          chosenAction: 'pass',
          canHu: claim.canHu,
          chiOptions: claim.chiOptions,
          actionLabel: '过牌',
          targetTile: claim.tile,
          snapshot: snapBefore
        });
      }
      this.resolveAIClaimsAndContinue(claim.fromPlayer, claim.tile);
      return true;
    }

    bestAIClaim(from, tile) {
      let meld = null;
      for (let offset = 1; offset <= 3; offset++) {
        const idx = (from + offset) % 4;
        if (!idx) continue;
        const p = this.state.players[idx];
        if (Evaluator.isWinningHand(Tiles.toCounts(p.hand.concat(tile)), p.melds.length)) {
          return {idx, offset, priority:3, type:'hu'};
        }
        if (meld?.priority === 2) continue;
        const count = Tiles.toCounts(p.hand)[tile];
        const decide = (type, opts) => AI.decideMeld(type, tile, opts, p.hand, p.melds,
          this.buildVisibleCounts(idx), this.state, idx);
        if (count === 3 && this.state.wall.length && decide('kong')) {
          meld = {idx, offset, priority:2, type:'kong'};
        } else if (count >= 2 && decide('pon')) {
          meld = {idx, offset, priority:2, type:'pon'};
        } else if (offset === 1) {
          const opt = decide('chi', this.getChiOptions(idx, tile));
          if (opt) meld = {idx, offset, priority:1, type:'chi', opt};
        }
      }
      return meld;
    }

    resolveAIClaimsAndContinue(discarderIdx, tile) {
      const nextIdx = (discarderIdx + 1) % 4;
      const claim = this.bestAIClaim(discarderIdx, tile);
      if (claim) {
        const {type, idx, opt} = claim;
        const p = this.state.players[idx];
        this.state.players[discarderIdx].discards.pop();
        this.state.lastDiscard = null;
        if (type === 'hu') {
          p.hand.push(tile);
          this.executeWin(idx, discarderIdx, tile, false, false);
          return;
        }
        if (opt) opt.consume.forEach(t => removeOne(p.hand, t));
        else removeN(p.hand, tile, type === 'kong' ? 3 : 2);
        p.melds.push({type, tile:opt?.startTile ?? tile, claimed:tile, from:discarderIdx});
        this.state.currentPlayer = idx;
        this.log(p.name + ' ' + ({chi:'吃',pon:'碰',kong:'明杠'})[type] + '「' + Tiles.tileName(tile) + '」');
        if (type === 'kong') {
          this.applyKongScore(idx, discarderIdx, 'kong');
          this.recordMove('明杠', idx, tile);
          this.drawForPlayer(idx, true);
        } else {
          this.recordMove(type === 'pon' ? '碰' : '吃', idx, tile);
          this.beginTurnAfterDraw(idx, false);
        }
        return;
      }

      // 4. Advance turn to next player and draw
      if (nextIdx === this.state.dealerIdx) {
        this.state.turn++;
      }
      this.drawForPlayer(nextIdx, false);
    }

    executeWin(winnerIdx, loserIdx, winTile, isSelfDraw, isRobKong) {
      this.clearTimer();
      this.recordMove(isSelfDraw ? '自摸' : isRobKong ? '抢杠胡' : '胡牌', winnerIdx, winTile);
      const winner = this.state.players[winnerIdx];
      const ctx = {
        roundWind: this.state.roundWind,
        seatWind: winner.seatWind,
        flowersCount: winner.flowers.length,
        isSelfDraw,
        winTile,
        isGangKai: isSelfDraw && this.state.isAfterKong,
        isMiaoShou: isSelfDraw && this.state.wall.length === 0,
        isHaiDi: !isSelfDraw && !isRobKong && this.state.wall.length === 0,
        isQiangGang: Boolean(isRobKong)
      };

      const scoreResult = Scoring.evaluateWin(winner.hand, winner.melds, ctx);
      const birdInfo = Scoring.drawBirds(this.state.wall, this.options.birdCount);
      const deltas = Scoring.computeScoreTransfers(
        winnerIdx,
        loserIdx,
        scoreResult.totalFan,
        this.state.dealerIdx,
        isSelfDraw,
        birdInfo.hits
      );

      for (let i = 0; i < 4; i++) {
        this.scores[i] += deltas[i];
        this.state.players[i].score = this.scores[i];
      }

      const winDesc = isSelfDraw
        ? `${winner.name} 自摸胡牌`
        : (isRobKong
          ? `${winner.name} 抢杠胡 ${this.state.players[loserIdx].name}`
          : `${winner.name} 吃胡 ${this.state.players[loserIdx].name} 点炮`);

      this.log(`🎉 ${winDesc}（${scoreResult.totalFan}番${birdInfo.hits > 0 ? ` · 中${birdInfo.hits}鸟` : ''}）`);

      this.state.settlement = {
        type: 'WIN',
        winnerIdx,
        loserIdx,
        winTile,
        isSelfDraw,
        isRobKong,
        winDesc,
        scoreResult,
        birdInfo,
        deltas: this.handDeltas(),
        dealerIdx: this.state.dealerIdx
      };

      this.state.reviewReport = Review.analyzeGame(
        this.state.reviewEvents,
        this.state.settlement,
        this.sessionHistory
      );

      this.recordSessionSummary();

      // 庄家连庄 / 轮庄
      if (winnerIdx !== this.dealerIdx) {
        this.dealerIdx = (this.dealerIdx + 1) % 4;
        if (this.dealerIdx === 0) this.roundWind = (this.roundWind + 1) % 4;
      }

      this.state.phase = 'ENDED';
      this.emit('handEnd', this.state.settlement);
    }

    handDeltas() {
      // Kong transfers are applied immediately, before win or draw settlement.
      return this.scores.map((score,i) => score - this.state.openingScores[i]);
    }

    finishDrawGame() {
      this.clearTimer();
      this.log('牌墙摸完，本局流局（庄家连庄）');
      this.state.settlement = {
        type: 'DRAW',
        winDesc: '流局（牌墙已摸完）',
        deltas: this.handDeltas(),
        dealerIdx: this.state.dealerIdx
      };
      this.state.reviewReport = Review.analyzeGame(
        this.state.reviewEvents,
        this.state.settlement,
        this.sessionHistory
      );
      this.recordSessionSummary();
      this.state.phase = 'ENDED';
      this.emit('handEnd', this.state.settlement);
    }

    recordSessionSummary() {
      const rep = this.state.reviewReport;
      const set = this.state.settlement;
      this.sessionHistory.push({
        handNumber: this.state.handNumber,
        result: set.type === 'DRAW' ? '流局' : (set.winnerIdx === 0 ? '胡牌' : (set.loserIdx === 0 ? '点炮' : '他家胡')),
        delta: set.deltas[0],
        score: rep.score,
        criticalCount: rep.criticalCount,
        tagCounts: rep.tagCounts,
        playedAt: Date.now(),
        difficulty: this.state.difficulty,
        birdCount: this.options.birdCount,
        replay: this.state.replay,
        outcome: set.winDesc,
        events: this.state.reviewEvents,
        finalTable: cloneSnapshot(this.state)
      });
      Review.attachReplay(rep, this.sessionHistory.at(-1));
      if (this.sessionHistory.length > 30) this.sessionHistory.shift();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MahjongEngine;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.Engine = MahjongEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);

