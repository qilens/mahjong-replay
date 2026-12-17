(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let context, enabled = true, voice, beat = 0;
  let landingTimer, lastDiscard, previousMelds = [], timer, deadline;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function note(hz, volume, duration, delay = 0, type = 'sine') {
    if (!enabled || context?.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + .004);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  function clack(volume = .1) {
    note(845, volume, .065, 0, 'triangle');
    note(2160, volume * .6, .036);
    note(590, volume * .7, .09, .025, 'triangle');
  }

  const melody = [76,74,71,0,69,71,74,0,67,69,71,74,76,0,74,0,
    71,69,67,0,64,67,69,0,74,71,69,67,69,0,0,0];
  function music() {
    if (!enabled || document.hidden || context?.state !== 'running') return;
    const pitch = melody[beat % melody.length];
    if (pitch) note(440 * 2 ** ((pitch - 69) / 12), voice ? .012 : .023, .58, 0, 'triangle');
    if (!(beat % 4)) note([131,147,123,110,98,131,147,110][beat % 32 / 4], voice ? .019 : .035, .85);
    beat++;
  }

  // Let a short tile call finish before a following claim. Keep only the latest pending cue.
  let pendingVoice = null;
  function stopCalls() {
    pendingVoice = null;
    if (voice) {
      voice.onended = voice.onerror = null;
      voice.pause();
      voice = null;
    }
  }

  function announce(id) {
    if (!enabled || !context) return;
    if (voice) {
      pendingVoice = id;
      return;
    }
    const clip = new Audio('src/voice/' + id + '.mp3');
    voice = clip;
    clip.volume = .88;
    const finish = () => {
      if (voice !== clip) return;
      voice = null;
      const next = pendingVoice;
      pendingVoice = null;
      if (next !== null) announce(next);
    };
    clip.onended = clip.onerror = finish;
    clip.play().catch(finish);
  }

  let engine;
  function init(game) {
    engine = game;
    const button = $('sound');
    try { enabled = localStorage.getItem('mj.sound') !== 'off'; } catch {}
    function sync() {
      button.setAttribute('aria-pressed', String(enabled));
      button.title = enabled ? '静音' : '开启游戏声音';
      if (!enabled) { stopCalls(); context?.suspend(); }
    }
    function unlock() {
      if (!enabled || !window.AudioContext) return;
      context ??= new AudioContext();
      if (context.state !== 'running') context.resume();
    }
    sync();
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    button.onclick = () => {
      enabled = !enabled;
      sync();
      unlock();
      try { localStorage.setItem('mj.sound', enabled ? 'on' : 'off'); } catch {}
    };
    setInterval(music, 295);
  }

  function animate(el, frames, duration, delay = 0) {
    if (!el || reduced.matches) return;
    el.animate(frames, {duration, delay, fill:'backwards', easing:'cubic-bezier(.22,.7,.35,1)'});
  }

  function flourish(seat, label, sound) {
    clearTimeout(landingTimer);
    announce(sound);
    if (sound === 35) {
      clack(.16);
      note(144,.14,.17,0,'triangle');
    } else {
      [659, 988, 1318].forEach((hz,i) => note(hz,.055,.42,i*.063));
    }
    const mark = document.createElement('div');
    mark.className = 'claim-flash seat-' + seat;
    mark.textContent = label;
    document.querySelector('.hm-table').append(mark);
    animate(mark, [
      {opacity:0,scale:2.1,rotate:'-18deg'},
      {opacity:1,scale:.92,offset:.22},
      {scale:1.1,offset:.42},
      {opacity:1,scale:1,offset:.76},
      {opacity:0,scale:1.25}
    ], 900);
    setTimeout(() => mark.remove(), 900);
  }

  function discard({playerIdx, tile}) {
    const target = $('river-' + playerIdx).lastElementChild;
    if (!target) return;
    const from = ['translate(20%,450%)','translateY(580%)','translateY(340%)','translateY(580%)'][playerIdx];
    animate(target, [
      {transform:from+' rotate(-12deg) scale(1.6)',opacity:0},
      {opacity:1,offset:.18},
      {transform:'scale(1.12)',offset:.76},
      {transform:'scale(.94)',offset:.87},
      {transform:'none'}
    ], 315);
    clearTimeout(landingTimer);
    landingTimer = setTimeout(() => {
      clack(.18);
      announce(tile);
    }, reduced.matches ? 0 : 190);
  }

  function showClock(state) {
    if (document.body.classList.contains('replaying') || $('lobby').open || $('rules-dialog').open) return;
    if (!deadline || state.phase === 'ENDED') return;
    const end = state.phase === 'PLAYER_DISCARD' && engine?.pendingAction ? engine.due : deadline;
    const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $('hub-turn-num').textContent = seconds ? String(seconds).padStart(2,'0') : '—';
    if (!seconds) clearInterval(timer);
  }

  function update(state, event) {
    clearInterval(timer);
    if (event === 'handStart') {
      clearTimeout(landingTimer);
      stopCalls();
      document.querySelectorAll('.claim-flash').forEach(el => el.remove());
      lastDiscard = null;
      previousMelds = [];
      deadline = null;
      return;
    }
    if (event === 'handEnd') {
      const result = state.settlement;
      if (result.type === 'WIN') flourish(result.winnerIdx, result.isSelfDraw ? '自摸' : '胡', result.isSelfDraw ? 38 : 37);
      else flourish(0,'流局',39);
      return;
    }
    deadline = Date.now() + (state.phase === 'PLAYER_CLAIM' ? 15000 : 8000);
    showClock(state);
    timer = setInterval(() => showClock(state), 250);
    if (state.lastDiscard && state.lastDiscard !== lastDiscard) discard(state.lastDiscard);
    lastDiscard = state.lastDiscard;
    if (!previousMelds.length) {
      [...$('hand-0').children].forEach((el,i) =>
        animate(el.firstElementChild,[{translate:'0 110%',opacity:0},{translate:'0 0',opacity:1}],250,i*25));
    } else if (state.lastDrawnTile != null && event === 'stateChange' && state.phase !== 'PLAYER_CLAIM') {
      const drawn = $('hand-' + state.currentPlayer).lastElementChild;
      animate(state.currentPlayer === 0 ? drawn?.firstElementChild : drawn,
        [{translate:'70% -68%',rotate:'10deg',opacity:0},{translate:'0 0',opacity:1}],300);
      clack(.05);
    }
    previousMelds = state.players.map((player,i) => {
      const types = player.melds.map(m => m.type);
      const changed = types.findIndex((type,j) => type !== previousMelds[i]?.[j]);
      if (changed >= 0) {
        const type = types[changed];
        const [label,id] = type === 'chi' ? ['吃',34] : type === 'pon' ? ['碰',35] : ['杠',36];
        flourish(i,label,id);
        animate($('melds-' + i).children[changed],
          [{translate:'-30% -90%',scale:1.45,filter:'brightness(3)'},{translate:'0 0',scale:1,filter:'none'}],440);
      }
      return types;
    });
  }
  window.Mojia.effects = {init,update,showClock,select:() => clack(.065)};
})();

