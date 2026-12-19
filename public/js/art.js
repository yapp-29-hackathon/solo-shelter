// 픽셀아트 스프라이트. 이미지 파일 없이 작은 캔버스에 사각형을 찍어 만든다.

export function mk(w, h, fn) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const R = (color, x, y, rw = 1, rh = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh));
  };
  fn(R, ctx);
  return c;
}

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 불투명 픽셀 둘레에 어두운 외곽선을 둘러 눈밭 위에서도 또렷하게 한다. */
export function outline(src, color = '#2b2140') {
  const w = src.width + 2;
  const h = src.height + 2;
  return mk(w, h, (R, ctx) => {
    const sctx = src.getContext('2d');
    const d = sctx.getImageData(0, 0, src.width, src.height).data;
    const solid = (x, y) => x >= 0 && y >= 0 && x < src.width && y < src.height && d[(y * src.width + x) * 4 + 3] > 40;
    for (let y = -1; y <= src.height; y++)
      for (let x = -1; x <= src.width; x++)
        if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) R(color, x + 1, y + 1);
    ctx.drawImage(src, 1, 1);
  });
}

export const PAL = {
  snow: '#f3f3fd',
  snowShade: '#d6d9f5',
  snowDeep: '#b3b8e6',
  wood: '#9a6238',
  woodDark: '#6b4226',
  woodDeep: '#452a18',
  woodLight: '#bd8450',
  roof: '#c9343f',
  roofDark: '#8f1f2e',
  roofLight: '#e8605f',
  gold: '#ffd45a',
  goldLight: '#fff0a8',
  goldDeep: '#f0a030',
  pine: '#2a7458',
  pineDark: '#1a4f42',
  pineLight: '#3f9a6c',
  ink: '#2b2140',
};

// ---------------------------------------------------------------------------
// 나무와 소품
// ---------------------------------------------------------------------------

export function pine(seed = 1, size = 1) {
  const r = rng(seed);
  const w = Math.round(22 * size);
  const h = Math.round(34 * size);
  const cx = Math.floor(w / 2);
  return outline(
    mk(w, h, (R) => {
      R(PAL.woodDark, cx - 2, h - 5, 4, 5);
      R(PAL.woodDeep, cx + 1, h - 5, 1, 5);
      const tiers = 3;
      const tierH = Math.floor((h - 5) / tiers) + 3;
      for (let t = 0; t < tiers; t++) {
        const top = t * (tierH - 4);
        const maxHalf = Math.round((w / 2 - 1) * (0.55 + (0.45 * (t + 1)) / tiers));
        for (let y = 0; y < tierH; y++) {
          const half = Math.max(1, Math.round((maxHalf * (y + 1)) / tierH));
          for (let x = -half; x < half; x++) {
            let c = x < -half * 0.2 ? PAL.pine : PAL.pineDark;
            if (x < -half * 0.6) c = PAL.pineLight;
            // 각 층 윗부분에 눈이 쌓인다.
            const snowDepth = 3 + Math.floor(r() * 2);
            if (y < snowDepth + Math.abs(x) * 0.35 && y < tierH - 2) c = x > half * 0.35 ? PAL.snowShade : PAL.snow;
            R(c, cx + x, top + y);
          }
        }
      }
    }),
    '#12332f',
  );
}

export function bigTree() {
  const w = 46;
  const h = 62;
  const cx = 23;
  const body = mk(w, h, (R) => {
    R(PAL.woodDark, cx - 3, h - 7, 6, 7);
    const tiers = 5;
    for (let t = 0; t < tiers; t++) {
      const top = 6 + t * 9;
      const tierH = 15;
      const maxHalf = 7 + t * 3.6;
      for (let y = 0; y < tierH; y++) {
        const half = Math.max(1, Math.round((maxHalf * (y + 2)) / tierH));
        for (let x = -half; x < half; x++) {
          let c = x < 0 ? PAL.pine : PAL.pineDark;
          if (x < -half * 0.55) c = PAL.pineLight;
          if (y > tierH - 3 && (x + y) % 3 === 0) c = PAL.pineDark;
          if (y < 2 + Math.abs(x) * 0.25 && t > 0 && Math.abs(x) > 2) c = PAL.snow;
          R(c, cx + x, top + y);
        }
      }
      // 금빛 장식 줄
      for (let x = -Math.round(maxHalf * 0.8); x < Math.round(maxHalf * 0.8); x += 2) {
        R(PAL.gold, cx + x, top + 10 + Math.round(Math.sin((x + t) * 0.5) * 1.5));
      }
    }
    // 장식 방울과 리본
    const balls = [
      [-4, 20, '#e23b4a'], [5, 24, PAL.gold], [-8, 31, PAL.gold], [3, 33, '#e23b4a'], [10, 37, '#e23b4a'],
      [-12, 42, '#e23b4a'], [-2, 44, PAL.gold], [8, 46, PAL.gold], [-15, 51, PAL.gold], [14, 51, '#e23b4a'], [1, 53, '#e23b4a'],
    ];
    for (const [x, y, c] of balls) {
      R(c, cx + x, y, 3, 3);
      R('#ffffff', cx + x, y, 1, 1);
    }
    for (const [x, y] of [[-1, 27], [-9, 38], [9, 41]]) {
      R('#e23b4a', cx + x - 2, y, 2, 3);
      R('#e23b4a', cx + x + 1, y, 2, 3);
      R('#a8202f', cx + x, y + 1, 1, 2);
    }
    // 별
    R(PAL.gold, cx - 1, 0, 2, 8);
    R(PAL.gold, cx - 4, 3, 8, 2);
    R(PAL.gold, cx - 3, 2, 6, 4);
    R(PAL.goldLight, cx - 1, 2, 2, 3);
  });
  return outline(body, '#12332f');
}

export function gifts() {
  return outline(
    mk(26, 12, (R) => {
      R('#d8323f', 0, 3, 9, 9);
      R(PAL.gold, 4, 3, 2, 9);
      R(PAL.gold, 0, 6, 9, 1);
      R(PAL.gold, 3, 1, 4, 2);
      R('#3f9a6c', 10, 6, 7, 6);
      R('#ffffff', 13, 6, 1, 6);
      R('#ffffff', 12, 4, 3, 2);
      R(PAL.goldDeep, 18, 4, 8, 8);
      R('#d8323f', 21, 4, 2, 8);
      R('#d8323f', 20, 2, 4, 2);
    }),
  );
}

export function lodge() {
  const w = 150;
  const h = 106;
  return mk(w, h, (R, ctx) => {
    const plank = (x, y, pw, ph) => {
      R(PAL.wood, x, y, pw, ph);
      for (let yy = y + 5; yy < y + ph; yy += 6) R(PAL.woodDark, x, yy, pw, 1);
      for (let yy = y; yy < y + ph; yy += 6) R(PAL.woodLight, x, yy, pw, 1);
      for (let i = 0; i < pw / 9; i++) R(PAL.woodDark, x + 4 + i * 9 + ((i * 5) % 4), y + 2 + ((i * 7) % (ph - 3)), 2, 1);
    };
    // 굴뚝
    R('#a8483a', 26, 14, 12, 26);
    for (let yy = 17; yy < 38; yy += 4) R('#7d3128', 26, yy, 12, 1);
    for (let yy = 15; yy < 38; yy += 8) { R('#7d3128', 30, yy, 1, 3); R('#7d3128', 35, yy + 4, 1, 3); }
    R(PAL.snow, 24, 11, 16, 4);
    R(PAL.snowShade, 25, 14, 14, 1);

    // 양쪽 날개 벽
    plank(10, 58, 130, 44);
    R(PAL.woodDeep, 10, 58, 1, 44);
    R(PAL.woodDeep, 139, 58, 1, 44);

    // 양쪽 지붕 (사다리꼴)
    for (let y = 0; y < 28; y++) {
      const inset = Math.max(0, 10 - Math.round(y * 0.5));
      const c = y % 6 === 5 ? PAL.roofDark : y % 6 === 0 ? PAL.roofLight : PAL.roof;
      R(c, 2 + inset, 32 + y, w - 4 - inset * 2, 1);
    }
    for (let x = 6; x < w - 6; x += 7) for (let y = 38; y < 58; y += 6) R(PAL.roofDark, x + ((y / 6) % 2) * 3, y, 1, 5);
    // 지붕 위 눈
    for (let x = 10; x < w - 10; x++) {
      const d = 5 + Math.round(Math.sin(x * 0.35) * 1.2 + Math.sin(x * 0.11) * 1.5);
      R(PAL.snow, x, 29, 1, d);
      R(PAL.snowShade, x, 29 + d, 1, 1);
    }
    // 처마 끝 눈과 고드름
    for (let x = 2; x < w - 2; x++) {
      const d = 2 + (Math.sin(x * 0.6) > 0.3 ? 1 : 0);
      R(PAL.snow, x, 58, 1, d);
      if (x % 9 === 4) R('#cfe6ff', x, 58 + d, 1, 2);
    }

    // 가운데 현관 건물
    plank(46, 34, 58, 68);
    R(PAL.woodDeep, 46, 40, 1, 62);
    R(PAL.woodDeep, 103, 40, 1, 62);
    // 박공 지붕
    for (let x = 36; x <= 114; x++) {
      const yTop = 4 + Math.round(Math.abs(x - 75) * 1.0);
      const inWall = x > 46 && x < 103;
      if (inWall) R(PAL.wood, x, yTop + 9, 1, Math.max(0, 36 - yTop - 9));
      R(PAL.roof, x, yTop, 1, 10);
      R(PAL.roofLight, x, yTop + 4, 1, 1);
      R(PAL.roofDark, x, yTop + 9, 1, 2);
      R(PAL.snow, x, yTop - 3, 1, 6);
      R(PAL.snowShade, x, yTop + 3, 1, 1);
    }
    R(PAL.snow, 72, -1, 7, 6);
    // 박공 둥근 창
    R(PAL.woodDeep, 70, 20, 11, 11);
    R(PAL.gold, 71, 21, 9, 9);
    R(PAL.goldLight, 72, 22, 4, 4);
    R(PAL.woodDeep, 75, 21, 1, 9);
    R(PAL.woodDeep, 71, 25, 9, 1);

    // 창문
    const windowAt = (x, y) => {
      R(PAL.woodDeep, x - 1, y - 1, 18, 20);
      R(PAL.gold, x, y, 16, 18);
      R(PAL.goldLight, x + 1, y + 1, 6, 7);
      R(PAL.goldDeep, x, y + 14, 16, 4);
      R(PAL.woodDeep, x + 7, y, 2, 18);
      R(PAL.woodDeep, x, y + 8, 16, 2);
      R(PAL.snow, x - 2, y + 18, 20, 2);
      R('#3f9a6c', x - 1, y + 20, 18, 2);
      R('#e23b4a', x + 3, y + 20, 2, 2);
      R('#e23b4a', x + 11, y + 20, 2, 2);
    };
    windowAt(19, 66);
    windowAt(115, 66);

    // 문 안쪽 (따뜻한 실내)
    R(PAL.woodDeep, 60, 62, 30, 40);
    const g = ctx.createLinearGradient(0, 64, 0, 102);
    g.addColorStop(0, '#f2a23c');
    g.addColorStop(1, '#ffe08a');
    ctx.fillStyle = g;
    ctx.fillRect(62, 64, 26, 38);
    // 벽난로와 책장
    R('#7a3b22', 69, 78, 12, 14);
    R('#2b1a12', 71, 82, 8, 10);
    R('#ff8a1e', 73, 86, 4, 6);
    R(PAL.goldLight, 74, 88, 2, 4);
    R('#b5651d', 63, 70, 5, 18);
    R('#d8323f', 64, 72, 3, 2); R('#3f9a6c', 64, 77, 3, 2); R('#5b8def', 64, 82, 3, 2);
    R('#b5651d', 82, 70, 5, 18);
    R('#3f9a6c', 83, 72, 3, 2); R('#d8323f', 83, 77, 3, 2); R(PAL.gold, 83, 82, 3, 2);
    R('#c9343f', 66, 96, 18, 4);
    R(PAL.gold, 68, 97, 14, 1);
    // 열린 문짝
    for (const x of [52, 90]) {
      R(PAL.woodDeep, x, 62, 9, 40);
      R(PAL.woodLight, x + 1, 63, 7, 38);
      R(PAL.wood, x + 2, 66, 5, 14);
      R(PAL.wood, x + 2, 84, 5, 14);
    }
    R(PAL.gold, 59, 82, 1, 2);
    R(PAL.gold, 90, 82, 1, 2);

    // 간판
    R(PAL.woodDeep, 41, 43, 68, 17);
    R('#7a4a28', 42, 44, 66, 15);
    R('#8f5a32', 43, 45, 64, 2);
    for (let x = 41; x < 109; x++) R(PAL.snow, x, 41 + (Math.sin(x * 0.5) > 0.5 ? 1 : 0), 1, 3);
    // 리본
    R('#e23b4a', 70, 37, 4, 5); R('#e23b4a', 77, 37, 4, 5); R('#a8202f', 74, 38, 3, 4);
    R('#3f9a6c', 62, 40, 8, 2); R('#3f9a6c', 81, 40, 8, 2);

    // 계단
    R('#d9c7b8', 56, 102, 38, 2);
    R('#c4ad9c', 54, 104, 42, 2);
  });
}

export function booth() {
  const w = 54;
  const h = 50;
  return outline(
    mk(w, h, (R) => {
      // 확성기
      R('#6b4226', 40, 4, 2, 8);
      R('#d8323f', 30, 1, 9, 6);
      R('#e8605f', 30, 1, 9, 2);
      R('#ffffff', 27, 0, 3, 8);
      R('#a8202f', 39, 2, 2, 4);
      // 차양 위 눈
      for (let x = 1; x < w - 1; x++) R('#f1f5fd', x, 10 + (Math.sin(x * 0.7) > 0.4 ? 0 : 1), 1, 4);
      // 줄무늬 차양
      for (let x = 0; x < w; x++) {
        const red = Math.floor(x / 6) % 2 === 0;
        R(red ? '#d8323f' : '#fdf6ee', x, 14, 1, 8);
        R(red ? '#a8202f' : '#e4d8cc', x, 21, 1, 1);
        if (x % 6 < 5) R(red ? '#d8323f' : '#fdf6ee', x, 22, 1, 2);
      }
      // 기둥과 안쪽
      R('#6b4226', 3, 22, 3, 28);
      R('#6b4226', w - 6, 22, 3, 28);
      R('#3a2a3a', 6, 24, w - 12, 12);
      R('#f2a23c', 8, 25, w - 16, 10);
      R('#ffd45a', 10, 26, 14, 8);
      // 마이크와 송출 장비
      R('#3a2a3a', 14, 28, 3, 4); R('#8a8a9a', 15, 32, 1, 4); R('#3a2a3a', 13, 27, 5, 3);
      R('#3a2a3a', 34, 29, 10, 6); R('#7ee08a', 36, 31, 2, 2); R('#8a8a9a', 40, 31, 3, 1);
      // 카운터
      R('#a8202f', 2, 36, w - 4, 14);
      R('#d8323f', 2, 36, w - 4, 3);
      R('#fdf6ee', 2, 39, w - 4, 1);
      for (let x = 5; x < w - 5; x += 5) R('#3f9a6c', x, 42 + (x % 10 === 0 ? 1 : 0), 4, 2);
      for (let x = 7; x < w - 5; x += 10) R('#ffd45a', x, 44, 1, 1);
    }),
  );
}

export function board() {
  const w = 44;
  const h = 40;
  return outline(
    mk(w, h, (R) => {
      R('#6b4226', 5, 10, 3, 30);
      R('#6b4226', w - 8, 10, 3, 30);
      R('#452a18', 2, 12, w - 4, 20);
      R('#bd8450', 3, 13, w - 6, 18);
      R('#9a6238', 3, 29, w - 6, 2);
      const notes = [
        [6, 15, '#fff6c8'], [14, 16, '#ffffff'], [22, 15, '#ffd9e0'], [30, 16, '#fff6c8'],
        [8, 23, '#cfe6ff'], [17, 24, '#fff6c8'], [26, 23, '#ffffff'], [33, 24, '#d8f5d0'],
      ];
      for (const [x, y, c] of notes) {
        R(c, x, y, 6, 6);
        R('#b0a090', x + 1, y + 2, 4, 1);
        R('#b0a090', x + 1, y + 4, 3, 1);
        R('#e23b4a', x + 2, y - 1, 2, 2);
      }
      // 작은 지붕과 눈, 리본
      for (let x = 0; x < w; x++) {
        const y = 4 + Math.round(Math.abs(x - w / 2) * 0.28);
        R('#8f1f2e', x, y + 3, 1, 3);
        R('#f1f5fd', x, y, 1, 4);
      }
      R('#e23b4a', 18, 7, 3, 4); R('#e23b4a', 23, 7, 3, 4); R('#a8202f', 21, 8, 2, 3);
    }),
  );
}

export function bench() {
  return outline(
    mk(36, 16, (R) => {
      R('#6b4226', 2, 2, 2, 14);
      R('#6b4226', 32, 2, 2, 14);
      R('#9a6238', 1, 3, 34, 3);
      R('#bd8450', 1, 3, 34, 1);
      R('#9a6238', 1, 7, 34, 2);
      R('#f1f5fd', 3, 1, 30, 2);
      R('#bd8450', 0, 10, 36, 3);
      R('#9a6238', 0, 12, 36, 1);
      R('#f1f5fd', 22, 9, 10, 1);
      R('#452a18', 3, 13, 2, 3);
      R('#452a18', 31, 13, 2, 3);
    }),
  );
}

export function logSeat() {
  return outline(
    mk(10, 8, (R) => {
      R('#7a4a28', 0, 2, 10, 6);
      R('#d9b98a', 1, 0, 8, 4);
      R('#bd8450', 3, 1, 4, 2);
      R('#5a3620', 0, 6, 10, 2);
    }),
  );
}

export function firePit() {
  return outline(
    mk(24, 12, (R) => {
      const stones = [[0, 5], [3, 2], [8, 0], [14, 0], [19, 2], [21, 5], [18, 8], [12, 9], [6, 9], [2, 8]];
      for (const [x, y] of stones) {
        R('#8d8a9a', x, y, 4, 3);
        R('#b8b5c4', x, y, 3, 1);
      }
      R('#3a2a2a', 4, 3, 16, 6);
      R('#6b4226', 6, 6, 12, 2);
      R('#452a18', 8, 4, 2, 5);
      R('#452a18', 14, 4, 2, 5);
    }),
  );
}

/** 프레임마다 바뀌는 불꽃. cx, baseY는 불꽃의 바닥 가운데. */
export function drawFlame(R, cx, baseY, frame, scale = 1) {
  const shapes = [
    [[-3, 0, 7, 2], [-3, -3, 6, 3], [-2, -6, 4, 3], [-1, -9, 2, 3], [0, -11, 1, 2]],
    [[-3, 0, 7, 2], [-2, -3, 6, 3], [-1, -6, 4, 3], [0, -8, 2, 2], [1, -10, 1, 2]],
    [[-3, 0, 7, 2], [-3, -3, 7, 3], [-2, -5, 5, 2], [-2, -8, 3, 3], [-1, -10, 1, 2]],
  ][frame % 3];
  for (const [x, y, w, h] of shapes) R('#ff7a1e', cx + x * scale, baseY + y * scale, w * scale, h * scale);
  for (const [x, y, w, h] of shapes.slice(0, 3)) R('#ffc83a', cx + (x + 1) * scale, baseY + (y + 1) * scale, Math.max(1, w - 2) * scale, h * scale);
  R('#fff2a8', cx - 1 * scale, baseY - 2 * scale, 3 * scale, 3 * scale);
}

export function mailbox() {
  return outline(
    mk(12, 20, (R) => {
      R('#6b4226', 5, 10, 2, 10);
      R('#d8323f', 1, 3, 10, 9);
      R('#e8605f', 1, 3, 10, 2);
      R('#a8202f', 1, 11, 10, 1);
      R('#f1f5fd', 0, 0, 12, 3);
      R('#f1f5fd', 1, -1, 9, 2);
      R('#3a2a3a', 3, 6, 6, 1);
      R('#ffffff', 5, 8, 1, 1); R('#ffffff', 7, 8, 1, 1); R('#ffffff', 5, 9, 3, 1); R('#ffffff', 6, 10, 1, 1);
    }),
  );
}

export function lamp() {
  return outline(
    mk(8, 24, (R) => {
      R('#3a2f3a', 3, 9, 2, 15);
      R('#3a2f3a', 2, 22, 4, 2);
      R('#3a2f3a', 1, 1, 6, 1);
      R('#f1f5fd', 1, 0, 6, 1);
      R('#3a2f3a', 0, 2, 8, 1);
      R('#ffd45a', 1, 3, 6, 5);
      R('#fff0a8', 2, 4, 3, 3);
      R('#3a2f3a', 1, 8, 6, 1);
    }),
  );
}

export function fence() {
  return outline(
    mk(18, 11, (R) => {
      R('#7a4a28', 1, 2, 2, 9);
      R('#7a4a28', 15, 2, 2, 9);
      R('#9a6238', 0, 4, 18, 2);
      R('#9a6238', 0, 8, 18, 1);
      R('#f1f5fd', 0, 3, 18, 1);
      R('#f1f5fd', 0, 0, 4, 2);
      R('#f1f5fd', 14, 0, 4, 2);
    }),
    '#452a18',
  );
}

export function bush(seed = 1) {
  const r = rng(seed);
  return outline(
    mk(13, 9, (R) => {
      R('#2a7458', 1, 3, 11, 6);
      R('#2a7458', 3, 2, 7, 1);
      R('#1a4f42', 1, 7, 11, 2);
      R('#f1f5fd', 2, 1, 9, 2);
      R('#f1f5fd', 4, 0, 5, 1);
      R('#f1f5fd', 1, 3, 3, 1);
      for (let i = 0; i < 4; i++) R('#e23b4a', 2 + Math.floor(r() * 9), 4 + Math.floor(r() * 4), 1, 1);
    }),
    '#12332f',
  );
}

export function candyCane() {
  return outline(
    mk(8, 18, (R) => {
      const px = [];
      for (let y = 4; y < 18; y++) px.push([2, y], [3, y]);
      px.push([2, 3], [3, 2], [4, 1], [5, 1], [6, 2], [6, 3], [6, 4], [3, 3], [4, 2], [5, 2], [5, 3], [5, 4]);
      for (const [x, y] of px) R((x + y) % 4 < 2 ? '#e23b4a' : '#ffffff', x, y);
      R('#e23b4a', 0, 9, 2, 3); R('#e23b4a', 4, 9, 2, 3); R('#a8202f', 2, 10, 2, 2);
    }),
  );
}

export function boat() {
  return outline(
    mk(44, 18, (R) => {
      for (let y = 0; y < 12; y++) {
        const inset = Math.round(y * 0.9);
        R(y < 2 ? '#fdf6ee' : y > 9 ? '#8f1f2e' : '#d8323f', inset, 5 + y, 44 - inset * 2, 1);
      }
      R('#7a4a28', 4, 5, 36, 2);
      R('#bd8450', 6, 5, 32, 1);
      R('#fdf6ee', 9, 11, 3, 2); R('#fdf6ee', 13, 12, 1, 1); R('#fdf6ee', 8, 12, 1, 1); R('#fdf6ee', 10, 13, 1, 1);
      // 구명 튜브
      R('#ffffff', 28, 7, 8, 8);
      R('#e23b4a', 28, 9, 2, 4); R('#e23b4a', 34, 9, 2, 4); R('#e23b4a', 30, 7, 4, 2); R('#e23b4a', 30, 13, 4, 2);
      R('#d8323f', 30, 9, 4, 4);
      R('#7a4a28', 20, 0, 2, 6);
    }),
  );
}

export function snowman() {
  return outline(
    mk(14, 20, (R) => {
      R('#f1f5fd', 2, 10, 10, 10);
      R('#dbe5f7', 9, 12, 3, 8);
      R('#f1f5fd', 3, 3, 8, 8);
      R('#dbe5f7', 9, 5, 2, 6);
      R('#2b2140', 5, 6, 1, 2); R('#2b2140', 8, 6, 1, 2);
      R('#ff8a1e', 6, 8, 3, 1);
      R('#d8323f', 3, 10, 8, 2); R('#d8323f', 9, 12, 2, 3);
      R('#3a2f3a', 4, 0, 6, 3); R('#3a2f3a', 3, 3, 8, 1);
      R('#2b2140', 7, 14, 1, 1); R('#2b2140', 7, 17, 1, 1);
    }),
  );
}

export function dockPost() {
  return outline(
    mk(6, 16, (R) => {
      R('#6b4226', 1, 4, 4, 12);
      R('#452a18', 4, 4, 1, 12);
      R('#f1f5fd', 0, 2, 6, 3);
      R('#ffd45a', 1, 0, 4, 2);
    }),
  );
}

// ---------------------------------------------------------------------------
// 물범 대피소장
// ---------------------------------------------------------------------------

export function seal(frame = 0) {
  const blink = frame === 2;
  return outline(
    mk(22, 24, (R) => {
      const by = frame === 1 ? 1 : 0;
      // 산타 모자
      R('#d8323f', 5, 1 + by, 11, 5);
      R('#d8323f', 12, 0 + by, 6, 3);
      R('#e8605f', 6, 1 + by, 6, 1);
      R('#ffffff', 17, 1 + by, 3, 3);
      R('#ffffff', 3, 5 + by, 15, 3);
      // 얼굴
      R('#f7f9fd', 3, 8 + by, 16, 8);
      R('#f7f9fd', 2, 10 + by, 18, 5);
      R('#dfe6f2', 15, 9 + by, 4, 7);
      if (blink) { R('#2b2140', 6, 11 + by, 3, 1); R('#2b2140', 13, 11 + by, 3, 1); }
      else { R('#2b2140', 7, 10 + by, 2, 2); R('#2b2140', 13, 10 + by, 2, 2); R('#ffffff', 7, 10 + by, 1, 1); R('#ffffff', 13, 10 + by, 1, 1); }
      R('#3a2a3a', 10, 12 + by, 2, 1);
      R('#ffb8c0', 4, 12 + by, 2, 1); R('#ffb8c0', 16, 12 + by, 2, 1);
      R('#8a8a9a', 9, 14 + by, 1, 1); R('#8a8a9a', 12, 14 + by, 1, 1); R('#8a8a9a', 10, 15 + by, 2, 1);
      // 산타 옷
      R('#d8323f', 3, 16, 16, 7);
      R('#a8202f', 3, 21, 16, 2);
      R('#ffffff', 9, 16, 4, 7);
      R('#ffffff', 3, 16, 16, 1);
      R('#2b2140', 8, 19, 6, 1); R('#ffd45a', 10, 19, 2, 1);
      // 앞발과 꼬리
      R('#f7f9fd', 1, 17 + (frame === 1 ? -1 : 0), 3, 4);
      R('#f7f9fd', 18, 17, 3, 4);
      R('#dfe6f2', 5, 23, 4, 1); R('#dfe6f2', 13, 23, 4, 1);
    }),
  );
}

// ---------------------------------------------------------------------------
// 주민 아바타 (2등신)
// ---------------------------------------------------------------------------

const SKIN = ['#ffe0c2', '#f8cfa8', '#eab88c', '#c98d62', '#8d5a3c'];
const HAIR = ['#3a2a2a', '#5a3a26', '#8a5a34', '#d8b05a', '#e88aa8', '#9a7ad8', '#3f6a9a', '#2a7458', '#c9c2d8'];
const COAT = ['#fdf6ee', '#d8323f', '#3f6a9a', '#2a7458', '#e8a04a', '#f2b8c6', '#7a5ab8', '#8a6a4a', '#3a3a4a'];
const SCARF = ['#d8323f', '#2a7458', '#ffd45a', '#5b8def', '#ffffff', '#e86a8a', '#7a5ab8'];
const HATC = ['#d8323f', '#2a7458', '#3f6a9a', '#fdf6ee', '#e8a04a', '#7a5ab8', '#e86a8a'];

export function lookFromSeed(seed) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  return {
    skin: pick(SKIN),
    hair: pick(HAIR),
    hairStyle: Math.floor(r() * 3), // 0 짧은 머리, 1 긴 머리, 2 단발
    // 0 없음, 1 비니, 2 산타 모자, 3 귀마개, 4 루돌프 뿔, 5 곰돌이 모자, 6 비니. 머리 모양이 보이도록 절반쯤은 모자를 쓰지 않는다.
    hat: r() < 0.45 ? 0 : 1 + Math.floor(r() * 6),
    hatColor: pick(HATC),
    coat: pick(COAT),
    scarf: pick(SCARF),
    pants: pick(['#3a3a5a', '#4a3a2a', '#2a3a4a', '#5a4a6a']),
    glasses: r() < 0.14,
  };
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** frame: 0 서 있기, 1·2 걷기 */
export function avatar(look, frame = 0) {
  const W = 16;
  const H = 22;
  return outline(
    mk(W, H, (R) => {
      const bob = frame === 1 ? 1 : 0;
      const hy = 2 + bob; // 머리 시작 y
      // 뒷머리 (긴 머리, 단발)
      if (look.hairStyle === 1) R(look.hair, 1, hy + 3, 14, 11);
      if (look.hairStyle === 2) R(look.hair, 1, hy + 3, 14, 8);
      // 머리
      R(look.hair, 2, hy, 12, 5);
      R(look.hair, 1, hy + 2, 14, 5);
      R(shade(look.hair, 28), 4, hy + 1, 5, 1);
      // 얼굴
      R(look.skin, 3, hy + 4, 10, 7);
      R(look.skin, 2, hy + 5, 12, 4);
      R(look.hair, 2, hy + 4, 3, 2);
      R(look.hair, 11, hy + 4, 3, 2);
      R(look.hair, 5, hy + 4, 2, 1);
      R('#2b2140', 5, hy + 6, 1, 2);
      R('#2b2140', 10, hy + 6, 1, 2);
      R('#ff9aa8', 3, hy + 8, 2, 1);
      R('#ff9aa8', 11, hy + 8, 2, 1);
      R('#c0605a', 7, hy + 9, 2, 1);
      if (look.glasses) {
        R('#2b2140', 4, hy + 5, 3, 1); R('#2b2140', 9, hy + 5, 3, 1); R('#2b2140', 7, hy + 6, 2, 1);
        R('#2b2140', 4, hy + 8, 3, 1); R('#2b2140', 9, hy + 8, 3, 1); R('#2b2140', 4, hy + 6, 1, 2); R('#2b2140', 11, hy + 6, 1, 2);
      }
      // 모자
      const hc = look.hatColor;
      if (look.hat === 1 || look.hat === 6) {
        R(hc, 2, hy - 1, 12, 4);
        R(hc, 3, hy - 2, 10, 1);
        R(shade(hc, -40), 2, hy + 2, 12, 2);
        R(shade(hc, 40), 4, hy - 1, 4, 1);
        R(look.hat === 1 ? '#ffffff' : shade(hc, 60), 6, hy - 4, 4, 3);
      } else if (look.hat === 2) {
        R('#d8323f', 2, hy - 1, 12, 3);
        R('#d8323f', 5, hy - 3, 9, 2);
        R('#e8605f', 4, hy - 1, 5, 1);
        R('#ffffff', 12, hy - 3, 3, 3);
        R('#ffffff', 1, hy + 2, 14, 2);
      } else if (look.hat === 3) {
        R('#3a2f3a', 3, hy - 1, 10, 1);
        R(hc, 0, hy + 4, 3, 5);
        R(hc, 13, hy + 4, 3, 5);
        R(shade(hc, 40), 0, hy + 4, 2, 2);
      } else if (look.hat === 4) {
        R('#8a5a34', 3, hy - 3, 1, 4); R('#8a5a34', 2, hy - 3, 1, 1); R('#8a5a34', 4, hy - 2, 2, 1);
        R('#8a5a34', 12, hy - 3, 1, 4); R('#8a5a34', 13, hy - 3, 1, 1); R('#8a5a34', 10, hy - 2, 2, 1);
        R('#d8323f', 2, hy, 12, 1);
      } else if (look.hat === 5) {
        R('#fdf6ee', 1, hy - 1, 14, 5);
        R('#fdf6ee', 1, hy + 3, 2, 6); R('#fdf6ee', 13, hy + 3, 2, 6);
        R('#fdf6ee', 1, hy - 3, 4, 3); R('#fdf6ee', 11, hy - 3, 4, 3);
        R('#f2b8c6', 2, hy - 2, 2, 1); R('#f2b8c6', 12, hy - 2, 2, 1);
        R('#e4d8cc', 1, hy + 3, 14, 1);
      }
      // 목도리
      R(look.scarf, 3, 13 + bob, 10, 2);
      R(shade(look.scarf, -40), 3, 14 + bob, 10, 1);
      R(look.scarf, 10, 15 + bob, 2, 3);
      // 몸
      const top = 15 + bob;
      R(look.coat, 4, top, 8, 5 - bob);
      R(shade(look.coat, -30), 4, 19, 8, 1);
      R(shade(look.coat, -18), 7, top + 1, 1, 4 - bob);
      // 팔
      const armL = frame === 1 ? 1 : 0;
      const armR = frame === 2 ? 1 : 0;
      R(look.coat, 2, top + armL, 2, 3);
      R(look.coat, 12, top + armR, 2, 3);
      R(look.skin, 2, top + 3 + armL, 2, 1);
      R(look.skin, 12, top + 3 + armR, 2, 1);
      // 다리
      const l1 = frame === 1 ? 1 : 0;
      const l2 = frame === 2 ? 1 : 0;
      R(look.pants, 5, 20, 2, 2 - l1);
      R(look.pants, 9, 20, 2, 2 - l2);
      R('#3a2a2a', 5, 21 - l1, 2, 1);
      R('#3a2a2a', 9, 21 - l2, 2, 1);
    }),
  );
}

export function heart(color = '#ff4d6d') {
  return outline(
    mk(7, 6, (R) => {
      R(color, 0, 1, 3, 2); R(color, 4, 1, 3, 2); R(color, 1, 0, 2, 1); R(color, 4, 0, 2, 1);
      R(color, 0, 2, 7, 1); R(color, 1, 3, 5, 1); R(color, 2, 4, 3, 1); R(color, 3, 5, 1, 1);
      R('#ffc2cf', 1, 1, 1, 1);
    }),
    '#7a1030',
  );
}

// ---------------------------------------------------------------------------
// AI 대피소장: 눈꽃무늬 빨간 두건을 쓰고 스노우볼로 섬을 들여다보는 섬 관리자
// ---------------------------------------------------------------------------

export function keeper(frame = 0) {
  const blink = frame === 2;
  const by = frame === 1 ? 1 : 0;
  const RED = '#c9343f';
  const RED_D = '#8f1f2e';
  const FUR = '#fff6ea';
  const FUR_S = '#ecd9c8';
  const HAIR = '#ffd45a';
  const HAIR_L = '#fff0a8';
  const HAIR_D = '#e8a838';
  const SKIN = '#ffe6cc';
  return outline(
    mk(24, 28, (R) => {
      // 산타 모자: 오른쪽으로 늘어진 끝에 방울이 달려 있다.
      R(RED, 6, 0 + by, 10, 2);
      R(RED, 4, 1 + by, 14, 4);
      R('#e8605f', 6, 1 + by, 6, 1);
      R(RED, 16, 2 + by, 4, 4);
      R(RED_D, 17, 5 + by, 4, 4);
      R(RED, 18, 6 + by, 3, 4);
      R(FUR, 19, 10 + by, 4, 4);
      R(FUR_S, 21, 12 + by, 2, 2);
      // 모자 털 테두리
      R(FUR, 2, 5 + by, 17, 3);
      R(FUR_S, 3, 7 + by, 15, 1);
      // 모자의 별과 리본
      R(RED_D, 14, 3 + by, 5, 4);
      R('#e8605f', 14, 3 + by, 2, 2);
      R('#ffd45a', 15, 2 + by, 3, 3);
      R('#fff0a8', 16, 2 + by, 1, 1);
      R('#ffd45a', 16, 1 + by, 1, 1);
      // 부스스한 금발
      R(HAIR, 3, 8 + by, 15, 4);
      R(HAIR, 2, 9 + by, 1, 5);
      R(HAIR, 18, 9 + by, 1, 4);
      R(HAIR_L, 5, 8 + by, 6, 1);
      R(HAIR_D, 3, 12 + by, 1, 3);
      R(HAIR_D, 17, 11 + by, 1, 3);
      // 얼굴
      R(SKIN, 4, 10 + by, 13, 7);
      R(HAIR, 4, 10 + by, 4, 2);
      R(HAIR, 9, 10 + by, 3, 1);
      R(HAIR, 13, 10 + by, 4, 2);
      R(HAIR_D, 8, 11 + by, 1, 1);
      R(HAIR_D, 12, 10 + by, 1, 1);
      if (blink) {
        R('#8a5a14', 6, 13 + by, 3, 1);
        R('#8a5a14', 12, 13 + by, 3, 1);
      } else {
        R('#f0b020', 6, 12 + by, 3, 2);
        R('#f0b020', 12, 12 + by, 3, 2);
        R('#7a4a10', 7, 12 + by, 1, 2);
        R('#7a4a10', 13, 12 + by, 1, 2);
        R('#fff6c8', 8, 12 + by, 1, 1);
        R('#fff6c8', 14, 12 + by, 1, 1);
      }
      R('#ffb0a8', 5, 15 + by, 2, 1);
      R('#ffb0a8', 14, 15 + by, 2, 1);
      R('#c0605a', 9, 15 + by, 3, 1);
      // 니트 터틀넥
      R('#f6ead8', 6, 17, 9, 2);
      R('#dccbb4', 7, 17, 1, 2);
      R('#dccbb4', 10, 17, 1, 2);
      R('#dccbb4', 13, 17, 1, 2);
      // 흰 털 깃이 달린 빨간 망토
      R(RED, 3, 19, 15, 6);
      R(RED_D, 3, 24, 15, 1);
      R(FUR, 2, 18, 5, 2);
      R(FUR, 14, 18, 5, 2);
      R(FUR, 3, 25, 15, 1);
      R('#fff6dc', 4, 22, 1, 1);
      R('#fff6dc', 16, 21, 1, 1);
      // 리본과 금빛 별
      R(RED_D, 8, 19, 2, 2);
      R(RED_D, 11, 19, 2, 2);
      R('#ffd45a', 10, 19, 1, 2);
      // 스노우볼
      const gy = frame === 1 ? 19 : 20;
      R('#bfe3ff', 8, gy + 1, 5, 4);
      R('#e8f6ff', 9, gy, 3, 1);
      R('#ffffff', 9, gy + 1, 1, 1);
      R('#3f9a6c', 10, gy + 2, 2, 2);
      R('#f3f3fd', 9, gy + 4, 3, 1);
      R('#8a5a34', 8, gy + 5, 5, 1);
      R(SKIN, 6, gy + 3, 2, 2);
      R(SKIN, 13, gy + 3, 2, 2);
      // 신발
      R('#5a3a26', 6, 26, 3, 2);
      R('#5a3a26', 12, 26, 3, 2);
    }),
  );
}

// ---------------------------------------------------------------------------
// 주민 현황 지도용 미니 섬: 모임마다 테마 풍경을 올리고 실제 주민 아바타를 세운다.
// ---------------------------------------------------------------------------

function officeTower() {
  return outline(
    mk(26, 40, (R) => {
      R('#2f3f7a', 0, 4, 26, 36);
      R('#3d5096', 0, 4, 9, 36);
      R('#f3f3fd', 0, 1, 26, 4);
      R('#d6d9f5', 1, 5, 24, 1);
      for (let y = 9; y < 36; y += 7)
        for (let x = 3; x < 23; x += 7) {
          const lit = (x * 3 + y) % 4 !== 0;
          R(lit ? '#ffd45a' : '#1d2752', x, y, 4, 4);
          if (lit) R('#fff0a8', x, y, 2, 2);
        }
    }),
  );
}

function laptop() {
  return outline(
    mk(14, 11, (R) => {
      R('#3a3a4a', 1, 0, 12, 8);
      R('#7ee0a0', 2, 1, 10, 6);
      R('#1d2752', 3, 2, 5, 1); R('#1d2752', 3, 4, 7, 1);
      R('#8a8a9a', 0, 8, 14, 3);
      R('#c9c9d8', 1, 8, 12, 1);
    }),
  );
}

function blanketBed() {
  return outline(
    mk(26, 14, (R) => {
      R('#8a5a34', 0, 6, 26, 8);
      R('#fdf6ee', 1, 3, 8, 6);
      for (let y = 4; y < 12; y++)
        for (let x = 8; x < 25; x++) R(((x >> 1) + (y >> 1)) % 2 ? '#c9343f' : '#e8605f', x, y);
      R('#fdf6ee', 8, 4, 17, 1);
      R('#ffe0c2', 3, 2, 5, 4); R('#2b2140', 4, 4, 1, 1); R('#2b2140', 6, 4, 1, 1);
    }),
  );
}

function bigHeart() {
  return outline(
    mk(18, 16, (R) => {
      const c = '#f2789a';
      R(c, 1, 2, 7, 6); R(c, 10, 2, 7, 6); R(c, 2, 1, 5, 1); R(c, 11, 1, 5, 1);
      R(c, 1, 7, 16, 2); R(c, 2, 9, 14, 2); R(c, 4, 11, 10, 2); R(c, 6, 13, 6, 1); R(c, 8, 14, 2, 1);
      R('#ffc2d2', 3, 3, 2, 2);
      R('#fdf6ee', 7, 6, 4, 3); R('#c9343f', 8, 7, 2, 1);
    }),
    '#7a1030',
  );
}

/** @param residents 화면에 세울 주민의 아바타 스프라이트 목록 (최대 7명 정도) */
export function miniIsland(groupId, residentSprites = [], t = 0) {
  const W = 132;
  const H = 104;
  const cx = 66;
  const cy = 64;
  const rx = 60;
  const ry = 26;
  return mk(W, H, (R, ctx) => {
    const top = (x) => {
      const d = 1 - ((x - cx) / rx) ** 2;
      return d <= 0 ? null : ry * Math.sqrt(d) * (1 + 0.06 * Math.sin(x * 0.4));
    };
    // 물가의 빛과 절벽
    for (let x = cx - rx - 3; x <= cx + rx + 3; x++) {
      const h = top(Math.max(cx - rx + 1, Math.min(cx + rx - 1, x)));
      if (h == null) continue;
      R('rgba(96,214,255,0.35)', x, cy + h + 9, 1, 3);
    }
    for (let x = cx - rx; x <= cx + rx; x++) {
      const h = top(x);
      if (h == null) continue;
      const yb = Math.round(cy + h);
      const stripe = Math.floor(x / 5) % 3;
      R(['#8a6450', '#75523f', '#5f4236'][stripe], x, yb - 1, 1, 10);
      R('#d6d9f5', x, yb - 1, 1, 2);
      R('#9fd8ff', x, yb + 8, 1, 2);
      // 눈 덮인 윗면
      R(PAL.snow, x, Math.round(cy - h), 1, Math.round(h * 2));
      if ((x * 7) % 11 === 0) R(PAL.snowShade, x, Math.round(cy - h * 0.3), 2, 1);
    }
    const put = (img, x, baseY) => ctx.drawImage(img, Math.round(x - img.width / 2), Math.round(baseY - img.height));
    const items = [];
    const add = (img, x, y) => items.push({ img, x, y });
    add(pine(11, 0.8), 16, 62);
    add(pine(12, 0.7), 116, 64);
    if (groupId === 'overtime') {
      add(officeTower(), 48, 60);
      add(pine(13, 0.75), 28, 54);
      add(booth(), 84, 62);
      add(laptop(), 60, 76);
      add(lamp(), 106, 74);
    } else if (groupId === 'blanket') {
      const l = lodge();
      const small = mk(84, 60, (_, c2) => {
        c2.imageSmoothingEnabled = false;
        c2.drawImage(l, 0, 0, l.width, l.height, 0, 0, 84, 60);
      });
      add(small, 62, 66);
      add(blanketBed(), 92, 80);
      add(lamp(), 24, 76);
    } else if (groupId === 'firstword') {
      add(pine(14, 0.9), 40, 56);
      add(bigHeart(), 70, 56);
      add(bench(), 64, 72);
      add(mailbox(), 96, 70);
      add(lamp(), 30, 76);
    } else if (groupId === 'waiting') {
      add(bigTree(), 62, 70);
      add(gifts(), 84, 76);
      add(snowman(), 34, 74);
      add(candyCane(), 102, 74);
    } else if (groupId === 'thaw') {
      add(pine(15, 1), 40, 58);
      add(pine(16, 0.85), 90, 54);
      add(firePit(), 66, 72);
      add(mk(12, 14, (R2) => drawFlame(R2, 6, 12, t)), 66, 68.5);
      add(logSeat(), 44, 76);
      add(logSeat(), 88, 76);
    }
    // 주민은 섬 앞쪽에 한 줄로 선다.
    const n = residentSprites.length;
    residentSprites.forEach((img, i) => {
      const x = cx + (i - (n - 1) / 2) * 15;
      add(img, x, 84 + (i % 2) * 3 - Math.abs(i - (n - 1) / 2) * 1.2);
    });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) put(it.img, it.x, it.y);
  });
}

// ---------------------------------------------------------------------------
// 모임별 섬에 사는 AI 이웃(NPC). frame: 0 기본, 1 살짝 움직임, 2 눈 깜빡임
// ---------------------------------------------------------------------------

const INK = '#2b2140';
function eyes(R, x1, x2, y, blink) {
  if (blink) { R(INK, x1, y + 1, 2, 1); R(INK, x2, y + 1, 2, 1); return; }
  R(INK, x1, y, 2, 2); R(INK, x2, y, 2, 2);
  R('#ffffff', x1, y, 1, 1); R('#ffffff', x2, y, 1, 1);
}

const NPC_ART = {
  // 부엉 대리: 헤드셋을 쓰고 커피잔을 든 올빼미
  owl(R, f) {
    const by = f === 1 ? 1 : 0;
    const B = '#8a6a4a', D = '#6a4e34', L = '#ecd9b8';
    R(B, 4, 2 + by, 3, 3); R(B, 15, 2 + by, 3, 3);
    R(B, 4, 4 + by, 14, 11);
    R(B, 4, 15, 14, 7); R(B, 5, 22, 12, 1);
    R(L, 5, 6 + by, 12, 7);
    R('#ffffff', 6, 7 + by, 4, 4); R('#ffffff', 12, 7 + by, 4, 4);
    if (f === 2) { R(INK, 6, 9 + by, 4, 1); R(INK, 12, 9 + by, 4, 1); }
    else { R(INK, 7, 8 + by, 2, 2); R(INK, 13, 8 + by, 2, 2); R('#ffd45a', 7, 8 + by, 1, 1); R('#ffd45a', 13, 8 + by, 1, 1); }
    R('#f0a030', 10, 11 + by, 2, 2);
    R(L, 7, 15, 8, 7); R(B, 8, 17, 1, 1); R(B, 12, 18, 1, 1); R(B, 9, 20, 1, 1); R(B, 13, 16, 1, 1);
    R('#5b8def', 10, 14, 2, 5); R('#3f6ac0', 10, 18, 2, 1);
    R(D, 2, 14, 3, 7); R(D, 17, 14, 2, 3);
    R('#3a3a4a', 5, 3 + by, 12, 1); R('#3a3a4a', 2, 6 + by, 3, 5); R('#5b8def', 3, 7 + by, 1, 3); R('#3a3a4a', 3, 11 + by, 1, 2); R('#3a3a4a', 4, 12 + by, 2, 1);
    R(D, 16, 16, 2, 3);
    R('#ffffff', 17, 16, 4, 5); R('#8a5a34', 17, 16, 4, 1); R('#d8d8e4', 21, 17, 1, 3);
    R('rgba(255,255,255,0.8)', f === 1 ? 19 : 18, 13, 1, 2);
    R('#f0a030', 7, 23, 3, 1); R('#f0a030', 12, 23, 3, 1);
  },
  // 포근이: 이불을 두르고 귤을 든 졸린 곰
  bear(R, f) {
    const by = f === 1 ? 1 : 0;
    const B = '#a8754a', D = '#8a5a34';
    R(B, 3, 2 + by, 4, 4); R(B, 15, 2 + by, 4, 4); R('#f0c8a0', 4, 3 + by, 2, 2); R('#f0c8a0', 16, 3 + by, 2, 2);
    R(B, 4, 4 + by, 14, 10); R(B, 3, 6 + by, 16, 6);
    R('#f4dcc0', 8, 9 + by, 6, 4); R('#3a2a2a', 10, 9 + by, 2, 1); R(D, 10, 11 + by, 2, 1);
    // 늘 졸린 눈
    if (f === 2) { R(INK, 6, 8 + by, 3, 1); R(INK, 13, 8 + by, 3, 1); }
    else { R(INK, 6, 7 + by, 3, 1); R(INK, 13, 7 + by, 3, 1); R(INK, 7, 8 + by, 1, 1); R(INK, 14, 8 + by, 1, 1); }
    R('#ffb8a0', 4, 10 + by, 2, 1); R('#ffb8a0', 16, 10 + by, 2, 1);
    // 이불 망토
    R('#e8a04a', 2, 13, 18, 10); R('#e8a04a', 1, 16, 20, 6);
    R('#fdf6ee', 1, 17, 20, 1); R('#fdf6ee', 2, 21, 18, 1); R('#c9843a', 2, 23, 18, 1);
    R('#fdf6ee', 4, 14, 1, 1); R('#fdf6ee', 16, 15, 1, 1); R('#fdf6ee', 6, 19, 1, 1); R('#fdf6ee', 15, 19, 1, 1);
    R('#fdf6ee', 2, 13, 18, 1);
    // 귤
    R(B, 8, 16, 2, 3); R(B, 12, 16, 2, 3);
    R('#ff9a2a', 9, 16, 4, 4); R('#ffb85a', 10, 16, 1, 1); R('#3f8a4a', 11, 15, 1, 1);
    if (f === 1) { R('#ffffff', 19, 2, 2, 1); R('#ffffff', 20, 1, 1, 1); }
  },
  // 두근이: 분홍 편지를 쥔 수줍은 토끼
  rabbit(R, f) {
    const by = f === 1 ? 1 : 0;
    const Wt = '#fdf6ee', S = '#e4dccc';
    R(Wt, 6, 0 + by, 3, 7); R(Wt, 13, 0 + by + (f === 1 ? 1 : 0), 3, 7);
    R('#ffb8c0', 7, 1 + by, 1, 5); R('#ffb8c0', 14, 2 + by, 1, 4);
    R(Wt, 4, 6 + by, 14, 9); R(Wt, 3, 8 + by, 16, 5);
    R(S, 16, 8 + by, 2, 6);
    eyes(R, 7, 13, 9 + by, f === 2);
    R('#e86a8a', 10, 12 + by, 2, 1);
    R('#ff9aa8', 4, 11 + by, 3, 2); R('#ff9aa8', 15, 11 + by, 3, 2);
    R('#e86a8a', 5, 15, 12, 7); R('#c94a6a', 5, 21, 12, 1); R('#fdf6ee', 5, 15, 12, 1);
    R('#ffffff', 7, 17, 8, 4); R('#f2b8c6', 7, 17, 8, 1); R('#e8323f', 10, 18, 2, 2);
    R(Wt, 6, 18, 2, 2); R(Wt, 14, 18, 2, 2);
    R(Wt, 6, 22, 4, 2); R(Wt, 12, 22, 4, 2); R(S, 6, 23, 4, 1); R(S, 12, 23, 4, 1);
  },
  // 설기: 초록 목도리를 두르고 꼬리를 흔드는 흰 강아지
  pup(R, f) {
    const by = f === 1 ? 1 : 0;
    const Wt = '#fdf6ee', S = '#e0dcd8', E = '#c9a27a';
    R(Wt, 5, 3 + by, 12, 11); R(Wt, 4, 5 + by, 14, 7);
    R(E, 2, 4 + by, 3, 7); R(E, 17, 4 + by, 3, 7); R('#a88458', 2, 10 + by, 3, 1); R('#a88458', 17, 10 + by, 3, 1);
    eyes(R, 7, 13, 7 + by, f === 2);
    R(INK, 10, 9 + by, 2, 2); R('#ffffff', 10, 9 + by, 1, 1);
    R(INK, 9, 11 + by, 1, 1); R(INK, 12, 11 + by, 1, 1);
    if (f === 1) R('#ff8a9a', 10, 12 + by, 2, 2);
    R('#ffb8c0', 5, 10 + by, 2, 1); R('#ffb8c0', 15, 10 + by, 2, 1);
    R(Wt, 5, 15, 12, 7); R(S, 14, 16, 3, 6);
    R('#4caf7a', 4, 14, 14, 2); R('#3a8a5a', 4, 15, 14, 1); R('#4caf7a', 13, 16, 3, 4); R('#fdf6ee', 13, 19, 3, 1);
    R(Wt, 5, 22, 4, 2); R(Wt, 13, 22, 4, 2); R(S, 5, 23, 4, 1); R(S, 13, 23, 4, 1);
    // 꼬리
    if (f === 1) { R(Wt, 17, 15, 2, 3); R(Wt, 19, 13, 2, 3); } else { R(Wt, 17, 17, 3, 2); R(Wt, 19, 15, 2, 3); }
    // 번호표
    R(Wt, 3, 17, 3, 2);
    R('#ffd45a', 0, 15, 4, 5); R('#e8a838', 0, 19, 4, 1); R(INK, 1, 16, 2, 1); R(INK, 1, 18, 2, 1);
  },
  // 모락이: 마시멜로 꼬치를 굽는 여우
  fox(R, f) {
    const by = f === 1 ? 1 : 0;
    const O = '#e8703a', D = '#c2522a', Wt = '#fdf6ee';
    R(O, 4, 2 + by, 4, 4); R(O, 14, 2 + by, 4, 4); R('#3a2a2a', 4, 1 + by, 2, 2); R('#3a2a2a', 16, 1 + by, 2, 2); R('#ffd0b0', 6, 4 + by, 1, 2); R('#ffd0b0', 15, 4 + by, 1, 2);
    R(O, 4, 5 + by, 14, 8); R(O, 3, 7 + by, 16, 4);
    R(Wt, 3, 10 + by, 5, 3); R(Wt, 14, 10 + by, 5, 3); R(Wt, 8, 10 + by, 6, 4);
    if (f === 2) { R(INK, 6, 8 + by, 3, 1); R(INK, 13, 8 + by, 3, 1); }
    else { R(INK, 6, 7 + by, 3, 2); R(INK, 13, 7 + by, 3, 2); R('#ffd45a', 7, 8 + by, 1, 1); R('#ffd45a', 14, 8 + by, 1, 1); }
    R('#3a2a2a', 10, 11 + by, 2, 1);
    R(O, 6, 14, 10, 8); R(Wt, 9, 15, 4, 6); R(D, 6, 21, 10, 1);
    R('#c9343f', 5, 14, 12, 2); R('#8f1f2e', 5, 15, 12, 1); R('#c9343f', 6, 16, 2, 3);
    R('#3a2a2a', 6, 22, 4, 2); R('#3a2a2a', 12, 22, 4, 2);
    // 꼬리
    R(O, 16, 17, 4, 5); R(O, 18, 15, 3, 5); R(Wt, 19, 13 + (f === 1 ? 1 : 0), 3, 3);
    // 마시멜로 꼬치
    R(O, 4, 17, 3, 2); R('#3a2a2a', 3, 17, 2, 2);
    R('#8a5a34', 3, 15, 1, 2); R('#8a5a34', 2, 13, 1, 2); R('#8a5a34', 1, 11, 1, 2);
    R('#ffffff', 0, 8, 3, 3); R('#f0d0a0', 0, 10, 3, 1);
  },
};

export function npc(id, frame = 0) {
  return outline(mk(22, 24, (R) => NPC_ART[id](R, frame)));
}
