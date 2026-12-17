(function (root) {
  'use strict';

  const SUIT_WAN = 0; // 0..8  (一万..九万)
  const SUIT_TONG = 1; // 9..17 (一筒..九筒)
  const SUIT_TIAO = 2; // 18..26 (一条..九条)
  const SUIT_WIND = 3; // 27..30 (东南西北)
  const SUIT_DRAGON = 4; // 31..33 (中发白)
  const SUIT_FLOWER = 5; // 34..41 (春夏秋冬梅兰竹菊)

  const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const WIND_NAMES = ['东', '南', '西', '北'];
  const DRAGON_NAMES = ['中', '发', '白'];
  const FLOWER_NAMES = ['春', '夏', '秋', '冬', '梅', '兰', '竹', '菊'];

  function isFlower(id) {
    return id >= 34 && id <= 41;
  }

  function isSuit(id) {
    return id >= 0 && id <= 26;
  }

  function isHonor(id) {
    return id >= 27 && id <= 33;
  }

  function isWind(id) {
    return id >= 27 && id <= 30;
  }

  function isDragon(id) {
    return id >= 31 && id <= 33;
  }

  function isTerminal(id) {
    if (!isSuit(id)) return false;
    const r = id % 9;
    return r === 0 || r === 8;
  }

  function isTerminalOrHonor(id) {
    return isTerminal(id) || isHonor(id);
  }

  function getSuit(id) {
    if (id < 9) return SUIT_WAN;
    if (id < 18) return SUIT_TONG;
    if (id < 27) return SUIT_TIAO;
    if (id < 31) return SUIT_WIND;
    if (id < 34) return SUIT_DRAGON;
    return SUIT_FLOWER;
  }

  function getRank(id) {
    if (isSuit(id)) return (id % 9) + 1; // 1..9
    if (isWind(id)) return id - 27; // 0..3
    if (isDragon(id)) return id - 31; // 0..2
    return id - 34; // 0..7
  }

  function tileName(id) {
    if (id < 0 || id > 41) return '?';
    if (id < 9) return CN_NUM[id] + '万';
    if (id < 18) return CN_NUM[id - 9] + '筒';
    if (id < 27) return CN_NUM[id - 18] + '条';
    if (id < 31) return WIND_NAMES[id - 27] + '风';
    if (id < 34) return DRAGON_NAMES[id - 31];
    return FLOWER_NAMES[id - 34];
  }

  function tileShort(id) {
    if (id < 0 || id > 41) return { top: '?', bottom: '', cls: '' };
    if (id < 9) return { top: CN_NUM[id], bottom: '萬', cls: 'tile-wan' };
    if (id < 18) return { top: String(id - 9 + 1), bottom: '筒', cls: 'tile-tong' };
    if (id < 27) return { top: String(id - 18 + 1), bottom: '条', cls: 'tile-tiao' };
    if (id < 31) return { top: WIND_NAMES[id - 27], bottom: '', cls: 'tile-wind' };
    if (id === 31) return { top: '中', bottom: '', cls: 'tile-zhong' };
    if (id === 32) return { top: '發', bottom: '', cls: 'tile-fa' };
    if (id === 33) return { top: '白', bottom: '', cls: 'tile-bai' };
    return { top: FLOWER_NAMES[id - 34], bottom: '花', cls: 'tile-flower' };
  }

  function createFullDeck() {
    const deck = [];
    // 0..33: 4 copies each = 136 tiles
    for (let id = 0; id < 34; id++) {
      for (let c = 0; c < 4; c++) deck.push(id);
    }
    // 34..41: 8 flower tiles = 144 total
    for (let f = 34; f <= 41; f++) {
      deck.push(f);
    }
    return deck;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function sortTiles(tiles) {
    return tiles.slice().sort((a, b) => a - b);
  }

  function toCounts(tiles) {
    const counts = new Int8Array(34);
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      if (t >= 0 && t < 34) counts[t]++;
    }
    return counts;
  }

  function seatWindName(windIdx) {
    return WIND_NAMES[((windIdx % 4) + 4) % 4];
  }

  const Tiles = {
    SUIT_WAN,
    SUIT_TONG,
    SUIT_TIAO,
    SUIT_WIND,
    SUIT_DRAGON,
    SUIT_FLOWER,
    WIND_NAMES,
    DRAGON_NAMES,
    FLOWER_NAMES,
    isFlower,
    isSuit,
    isHonor,
    isWind,
    isDragon,
    isTerminal,
    isTerminalOrHonor,
    getSuit,
    getRank,
    tileName,
    tileShort,
    createFullDeck,
    shuffle,
    sortTiles,
    toCounts,
    seatWindName
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Tiles;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.Tiles = Tiles;
  }
})(typeof window !== 'undefined' ? window : globalThis);
