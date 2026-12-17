(function (root) {
  'use strict';

  const CN_WAN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const WINDS = ['東', '南', '西', '北'];
  const FLOWERS = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];

  // Authentic concentric dot/circle SVG helper for 筒 (Dots)
  function dotCircle(cx, cy, r, color) {
    const inner = color === '#a81712' ? '#f8d7da' : (color === '#185623' ? '#d4edda' : '#dbeafe');
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.68).toFixed(1)}" fill="none" stroke="#ffffff" stroke-width="${(r * 0.16).toFixed(1)}" />
      <circle cx="${cx}" cy="${cy}" r="${(r * 0.32).toFixed(1)}" fill="${inner}" stroke="${color}" stroke-width="${(r * 0.12).toFixed(1)}" />
    `;
  }

  function renderTong(rank) {
    const R = '#a81712'; // Crimson red
    const G = '#185623'; // Jade green
    const B = '#202321'; // Deep navy
    let shapes = '';
    if (rank === 1) {
      shapes = `
        <circle cx="30" cy="42" r="20" fill="${G}" stroke="${B}" stroke-width="2" />
        <circle cx="30" cy="42" r="14.5" fill="none" stroke="#fff" stroke-width="2.2" stroke-dasharray="4 2.2" />
        <circle cx="30" cy="42" r="9.5" fill="${R}" stroke="#fff" stroke-width="1.6" />
        <circle cx="30" cy="42" r="3.5" fill="#fff" />
      `;
    } else if (rank === 2) {
      shapes = dotCircle(30, 24, 11.5, G) + dotCircle(30, 60, 11.5, B);
    } else if (rank === 3) {
      shapes = dotCircle(17, 20, 11, G) + dotCircle(30, 42, 9.5, R) + dotCircle(43, 64, 11, B);
    } else if (rank === 4) {
      shapes = dotCircle(19, 25, 10, B) + dotCircle(41, 25, 10, G)
        + dotCircle(19, 59, 10, G) + dotCircle(41, 59, 10, B);
    } else if (rank === 5) {
      shapes = dotCircle(17, 21, 8.8, B) + dotCircle(43, 21, 8.8, G)
        + dotCircle(30, 42, 9, R)
        + dotCircle(17, 63, 8.8, G) + dotCircle(43, 63, 8.8, B);
    } else if (rank === 6) {
      shapes = dotCircle(19, 19, 9.7, G) + dotCircle(41, 19, 9.7, G)
        + dotCircle(19, 44, 9.7, R) + dotCircle(41, 44, 9.7, R)
        + dotCircle(19, 64, 9.7, R) + dotCircle(41, 64, 9.7, R);
    } else if (rank === 7) {
      shapes = dotCircle(16, 17, 7.2, G) + dotCircle(30, 22, 7.2, G) + dotCircle(44, 27, 7.2, G)
        + dotCircle(19, 47, 8, R) + dotCircle(41, 47, 8, R)
        + dotCircle(19, 66, 8, R) + dotCircle(41, 66, 8, R);
    } else if (rank === 8) {
      shapes = dotCircle(19, 16, 8.8, B) + dotCircle(41, 16, 8.8, B)
        + dotCircle(19, 33, 8.8, B) + dotCircle(41, 33, 8.8, B)
        + dotCircle(19, 51, 8.8, B) + dotCircle(41, 51, 8.8, B)
        + dotCircle(19, 68, 8.8, B) + dotCircle(41, 68, 8.8, B);
    } else if (rank === 9) {
      const ys = [18, 42, 66];
      const xs = [15, 30, 45];
      const cols = [B, R, G];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          shapes += dotCircle(xs[c], ys[r], 7.1, cols[r]);
        }
      }
    }
    return `<svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">${shapes}</svg>`;
  }

  // Authentic bamboo stick helper for 条 (Bamboo)
  function stick(x, y, h, color, angle) {
    const w = 9;
    const tr = angle ? ` transform="rotate(${angle} ${x} ${y})"` : '';
    return `
      <g${tr}>
        <rect x="${(x - w / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${w}" height="${h}" rx="3.2" fill="${color}" />
        <line x1="${x}" y1="${(y - h / 2 + 3).toFixed(1)}" x2="${x}" y2="${(y + h / 2 - 3).toFixed(1)}" stroke="#ffffff" stroke-width="1.2" opacity="0.65" />
        <line x1="${(x - w / 2 + 0.6).toFixed(1)}" y1="${y}" x2="${(x + w / 2 - 0.6).toFixed(1)}" y2="${y}" stroke="#ffffff" stroke-width="1.5" />
      </g>
    `;
  }

  function renderTiao(rank) {
    const G = '#185623';
    const R = '#a81712';
    const B = G;
    let s = '';
    if (rank === 1) {
      // Iconic 幺鸡 (Bird)
      s = `
        <g fill="#165526" stroke="#12391e" stroke-linejoin="round">
          <path d="M23 23Q16 9 30 8Q43 8 38 24Q52 37 36 51L45 76L28 59L16 76L22 49Q9 35 23 23Z"/>
          <path fill="#fff6d9" d="M23 21Q30 27 37 21L39 38Q30 53 21 37Z"/>
          <path fill="#ab241a" d="M24 13Q30 6 36 13L30 18ZM26 20H34L30 25Z"/>
          <path d="M22 26L4 35L6 40L21 36M38 26L56 35L54 40L39 36"/>
          <path fill="none" stroke="#f9efd6" stroke-width="1.6" d="M25 46L20 67M31 46L40 68M11 35L17 33M43 33L49 35"/>
          <circle cx="26" cy="18" r="1.6"/><circle cx="34" cy="18" r="1.6"/>
          <circle cx="30" cy="34" r="4" fill="#b52b16"/>
        </g>      `;
    } else if (rank === 2) {
      s = stick(30, 26, 26, B) + stick(30, 58, 26, G);
    } else if (rank === 3) {
      s = stick(30, 24, 24, B) + stick(18, 58, 24, G) + stick(42, 58, 24, G);
    } else if (rank === 4) {
      s = stick(19, 26, 24, B) + stick(41, 26, 24, G) + stick(19, 58, 24, G) + stick(41, 58, 24, B);
    } else if (rank === 5) {
      s = stick(16, 24, 22, G) + stick(44, 24, 22, B)
        + stick(30, 42, 22, R)
        + stick(16, 60, 22, B) + stick(44, 60, 22, G);
    } else if (rank === 6) {
      s = stick(16, 25, 24, G) + stick(30, 25, 24, G) + stick(44, 25, 24, G)
        + stick(16, 59, 24, B) + stick(30, 59, 24, B) + stick(44, 59, 24, B);
    } else if (rank === 7) {
      s = stick(30, 17, 18, R)
        + stick(16, 42, 19, G) + stick(30, 42, 19, B) + stick(44, 42, 19, G)
        + stick(16, 65, 19, G) + stick(30, 65, 19, B) + stick(44, 65, 19, G);
    } else if (rank === 8) {
      // Classic M-shape + W-shape 8条
      s = '<path d="M13 13V34L30 16L47 34V13M13 71V50L30 68L47 50V71" fill="none" stroke="#185623" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 13V34L30 16L47 34V13M13 71V50L30 68L47 50V71" fill="none" stroke="#acc48a" stroke-width="1.4"/>';
    } else if (rank === 9) {
      const ys = [18, 42, 66];
      const xs = [16, 30, 44];
      for (let r = 0; r < 3; r++) {
        s += stick(xs[0], ys[r], 19, G);
        s += stick(xs[1], ys[r], 19, R);
        s += stick(xs[2], ys[r], 19, B);
      }
    }
    return `<svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">${s}</svg>`;
  }

  function renderWan(rank) {
    const num = CN_WAN[rank - 1];
    return `
      <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
        <text x="30" y="35" transform="translate(-9 6) scale(1.3 .83)" text-anchor="middle" font-size="40" font-weight="900" fill="#171715" font-family="'KaiTi','STKaiti','Songti SC','Microsoft YaHei',serif">${num}</text>
        <text x="30" y="73" transform="translate(-5.4 0) scale(1.18 1)" text-anchor="middle" font-size="44" font-weight="900" fill="#a81712" font-family="'KaiTi','STKaiti','Songti SC','Microsoft YaHei',serif">萬</text>
      </svg>
    `;
  }

  function renderHonor(id) {
    if (id >= 27 && id <= 30) {
      const ch = WINDS[id - 27];
      return `
        <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
          <text x="30" y="61" text-anchor="middle" font-size="55" font-weight="900" fill="#171715" font-family="'KaiTi','STKaiti','Songti SC','Microsoft YaHei',serif">${ch}</text>
        </svg>
      `;
    }
    if (id === 31) {
      // 红中
      return `
        <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
          <text x="30" y="61" text-anchor="middle" font-size="55" font-weight="900" fill="#a81712" font-family="'KaiTi','STKaiti','Songti SC','Microsoft YaHei',serif">中</text>
        </svg>
      `;
    }
    if (id === 32) {
      // 发财
      return `
        <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
          <text x="30" y="61" text-anchor="middle" font-size="55" font-weight="900" fill="#185623" font-family="'KaiTi','STKaiti','Songti SC','Microsoft YaHei',serif">發</text>
        </svg>
      `;
    }
    // 白板 (blue ornate frame)
    return `
      <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
        <rect x="11" y="12" width="38" height="60" rx="5" fill="none" stroke="#202220" stroke-width="3.6" />
        <rect x="16" y="17" width="28" height="50" rx="2.5" fill="none" stroke="#292924" stroke-width="1.4" />
      </svg>
    `;
  }

  function renderFlower(id) {
    const idx = id - 34;
    const ch = FLOWERS[idx] || '花';
    const isSeason = idx < 4;
    const col = isSeason ? '#a81712' : '#185623';
    return `
      <svg viewBox="0 0 60 84" class="tile-svg" aria-hidden="true">
        <text x="48" y="20" text-anchor="end" font-size="13" font-weight="800" fill="#b45309">${idx + 1}</text>
        <text x="30" y="55" text-anchor="middle" font-size="34" font-weight="900" fill="${col}" font-family="'KaiTi','STKaiti','Microsoft YaHei',serif">${ch}</text>
        <text x="30" y="75" text-anchor="middle" font-size="11" font-weight="700" fill="#92400e">花牌</text>
      </svg>
    `;
  }

  function renderTileSVG(id) {
    if (id >= 0 && id <= 8) return renderWan(id + 1);
    if (id >= 9 && id <= 17) return renderTong(id - 9 + 1);
    if (id >= 18 && id <= 26) return renderTiao(id - 18 + 1);
    if (id >= 27 && id <= 33) return renderHonor(id);
    if (id >= 34 && id <= 41) return renderFlower(id);
    return '';
  }

  const TileSvg = { renderTileSVG };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TileSvg;
  } else {
    root.Mojia = root.Mojia || {};
    root.Mojia.TileSvg = TileSvg;
  }
})(typeof window !== 'undefined' ? window : globalThis);

