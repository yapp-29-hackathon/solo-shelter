// 솔로 대피소 클라이언트: 실시간 상태, 섬 그리기, 입력 처리.
import * as art from './art.js';
import * as world from './world.js';
import { createUI } from './ui.js';

const params = new URLSearchParams(location.search);
const SCREEN_MODE = params.has('screen'); // 발표 화면: 입소 안내를 띄우지 않고 QR을 보여 준다.

// ---------------------------------------------------------------------------
// 상태
// ---------------------------------------------------------------------------

function loadCid() {
  const make = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    let cid = localStorage.getItem('solo-shelter-cid');
    if (!cid) {
      cid = make();
      localStorage.setItem('solo-shelter-cid', cid);
    }
    return cid;
  } catch {
    return make(); // 저장소를 못 쓰면 이번 방문 동안만 유지한다.
  }
}

const S = {
  cid: loadCid(),
  groups: [],
  ents: new Map(),
  me: null,
  liked: new Set(),
  selected: null,
  connected: false,
  ready: false,
  emotes: [],
  storyMax: 80,
  publicUrl: '',
};

const spriteCache = new Map();
function spritesFor(seed) {
  if (!spriteCache.has(seed)) {
    const look = art.lookFromSeed(seed);
    spriteCache.set(seed, [0, 1, 2].map((f) => art.avatar(look, f)));
  }
  return spriteCache.get(seed);
}

function homeOf(r) {
  return r.x == null ? world.homePos(r.group, r.slot) : { x: r.x, y: r.y };
}

function upsert(r, { arrive = false } = {}) {
  let e = S.ents.get(r.id);
  const home = homeOf(r);
  if (!e) {
    e = { px: home.x, py: home.y, path: [], facing: 1, walkT: 0, bubble: null };
    S.ents.set(r.id, e);
  }
  Object.assign(e, { id: r.id, nick: r.nick, group: r.group, story: r.story, look: r.look, slot: r.slot, likes: r.likes, atHome: r.x == null });
  e.sprites = spritesFor(r.look);
  if (arrive) {
    // 배에서 내려 선착장을 지나 배정된 자리로 걸어간다.
    e.px = world.DOCK.x + 6;
    e.py = world.DOCK.y + 22;
    e.path = [{ x: world.DOCK.x, y: world.DOCK.y - 20 }, home];
    e.arriving = true;
  } else if (!e.arriving && (Math.abs(e.px - home.x) > 1 || Math.abs(e.py - home.y) > 1) && e.path.length === 0) {
    e.px = home.x;
    e.py = home.y;
  }
  return e;
}

export const counts = () => {
  const c = Object.fromEntries(S.groups.map((g) => [g.id, 0]));
  for (const e of S.ents.values()) c[e.group]++;
  return c;
};
const groupOf = (id) => S.groups.find((g) => g.id === id);

// ---------------------------------------------------------------------------
// 네트워크
// ---------------------------------------------------------------------------

let ws = null;
let retry = 0;
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 0;
    S.connected = true;
    ws.send(JSON.stringify({ t: 'hello', cid: S.cid }));
    ui.setConnected(true);
  };
  ws.onclose = () => {
    S.connected = false;
    ui.setConnected(false);
    setTimeout(connect, Math.min(5000, 500 * 2 ** retry++));
  };
  ws.onmessage = (ev) => {
    let m;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (Object.hasOwn(onMessage, m.t)) onMessage[m.t](m);
  };
}
const sendMsg = (m) => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

const onMessage = {
  snapshot(m) {
    S.groups = m.groups;
    setNpcs(m.npcs || []);
    S.emotes = m.emotes;
    S.storyMax = m.storyMax;
    S.chatMax = m.chatMax || 40;
    S.publicUrl = m.publicUrl;
    const seen = new Set();
    for (const r of m.residents) {
      upsert(r);
      seen.add(r.id);
    }
    for (const id of [...S.ents.keys()]) if (!seen.has(id)) S.ents.delete(id);
    S.me = m.me;
    S.liked = new Set(m.liked);
    const first = !S.ready;
    S.ready = true;
    if (first) {
      cam.mode = !isCompact() ? 'overview' : S.me ? 'follow' : 'focus';
      snapCamera();
    }
    if (m.lastBroadcast) ui.showBroadcast(m.lastBroadcast);
    ui.refresh({ first });
  },
  joined(m) {
    const e = upsert(m.resident, { arrive: true });
    S.me = e.id;
    S.liked = new Set();
    cam.mode = isCompact() ? 'follow' : 'overview';
    ui.onJoined(m.neighbors);
    ui.refresh();
  },
  join(m) {
    const e = upsert(m.resident, { arrive: true });
    say(KEEPER_ENT, `${e.nick}님, 어서 와요!`, 2600);
    const host = [...NPC_ENTS.values()].find((n) => n.npc.group === e.group);
    if (host) setTimeout(() => say(host, `${e.nick}님, 이쪽이에요!`, 2600), 1800);
    ui.refresh();
  },
  leave(m) {
    S.ents.delete(m.id);
    if (S.selected === m.id) ui.closeSheet();
    ui.refresh();
  },
  move(m) {
    const e = S.ents.get(m.id);
    if (!e) return;
    e.atHome = false;
    e.path = [{ x: m.x, y: m.y }];
  },
  like(m) {
    const e = S.ents.get(m.id);
    if (!e) return;
    e.likes = m.likes;
    burstHearts(e, 4);
    const from = S.ents.get(m.from);
    if (from) burstHearts(from, 1);
    if (m.from === S.me) S.liked.add(m.id);
    if (m.id === S.me) {
      ui.toast(`${m.fromNick}님이 내 사연에 공감했어요 ♥`);
      try {
        navigator.vibrate?.(60);
      } catch { /* 진동을 지원하지 않는 기기 */ }
    }
    ui.refresh();
  },
  emote(m) {
    const e = S.ents.get(m.id);
    if (e) say(e, m.e, 2400);
  },
  chat(m) {
    const e = S.ents.get(m.id);
    if (e) say(e, m.text, 5200);
    ui.addChat(m.nick, m.text, m.id === S.me);
  },
  broadcast(m) {
    ui.showBroadcast(m.text);
    megaphoneUntil = performance.now() + 6000;
  },
  error() {
    ui.toast('입소 처리에 실패했어요. 다시 시도해 주세요.');
    ui.refresh();
  },
};

// ---------------------------------------------------------------------------
// 화면과 카메라
// ---------------------------------------------------------------------------

const canvas = document.getElementById('stage');
const sctx = canvas.getContext('2d');
const wc = document.createElement('canvas');
wc.width = world.W;
wc.height = world.H;
const wctx = wc.getContext('2d');
const WR = (color, x, y, w = 1, h = 1) => {
  wctx.fillStyle = color;
  wctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

let vw = 0;
let vh = 0;
let dpr = 1;
const cam = { x: world.W / 2, y: world.H / 2, scale: 2, mode: 'overview', focus: { x: 240, y: 150 } };

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  vw = window.innerWidth;
  vh = window.innerHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
}
const overviewScale = () => Math.min(vw / (world.W + 8), vh / (world.H + 8));
/** 좁은 화면(휴대폰)에서는 섬 전체가 너무 작아지므로 내 캐릭터를 따라가는 확대 보기를 쓴다. */
export const isCompact = () => overviewScale() < 2.1;
const zoomScale = () => Math.max(overviewScale() * 1.9, Math.min(3.2, Math.max(2, vw / 200)));

function cameraTarget() {
  if (cam.mode === 'overview' || !isCompact()) return { x: world.W / 2, y: world.H / 2 + (isCompact() ? 6 : 0), scale: overviewScale() };
  const scale = zoomScale();
  let p = cam.focus;
  if (cam.mode === 'follow') {
    const me = S.ents.get(S.me);
    p = me ? { x: me.px, y: me.py - 8 } : { x: world.W / 2, y: world.H / 2 };
  }
  const halfW = vw / scale / 2;
  const halfH = vh / scale / 2;
  const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  return { x: clamp(p.x, halfW - 30, world.W - halfW + 30), y: clamp(p.y, halfH - 60, world.H - halfH + 70), scale };
}
function snapCamera() {
  Object.assign(cam, cameraTarget());
}
const toScreen = (x, y) => ({ x: (x - cam.x) * cam.scale + vw / 2, y: (y - cam.y) * cam.scale + vh / 2 });
const toWorld = (sx, sy) => ({ x: (sx - vw / 2) / cam.scale + cam.x, y: (sy - vh / 2) / cam.scale + cam.y });

// ---------------------------------------------------------------------------
// 효과
// ---------------------------------------------------------------------------

const hearts = [];
const heartSprite = art.heart();
function burstHearts(e, n) {
  for (let i = 0; i < n; i++) hearts.push({ e, dx: (i - (n - 1) / 2) * 6, born: performance.now() + i * 140 });
}
function say(e, text, ms) {
  e.bubble = { text, until: performance.now() + ms };
}
const KEEPER_ENT = { px: world.KEEPER.x, py: world.KEEPER.y, bubble: null, tall: 29 };
const SEAL_ENT = { px: world.SEAL.x, py: world.SEAL.y, bubble: null, tall: 24 };
let megaphoneUntil = 0;

// 모임별 섬에 사는 AI 이웃(NPC). 위치와 대사는 서버가 스냅샷으로 보내 준다.
const NPC_ENTS = new Map(); // id -> { npc, px, py, bubble, tall, sprites }
function setNpcs(list) {
  if (NPC_ENTS.size === list.length && list.every((n) => NPC_ENTS.has(n.id))) return;
  NPC_ENTS.clear();
  for (const n of list) NPC_ENTS.set(n.id, { npc: n, px: n.x, py: n.y, bubble: null, tall: 24, sprites: [0, 1, 2].map((f) => art.npc(n.id, f)) });
  world.setNpcSpots(list.map((n) => ({ x: n.x, y: n.y })));
}
// 가끔 한 명씩 혼잣말을 한다.
setInterval(() => {
  const idle = [...NPC_ENTS.values()].filter((n) => !n.bubble);
  if (!idle.length || document.hidden) return;
  const n = idle[Math.floor(Math.random() * idle.length)];
  say(n, n.npc.idle[Math.floor(Math.random() * n.npc.idle.length)], 3400);
}, 7000);

const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: 0.4 + Math.random() * 0.8, w: Math.random() * 6.28 }));

// ---------------------------------------------------------------------------
// 그리기
// ---------------------------------------------------------------------------

let W0 = null; // buildWorld 결과
let keeperSprites = [];
let sealSprites = [];
let seaPattern = null;

function isHidden(e) {
  return e.slot >= world.SLOT_CAP && e.atHome && !e.arriving && e.id !== S.me && e.id !== S.selected;
}

// 방향키, WASD, 화면 조이스틱이 만드는 이동 방향. 길이는 0에서 1 사이.
const steer = { keys: new Set(), stick: { x: 0, y: 0 }, lastSent: 0, wasMoving: false };
const KEY_DIRS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1],
};
function steerVector() {
  let x = steer.stick.x;
  let y = steer.stick.y;
  for (const code of steer.keys) {
    x += KEY_DIRS[code][0];
    y += KEY_DIRS[code][1];
  }
  const len = Math.hypot(x, y);
  return len > 1 ? { x: x / len, y: y / len } : { x, y };
}

function steerMe(dt, now) {
  const me = S.ents.get(S.me);
  const v = steerVector();
  const moving = Boolean(me) && !me.arriving && Math.hypot(v.x, v.y) > 0.15;
  if (moving) {
    me.path = [];
    me.atHome = false;
    const speed = 52 * dt;
    // 막힌 방향은 빼고 나머지 축으로 미끄러지듯 움직인다.
    const nx = me.px + v.x * speed;
    const ny = me.py + v.y * speed * 0.8;
    if (world.walkable(nx, ny)) {
      me.px = nx;
      me.py = ny;
    } else if (world.walkable(nx, me.py)) me.px = nx;
    else if (world.walkable(me.px, ny)) me.py = ny;
    if (Math.abs(v.x) > 0.2) me.facing = v.x > 0 ? 1 : -1;
    me.walkT += dt;
    if (cam.mode === 'focus') {
      cam.mode = 'follow';
      ui.refresh();
    }
    if (now - steer.lastSent > 140) {
      steer.lastSent = now;
      sendMsg({ t: 'move', x: Math.round(me.px), y: Math.round(me.py) });
    }
  } else if (steer.wasMoving && me) {
    // 멈춘 자리를 한 번 더 알려 다른 화면과 위치를 맞춘다.
    setTimeout(() => sendMsg({ t: 'move', x: Math.round(me.px), y: Math.round(me.py) }), 150);
  }
  if (me) me.steering = moving;
  steer.wasMoving = moving;
}

function step(dt, now) {
  steerMe(dt, now);
  for (const e of S.ents.values()) {
    if (e.path.length) {
      const target = e.path[0];
      const dx = target.x - e.px;
      const dy = target.y - e.py;
      const dist = Math.hypot(dx, dy);
      const speed = (e.arriving ? 62 : 46) * dt;
      if (Math.abs(dx) > 0.5) e.facing = dx > 0 ? 1 : -1;
      if (dist <= speed) {
        e.px = target.x;
        e.py = target.y;
        e.path.shift();
        if (!e.path.length) e.arriving = false;
      } else {
        e.px += (dx / dist) * speed;
        e.py += (dy / dist) * speed;
      }
      e.walkT += dt;
    } else if (!e.steering) e.walkT = 0;
  }
  const t = cameraTarget();
  const k = 1 - Math.pow(0.002, dt);
  cam.x += (t.x - cam.x) * k;
  cam.y += (t.y - cam.y) * k;
  cam.scale += (t.scale - cam.scale) * k;
  while (hearts.length && now - hearts[0].born > 1800) hearts.shift();
}

function drawWorld(now) {
  const t = now / 1000;
  wctx.clearRect(0, 0, world.W, world.H);
  // 배는 선착장 옆에서 살짝 흔들린다.
  wctx.drawImage(W0.ground, 0, 0);
  wctx.drawImage(W0.boat, 264, 249 + Math.round(Math.sin(t * 1.4)));

  // 따뜻한 불빛
  for (const l of W0.lights) {
    const flick = l.fire ? 1 + Math.sin(t * 9) * 0.05 + Math.sin(t * 5.3) * 0.04 : 1;
    for (const [k, a] of [[1, 0.1], [0.7, 0.12], [0.42, 0.14]]) {
      wctx.fillStyle = `rgba(255,176,72,${a})`;
      wctx.beginPath();
      wctx.ellipse(l.x, l.y, l.r * k * flick, l.r * k * 0.55 * flick, 0, 0, Math.PI * 2);
      wctx.fill();
    }
  }

  const items = [];
  for (const p of W0.props) items.push({ by: p.by, draw: () => wctx.drawImage(p.img, p.x, p.y) });
  items.push({ by: W0.fire.y + 1, draw: () => art.drawFlame(WR, W0.fire.x, W0.fire.y - 1, Math.floor(t * 7)) });
  const kf = Math.floor(t * 1.6) % 6 === 0 ? 2 : Math.floor(t * 2) % 2;
  items.push({ by: KEEPER_ENT.py, draw: () => wctx.drawImage(keeperSprites[kf], KEEPER_ENT.px - 12, KEEPER_ENT.py - 29) });
  const sf = Math.floor(t * 1.3 + 2) % 7 === 0 ? 2 : Math.floor(t * 1.5) % 2;
  items.push({ by: SEAL_ENT.py, draw: () => wctx.drawImage(sealSprites[sf], SEAL_ENT.px - 12, SEAL_ENT.py - 25) });

  let ni = 0;
  for (const n of NPC_ENTS.values()) {
    const ph = t * 1.7 + ni++ * 1.3;
    const nf = Math.floor(ph * 0.8) % 5 === 0 ? 2 : Math.floor(ph) % 2;
    items.push({ by: n.py, draw: () => wctx.drawImage(n.sprites[nf], n.px - 12, n.py - 25) });
  }

  for (const e of S.ents.values()) {
    if (isHidden(e)) continue;
    items.push({
      by: e.py + (e.id === S.me ? 0.3 : 0),
      draw: () => {
        const frame = e.path.length || e.steering ? 1 + (Math.floor(e.walkT * 7) % 2) : 0;
        const img = e.sprites[frame];
        const x = Math.round(e.px);
        const y = Math.round(e.py);
        wctx.fillStyle = 'rgba(60,70,140,0.22)';
        wctx.fillRect(x - 6, y - 1, 12, 2);
        wctx.fillRect(x - 4, y + 1, 8, 1);
        if (e.facing < 0) {
          wctx.save();
          wctx.translate(x, 0);
          wctx.scale(-1, 1);
          wctx.drawImage(img, -9, y - 23);
          wctx.restore();
        } else wctx.drawImage(img, x - 9, y - 23);
      },
    });
  }
  items.sort((a, b) => a.by - b.by);
  for (const it of items) it.draw();

  world.drawTwinkles(WR, t);
  // 굴뚝 연기
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.35 + i / 4) % 1;
    wctx.fillStyle = `rgba(240,240,255,${0.5 * (1 - p)})`;
    const s = 3 + p * 5;
    wctx.fillRect(Math.round(197 + Math.sin(p * 5 + i) * 3 - s / 2), Math.round(18 - p * 22), Math.round(s), Math.round(s));
  }
  // 방송 중일 때 확성기에서 퍼지는 소리 표시
  if (now < megaphoneUntil && Math.floor(t * 4) % 2 === 0) {
    WR('#ffd45a', 382, 44, 2, 1); WR('#ffd45a', 380, 49, 2, 1); WR('#ffd45a', 382, 54, 2, 1);
  }
  // 하트
  for (const h of hearts) {
    const age = (now - h.born) / 1800;
    if (age < 0) continue;
    wctx.globalAlpha = age > 0.7 ? (1 - age) / 0.3 : 1;
    wctx.drawImage(heartSprite, Math.round(h.e.px + h.dx - 4 + Math.sin(age * 9 + h.dx) * 2), Math.round(h.e.py - 30 - age * 22));
    wctx.globalAlpha = 1;
  }
}

function pill(text, sx, sy, { bg = 'rgba(21,26,74,0.9)', fg = '#fff6dc', border = '#fff6dc', size = 12, bold = false } = {}) {
  sctx.font = `${bold ? 'bold ' : ''}${size}px Galmuri11, sans-serif`;
  const w = Math.ceil(sctx.measureText(text).width) + size * 1.1;
  const h = Math.round(size * 1.75);
  const x = Math.round(sx - w / 2);
  const y = Math.round(sy - h / 2);
  sctx.fillStyle = border;
  sctx.fillRect(x - 2, y, w + 4, h);
  sctx.fillRect(x, y - 2, w, h + 4);
  sctx.fillStyle = bg;
  sctx.fillRect(x, y, w, h);
  sctx.fillStyle = fg;
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillText(text, Math.round(sx), Math.round(sy + 1));
  return { x: x - 2, y: y - 2, w: w + 4, h: h + 4 };
}

function bubble(text, sx, sy, size) {
  sctx.font = `${size}px Galmuri11, sans-serif`;
  // 긴 말은 화면 폭에 맞춰 여러 줄로 나눈다.
  const maxW = Math.min(vw * 0.62, size * 15);
  const lines = [];
  let line = '';
  for (const ch of Array.from(text)) {
    if (line && sctx.measureText(line + ch).width > maxW) {
      lines.push(line);
      line = ch === ' ' ? '' : ch;
    } else line += ch;
  }
  if (line) lines.push(line);
  if (lines.length > 3) {
    lines.length = 3;
    lines[2] = `${lines[2].slice(0, -1)}…`;
  }
  const lineH = Math.round(size * 1.35);
  const w = Math.ceil(Math.max(...lines.map((l) => sctx.measureText(l).width))) + size * 1.2;
  const h = lineH * lines.length + Math.round(size * 0.6);
  const x = Math.round(Math.max(4, Math.min(vw - w - 4, sx - w / 2)));
  const y = Math.round(sy - h);
  sctx.fillStyle = '#2b2140';
  sctx.fillRect(x - 2, y, w + 4, h);
  sctx.fillRect(x, y - 2, w, h + 4);
  sctx.fillRect(Math.round(sx) - 4, y + h, 8, 5);
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(x, y, w, h);
  sctx.fillRect(Math.round(sx) - 2, y + h - 1, 4, 4);
  sctx.fillStyle = '#2b2140';
  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  lines.forEach((l, i) => sctx.fillText(l, x + w / 2, y + Math.round(size * 0.3) + lineH * i + lineH / 2 + 1));
}

let hitZones = []; // 화면에 그린 이름표의 클릭 영역

function drawScreen(now) {
  const t = now / 1000;
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.imageSmoothingEnabled = false;
  // 바다
  const o = toScreen(Math.sin(t * 0.25) * 6, Math.cos(t * 0.2) * 3);
  seaPattern.setTransform(new DOMMatrix([cam.scale, 0, 0, cam.scale, o.x, o.y]));
  sctx.fillStyle = seaPattern;
  sctx.fillRect(0, 0, vw, vh);
  // 섬
  const p0 = toScreen(0, 0);
  sctx.drawImage(wc, Math.round(p0.x), Math.round(p0.y), Math.round(world.W * cam.scale), Math.round(world.H * cam.scale));

  // 간판 글자는 화면 해상도로 또렷하게 얹는다.
  {
    const p = toScreen(world.SIGN.x, world.SIGN.y);
    const size = Math.round(cam.scale * 10);
    sctx.font = `bold ${size}px Galmuri11, sans-serif`;
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillStyle = '#452a18';
    sctx.fillText('솔로 대피소', Math.round(p.x), Math.round(p.y + Math.max(1, cam.scale / 2)));
    sctx.fillStyle = '#fff6dc';
    sctx.fillText('솔로 대피소', Math.round(p.x), Math.round(p.y));
  }

  const labelSize = Math.max(11, Math.min(15, Math.round(cam.scale * 3.8)));
  hitZones = [];
  const c = counts();
  const leader = Math.max(0, ...Object.values(c));
  for (const g of S.groups) {
    const z = world.ZONES[g.id];
    const p = toScreen(z.label.x, z.label.y);
    const top = c[g.id] === leader && leader > 0;
    const box = pill(`${g.name} ${c[g.id]}명`, p.x, p.y, { size: labelSize, bg: top ? '#c9343f' : 'rgba(21,26,74,0.9)', border: top ? '#ffd45a' : '#fff6dc' });
    hitZones.push({ ...box, group: g.id });
    let over = 0;
    for (const e of S.ents.values()) if (e.group === g.id && isHidden(e)) over++;
    if (over > 0) {
      const q = toScreen(z.x + 38, z.y + 6);
      const b2 = pill(`외 ${over}명`, q.x, q.y, { size: labelSize, bg: '#fff6dc', fg: '#2b2140', border: '#2b2140' });
      hitZones.push({ ...b2, group: g.id });
    }
  }

  // 내 표시와 선택한 주민 이름
  const me = S.ents.get(S.me);
  const sel = S.ents.get(S.selected);
  if (sel && sel !== me) {
    const p = toScreen(sel.px, sel.py - 27);
    pill(sel.nick, p.x, p.y - labelSize * 0.6, { size: labelSize, bg: '#fff6dc', fg: '#2b2140', border: '#2b2140' });
  }
  if (me) {
    const p = toScreen(me.px, me.py - 26);
    const bobY = Math.round(Math.sin(t * 5) * 2);
    const s = Math.max(5, Math.round(cam.scale * 1.8));
    sctx.font = `bold ${labelSize + 2}px Galmuri11, sans-serif`;
    sctx.textAlign = 'center';
    sctx.textBaseline = 'alphabetic';
    sctx.lineWidth = 4;
    sctx.strokeStyle = '#2b2140';
    sctx.strokeText('나', p.x, p.y - s * 2 - 4 + bobY);
    sctx.fillStyle = '#ffd45a';
    sctx.fillText('나', p.x, p.y - s * 2 - 4 + bobY);
    sctx.fillStyle = '#2b2140';
    sctx.beginPath();
    sctx.moveTo(p.x - s - 2, p.y - s * 1.6 - 2 + bobY);
    sctx.lineTo(p.x + s + 2, p.y - s * 1.6 - 2 + bobY);
    sctx.lineTo(p.x, p.y + 3 + bobY);
    sctx.fill();
    sctx.fillStyle = '#ffd45a';
    sctx.beginPath();
    sctx.moveTo(p.x - s + 1, p.y - s * 1.6 + bobY);
    sctx.lineTo(p.x + s - 1, p.y - s * 1.6 + bobY);
    sctx.lineTo(p.x, p.y + bobY);
    sctx.fill();
  }

  // 말풍선
  // NPC 이름표
  for (const n of NPC_ENTS.values()) {
    if (n.bubble) continue;
    const p = toScreen(n.px, n.py - 27);
    pill(n.npc.name, p.x, p.y - labelSize * 0.55, { size: Math.max(10, labelSize - 2), bg: '#fff6dc', fg: '#2b2140', border: '#e8a04a' });
  }

  const speakers = [KEEPER_ENT, SEAL_ENT, ...NPC_ENTS.values(), ...S.ents.values()];
  for (const e of speakers) {
    if (!e.bubble) continue;
    if (now > e.bubble.until) {
      e.bubble = null;
      continue;
    }
    if (e.id && isHidden(e)) continue;
    const p = toScreen(e.px, e.py - (e.tall || 25) - (e.id === S.me ? 14 : 2));
    bubble(e.bubble.text, p.x, p.y, labelSize + 1);
  }

  // 눈발
  sctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const f of flakes) {
    const x = ((f.x + Math.sin(t * 0.6 + f.w) * 0.01 + t * 0.004 * f.s) % 1) * vw;
    const y = ((f.y + t * 0.03 * f.s) % 1) * vh;
    const s = f.s > 0.9 ? 3 : 2;
    sctx.fillRect(Math.round(x), Math.round(y), s, s);
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  step(dt, now);
  drawWorld(now);
  drawScreen(now);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------------------
// 입력
// ---------------------------------------------------------------------------

const KEEPER_LINES = ['어서 와요. 스노우볼로 다 보고 있었어요.', '커플주의보는 제가 지켜볼게요.', '여긴 혼자 와도 혼자가 아니에요.', '사연은 한 줄이면 충분해요.'];

function onTap(sx, sy) {
  for (const z of hitZones) {
    if (sx >= z.x - 4 && sx <= z.x + z.w + 4 && sy >= z.y - 4 && sy <= z.y + z.h + 4) return ui.openGroup(z.group);
  }
  const p = toWorld(sx, sy);
  const hits = [];
  for (const e of S.ents.values()) {
    if (isHidden(e)) continue;
    if (Math.abs(p.x - e.px) <= 10 && p.y >= e.py - 27 && p.y <= e.py + 4) hits.push({ e, d: Math.hypot(p.x - e.px, p.y - (e.py - 11)) });
  }
  if (hits.length) {
    hits.sort((a, b) => a.d - b.d);
    // 눌린 곳 가까이 겹쳐 선 주민까지 함께 모은다.
    const near = [...S.ents.values()].filter((e) => !isHidden(e) && Math.hypot(e.px - hits[0].e.px, e.py - hits[0].e.py) <= 9);
    if (near.length > 1) return ui.openList(near, '이 자리에 모인 주민');
    return ui.openResident(hits[0].e.id);
  }
  for (const n of NPC_ENTS.values()) {
    if (Math.abs(p.x - n.px) < 12 && p.y > n.py - 34 && p.y < n.py + 3) return ui.openNpc(n.npc.id);
  }
  if (Math.abs(p.x - KEEPER_ENT.px) < 12 && p.y > KEEPER_ENT.py - 28 && p.y < KEEPER_ENT.py + 3) {
    say(KEEPER_ENT, KEEPER_LINES[Math.floor(Math.random() * KEEPER_LINES.length)], 3200);
    return ui.openNoel();
  }
  if (Math.abs(p.x - SEAL_ENT.px) < 12 && p.y > SEAL_ENT.py - 26 && p.y < SEAL_ENT.py + 3) return say(SEAL_ENT, '뀨!', 1600);
  if (Math.abs(p.x - world.BOARD.x) < 24 && p.y > world.BOARD.y - 42 && p.y < world.BOARD.y + 2) return ui.openBoard();

  const me = S.ents.get(S.me);
  if (!me) return ui.nudgeJoin();
  if (me.arriving) return;
  const target = world.nearestWalkable(Math.round(p.x), Math.round(p.y), Math.round(me.px), Math.round(me.py));
  me.path = [target];
  me.atHome = false;
  sendMsg({ t: 'move', x: target.x, y: target.y });
  if (cam.mode === 'focus') cam.mode = 'follow';
  ui.closeSheet();
}

// 짧게 누르면 선택하거나 걷고, 끌면(확대 보기에서) 섬을 둘러본다.
let down = null;
canvas.addEventListener('pointerdown', (ev) => {
  down = { x: ev.clientX, y: ev.clientY, lx: ev.clientX, ly: ev.clientY, dragging: false };
  canvas.setPointerCapture?.(ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => {
  if (!down) return;
  if (!down.dragging && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 12 && isCompact() && cam.mode !== 'overview') {
    down.dragging = true;
    cam.focus = { x: cam.x, y: cam.y };
    cam.mode = 'focus';
    ui.refresh();
  }
  if (down.dragging) {
    cam.focus.x = Math.max(0, Math.min(world.W, cam.focus.x - (ev.clientX - down.lx) / cam.scale));
    cam.focus.y = Math.max(0, Math.min(world.H, cam.focus.y - (ev.clientY - down.ly) / cam.scale));
    cam.x = cam.focus.x;
    cam.y = cam.focus.y;
  }
  down.lx = ev.clientX;
  down.ly = ev.clientY;
});
canvas.addEventListener('pointerup', (ev) => {
  if (!down) return;
  const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
  const dragging = down.dragging;
  down = null;
  if (!dragging && moved < 12) onTap(ev.clientX, ev.clientY);
});
canvas.addEventListener('pointercancel', () => (down = null));

// 키보드: 방향키와 WASD. 글을 쓰는 중이거나 카드가 가운데 떠 있을 때는 끼어들지 않는다.
const typing = (el) => el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.isContentEditable);
window.addEventListener('keydown', (ev) => {
  if (!Object.hasOwn(KEY_DIRS, ev.code) || typing(ev.target) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (!S.me) return;
  if (ui.isBlocking()) return;
  ev.preventDefault();
  if (!steer.keys.size) ui.closeSheet();
  steer.keys.add(ev.code);
});
window.addEventListener('keyup', (ev) => steer.keys.delete(ev.code));
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !typing(ev.target) && S.me && !ui.isBlocking() && ev.target.tagName !== 'BUTTON') {
    ev.preventDefault();
    ui.focusChat();
  }
});
window.addEventListener('blur', () => {
  steer.keys.clear();
  steer.stick = { x: 0, y: 0 };
});

// 터치 화면용 조이스틱
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('stick-knob');
let stickPointer = null;
function stickMove(ev) {
  const r = stickEl.getBoundingClientRect();
  const max = r.width / 2 - 14;
  let dx = ev.clientX - (r.left + r.width / 2);
  let dy = ev.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > max) {
    dx = (dx / len) * max;
    dy = (dy / len) * max;
  }
  knobEl.style.transform = `translate(${Math.round(dx)}px, ${Math.round(dy)}px)`;
  steer.stick = { x: dx / max, y: dy / max };
}
function stickEnd() {
  stickPointer = null;
  steer.stick = { x: 0, y: 0 };
  knobEl.style.transform = '';
}
stickEl.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  stickPointer = ev.pointerId;
  stickEl.setPointerCapture?.(ev.pointerId);
  ui.closeSheet();
  stickMove(ev);
});
stickEl.addEventListener('pointermove', (ev) => ev.pointerId === stickPointer && stickMove(ev));
stickEl.addEventListener('pointerup', stickEnd);
stickEl.addEventListener('pointercancel', stickEnd);

// ---------------------------------------------------------------------------
// UI에 내어 주는 기능
// ---------------------------------------------------------------------------

const app = {
  S,
  SCREEN_MODE,
  counts,
  groupOf,
  isCompact,
  keeperPortrait: () => keeperSprites[0],
  avatarSprite: (seed) => spritesFor(seed)[0],
  miniIsland: art.miniIsland,
  seaTileUrl: () => world.seaTile().toDataURL(),
  async classify(story, manual = false) {
    const res = await fetch('/api/classify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cid: S.cid, story, manual }),
    });
    if (!res.ok) throw new Error(`classify ${res.status}`);
    return res.json();
  },
  async askNoel(text) {
    const res = await fetch('/api/noel', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cid: S.cid, text }),
    });
    if (!res.ok) throw new Error(`noel ${res.status}`);
    return res.json();
  },
  noelSay: (text) => say(KEEPER_ENT, text, 4200),
  npcs: () => [...NPC_ENTS.values()].map((n) => n.npc),
  npcPortraitUrl: (id) => NPC_ENTS.get(id).sprites[0].toDataURL(),
  async askNpc(id, text, history) {
    const res = await fetch('/api/npc', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cid: S.cid, npc: id, text, history }),
    });
    if (!res.ok) throw new Error(`npc ${res.status}`);
    return res.json();
  },
  npcSay: (id, text) => NPC_ENTS.has(id) && say(NPC_ENTS.get(id), text, 4200),
  join: (ticket, group, isPublic) => sendMsg({ t: 'join', ticket, group, isPublic }),
  like: (id) => sendMsg({ t: 'like', id }),
  emote: (e) => sendMsg({ t: 'emote', e }),
  chat: (text) => sendMsg({ t: 'chat', text }),
  leave() {
    sendMsg({ t: 'leave' });
    S.me = null;
    S.liked = new Set();
    cam.mode = 'overview';
  },
  select(id) {
    S.selected = id;
  },
  setView(mode) {
    cam.mode = mode;
  },
  viewMode: () => cam.mode,
  focusZone(groupId) {
    const z = world.ZONES[groupId];
    cam.focus = { x: z.x, y: z.y };
    if (isCompact()) cam.mode = 'focus';
  },
  focusEnt(id) {
    const e = S.ents.get(id);
    if (e && isCompact() && id !== S.me) {
      cam.focus = { x: e.px, y: e.py + 14 };
      cam.mode = 'focus';
    }
  },
};
const ui = createUI(app);

async function boot() {
  try {
    await Promise.all([document.fonts.load('11px Galmuri11'), document.fonts.load('bold 11px Galmuri11')]);
  } catch { /* 글꼴이 없어도 기본 글꼴로 진행한다. */ }
  W0 = world.buildWorld();
  keeperSprites = [0, 1, 2].map((f) => art.keeper(f));
  sealSprites = [0, 1, 2].map((f) => art.seal(f));
  seaPattern = sctx.createPattern(world.seaTile(), 'repeat');
  resize();
  snapCamera();
  window.addEventListener('resize', () => {
    resize();
    ui.refresh();
  });
  ui.init();
  connect();
  requestAnimationFrame(frame);
}
boot();
