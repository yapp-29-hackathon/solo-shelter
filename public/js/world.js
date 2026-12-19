// 섬 지형, 소품 배치, 모임 자리. 좌표는 480x270 논리 픽셀이다.
import * as art from './art.js';
import { mk, rng, PAL } from './art.js';

export const W = 480;
export const H = 270;

export const DOCK = { x: 240, y: 232 }; // 새 주민이 내리는 곳
export const KEEPER = { x: 213, y: 124 };
export const SEAL = { x: 268, y: 126 };
export const BOARD = { x: 110, y: 84 };
export const SIGN = { x: 240, y: 59.5 }; // 대피소 간판 글자의 가운데

// 모임별 기준 위치와 이름표 위치
export const ZONES = {
  overtime: { x: 372, y: 112, label: { x: 366, y: 40 } },
  blanket: { x: 240, y: 140, label: { x: 240, y: 166 } },
  firstword: { x: 112, y: 132, label: { x: 112, y: 100 } },
  waiting: { x: 372, y: 196, label: { x: 372, y: 224 } },
  thaw: { x: 104, y: 190, label: { x: 132, y: 226 } },
};
const FIRE = { x: 104, y: 190 };

export function inside(x, y) {
  const dx = (x - 240) / 218;
  const dy = (y - 128) / 104;
  const ang = Math.atan2(dy, dx);
  const r = Math.pow(Math.pow(Math.abs(dx), 2.6) + Math.pow(Math.abs(dy), 2.6), 1 / 2.6);
  const wob = 0.035 * Math.sin(ang * 5 + 1) + 0.025 * Math.sin(ang * 9 + 2.3) + 0.015 * Math.sin(ang * 17);
  return r < 1 + wob;
}

// 건물과 큰 소품이 차지해 걸을 수 없는 곳
const BLOCKED = [
  [168, 0, 144, 116], // 대피소
  [358, 40, 58, 58], // 방송 부스
  [86, 40, 48, 46], // 게시판
  [398, 120, 44, 62], // 트리
  [94, 104, 40, 18], // 벤치
  [94, 180, 22, 14], // 모닥불
];
const onDock = (x, y) => x >= 222 && x <= 258 && y >= 206 && y <= 256;

export function walkable(x, y) {
  if (onDock(x, y)) return true;
  if (!(inside(x, y) && inside(x - 7, y) && inside(x + 7, y) && inside(x, y + 5) && inside(x, y - 3))) return false;
  for (const [bx, by, bw, bh] of BLOCKED) if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) return false;
  return true;
}

/** 걸을 수 없는 곳을 눌렀을 때, 출발점 쪽으로 물러나며 가장 가까운 걸을 수 있는 곳을 찾는다. */
export function nearestWalkable(x, y, fromX, fromY) {
  if (walkable(x, y)) return { x, y };
  for (let t = 0.04; t <= 1; t += 0.04) {
    const px = x + (fromX - x) * t;
    const py = y + (fromY - y) * t;
    if (walkable(px, py)) return { x: Math.round(px), y: Math.round(py) };
  }
  return { x: fromX, y: fromY };
}

// 모임별 자리 목록. 기준점에서 가까운 순서로 채운다.
export const SLOT_CAP = 14; // 이보다 많으면 '외 N명'으로 묶는다.
let slotCache = {};
let npcSpots = [];
/** NPC가 선 자리에는 주민 자리를 만들지 않는다. */
export function setNpcSpots(spots) {
  npcSpots = spots;
  slotCache = {};
}
function buildSlots(group) {
  const z = ZONES[group];
  const pts = [];
  if (group === 'thaw') {
    for (const [rx, ry, n, off] of [[24, 13, 8, 0.4], [40, 22, 12, 0.1], [56, 31, 16, 0.3]]) {
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * Math.PI * 2;
        pts.push({ x: Math.round(FIRE.x + Math.cos(a) * rx), y: Math.round(FIRE.y - 2 + Math.sin(a) * ry) });
      }
    }
  } else {
    for (let j = -3; j <= 5; j++)
      for (let i = -5; i <= 5; i++) {
        const x = z.x + i * 15 + (j % 2 ? 7 : 0);
        const y = z.y + j * 10;
        pts.push({ x, y, d: Math.hypot((x - z.x) / 1.5, (y - z.y) * 1.1) + (j < 0 ? 12 : 0) });
      }
    pts.sort((a, b) => a.d - b.d);
  }
  return pts.filter((p) => walkable(p.x, p.y) && Math.hypot(p.x - KEEPER.x, p.y - KEEPER.y) > 12 && Math.hypot(p.x - SEAL.x, p.y - SEAL.y) > 12 && npcSpots.every((n) => Math.hypot(p.x - n.x, p.y - n.y) > 12));
}
export function homePos(group, slot) {
  const slots = (slotCache[group] ||= buildSlots(group));
  if (slot < slots.length) return slots[slot];
  // 자리가 모자라면 기준점 둘레에 겹쳐 선다.
  const r = rng(slot * 7919 + group.length);
  const base = slots[Math.floor(r() * Math.min(slots.length, SLOT_CAP))];
  return { x: base.x + Math.round(r() * 6 - 3), y: base.y + Math.round(r() * 4 - 2) };
}

// ---------------------------------------------------------------------------
// 바닥 그림
// ---------------------------------------------------------------------------

const hash = (x, y) => {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

const PATHS = [
  [[240, 212], [240, 118]],
  [[240, 162], [186, 152], [140, 140], [118, 128]],
  [[186, 152], [150, 176], [126, 186]],
  [[140, 140], [118, 110], [112, 90]],
  [[240, 162], [300, 162], [348, 186], [372, 194]],
  [[300, 162], [338, 134], [372, 108]],
];

function drawGround() {
  return mk(W, H, (R, ctx) => {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const put = (i, c, a = 255) => {
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a;
    };
    const SNOW = hex(PAL.snow);
    const SNOW2 = hex('#e6e8fa');
    const SNOW3 = hex(PAL.snowShade);
    const SPARK = hex('#ffffff');
    const ROCK = [hex('#8a6450'), hex('#75523f'), hex('#5f4236'), hex('#9a7560')];
    const ICE = [hex('#9fc8f5'), hex('#d8ecff')];
    const col = new Int16Array(W).fill(-1);
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mask[y * W + x] = inside(x, y) ? 1 : 0;
    const m = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : mask[y * W + x]);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (m(x, y)) {
          col[x] = y;
          // 넓은 얼룩 그늘과 반짝임으로 눈밭에 결을 준다.
          const blob = Math.sin(x * 0.045 + 1) * Math.cos(y * 0.07) + Math.sin((x + y) * 0.03);
          let c = blob > 0.9 ? SNOW2 : SNOW;
          const h = hash(x, y);
          if (h < 0.035) c = SNOW3;
          else if (h > 0.992) c = SPARK;
          if (!m(x, y + 2)) c = SNOW2; // 남쪽 가장자리 눈 처마
          if (!m(x, y - 1) || !m(x - 1, y) || !m(x + 1, y)) c = SNOW3;
          put(i, c);
        } else {
          let k = 0;
          for (let t = 1; t <= 14; t++) if (m(x, y - t)) { k = t; break; }
          if (k) {
            const stripe = Math.floor((x + Math.floor(hash(Math.floor(x / 6), 7) * 4)) / 5);
            let c = ROCK[Math.floor(hash(stripe, 3) * 3)];
            if (k <= 2) c = SNOW3;
            else if (k === 3) c = ROCK[3];
            else if (hash(x, y) < 0.12) c = ROCK[2];
            if (k >= 12) c = ICE[hash(Math.floor(x / 3), y) < 0.5 ? 0 : 1];
            put(i, c);
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // 눈길: 발자국이 다져 놓은 옅은 길 위에 디딤돌을 놓는다.
    const r = rng(42);
    for (const path of PATHS) {
      for (let s = 0; s < path.length - 1; s++) {
        const [x1, y1] = path[s];
        const [x2, y2] = path[s + 1];
        const len = Math.hypot(x2 - x1, y2 - y1);
        for (let t = 0; t <= len; t += 1) {
          const x = x1 + ((x2 - x1) * t) / len;
          const y = y1 + ((y2 - y1) * t) / len;
          R('#e4e3f6', x - 6, y - 2, 12, 5);
        }
      }
    }
    for (const path of PATHS) {
      for (let s = 0; s < path.length - 1; s++) {
        const [x1, y1] = path[s];
        const [x2, y2] = path[s + 1];
        const len = Math.hypot(x2 - x1, y2 - y1);
        for (let t = 2; t <= len; t += 6) {
          const x = x1 + ((x2 - x1) * t) / len;
          const y = y1 + ((y2 - y1) * t) / len;
          for (const side of [-4, 2]) {
            if (r() < 0.2) continue;
            const sx = Math.round(x + side + r() * 2 - 1);
            const sy = Math.round(y + r() * 3 - 2);
            R('#d9c4b8', sx, sy, 4, 2);
            R('#bfa79c', sx, sy + 2, 4, 1);
            R('#eadbd2', sx, sy, 2, 1);
          }
        }
      }
    }
    // 흩어진 발자국
    for (let i = 0; i < 70; i++) {
      const x = 40 + Math.floor(r() * 400);
      const y = 110 + Math.floor(r() * 110);
      if (!walkable(x, y)) continue;
      R('#c3c8ee', x, y, 2, 1);
      R('#c3c8ee', x + 3, y + 2, 2, 1);
    }

    // 선착장
    for (let y = 204; y < 258; y++) {
      R(y % 5 === 0 ? '#6b4226' : y % 5 === 1 ? '#c08a56' : '#a87244', 220, y, 40, 1);
    }
    for (let y = 204; y < 258; y += 5) { R('#6b4226', 232 + ((y / 5) % 2) * 9, y, 1, 5); }
    R('#452a18', 219, 204, 1, 54); R('#452a18', 260, 204, 1, 54);
    R('#452a18', 220, 258, 40, 2);
    R(PAL.snow, 221, 204, 12, 2); R(PAL.snow, 246, 205, 10, 2); R(PAL.snow, 250, 230, 8, 2); R(PAL.snow, 222, 244, 7, 2);
    for (const x of [222, 256]) { R('#3a2418', x, 258, 3, 8); }

    // 바다 위 얼음 조각
    for (const [x, y, w2] of [[30, 30, 12], [18, 150, 9], [60, 246, 14], [150, 256, 10], [330, 258, 12], [440, 236, 14], [462, 120, 9], [452, 30, 11], [404, 252, 8]]) {
      R('#d8ecff', x, y, w2, 4);
      R('#ffffff', x + 1, y - 1, w2 - 3, 2);
      R('#7fa8e8', x + 1, y + 4, w2 - 2, 1);
    }
  });
}

export function seaTile() {
  return mk(48, 32, (R) => {
    R('#1b2266', 0, 0, 48, 32);
    const r = rng(7);
    for (let y = 0; y < 32; y += 4) {
      for (let x = 0; x < 48; x += 6) {
        const ox = Math.floor(r() * 5) + ((y / 4) % 2) * 3;
        R('#242c7c', x + ox, y + Math.floor(r() * 2), 4, 1);
        if (r() < 0.25) R('#30399a', x + ox + 1, y + 1, 2, 1);
      }
    }
    for (let i = 0; i < 10; i++) R('#151a52', Math.floor(r() * 44), Math.floor(r() * 32), 3, 1);
  });
}

// ---------------------------------------------------------------------------
// 소품 배치
// ---------------------------------------------------------------------------

/** @returns {{ground: HTMLCanvasElement, props: Array<{img, x, y, by}>, lights: Array}} */
export function buildWorld() {
  const props = [];
  // x, y는 스프라이트의 바닥 가운데. by는 앞뒤 정렬 기준.
  const add = (img, x, y, by = y) => props.push({ img, x: Math.round(x - img.width / 2), y: Math.round(y - img.height), by });

  const pines = [
    [52, 96, 1], [70, 70, 1.15], [38, 128, 0.9], [96, 50, 1.1], [130, 40, 1.2], [152, 58, 0.95], [150, 34, 1.05],
    [330, 48, 1.1], [345, 34, 1.2], [318, 70, 0.9], [428, 62, 1.15], [444, 92, 1], [436, 40, 0.95], [456, 122, 0.9],
    [60, 160, 0.95], [44, 190, 0.85], [176, 42, 0.9], [306, 40, 0.95], [72, 44, 0.9],
  ];
  pines.forEach(([x, y, s], i) => { if (inside(x, y)) add(art.pine(i + 3, s), x, y); });

  add(art.lodge(), 240, 114, 110);
  add(art.board(), BOARD.x, BOARD.y);
  add(art.booth(), 386, 96);
  add(art.bigTree(), 420, 180);
  add(art.gifts(), 404, 186);
  add(art.mailbox(), 444, 190);
  add(art.bench(), 112, 120);
  add(art.bench(), 322, 222);
  add(art.firePit(), FIRE.x, FIRE.y + 4, FIRE.y);
  add(art.logSeat(), 78, 196); add(art.logSeat(), 131, 196); add(art.logSeat(), 104, 210);
  add(art.snowman(), 302, 206);
  for (const [x, y] of [[160, 96], [316, 100], [150, 150], [330, 150], [72, 120], [424, 110], [200, 204], [280, 204]]) add(art.lamp(), x, y);
  for (const [x, y] of [[218, 212], [262, 212]]) add(art.candyCane(), x - (x < 240 ? 8 : -8), y);
  for (const [x, y] of [[222, 208], [258, 208], [222, 256], [258, 256]]) add(art.dockPost(), x, y);
  let n = 0;
  for (const [x, y] of [[66, 140], [176, 124], [304, 124], [86, 226], [150, 222], [350, 226], [412, 212], [46, 110], [440, 150], [200, 190], [284, 186], [346, 108]]) add(art.bush(++n), x, y);
  for (const [x, y] of [[62, 212], [80, 220], [98, 228], [170, 232], [188, 234], [386, 222], [402, 214], [426, 196]]) {
    if (inside(x, y) && inside(x, y + 4)) add(art.fence(), x, y);
  }

  // 따뜻한 불빛이 번지는 자리 (x, y, 반경)
  const lights = [
    ...[[160, 96], [316, 100], [150, 150], [330, 150], [72, 120], [424, 110], [200, 204], [280, 204]].map(([x, y]) => ({ x, y: y - 2, r: 18 })),
    { x: 240, y: 118, r: 30 },
    { x: FIRE.x, y: FIRE.y, r: 34, fire: true },
    { x: 420, y: 176, r: 30 },
    { x: 386, y: 98, r: 22 },
  ];

  return { ground: drawGround(), props, lights, boat: art.boat(), fire: FIRE };
}

/** 지붕 처마와 트리의 깜빡이는 전구. t는 초. */
export function drawTwinkles(R, t) {
  const colors = ['#ffd45a', '#ff6a7a', '#7ee0a0', '#7ab8ff'];
  for (let i = 0; i < 17; i++) {
    const x = 170 + i * 8.6;
    const on = (i + Math.floor(t * 2)) % 3 !== 0;
    R(on ? colors[i % 4] : '#6b4226', x, 68 + (i % 2), 2, 2);
  }
  const bulbs = [[412, 134], [424, 140], [408, 148], [430, 152], [416, 158], [402, 162], [436, 164], [422, 168], [410, 172]];
  bulbs.forEach(([x, y], i) => {
    const on = (i + Math.floor(t * 1.5)) % 2 === 0;
    if (on) R(colors[(i + Math.floor(t)) % 4], x, y, 2, 2);
  });
  // 방송 중 표시등
  if (Math.floor(t * 2) % 2 === 0) R('#ff4d4d', 399, 73, 2, 2);
}
