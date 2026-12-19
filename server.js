// 솔로 대피소 서버: 정적 파일 + 실시간 주민 상태(WebSocket) + AI 대피소장.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GROUPS, GROUP_IDS, groupById, ruleHint, randomNick, scrubContact, cleanChat } from './lib/groups.js';
import { classifyStory, broadcastLine, noelReply, npcReply, aiStatus } from './lib/ai.js';
import { npcById, npcFallback, publicNpcs } from './lib/npcs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(here, 'public');
const DATA_FILE = process.env.SOLO_DATA_FILE || path.join(here, 'data', 'state.json');
const PORT = Number(process.env.PORT || 3000);
const ADMIN_KEY = process.env.SOLO_ADMIN_KEY || '';
const PUBLIC_URL = process.env.SOLO_PUBLIC_URL || '';

const STORY_MAX = 80;
const WORLD_W = 480;
const WORLD_H = 270;
const IDLE_EVICT_MS = Number(process.env.SOLO_IDLE_MINUTES || 30) * 60 * 1000;
const TICKET_TTL_MS = 15 * 60 * 1000;
const CHAT_MAX = 40;
const EMOTES = ['👋', '😂', '🥹', '❄️', '🎄', '♥'];

// ---------------------------------------------------------------------------
// 상태
// ---------------------------------------------------------------------------

/** id -> 주민. 원문 사연은 저장하지 않는다. story는 본인이 공개를 고른 확인 문구만 담는다. */
const residents = new Map();
/** ticket -> 입소 전 배정 확인서. 원문은 여기에만 잠시 머물고 입소하면 지운다. */
const tickets = new Map();
/** id -> 열린 소켓들 */
const sockets = new Map();
const allSockets = new Set();

const publicId = (cid) => crypto.createHash('sha256').update(String(cid)).digest('hex').slice(0, 12);
const validCid = (cid) => typeof cid === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(cid);

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    for (const r of raw.residents || []) {
      if (!GROUP_IDS.includes(r.group)) continue;
      residents.set(r.id, { ...r, likedBy: new Set(r.likedBy || []), lastSeen: Date.now() });
    }
    console.log(`[state] 주민 ${residents.size}명을 불러왔습니다.`);
  } catch {
    /* 첫 실행 */
  }
}

let saveTimer = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const out = { residents: [...residents.values()].map((r) => ({ ...r, likedBy: [...r.likedBy] })) };
    fs.mkdir(path.dirname(DATA_FILE), { recursive: true }, () => {
      fs.writeFile(DATA_FILE, JSON.stringify(out), () => {});
    });
  }, 1500);
}

const view = (r) => ({
  id: r.id,
  nick: r.nick,
  group: r.group,
  story: r.story,
  look: r.look,
  slot: r.slot,
  x: r.x,
  y: r.y,
  likes: r.likedBy.size,
});

function counts() {
  const c = Object.fromEntries(GROUP_IDS.map((g) => [g, 0]));
  for (const r of residents.values()) c[r.group]++;
  return c;
}

function freeSlot(group) {
  const used = new Set();
  for (const r of residents.values()) if (r.group === group) used.add(r.slot);
  let s = 0;
  while (used.has(s)) s++;
  return s;
}

function send(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function broadcast(msg, except) {
  const data = JSON.stringify(msg);
  for (const ws of allSockets) if (ws !== except && ws.readyState === 1) ws.send(data);
}

function snapshotFor(id) {
  const me = id && residents.get(id);
  const liked = [];
  if (me) for (const r of residents.values()) if (r.likedBy.has(id)) liked.push(r.id);
  return {
    t: 'snapshot',
    groups: GROUPS.map(({ keywords, about, ...g }) => g),
    npcs: publicNpcs(),
    residents: [...residents.values()].map(view),
    me: me ? me.id : null,
    liked,
    emotes: EMOTES,
    storyMax: STORY_MAX,
    chatMax: CHAT_MAX,
    publicUrl: PUBLIC_URL,
    lastBroadcast: lastBroadcast && Date.now() - lastBroadcast.at < 20000 ? lastBroadcast.text : null,
  };
}

// ---------------------------------------------------------------------------
// 방송: 실제로 확인된 변화만 알린다.
// ---------------------------------------------------------------------------

let lastBroadcast = null;
let broadcastBusy = false;
let pendingEvent = null;
const MILESTONES = [10, 20, 30, 50, 75, 100, 150, 200];

function rankEvents(before, after, joinedGroup) {
  const events = [];
  const g = groupById(joinedGroup);
  const total = Object.values(after).reduce((a, b) => a + b, 0);
  for (const other of GROUPS) {
    if (other.id === joinedGroup) continue;
    // 동률이었다가 한 명 차이로 앞서게 된 순간만 추월로 본다.
    if (before[joinedGroup] === before[other.id] && before[other.id] > 0 && after[joinedGroup] > after[other.id]) {
      events.push({
        priority: 3,
        facts: [
          `방금 ${g.name}(${after[joinedGroup]}명)이 ${other.name}(${after[other.id]}명)을 추월했다`,
          `${g.name}은 ${g.about}이 모인 곳이다`,
          `현재 전체 대피 인원은 ${total}명이다`,
        ],
        fallback: `방금 ${g.name}이 ${other.name}을 추월했습니다. 현재 ${after[joinedGroup]}명 대 ${after[other.id]}명입니다.`,
      });
    }
  }
  const max = Math.max(...Object.values(after));
  const prevMax = Math.max(...Object.values(before));
  const leaders = GROUP_IDS.filter((id) => after[id] === max);
  const prevLeaders = GROUP_IDS.filter((id) => before[id] === prevMax && prevMax > 0);
  if (leaders.length === 1 && leaders[0] === joinedGroup && max >= 2 && !(prevLeaders.length === 1 && prevLeaders[0] === joinedGroup)) {
    events.push({
      priority: 4,
      facts: [
        `방금 ${g.name}이 ${max}명으로 섬에서 가장 붐비는 모임이 됐다`,
        `${g.name}은 ${g.about}이 모인 곳이다`,
        `현재 전체 대피 인원은 ${total}명이다`,
      ],
      fallback: `속보입니다. ${g.name}이 ${max}명으로 섬에서 가장 붐비는 모임이 됐습니다.`,
    });
  }
  if (MILESTONES.includes(total)) {
    events.push({
      priority: 5,
      facts: [`방금 전체 대피 인원이 ${total}명을 넘어섰다`, `가장 붐비는 모임은 ${leaders.map((id) => groupById(id).name).join(', ')}(${max}명)이다`],
      fallback: `대피 인원이 ${total}명을 돌파했습니다. 섬이 북적이기 시작합니다.`,
    });
  }
  if (before[joinedGroup] === 0 && total > 1) {
    events.push({
      priority: 1,
      facts: [`방금 ${g.name}에 첫 주민이 도착해 불이 켜졌다`, `${g.name}의 자리는 ${g.place}이다`],
      fallback: `${g.name}에 첫 주민이 도착했습니다. ${g.place}에 불이 켜졌습니다.`,
    });
  }
  events.sort((a, b) => b.priority - a.priority);
  return events[0] || null;
}

async function announce(event) {
  if (!event) return;
  if (broadcastBusy) {
    if (!pendingEvent || event.priority >= pendingEvent.priority) pendingEvent = event;
    return;
  }
  broadcastBusy = true;
  const snapshotCounts = JSON.stringify(counts());
  let text = await broadcastLine(event.facts);
  // AI가 쓰는 동안 인원이 바뀌었으면 사실과 어긋날 수 있으니 확인된 문장으로 내보낸다.
  if (!text || JSON.stringify(counts()) !== snapshotCounts) text = event.fallback;
  lastBroadcast = { text, at: Date.now() };
  broadcast({ t: 'broadcast', text });
  setTimeout(() => {
    broadcastBusy = false;
    const next = pendingEvent;
    pendingEvent = null;
    if (next) announce(next);
  }, 7000);
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const classifyGate = new Map(); // id -> {last, n}

async function handleClassify(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad_request' });
  }
  const { cid } = body;
  const story = String(body.story || '').replace(/\s+/g, ' ').trim().slice(0, STORY_MAX);
  if (!validCid(cid) || story.length < 2) return json(res, 400, { error: 'bad_request' });
  const id = publicId(cid);
  const gate = classifyGate.get(id) || { last: 0, n: 0 };
  if ((!body.manual && Date.now() - gate.last < 1500) || gate.n >= 40) return json(res, 429, { error: 'slow_down' });
  classifyGate.set(id, { last: Date.now(), n: gate.n + 1 });

  // manual: 기다리다가 직접 고르기로 한 경우. AI를 다시 부르지 않고 확인서만 만든다.
  const ai = body.manual ? null : await classifyStory(story);
  const taken = new Set([...residents.values()].map((r) => r.nick));
  const existing = residents.get(id);
  const ticket = crypto.randomBytes(12).toString('hex');
  const scrubbed = scrubContact(story);
  const t = {
    id,
    at: Date.now(),
    nick: existing ? existing.nick : randomNick(taken),
    // AI가 다듬어 준 문구가 있으면 그것을, 없으면 연락처만 가린 원문을 공개 후보로 쓴다.
    publicText: ai ? (ai.publicOk ? scrubContact(ai.publicText) : '') : scrubbed,
    suggested: ai ? ai.group : null,
  };
  tickets.set(ticket, t);
  const suggested = t.suggested;
  json(res, 200, {
    ticket,
    nick: t.nick,
    source: ai ? 'ai' : 'manual',
    group: suggested,
    hint: ai ? null : ruleHint(story),
    welcome: ai ? ai.welcome : null,
    publicText: t.publicText,
  });
}

// ---- 노엘과 대화 -----------------------------------------------------------
const noelGate = new Map(); // id -> {last, n}
const NOEL_SMALLTALK = [
  '여긴 혼자 와도 혼자가 아니에요. 스노우볼로 다 지켜보고 있거든요.',
  '그 마음, 이 바다에 표류 중인 이웃들도 다 알아요.',
  '따뜻한 코코아 한 잔 마신 셈 치고, 모닥불 쪽으로 가 볼래요?',
  '오늘 밤 눈은 제가 예쁘게 내려 둘게요.',
];
function noelFallback(text, c, total, top) {
  if (/미션|할 일|뭐 해|뭐해/.test(text)) return '오늘 미션은 세 가지예요. 이웃 사연에 공감 보내기, 채팅으로 한마디, 다른 섬 구경하기!';
  if (/분위기|몇 명|인원|사람|북적|어때/.test(text)) return total ? `지금 ${total}명이 표류 중이에요. ${top.name} 쪽이 ${c[top.id]}명으로 제일 북적여요.` : '아직 조용해요. 첫 번째 주민이 되어 줄래요?';
  if (/크리스마스|이브|성탄/.test(text)) return '이불과 귤, 그리고 이 섬이면 충분해요. 이웃 사연에 공감 하나 눌러 볼래요?';
  if (/심심|외로|쓸쓸|우울/.test(text)) return '저도 스노우볼만 보던 참이에요. 채팅으로 이웃에게 한마디 건네 보면 어때요?';
  if (/안녕|하이|반가|누구|이름/.test(text)) return '저는 섬지기 노엘이에요. 이 섬의 눈과 불빛을 맡고 있어요. 반가워요!';
  if (/고마|감사/.test(text)) return '저야말로요. 와 줘서 섬이 한 뼘 더 따뜻해졌어요.';
  return NOEL_SMALLTALK[Math.floor(Math.random() * NOEL_SMALLTALK.length)];
}
async function handleNoel(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad_request' });
  }
  const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!validCid(body.cid) || !text) return json(res, 400, { error: 'bad_request' });
  const id = publicId(body.cid);
  const gate = noelGate.get(id) || { last: 0, n: 0 };
  if (Date.now() - gate.last < 1200) return json(res, 429, { error: 'slow_down' });
  noelGate.set(id, { last: Date.now(), n: gate.n + 1 });
  const c = counts();
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const top = [...GROUPS].sort((a, b) => c[b.id] - c[a.id])[0];
  // 한 사람이 AI 호출을 너무 많이 쓰지 않도록 30번 이후로는 준비된 대사로 답한다.
  const facts = [`지금 섬에 있는 주민은 모두 ${total}명`, ...GROUPS.map((g) => `${g.name}(${g.place}): ${c[g.id]}명`)];
  const ai = gate.n < 30 ? await noelReply(text, facts) : null;
  json(res, 200, { reply: ai || noelFallback(text, c, total, top), source: ai ? 'ai' : 'script' });
}

// ---- 섬별 NPC와 대화 -------------------------------------------------------
const npcGate = new Map(); // id -> {last, n}
async function handleNpc(req, res) {
  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'bad_request' });
  }
  const npc = npcById(body.npc);
  const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!validCid(body.cid) || !npc || !text) return json(res, 400, { error: 'bad_request' });
  const id = publicId(body.cid);
  const gate = npcGate.get(id) || { last: 0, n: 0 };
  if (Date.now() - gate.last < 1200) return json(res, 429, { error: 'slow_down' });
  npcGate.set(id, { last: Date.now(), n: gate.n + 1 });
  // 지난 대화는 브라우저가 들고 있다가 보낸다. 최근 여섯 마디만, 사용자 말로 시작하고 번갈아 나오는 것만 받는다.
  const history = [];
  for (const h of Array.isArray(body.history) ? body.history.slice(-6) : []) {
    const role = h && h.role === 'assistant' ? 'assistant' : 'user';
    const content = String((h && h.content) || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!content || role === (history.length ? history[history.length - 1].role : 'assistant')) continue;
    history.push({ role, content });
  }
  if (history.length && history[history.length - 1].role === 'user') history.pop();
  const group = groupById(npc.group);
  const c = counts();
  const me = residents.get(id);
  const facts = [`지금 ${group.name}에 모인 주민은 ${c[group.id]}명, 섬 전체는 ${Object.values(c).reduce((a, b) => a + b, 0)}명`];
  if (me) facts.push(`말을 건 주민의 별명은 '${me.nick}', 속한 모임은 ${groupById(me.group).name}`);
  else facts.push('말을 건 사람은 아직 입소하지 않은 구경꾼');
  // 한 사람이 AI 호출을 너무 많이 쓰지 않도록 40번 이후로는 준비된 대사로 답한다.
  const ai = gate.n < 40 ? await npcReply(npc, group, text, history, facts) : null;
  json(res, 200, { reply: ai || npcFallback(npc, text), source: ai ? 'ai' : 'script' });
}

function handleAdminReset(req, res, url) {
  if (!ADMIN_KEY || url.searchParams.get('key') !== ADMIN_KEY) return json(res, 403, { error: 'forbidden' });
  residents.clear();
  tickets.clear();
  classifyGate.clear();
  noelGate.clear();
  npcGate.clear();
  lastBroadcast = null;
  saveSoon();
  for (const ws of allSockets) send(ws, snapshotFor(null));
  json(res, 200, { ok: true });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/api/classify') return void handleClassify(req, res);
  if (req.method === 'POST' && url.pathname === '/api/noel') return void handleNoel(req, res);
  if (req.method === 'POST' && url.pathname === '/api/npc') return void handleNpc(req, res);
  if (req.method === 'POST' && url.pathname === '/api/admin/reset') return handleAdminReset(req, res, url);
  // Cloud Run은 /healthz 경로를 앞단에서 가로채므로 /api/health도 함께 둔다.
  if (url.pathname === '/healthz' || url.pathname === '/api/health') return json(res, 200, { ok: true, residents: residents.size, ai: aiStatus() });
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method_not_allowed' });

  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return json(res, 404, { error: 'not_found' });
  fs.readFile(file, (err, buf) => {
    if (err) return json(res, 404, { error: 'not_found' });
    const ext = path.extname(file);
    res.writeHead(200, {
      'content-type': MIME[ext] || 'application/octet-stream',
      'cache-control': ext === '.woff2' || ext === '.jpg' || ext === '.webp' ? 'public, max-age=86400' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
});

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });

function attach(ws, id) {
  ws.rid = id;
  if (!sockets.has(id)) sockets.set(id, new Set());
  sockets.get(id).add(ws);
  const r = residents.get(id);
  if (r) r.lastSeen = Date.now();
}

function removeResident(id) {
  if (!residents.delete(id)) return;
  for (const r of residents.values()) r.likedBy.delete(id);
  saveSoon();
  broadcast({ t: 'leave', id });
}

const handlers = {
  hello(ws, m) {
    if (validCid(m.cid)) attach(ws, publicId(m.cid));
    send(ws, snapshotFor(ws.rid));
  },

  join(ws, m) {
    const id = ws.rid;
    const t = tickets.get(m.ticket);
    if (!id || !t || t.id !== id || !GROUP_IDS.includes(m.group)) return send(ws, { t: 'error', code: 'join_failed' });
    tickets.delete(m.ticket);
    const before = counts();
    const prev = residents.get(id);
    const isPublic = Boolean(m.isPublic) && t.publicText.length > 0;
    const r = {
      id,
      nick: t.nick,
      group: m.group,
      story: isPublic ? t.publicText : null,
      look: prev ? prev.look : crypto.randomInt(0, 2 ** 31),
      slot: 0,
      x: null,
      y: null,
      likedBy: new Set(),
      joinedAt: Date.now(),
      lastSeen: Date.now(),
    };
    if (prev) residents.delete(id); // 다시 배정받는 경우에도 한 사람은 한 명으로만 센다.
    r.slot = freeSlot(m.group);
    residents.set(id, r);
    saveSoon();
    const after = counts();
    send(ws, { t: 'joined', resident: view(r), neighbors: after[m.group] - 1 });
    if (prev) broadcast({ t: 'leave', id }, ws);
    broadcast({ t: 'join', resident: view(r) }, ws);
    for (const other of sockets.get(id) || []) if (other !== ws) send(other, snapshotFor(id));
    if (!prev) announce(rankEvents(before, after, m.group));
  },

  move(ws, m) {
    const r = residents.get(ws.rid);
    if (!r || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
    const now = Date.now();
    if (now - (ws.lastMove || 0) < 120) return;
    ws.lastMove = now;
    r.x = Math.max(0, Math.min(WORLD_W, Math.round(m.x)));
    r.y = Math.max(0, Math.min(WORLD_H, Math.round(m.y)));
    r.lastSeen = now;
    saveSoon();
    broadcast({ t: 'move', id: r.id, x: r.x, y: r.y }, ws);
  },

  like(ws, m) {
    const me = residents.get(ws.rid);
    const target = residents.get(m.id);
    // 공감은 입소한 주민이 다른 주민의 공개 사연에 한 번만 보낼 수 있다.
    if (!me || !target || target.id === me.id || !target.story || target.likedBy.has(me.id)) return;
    target.likedBy.add(me.id);
    me.lastSeen = Date.now();
    saveSoon();
    broadcast({ t: 'like', id: target.id, likes: target.likedBy.size, from: me.id, fromNick: me.nick });
  },

  emote(ws, m) {
    const me = residents.get(ws.rid);
    if (!me || !EMOTES.includes(m.e)) return;
    const now = Date.now();
    if (now - (ws.lastEmote || 0) < 1200) return;
    ws.lastEmote = now;
    broadcast({ t: 'emote', id: me.id, e: m.e });
  },

  chat(ws, m) {
    const me = residents.get(ws.rid);
    if (!me || typeof m.text !== 'string') return;
    const now = Date.now();
    if (now - (ws.lastChat || 0) < 1000) return;
    // 채팅은 저장하지 않고 지금 접속한 화면에만 흘려보낸다. 연락처와 거친 말은 가린다.
    const text = cleanChat(m.text).slice(0, CHAT_MAX);
    if (!text) return;
    ws.lastChat = now;
    me.lastSeen = now;
    broadcast({ t: 'chat', id: me.id, nick: me.nick, text });
  },

  leave(ws) {
    if (ws.rid) removeResident(ws.rid);
  },
};

wss.on('connection', (ws) => {
  allSockets.add(ws);
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('message', (data) => {
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch {
      return;
    }
    const h = m && typeof m.t === 'string' && Object.hasOwn(handlers, m.t) ? handlers[m.t] : null;
    if (h) h(ws, m);
  });
  ws.on('close', () => {
    allSockets.delete(ws);
    const set = sockets.get(ws.rid);
    if (set) {
      set.delete(ws);
      if (set.size === 0) sockets.delete(ws.rid);
    }
    const r = residents.get(ws.rid);
    if (r) r.lastSeen = Date.now();
  });
});

setInterval(() => {
  for (const ws of allSockets) {
    if (!ws.alive) {
      ws.terminate();
      continue;
    }
    ws.alive = false;
    ws.ping();
  }
  const now = Date.now();
  // 연결이 끊긴 채 오래 지난 주민은 퇴소 처리한다. 화면을 잠깐 끈 정도로는 사라지지 않는다.
  for (const r of [...residents.values()]) {
    if (sockets.has(r.id)) r.lastSeen = now;
    else if (now - r.lastSeen > IDLE_EVICT_MS) removeResident(r.id);
  }
  for (const [k, t] of tickets) if (now - t.at > TICKET_TTL_MS) tickets.delete(k);
}, 20000);

loadState();
server.listen(PORT, () => {
  const ai = aiStatus();
  console.log(`솔로 대피소가 열렸습니다: http://localhost:${PORT}`);
  console.log(`발표 화면: http://localhost:${PORT}/?screen=1`);
  console.log(ai.enabled ? `[ai] 대피소장 모델: ${ai.model}` : `[ai] 꺼짐 (${ai.disabledReason}). 참가자가 직접 모임을 고릅니다.`);
  if (!ADMIN_KEY) console.log('[admin] SOLO_ADMIN_KEY를 설정하면 리허설 뒤 섬을 비울 수 있습니다.');
});
