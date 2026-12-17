(function (root) {
  'use strict';

  const Tiles = root.Mojia.Tiles;
  const TileSvg = root.Mojia.TileSvg;
  const Engine = root.Mojia.Engine;

  const STORAGE_KEY = 'mojia_dazhong_history_v1';

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
    }
  }

  function loadStoredHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const rows = raw ? JSON.parse(raw) : [];
      // Older sessions restarted numbering at 1. Preserve valid gaps and repair repeats.
      let last = 0;
      for (const row of rows) {
        last = row.handNumber = Math.max(last + 1, Number(row.handNumber) || 1);
      }
      return rows;
    } catch (_) {
      return [];
    }
  }

  function saveStoredHistory(list) {
    // Keep the summaries if the browser cannot fit every snapshot.
    const rows = list.slice(-30);
    for (;;) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
        return rows.every((row,i) => row === list[i]);
      } catch {
        const i = rows.findIndex(row => row.finalTable);
        if (i < 0) return false;
        const {events, replay, finalTable, ...summary} = rows[i];
        rows[i] = summary;
      }
    }
  }

  function createTileEl(tileId, opts) {
    const o = opts || {};
    const size = o.size || 'sm';
    const el = document.createElement(o.clickable ? 'button' : 'div');
    if (o.clickable) el.type = 'button';

    if (o.faceDown) {
      el.className = `mj-tile size-${size} tile-back`;
      el.setAttribute('aria-label', '暗牌');
      return el;
    }

    el.className = `mj-tile size-${size}`;
    if (o.clickable) el.classList.add('clickable');
    if (o.selected) el.classList.add('selected');
    if (o.drawnGap) el.classList.add('drawn-gap');
    if (o.lastDiscard) el.classList.add('last-discard');
    if (o.revChosen) el.classList.add('rev-chosen');
    if (o.revBest) el.classList.add('rev-best');

    el.setAttribute('aria-label', Tiles.tileName(tileId));
    el.innerHTML = TileSvg.renderTileSVG(tileId);
    return el;
  }

  const ui = {
    mode: 'play', // 'play' | 'review'
    drawerOpen: false, // Full-bleed table by default, like Happy Mahjong!
    selectedHandIndex: -1,
    reviewStepIdx: 0,
    godView: true,
    engine: null,

    init() {
      this.engine = new Engine({ aiDelayMs: 970, landingMs: 690, discardMs: 8000 });
      this.engine.sessionHistory = loadStoredHistory();
      this.engine.handNumber = this.engine.sessionHistory.at(-1)?.handNumber || 0;

      const effects = root.Mojia.effects;
      effects.init(this.engine);
      this.engine.onUpdate((evt) => {
        if (evt === 'handEnd') {
          this.storageWarning = !saveStoredHistory(this.engine.sessionHistory);
          this.render();
          const finished = this.engine.state;
          setTimeout(() => {
            if (this.engine.state === finished && this.mode === 'play' && !document.getElementById('lobby').open) this.openSettlementModal();
          }, 1050);
        } else {
          this.selectedHandIndex = -1;
          this.render();
        }
        effects.update(this.engine.state, evt);
      });

      this.bindControls();
      this.setDrawerOpen(false);
      this.renderSessionStats();
      this.initLobby();
    },

    initLobby() {
      const lobby = document.getElementById('lobby');
      const setup = document.getElementById('setup');
      const levels = {easy:'入门', normal:'标准', hard:'困难'};
      const resume = document.getElementById('resume');
      const home = document.getElementById('btn-new-hand');
      for (const id of [32,31,13]) {
        document.querySelector('.fan').append(createTileEl(id,{size:'lg'}));
      }
      try {
        const saved = localStorage.getItem('mj.level');
        if (Object.hasOwn(levels, saved)) setup.elements.level.value = saved;
      } catch {}
      const open = () => {
        const state = this.engine.state;
        if (state) setup.elements.level.value = state.difficulty;
        resume.classList.toggle('hidden', !state);
        document.getElementById('start').textContent = state && state.phase !== 'ENDED' ? '放弃本局，重新开始' : '开始对局';
        lobby.setAttribute('closedby', state ? 'closerequest' : 'none');
        lobby.showModal();
        setup.querySelector(':checked').focus();
      };
      home.addEventListener('click', () => {
        this.stopPlayback();
        this.engine.pause();
        open();
      });
      lobby.addEventListener('close', () => {
        if (!this.archiveState) this.engine.resume();
      });
      const archive = document.getElementById('archive');
      const browse = document.getElementById('browse-history');
      const back = document.getElementById('archive-back');
      const list = document.getElementById('archive-list');
      const showArchive = visible => {
        setup.classList.toggle('hidden', visible);
        archive.classList.toggle('hidden', !visible);
        lobby.setAttribute('aria-labelledby', visible ? 'archive-title' : 'game-name');
        lobby.setAttribute('closedby', visible || this.engine.state ? 'closerequest' : 'none');
        (visible ? back : browse).focus();
      };
      lobby.addEventListener('cancel', e => {
        if (!archive.classList.contains('hidden')) {
          e.preventDefault();
          showArchive(false);
        } else if (!this.engine.state) e.preventDefault();
      });
      back.onclick = () => showArchive(false);
      browse.onclick = () => {
        const history = this.engine.sessionHistory.slice().reverse();
        list.replaceChildren();
        document.getElementById('archive-info').textContent = this.storageWarning
          ? '本地空间不足，部分回放可能仅在本次打开期间可用。'
          : history.length ? '本机最近 30 局 · 按结束时间倒序排列' : '还没有对局记录。打完第一局后，就能在这里复盘。';
        for (const row of history) {
          const playable = !!row.finalTable && Array.isArray(row.events);
          const item = document.createElement(playable ? 'button' : 'div');
          item.className = 'archive-row';
          const cell = (text, cls) => {
            const span = document.createElement('span');
            span.className = cls;
            span.textContent = text;
            item.append(span);
          };
          const date = row.playedAt ? new Date(row.playedAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '旧版记录';
          cell(date + '  ·  第' + row.handNumber + '局 ' + (levels[row.difficulty] || ''), 'when');
          cell(row.result + ' ' + (row.delta > 0 ? '+' : '') + row.delta, row.delta < 0 ? 'loss' : 'gain');
          cell('评分 ' + row.score + '　关键失误 ' + row.criticalCount, 'marks');
          cell(row.replay ? '全局回放 ›' : playable ? '决策复盘 ›' : '仅摘要', 'watch');
          if (playable) item.onclick = () => this.openArchivedGame(row, levels[row.difficulty]);
          else {
            const tags = Object.entries(row.tagCounts || {}).map(([tag,n]) => tag + ' × ' + n);
            if (tags.length) cell(tags.join('　'), 'archive-tags');
          }
          list.append(item);
        }
        showArchive(true);
        list.scrollTop = 0;
      };
      this.returnToArchive = () => {
        const saved = this.beforeReplay;
        this.archiveState = null;
        document.body.classList.remove('replaying');
        document.getElementById('difficulty').textContent = saved.level;
        document.getElementById('felt-sub-text').textContent = saved.felt;
        document.getElementById('btn-exit-review').textContent = '退出复盘';
        this.reviewStepIdx = saved.step;
        this.setMode(saved.mode);
        this.setDrawerOpen(saved.drawer);
        lobby.showModal();
        back.focus();
      };
      document.getElementById('archive-return').onclick = this.returnToArchive;
      resume.onclick = () => lobby.close();
      setup.onsubmit = e => {
        e.preventDefault();
        const level = setup.elements.level.value;
        this.engine.options.difficulty = level;
        document.getElementById('difficulty').textContent = levels[level];
        try { localStorage.setItem('mj.level', level); } catch {}
        lobby.close();
        this.setMode('play');
        this.setDrawerOpen(false);
        this.engine.startNewHand();
      };
      open();
    },

    openArchivedGame(row, level) {
      const difficulty = document.getElementById('difficulty');
      const felt = document.getElementById('felt-sub-text');
      this.beforeReplay = {mode:this.mode, step:this.reviewStepIdx, drawer:this.drawerOpen,
        level:difficulty.textContent, felt:felt.textContent};
      const report = root.Mojia.Review.analyzeGame(row.events, {deltas:[row.delta]}, []);
      root.Mojia.Review.attachReplay(report, row);
      this.archiveState = {handNumber:row.handNumber, reviewReport:report, row};
      this.reviewStepIdx = 0;
      difficulty.textContent = level;
      felt.textContent = row.birdCount ? '扎鸟 ' + row.birdCount + ' 张' : '不扎鸟';
      document.getElementById('btn-exit-review').textContent = '返回列表';
      document.body.classList.add('replaying');
      document.getElementById('lobby').close();
      this.setMode('review');
    },

    setDrawerOpen(open) {
      this.drawerOpen = open;
      document.getElementById('side-drawer').classList.toggle('collapsed', !open);
    },

    bindControls() {
      document.getElementById('bird-select').addEventListener('change', (e) => {
        const v = Number(e.target.value) || 0;
        this.engine.options.birdCount = v;
        document.getElementById('felt-sub-text').textContent = `大众场 · 144张含花牌 · ${v > 0 ? '扎鸟' + v + '张' : '不扎鸟'}`;
      });



      document.getElementById('btn-mode-review').addEventListener('click', () => this.enterReview());
      document.getElementById('btn-exit-review').addEventListener('click', () => this.archiveState ? this.returnToArchive() : this.setMode('play'));

      document.getElementById('btn-toggle-drawer').addEventListener('click', () => {
        this.setDrawerOpen(!this.drawerOpen);
      });
      document.getElementById('btn-close-drawer').addEventListener('click', () => {
        this.setDrawerOpen(false);
      });

      document.getElementById('tab-stats').addEventListener('click', () => this.setMode('play'));
      document.getElementById('tab-review').addEventListener('click', () => this.enterReview());

      document.getElementById('toggle-god-view').addEventListener('change', (e) => {
        this.godView = e.target.checked;
        this.render();
      });

      document.getElementById('btn-open-rules').addEventListener('click', () => {
        const dlg = document.getElementById('rules-dialog');
        if (!dlg.open) {
          this.engine.pause();
          dlg.addEventListener('close', () => this.engine.resume(), {once:true});
          dlg.showModal();
        }
      });

      document.getElementById('btn-clear-history').addEventListener('click', () => {
        if (!confirm('清空本机全部战绩和复盘记录？')) return;
        this.engine.sessionHistory = [];
        this.storageWarning = !saveStoredHistory([]);
        this.renderSessionStats();
      });

      const seek = i => {
        this.stopPlayback();
        this.reviewStepIdx = i;
        this.render();
      };
      document.getElementById('rev-seek').oninput = e => seek(Number(e.target.value));
      document.getElementById('btn-rev-prev').onclick = () => seek(this.reviewStepIdx - 1);
      document.getElementById('btn-rev-next').onclick = () => seek(this.reviewStepIdx + 1);
      document.getElementById('btn-rev-next-crit').onclick = () => {
        const {steps} = (this.archiveState || this.engine.state).reviewReport;
        for (let n = 1; n <= steps.length; n++) {
          const i = (this.reviewStepIdx + n) % steps.length;
          if (['critical','minor'].includes(steps[i].severity)) return seek(i);
        }
      };
      document.getElementById('rev-play').onclick = () => {
        if (this.playTimer) return this.stopPlayback();
        const {steps} = (this.archiveState || this.engine.state).reviewReport;
        if (this.reviewStepIdx === steps.length - 1) seek(0);
        document.getElementById('rev-play').textContent = 'Ⅱ 暂停';
        const advance = () => {
          const speed = Number(document.getElementById('rev-speed').value);
          const delay = steps[this.reviewStepIdx].severity ? 1900 : 880;
          this.playTimer = setTimeout(() => {
            let step = steps[++this.reviewStepIdx];
            // The next recorded move already shows this discard. Keep the decision for manual seeking.
            const move = steps[this.reviewStepIdx + 1];
            if (step.matchesBest && move?.type === 'move' && move.seat === 0 &&
                move.tag === '打出' && move.tile === step.chosenTile) {
              step = steps[++this.reviewStepIdx];
            }
            if (step.type === 'final' || step.severity === 'critical') this.stopPlayback();
            this.render();
            if (this.playTimer) advance();
          }, delay / speed);
        };
        advance();
      };

      const nextHand = () => {
        this.setMode('play');
        this.setDrawerOpen(false);
        this.engine.startNewHand();
      };
      document.getElementById('next-hand').onclick = nextHand;
      const settlementDlg = document.getElementById('settlement-dialog');
      settlementDlg.addEventListener('close', () => {
        const val = settlementDlg.returnValue;
        settlementDlg.returnValue = '';
        if (val === 'review') {
          this.enterReview();
        } else if (val === 'next') {
          nextHand();
        }
      });
    },

    stopPlayback() {
      clearTimeout(this.playTimer);
      this.playTimer = null;
      document.getElementById('rev-play').textContent = '▶ 播放';
    },

    moveLabel(step) {
      if (step.matchesBest) return step.chosenLabel;
      if (step.type !== 'move') return step.tag;
      const secret = !this.godView && step.seat !== 0 && ['摸牌','补牌','暗杠'].includes(step.tag);
      const tile = secret || step.tile == null ? '' : ' ' + Tiles.tileName(step.tile);
      return ['你','下家','对家','上家'][step.seat] + ' ' + step.tag + tile;
    },

    setMode(mode) {
      this.stopPlayback();
      this.mode = mode;
      document.getElementById('tab-stats').classList.toggle('active', mode === 'play');
      document.getElementById('tab-review').classList.toggle('active', mode === 'review');
      document.getElementById('sidebar-play').classList.toggle('hidden', mode !== 'play');
      document.getElementById('sidebar-review').classList.toggle('hidden', mode !== 'review');
      document.getElementById('review-banner').classList.toggle('hidden', mode !== 'review');
      if (mode === 'review') {
        this.setDrawerOpen(true);
      }
      this.render();
    },

    enterReview() {
      const rep = (this.archiveState || this.engine.state)?.reviewReport;
      if (!rep || rep.steps.length === 0) return;
      this.reviewStepIdx = 0;
      this.setMode('review');
    },

    render() {
      const state = this.archiveState || this.engine.state;
      if (!state) return;

      document.getElementById('next-hand').classList.toggle('hidden', this.mode !== 'play' || state.phase !== 'ENDED');
      const hasReport = Boolean(state.reviewReport && state.reviewReport.steps.length > 0);
      document.getElementById('btn-mode-review').disabled = !hasReport;
      document.getElementById('tab-review').disabled = !hasReport;

      if (this.mode === 'review' && hasReport) {
        const step = state.reviewReport.steps[this.reviewStepIdx] || state.reviewReport.steps[0];
        this.renderTableFromSnapshot(step.snapshot, step);
        this.renderReviewSidebar(state.reviewReport, step);
      } else {
        this.renderTableFromState(state);
        this.renderPlaySidebar(state);
      }
    },

    renderTableFromState(state) {
      this.renderHudAndCompass(
        state.roundWind,
        state.handNumber,
        state.wall.length,
        state.turn,
        state.currentPlayer,
        this.getLiveStatusText(state),
        state.players
      );
      const revealAll = state.phase === 'ENDED';

      for (let i = 0; i < 4; i++) {
        const p = state.players[i];
        this.renderSeatMeta(i, p, state.dealerIdx === i, state.currentPlayer === i && state.phase !== 'ENDED');
        this.renderMelds(i, p.melds, revealAll);
        this.renderRiver(i, p.discards, state.lastDiscard && state.lastDiscard.playerIdx === i);

        if (i === 0) {
          this.renderHumanHand(p.hand, state.phase === 'PLAYER_DISCARD', state.lastDrawnTile, null);
        } else {
          this.renderOpponentHand(i, p.hand, revealAll);
        }
      }

      this.renderActionBar(state);
      root.Mojia.effects.showClock(state);
    },

    renderTableFromSnapshot(snap, step) {
      const actor = step.seat ?? (step.type === "final" ? -1 : 0);
      document.getElementById('review-step-label').textContent = step.title + " · " + this.moveLabel(step);
      this.renderHudAndCompass(
        snap.roundWind,
        (this.archiveState || this.engine.state).handNumber,
        snap.wallRemaining,
        snap.turn,
        actor,
        '复盘中',
        snap.players
      );

      for (let i = 0; i < 4; i++) {
        const p = snap.players[i];
        this.renderSeatMeta(i, p, snap.dealerIdx === i, i === actor);
        this.renderMelds(i, p.melds, this.godView);
        this.renderRiver(i, p.discards, snap.lastDiscard && snap.lastDiscard.playerIdx === i);

        if (i === 0) {
          this.renderHumanHand(p.hand, false, null, step);
        } else {
          this.renderOpponentHand(i, p.hand, this.godView);
        }
      }

      document.getElementById('action-bar').innerHTML = '';
      if (step.type === 'move') {
        const target = {'摸牌':'hand-', '补牌':'hand-', '打出':'river-', '碰':'melds-', '吃':'melds-', '明杠':'melds-', '暗杠':'melds-'}[step.tag];
        if (target) document.getElementById(target + actor).lastElementChild?.classList.add('replay-change');
      }
    },

    getLiveStatusText(state) {
      if (state.phase === 'PLAYER_DISCARD') return '请出牌';
      if (state.phase === 'PLAYER_CLAIM') return '可操作';
      if (state.phase === 'ENDED') return '已结束';
      return `第${state.turn}巡`;
    },

    renderHudAndCompass(roundWind, handNum, wallLeft, turn, activePlayerIdx, statusText, players) {
      const walls = document.getElementById('walls');
      if (walls.dataset.count !== String(wallLeft)) {
        walls.dataset.count = wallLeft;
        // Each wall holds 18 stacks of two. The last stack may be half full.
        walls.innerHTML = ['left', 'bottom', 'right', 'top'].map((side, i) => {
          const count = Math.min(36, Math.max(0, wallLeft - i * 36));
          return '<div class="wall ' + side + '">' + '<i></i>'.repeat(Math.floor(count / 2))
            + (count % 2 ? '<i class="single"></i>' : '') + '</div>';
        }).join('');
        // Keep the vanishing point fixed as stacks disappear from the right.
        walls.querySelectorAll('.bottom i').forEach((stack, index) => {
          stack.style.setProperty('--offset', (8.5 - index) / 8.5);
        });
      }
      document.getElementById('hud-wall-count').textContent = String(wallLeft);
      document.getElementById('hud-round-text').textContent = `${Tiles.seatWindName(roundWind)}局 · 第${handNum}局`;
      document.getElementById('hub-turn-num').textContent = String(turn).padStart(2, '0');
      document.getElementById('hub-status').textContent = statusText;

      for (let i = 0; i < 4; i++) {
        const dirEl = document.getElementById(`cdir-${i}`);
        if (dirEl) {
          dirEl.textContent = Tiles.seatWindName(players[i].seatWind);
          dirEl.classList.toggle('active', i === activePlayerIdx);
        }
      }
    },

    renderSeatMeta(idx, player, isDealer, isActive) {
      document.getElementById(`seat-${idx}`).classList.toggle('active-turn', isActive);
      document.getElementById(`wind-${idx}`).textContent = Tiles.seatWindName(player.seatWind);
      document.getElementById(`dealer-${idx}`).classList.toggle('hidden', !isDealer);
      document.getElementById(`score-${idx}`).textContent = String(player.score);
      const flEl = document.getElementById(`flowers-${idx}`);
      flEl.textContent = player.flowers.length > 0 ? `🌸×${player.flowers.length}` : '';
    },

    renderOpponentHand(idx, hand, reveal) {
      const container = document.getElementById(`hand-${idx}`);
      container.innerHTML = '';
      for (let i = 0; i < hand.length; i++) {
        container.appendChild(createTileEl(hand[i], { size: 'sm', faceDown: !reveal }));
      }
    },

    renderHumanHand(hand, canDiscard, lastDrawnTile, reviewStep) {
      const container = document.getElementById('hand-0');
      container.innerHTML = '';

      let revChosenTile = null;
      let revBestTile = null;
      if (reviewStep?.type === 'discard' && !reviewStep.matchesBest && reviewStep.candidates?.length) {
        revBestTile = reviewStep.recommendedLabel.startsWith('推荐切') ? reviewStep.candidates[0].tile : null;
        const chosenIdx = hand.findIndex((t) => `切 ${Tiles.tileName(t)}` === reviewStep.chosenLabel);
        if (chosenIdx >= 0) revChosenTile = hand[chosenIdx];
      }

      let markedChosen = false;
      let markedBest = false;

      hand.forEach((tile, idx) => {
        const isLastDrawn = canDiscard && lastDrawnTile !== null && idx === hand.length - 1;
        let isRevChosen = false;
        let isRevBest = false;
        if (reviewStep && revChosenTile !== null && !markedChosen && tile === revChosenTile) {
          isRevChosen = true;
          markedChosen = true;
        }
        if (reviewStep && revBestTile !== null && !markedBest && tile === revBestTile && revBestTile !== revChosenTile) {
          isRevBest = true;
          markedBest = true;
        }

        const el = createTileEl(tile, {
          size: 'lg',
          clickable: canDiscard,
          selected: canDiscard && idx === this.selectedHandIndex,
          drawnGap: isLastDrawn,
          revChosen: isRevChosen,
          revBest: isRevBest
        });

        // The button stays in its slot; only its inner face lifts or slides.
        const face = document.createElement('span');
        face.className = 'hand-face';
        face.append(el.firstElementChild);
        el.append(face);
        if (canDiscard) {
          el.setAttribute('aria-pressed', String(idx === this.selectedHandIndex));
          el.addEventListener('click', () => {
            root.Mojia.effects.select();
            if (this.selectedHandIndex === idx) {
              this.selectedHandIndex = -1;
              this.engine.humanDiscard(tile);
              return;
            }
            const prev = container.children[this.selectedHandIndex];
            if (prev) {
              prev.classList.remove('selected');
              prev.setAttribute('aria-pressed', 'false');
            }
            this.selectedHandIndex = idx;
            el.classList.add('selected');
            el.setAttribute('aria-pressed', 'true');
          });
        }
        container.appendChild(el);
      });
    },

    renderMelds(idx, melds, revealAll) {
      const container = document.getElementById(`melds-${idx}`);
      container.innerHTML = '';
      for (const m of melds) {
        const grp = document.createElement('div');
        grp.className = 'meld-group';
        let tiles = [];
        if (m.type === 'chi') tiles = [m.tile, m.tile + 1, m.tile + 2];
        else if (m.type === 'pon') tiles = [m.tile, m.tile, m.tile];
        else tiles = [m.tile, m.tile, m.tile, m.tile];

        // A sideways tile identifies a called tile. Older chi records lack this field.
        const called = m.type === 'chi' ? tiles.indexOf(m.claimed) :
          m.from == null ? -1 : [0, tiles.length - 1, 1, 0][(m.from - idx + 4) % 4];
        tiles.forEach((t, ti) => {
          const hideAnKong = m.type === 'ankong' && idx !== 0 && !revealAll;
          const el = createTileEl(t, {size:'sm', faceDown:hideAnKong});
          if (ti === called && (idx === 0 || idx === 2)) el.classList.add('called');
          grp.appendChild(el);
        });
        container.appendChild(grp);
      }
    },

    renderRiver(idx, discards, hasLastDiscard) {
      const container = document.getElementById(`river-${idx}`);
      container.innerHTML = '';
      discards.forEach((t, i) => {
        const isLast = hasLastDiscard && i === discards.length - 1;
        const el = createTileEl(t, {size:'sm', lastDiscard:isLast});
        el.style.setProperty('--order', i);
        container.appendChild(el);
      });
    },

    renderActionBar(state) {
      const bar = document.getElementById('action-bar');
      bar.innerHTML = '';

      if (state.phase === 'PLAYER_DISCARD' && state.pendingSelfActions) {
        const sa = state.pendingSelfActions;
        if (sa.canHu) {
          bar.appendChild(this.makeMedallion('胡', 'med-hu', false, () => this.engine.humanSelfHu()));
        }
        for (const t of sa.anKongs) {
          bar.appendChild(this.makeMedallion(`暗杠 ${Tiles.tileName(t)}`, 'med-kong', true, () => this.engine.humanAnKong(t)));
        }
        for (const t of sa.buKongs) {
          bar.appendChild(this.makeMedallion(`补杠 ${Tiles.tileName(t)}`, 'med-kong', true, () => this.engine.humanBuKong(t)));
        }
      } else if (state.phase === 'PLAYER_CLAIM' && state.pendingClaim) {
        const c = state.pendingClaim;
        if (c.canHu) {
          bar.appendChild(this.makeMedallion('胡', 'med-hu', false, () => this.engine.humanClaim('hu')));
        }
        if (c.canKong) {
          bar.appendChild(this.makeMedallion('杠', 'med-kong', false, () => this.engine.humanClaim('kong')));
        }
        if (c.canPon) {
          bar.appendChild(this.makeMedallion('碰', 'med-pon', false, () => this.engine.humanClaim('pon')));
        }
        c.chiOptions.forEach((opt, i) => {
          const label = c.chiOptions.length > 1
            ? `吃 ${Tiles.tileName(opt.startTile)}-${Tiles.tileName(opt.startTile + 2)}`
            : '吃';
          bar.appendChild(this.makeMedallion(label, 'med-chi', c.chiOptions.length > 1, () => this.engine.humanClaim('chi', i)));
        });
        bar.appendChild(this.makeMedallion('过', 'med-pass', true, () => this.engine.humanClaim('pass')));
      }
    },

    makeMedallion(text, cls, isSubText, onClick) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn-medallion ${cls}${isSubText ? ' sub-text' : ''}`;
      btn.textContent = text;
      btn.addEventListener('click', onClick);
      return btn;
    },

    renderPlaySidebar(state) {
      const logUl = document.getElementById('action-log');
      logUl.innerHTML = '';
      for (const line of state.actionLog.slice(0, 18)) {
        const li = document.createElement('li');
        li.textContent = line;
        logUl.appendChild(li);
      }
      this.renderSessionStats();
    },

    renderSessionStats() {
      const hist = this.engine.sessionHistory;
      document.getElementById('btn-clear-history').disabled = !hist.length;
      document.getElementById('stat-hands').textContent = String(hist.length);
      if (hist.length === 0) {
        document.getElementById('stat-avg-score').textContent = '-';
        document.getElementById('stat-critical').textContent = '0';
        document.getElementById('weakness-tags').innerHTML = '';
        document.getElementById('history-list').innerHTML = '打完一局后，这里会显示成绩。';
        return;
      }

      const avg = Math.round(hist.reduce((s, h) => s + h.score, 0) / hist.length);
      const totalCrit = hist.reduce((s, h) => s + h.criticalCount, 0);
      document.getElementById('stat-avg-score').textContent = `${avg}分`;
      document.getElementById('stat-critical').textContent = String(totalCrit);

      const tagMap = {};
      for (const h of hist) {
        for (const [k, v] of Object.entries(h.tagCounts || {})) {
          tagMap[k] = (tagMap[k] || 0) + v;
        }
      }
      const tagsEl = document.getElementById('weakness-tags');
      tagsEl.innerHTML = '';
      Object.entries(tagMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .forEach(([tag, cnt]) => {
          const span = document.createElement('span');
          span.className = 'weak-tag';
          span.textContent = tag;
          const count = document.createElement("b");
          count.textContent = cnt + " 次";
          span.append(count);
          tagsEl.appendChild(span);
        });

      const listEl = document.getElementById('history-list');
      listEl.innerHTML = '';
      hist.slice().reverse().slice(0, 10).forEach((h) => {
        const row = document.createElement('div');
        row.className = 'history-row';
        const deltaCls = h.delta > 0 ? 'delta-pos' : (h.delta < 0 ? 'delta-neg' : '');
        const deltaStr = h.delta > 0 ? `+${h.delta}` : String(h.delta);
        for (const value of ['第' + h.handNumber + '局', h.result, h.score, h.criticalCount, deltaStr]) {
          const cell = document.createElement('span');
          cell.textContent = value;
          row.append(cell);
        }
        row.lastElementChild.className = deltaCls;
        listEl.appendChild(row);
      });

    },

    renderReviewSidebar(rep, step) {
      document.getElementById('rev-score').textContent = `${rep.score} 分`;

      const seek = document.getElementById('rev-seek');
      seek.max = rep.steps.length - 1;
      seek.value = this.reviewStepIdx;
      document.getElementById('rev-index').textContent = (this.reviewStepIdx + 1) + ' / ' + rep.steps.length;
      const tb = document.getElementById('rev-timing-box');
      document.getElementById('btn-rev-prev').disabled = this.reviewStepIdx === 0;
      document.getElementById('btn-rev-next').disabled = this.reviewStepIdx === rep.steps.length - 1;
      document.getElementById('btn-rev-next-crit').disabled = !rep.criticalCount && !rep.minorCount;
      const row = this.archiveState?.row || this.engine.sessionHistory.at(-1);
      const number = (this.archiveState || this.engine.state).handNumber;
      document.getElementById('rev-round').textContent = '第 ' + number + ' 局 · 复盘';
      tb.textContent = row?.handNumber === number ? row.result + '　' + (row.delta > 0 ? '+' : '') + row.delta +
        (row.playedAt ? '　' + new Date(row.playedAt).toLocaleString('zh-CN',{month:'2-digit', day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '') : '';
      document.getElementById('rev-summary-stats').innerHTML = `
        <div class="stat-item"><span>总决策</span><strong>${rep.totalSteps}</strong></div>
        <div class="stat-item"><span>关键失误</span><strong >${rep.criticalCount}</strong></div>
        <div class="stat-item"><span>小瑕疵</span><strong >${rep.minorCount}</strong></div>
      `;

      const chipsEl = document.getElementById('rev-critical-chips');
      chipsEl.innerHTML = '';
      const flagged = rep.steps
        .map((s, idx) => ({ s, idx }))
        .filter((x) => x.s.severity === 'critical' || x.s.severity === 'minor');

      if (flagged.length === 0) {
        chipsEl.textContent = '本局没有发现明显失误。';
      } else {
        flagged.forEach(({ s, idx }) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `crit-chip ${s.severity === 'minor' ? 'minor' : ''} ${idx === this.reviewStepIdx ? 'active' : ''}`;
          btn.textContent = '第' + s.turn + '巡　' + s.tag;
          if (s.type === 'discard') {
            const tile = s.snapshot.players[0].hand.find(t => '切 ' + Tiles.tileName(t) === s.chosenLabel);
            if (tile != null) btn.prepend(createTileEl(tile));
          }
          btn.addEventListener('click', () => {
            this.stopPlayback();
            this.reviewStepIdx = idx;
            this.render();
          });
          chipsEl.appendChild(btn);
        });
      }

      const detail = document.getElementById('rev-step-detail');
      if (step.matchesBest) {
        detail.textContent = step.title + ' · ' + step.chosenLabel;
        return;
      }
      if (step.type === 'move') {
        detail.replaceChildren();
        const label = document.createElement('strong');
        label.textContent = step.title + ' · ' + this.moveLabel(step);
        if (step.tile != null && this.moveLabel(step).endsWith(Tiles.tileName(step.tile))) {
          label.prepend(createTileEl(step.tile));
        }
        detail.append(label);
        const next = rep.steps.slice(this.reviewStepIdx + 1).find(s => s.severity === 'critical');
        const hint = document.createElement('div');
        hint.textContent = next ? '第 ' + next.turn + ' 巡有关键失误，届时自动暂停。' : '本局剩余步骤没有关键失误。';
        detail.append(hint);
        return;
      }
      if (step.type === 'final') {
        detail.textContent = '终局 · ' + step.tag + '　' + step.snapshot.players.map(p => p.name + ' ' + p.score).join('　');
        return;
      }
      const sevLabel = { critical: '关键复盘点', minor: '小瑕疵', perfect: '最佳选择', ok: '可接受' }[step.severity] || step.severity;
      let html = `
        <div>
          <span class="sev-pill sev-${step.severity}">${sevLabel} · ${step.tag}</span>
          <strong style="margin-left:6px">${step.title}</strong>
          <span style="float:right;color:var(--text-muted);font-size:11px">${this.reviewStepIdx + 1} / ${rep.steps.length}</span>
        </div>
        <div class="compare-box">
          <div class="compare-col"><small>你的实战选择（红框）</small><strong>${step.chosenLabel}</strong></div>
          <div class="compare-col"><small>复盘推荐（绿框）</small><strong style="color:var(--ok)">${step.recommendedLabel}</strong></div>
        </div>
        <div style="line-height:1.55;color:#d6eef2">${step.reasons.map((r) => `<div>• ${r}</div>`).join('')}</div>
      `;

      if (step.type === 'discard' && step.candidates && step.candidates.length > 0) {
        html += `<table class="cand-table"><thead><tr><th>候选切牌</th><th>向听</th><th>有效进张</th></tr></thead><tbody>`;
        if (!step.candidates.some(c => '切 ' + Tiles.tileName(c.tile) === step.chosenLabel)) {
          html += '<tr><td>实战 ' + step.chosenLabel + '</td><td>' + step.chosenShanten + '向听</td><td>' + step.chosenUkeire + ' 张</td></tr>';
        }
        for (const c of step.candidates) {
          html += `<tr><td>${Tiles.tileName(c.tile)}</td><td>${c.shanten === 0 ? '听牌' : c.shanten + '向听'}</td><td>${c.ukeireCount} 张</td></tr>`;
        }
        html += `</tbody></table>`;
      }

      detail.innerHTML = html;
    },

    openSettlementModal() {
      const state = this.engine.state;
      const set = state.settlement;
      const rep = state.reviewReport;
      const body = document.getElementById('settlement-body');
      const title = document.getElementById('settlement-title');
      title.textContent = '第 ' + state.handNumber + ' 局 · ' + (set.type === 'DRAW' ? '流局' : set.winnerIdx === 0 ? '你胡了' : '本局结算');
      const delta = set.deltas[0];
      let html = '<div class="round-result"><span>' + set.winDesc + '</span><b>' +
        (delta > 0 ? '+' : '') + delta + ' 分</b></div>';
      if (set.type === 'WIN') {
        const winner = state.players[set.winnerIdx];
        const tiles = winner.hand.slice();
        const melds = winner.melds.map(({type,tile}) => {
          const group = type === 'chi' ? [tile,tile+1,tile+2] : Array(type === 'pon' ? 3 : 4).fill(tile);
          return '<span>' + group.map(t => createTileEl(t).outerHTML).join('') + '</span>';
        }).join('');
        const winning = tiles.lastIndexOf(set.winTile);
        if (winning !== -1) tiles.splice(winning,1);
        html += '<div class="winning-tiles" aria-label="胡牌手牌">' + melds +
          Tiles.sortTiles(tiles).concat(set.winTile).map(t => createTileEl(t).outerHTML).join('') + '</div>';
        const fansHtml = set.scoreResult.fans
          .map((f) => `<span class="fan-chip">${f.name} +${f.fan}番</span>`)
          .join('');
        html += `<div><strong>番型明细（合计 ${set.scoreResult.totalFan} 番）：</strong><div class="fan-list" style="margin-top:6px">${fansHtml}</div></div>`;

        if (set.birdInfo && set.birdInfo.birds.length > 0) {
          const birdNames = set.birdInfo.birds
            .map((b) => `<span class="fan-chip" style="${b.hit ? 'border-color:#ff6b6b;color:#fecaca' : 'opacity:0.65'}">${Tiles.tileName(b.tile)}${b.hit ? ' (中鸟!)' : ''}</span>`)
            .join('');
          html += `<div class="bird-row"><strong>扎鸟结果：</strong>${birdNames}${set.birdInfo.hits > 0 ? `<span class="bird-hit-badge">中 ${set.birdInfo.hits} 鸟 · 赢分 ×${1 + set.birdInfo.hits}</span>` : '<span style="font-size:12px;color:var(--text-muted)">未中鸟</span>'}</div>`;
        }
      }

      html += `<table class="cand-table"><thead><tr><th>玩家</th><th>本局变动</th><th>当前总分</th></tr></thead><tbody>`;
      state.players.forEach((p, idx) => {
        const d = set.deltas[idx];
        const cls = d > 0 ? 'delta-pos' : (d < 0 ? 'delta-neg' : '');
        html += `<tr><td>${p.name}${idx === set.dealerIdx ? ' (庄)' : ''}</td><td class="${cls}">${d > 0 ? '+' + d : d}</td><td>${p.score}</td></tr>`;
      });
      html += `</tbody></table>`;

      html += '<div class="round-note">复盘评分 ' + rep.score + ' 分　·　关键失误 ' + rep.criticalCount + ' 处</div>';
      body.innerHTML = html;

      const dlg = document.getElementById('settlement-dialog');
      if (!dlg.open) dlg.showModal();
    }
  };

  window.addEventListener('DOMContentLoaded', () => ui.init());
})(window);

