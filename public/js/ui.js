// 화면 위에 얹는 DOM UI: 입소 흐름, 주민 카드, 게시판, 하단 버튼.
// 사연과 별명은 다른 사람이 쓴 글이므로 항상 textContent로만 넣는다.

const EXAMPLES = [
  '이브에 약속이 있긴 해요. 회사랑요.',
  '약속이 취소되면 솔직히 기뻐요.',
  '좋아하는데 연락할 타이밍을 놓쳤어요.',
  '만나고 싶은데 소개받을 곳이 없어요.',
  '작년 크리스마스에 만난 사람이 생각나요.',
  '혼자 이불 속에서 영화 보는 게 제일 좋아요.',
];
const SLOW_AI_MS = 4000;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c);
  return el;
}

function copyCanvas(src, cssWidth) {
  const c = h('canvas', { width: src.width, height: src.height });
  c.getContext('2d').drawImage(src, 0, 0);
  if (cssWidth) c.style.width = `${cssWidth}px`;
  return c;
}

export function createUI(app) {
  const { S } = app;
  const $ = (id) => document.getElementById(id);
  const wrap = $('sheet-wrap');
  const sheet = $('sheet');
  const bar = $('bar');
  let sheetKind = null; // 지금 열린 카드 종류
  let rerender = null; // 상태가 바뀌면 다시 그릴 함수
  let flowToken = 0; // 입소 흐름이 바뀌면 늦게 도착한 AI 응답을 버리기 위한 표식
  let draft = ''; // 쓰던 사연. 실패해도 지우지 않는다.
  let toastTimer = null;
  let tickerTimer = null;
  const touchDevice = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  let seenIntro = false;
  try {
    seenIntro = localStorage.getItem('solo-shelter-intro') === '1';
  } catch { /* 저장소 없음 */ }

  // ---- 공통 ---------------------------------------------------------------

  function openSheet(kind, content, { soft = false, onRefresh = null, closable = true } = {}) {
    sheetKind = kind;
    rerender = onRefresh;
    wrap.classList.toggle('soft', soft);
    const close = closable ? [h('button', { class: 'sheet-close', type: 'button', 'aria-label': '닫기', text: '✕', onclick: closeSheet })] : [];
    sheet.replaceChildren(...close, ...[content].flat().filter((c) => c != null && c !== false));
    sheet.scrollTop = 0;
    wrap.hidden = false;
  }
  function closeSheet() {
    if (wrap.hidden) return;
    wrap.hidden = true;
    sheetKind = null;
    rerender = null;
    flowToken++;
    app.select(null);
    sheet.replaceChildren();
  }
  $('sheet-backdrop').addEventListener('click', () => {
    if (sheetKind !== 'intro') closeSheet();
  });
  window.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    if (!wrap.hidden) closeSheet();
    else if (!$('atlas').hidden) closeAtlas();
  });

  function toast(text, ms = 3600) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), ms);
  }

  function showBroadcast(text) {
    $('ticker-text').textContent = text;
    const t = $('ticker');
    t.hidden = true;
    void t.offsetWidth; // 등장 애니메이션을 다시 재생
    t.hidden = false;
    clearTimeout(tickerTimer);
    tickerTimer = setTimeout(() => (t.hidden = true), 9000);
  }

  const badge = (g) => h('span', { class: 'badge', style: { background: g.color }, text: g.name });

  function keeperSays(text, who = '섬지기 노엘 · AI') {
    return h('div', { class: 'keeper-row' }, h('img', { class: 'keeper-face', src: '/img/keeper-face.jpg', alt: '섬지기 노엘', width: 72, height: 72 }), h('div', { class: 'speech' }, h('span', { class: 'who', text: who }), h('span', { text })));
  }

  // ---- 입소 흐름 ------------------------------------------------------------

  function openStory() {
    const token = ++flowToken;
    const counter = h('div', { class: 'counter' });
    const input = h('textarea', { rows: 2, maxlength: S.storyMax, placeholder: '예: 이브에 약속이 있긴 해요. 회사랑요.', 'aria-label': '솔로인 이유' });
    input.value = draft;
    const submit = h('button', { class: 'btn primary', type: 'button', text: '노엘에게 보내기' });
    const sync = () => {
      draft = input.value;
      counter.textContent = `${input.value.length} / ${S.storyMax}`;
      submit.disabled = input.value.trim().length < 2;
    };
    input.addEventListener('input', sync);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) {
        ev.preventDefault();
        if (!submit.disabled) submit.click();
      }
    });
    submit.addEventListener('click', () => token === flowToken && startClassify(input.value.trim()));
    openSheet('story', [
      keeperSays('이번 크리스마스에 솔로인 이유를 한 줄로 들려주세요. 꼭 맞는 섬으로 안내할게요.'),
      input,
      counter,
      h('p', { class: 'sub', text: '이름과 연락처는 적지 말아 주세요. 지어낸 사연도 환영이에요.' }),
      h('p', { class: 'sub', style: { marginTop: '10px' }, text: '뭐라고 쓸지 막막하다면 예시 사연으로 참여해도 돼요.' }),
      h('div', { class: 'chips' }, EXAMPLES.map((ex) => h('button', {
        class: 'chip', type: 'button', text: ex,
        onclick: () => {
          input.value = ex;
          sync();
        },
      }))),
      h('div', { class: 'stack' }, submit),
    ]);
    sync();
    if (!app.isCompact()) input.focus();
  }

  function groupPicker(selected, hint, onPick) {
    const c = app.counts();
    return h('div', { class: 'group-pick' }, S.groups.map((g) => h('button', {
      type: 'button', class: g.id === selected ? 'on' : '',
      onclick: () => onPick(g.id),
    },
      g.id === hint ? h('span', { class: 'tag', text: '혹시 여기?' }) : null,
      h('span', { text: `${g.emoji} ${g.name}` }),
      h('small', { text: `${g.place} · ${c[g.id]}명` }),
    )));
  }

  async function startClassify(story) {
    const token = ++flowToken;
    draft = story;
    let settled = false;
    const slowBox = h('div', { hidden: true },
      h('p', { text: '기다리는 동안 직접 자리를 고를 수 있어요.' }),
      groupPicker(null, null, (gid) => pickManually(gid)),
    );
    openSheet('loading', [
      keeperSays('스노우볼로 사연을 들여다보는 중이에요. 잠시만요.'),
      h('div', { class: 'center' }, h('span', { class: 'spinner' })),
      h('div', { class: 'quote', text: story }),
      slowBox,
    ]);
    const slowTimer = setTimeout(() => (slowBox.hidden = false), SLOW_AI_MS);

    // 기다리다 직접 고르면 그 선택이 최종이다. 뒤늦게 온 AI 응답은 버린다.
    async function pickManually(gid) {
      if (settled) return;
      settled = true;
      clearTimeout(slowTimer);
      const mine = ++flowToken;
      try {
        const res = await app.classify(story, true);
        if (mine !== flowToken) return;
        openResult(story, { ...res, group: gid, source: 'manual', welcome: null });
      } catch {
        if (mine === flowToken) failed();
      }
    }
    function failed() {
      toast('연결이 잠시 불안정해요. 사연은 그대로 남겨 뒀어요.');
      openStory();
    }

    try {
      const res = await app.classify(story);
      if (settled || token !== flowToken) return;
      settled = true;
      clearTimeout(slowTimer);
      openResult(story, res);
    } catch {
      if (settled || token !== flowToken) return;
      clearTimeout(slowTimer);
      failed();
    }
  }

  function openResult(story, res) {
    const token = ++flowToken;
    let group = res.group; // AI가 고르지 못했으면 null
    let aiPicked = res.source === 'ai' && res.group;
    let isPublic = false;
    let choosing = !group;
    const canPublish = Boolean(res.publicText);

    function render() {
      const g = group ? app.groupOf(group) : null;
      const c = app.counts();
      const already = S.me && S.ents.get(S.me)?.group === group ? 1 : 0;
      const others = g ? c[group] - already : 0;
      let says;
      if (!g) says = res.source === 'ai' ? res.welcome || '자리가 많아서 고민되네요. 마음 가는 곳을 직접 골라 주세요.' : '지금은 제가 사연을 읽기 어려워요. 마음 가는 자리를 직접 골라 주세요.';
      else says = aiPicked && group === res.group ? res.welcome : g.welcome;

      const publicToggle = h('input', { type: 'checkbox', id: 'public-toggle', disabled: !canPublish });
      publicToggle.checked = isPublic;
      publicToggle.addEventListener('change', () => {
        isPublic = publicToggle.checked;
        render();
      });

      const body = [
        keeperSays(says),
        g ? h('div', { class: 'ticket' }, h('dl', {},
          h('dt', { text: '익명 별명' }), h('dd', { text: res.nick }),
          h('dt', { text: '배정 장소' }), h('dd', {}, badge(g), ` ${g.place}`),
          h('dt', { text: '같은 모임' }), h('dd', { text: others > 0 ? `지금 ${others}명이 모여 있어요` : '첫 주민이에요. 첫 번째 불을 밝혀주세요!' }),
        )) : null,
        choosing ? h('div', {},
          h('p', { class: 'sub', text: g ? '다른 모임으로 바꿀 수 있어요.' : '어디로 대피할까요?' }),
          groupPicker(group, group ? null : res.hint, (gid) => {
            group = gid;
            choosing = false;
            render();
          }),
        ) : null,
        g ? h('div', { class: 'public-box' },
          h('label', { for: 'public-toggle' }, publicToggle, h('span', { text: '이 사연을 익명으로 공개하기' })),
          canPublish
            ? h('div', {},
                h('p', { class: 'sub', text: isPublic ? '다른 주민에게 별명과 함께 이렇게 보여요.' : '지금은 비공개예요. 원문은 누구에게도 보이지 않아요. 공개하면 이 문구로 보여요.' }),
                h('div', { class: 'quote', text: res.publicText }),
              )
            : h('p', { class: 'sub', text: '이 사연은 공개하기 어려운 내용이 있어 비공개로만 입소할 수 있어요.' }),
        ) : null,
        h('div', { class: 'stack' },
          g ? h('button', {
            class: 'btn primary', type: 'button', text: '입소하기',
            onclick: (ev) => {
              if (!S.connected) return toast('서버와 다시 연결하는 중이에요. 잠시 뒤에 눌러 주세요.');
              ev.currentTarget.disabled = true;
              app.join(res.ticket, group, isPublic);
            },
          }) : null,
          g && !choosing ? h('button', { class: 'btn light', type: 'button', text: '다른 모임 고르기', onclick: () => { choosing = true; render(); } }) : null,
          h('button', { class: 'btn ghost', type: 'button', text: '사연 다시 쓰기', onclick: openStory }),
        ),
      ];
      if (token === flowToken) openSheet('result', body, { onRefresh: null });
      flowToken = token;
    }
    render();
  }

  function onJoined(neighbors) {
    draft = '';
    closeLanding();
    wrap.hidden = true;
    sheetKind = null;
    rerender = null;
    sheet.replaceChildren();
    toast(neighbors > 0 ? `나와 비슷한 이유로 모인 이웃이 ${neighbors}명 있어요.` : '이 모임의 첫 주민이에요. 첫 번째 불을 밝혀주세요!', 5200);
  }

  function nudgeJoin() {
    const b = bar.querySelector('.btn.big');
    if (!b) return;
    b.classList.remove('shake');
    void b.offsetWidth;
    b.classList.add('shake');
  }

  // ---- 주민 카드 ------------------------------------------------------------

  function likeButton(e) {
    const liked = S.liked.has(e.id);
    if (!S.me) return h('button', { class: 'btn primary like', type: 'button', text: `입소하고 공감 보내기 ♥ ${e.likes}`, onclick: openStory });
    return h('button', {
      class: `btn primary like${liked ? ' done' : ''}`, type: 'button', disabled: liked,
      text: liked ? `공감했어요 ♥ ${e.likes}` : `나도 그래요 ♥ ${e.likes}`,
      onclick: () => { app.like(e.id); mission('like'); },
    });
  }

  function openResident(id) {
    const render = () => {
      const e = S.ents.get(id);
      if (!e) return closeSheet();
      const g = app.groupOf(e.group);
      const mine = id === S.me;
      const body = [
        h('div', { class: 'avatar-row' }, copyCanvas(app.avatarSprite(e.look)), h('div', {}, h('h2', { text: mine ? `${e.nick} (나)` : e.nick }), badge(g), h('span', { class: 'sub', text: ` ${g.place}` }))),
        e.story ? h('div', { class: 'story', text: e.story }) : h('div', { class: 'story private', text: mine ? '내 사연은 비공개예요. 원문은 누구에게도 보이지 않아요.' : '사연은 비공개예요. 그래도 같은 섬에 대피한 이웃이에요.' }),
      ];
      if (mine) {
        if (e.story) body.push(h('p', { class: 'center', text: `내 사연에 공감한 이웃 ♥ ${e.likes}` }));
        body.push(h('div', { class: 'stack' },
          h('button', { class: 'btn light', type: 'button', text: '사연 다시 쓰고 재배정받기', onclick: openStory }),
          h('button', { class: 'btn ghost', type: 'button', text: '퇴소하기', onclick: confirmLeave }),
        ));
      } else if (e.story) body.push(likeButton(e));
      openSheet('resident', body, { soft: true, onRefresh: render });
      app.select(id);
    };
    render();
    app.focusEnt(id);
  }

  function confirmLeave() {
    openSheet('leave', [
      h('h2', { text: '정말 퇴소할까요?' }),
      h('p', { class: 'sub', text: '내 캐릭터와 공개한 사연, 받은 공감이 섬에서 사라져요.' }),
      h('div', { class: 'stack' },
        h('button', { class: 'btn primary', type: 'button', text: '퇴소하기', onclick: () => { app.leave(); closeSheet(); refresh(); toast('안전하게 퇴소했어요. 언제든 다시 대피하러 오세요.'); } }),
        h('button', { class: 'btn light', type: 'button', text: '섬에 남기', onclick: closeSheet }),
      ),
    ]);
  }

  function residentRow(e) {
    const g = app.groupOf(e.group);
    return h('button', { class: 'list-item', type: 'button', onclick: () => openResident(e.id) },
      copyCanvas(app.avatarSprite(e.look)),
      h('div', { class: 'txt' },
        h('div', { class: 'nick' }, `${e.nick}${e.id === S.me ? ' (나)' : ''} `, badge(g)),
        h('div', { class: e.story ? 'st' : 'st sub', text: e.story || '비공개 사연' }),
      ),
      e.story ? h('span', { class: 'hearts', text: `♥ ${e.likes}` }) : null,
    );
  }

  function openList(ents, title) {
    const ids = ents.map((e) => e.id);
    const render = () => {
      const list = ids.map((id) => S.ents.get(id)).filter(Boolean);
      if (!list.length) return closeSheet();
      openSheet('list', [h('h2', { text: `${title} ${list.length}명` }), h('div', { class: 'list' }, list.map(residentRow))], { soft: true, onRefresh: render });
    };
    render();
  }

  function openGroup(gid) {
    const render = () => {
      const g = app.groupOf(gid);
      const members = [...S.ents.values()].filter((e) => e.group === gid);
      const open = members.filter((e) => e.story).sort((a, b) => b.likes - a.likes);
      const hiddenCount = members.length - open.length;
      const mine = S.me && S.ents.get(S.me)?.group === gid;
      openSheet('group', [
        h('h2', {}, `${g.emoji} ${g.name} `, h('span', { class: 'sub', text: `${g.place} · ${members.length}명` })),
        mine ? h('p', { class: 'sub', text: '내가 속한 모임이에요.' }) : null,
        members.length === 0 ? h('p', { text: '아직 아무도 없어요. 첫 번째 불을 밝혀 줄 주민을 기다리고 있어요.' }) : null,
        open.length ? h('div', { class: 'list' }, open.map(residentRow)) : null,
        hiddenCount > 0 ? h('p', { class: 'sub center', text: `사연을 비공개로 둔 주민 ${hiddenCount}명이 함께 있어요.` }) : null,
      ], { soft: true, onRefresh: render });
    };
    render();
    app.focusZone(gid);
    if (S.me && S.ents.get(S.me)?.group !== gid) mission('visit');
  }

  // ---- 주민 현황 지도 --------------------------------------------------------
  // 모임마다 작은 섬 하나. 가장 붐비는 섬이 가운데로 오고, 섬을 누르면 그 모임의 사연을 본다.

  const atlas = $('atlas');
  const SPOTS_WIDE = [[50, 47], [19, 27], [81, 27], [19, 73], [81, 73]];
  const SPOTS_TALL = [[50, 44], [26, 19], [74, 19], [26, 71], [74, 71]];
  const isles = new Map(); // 모임 id -> { el, canvas, tag, sig }
  let atlasTimer = null;

  function renderAtlas() {
    if (atlas.hidden) return;
    const c = app.counts();
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    const max = Math.max(...Object.values(c));
    $('atlas-total').textContent = `지금 ${total}명 대피 중`;
    const tall = window.innerHeight > window.innerWidth;
    const spots = tall ? SPOTS_TALL : SPOTS_WIDE;
    // 인원이 가장 많은 모임이 가운데. 나머지는 원래 순서대로 둘레에 둔다.
    const lead = [...S.groups].sort((a, b) => c[b.id] - c[a.id])[0];
    const order = [lead, ...S.groups.filter((g) => g !== lead)];
    const mine = S.me ? S.ents.get(S.me)?.group : null;
    const frame = Math.floor(performance.now() / 160) % 3;
    const lines = [];
    order.forEach((g, i) => {
      let it = isles.get(g.id);
      if (!it) {
        const canvas = h('canvas', { width: 132, height: 104 });
        const name = h('span');
        const cnt = h('span', { class: 'cnt' });
        const el = h('button', { class: 'isle', type: 'button', onclick: () => { closeAtlas(); openGroup(g.id); } }, canvas, h('div', { class: 'isle-tag' }, name, cnt));
        it = { el, canvas, name, cnt, sig: '' };
        isles.set(g.id, it);
        $('atlas-isles').append(el);
      }
      const members = [...S.ents.values()].filter((e) => e.group === g.id);
      // 내 캐릭터를 먼저, 그다음 공감을 많이 받은 순으로 몇 명만 섬 위에 세운다.
      const shown = members.sort((a, b) => (b.id === S.me) - (a.id === S.me) || b.likes - a.likes).slice(0, 7);
      const sig = `${shown.map((e) => e.id).join(',')}|${g.id === 'thaw' ? frame : ''}`;
      if (sig !== it.sig) {
        it.sig = sig;
        const img = app.miniIsland(g.id, shown.map((e) => app.avatarSprite(e.look)), frame);
        const ctx = it.canvas.getContext('2d');
        ctx.clearRect(0, 0, 132, 104);
        ctx.drawImage(img, 0, 0);
      }
      const isLead = i === 0 && max > 0;
      // 인원이 많을수록 섬이 커진다.
      const k = (i === 0 ? 1.35 : 0.9) + (max ? 0.25 * (c[g.id] / max) : 0);
      it.el.style.setProperty('--k', k.toFixed(2));
      it.el.style.left = `${spots[i][0]}%`;
      it.el.style.top = `${spots[i][1]}%`;
      it.el.classList.toggle('lead', isLead);
      it.el.classList.toggle('mine', g.id === mine);
      it.el.setAttribute('aria-label', `${g.name} ${c[g.id]}명`);
      it.name.textContent = g.name;
      it.cnt.textContent = `👤 ${c[g.id]}명`;
      if (i > 0) lines.push(h('line'));
    });
    const svg = $('atlas-lines');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.innerHTML = spots.slice(1).map(([x, y]) => `<line x1="${spots[0][0]}" y1="${spots[0][1]}" x2="${x}" y2="${y}" vector-effect="non-scaling-stroke"/>`).join('');
    const cta = $('atlas-cta');
    cta.textContent = S.me ? '📍 내 섬 둘러보기 ›' : '🚨 긴급 대피하기';
  }

  function openAtlas() {
    closeSheet();
    atlas.hidden = false;
    renderAtlas();
    clearInterval(atlasTimer);
    atlasTimer = setInterval(renderAtlas, 400); // 모닥불 깜빡임과 인원 변화를 따라간다.
  }
  function closeAtlas() {
    atlas.hidden = true;
    clearInterval(atlasTimer);
  }
  const openBoard = openAtlas;

  // ---- 첫 화면: 노엘이 먼저 맞이한다 ------------------------------------------

  const landing = $('landing');
  const NOEL_HELLO = '어서 와요! 오늘도 혼자라고요? 괜찮아요. 이 바다에는 당신과 같은 이유로 표류 중인 사람들이 아주 많거든요.';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lIsles = new Map();
  let typeTimer = null;
  let snowRaf = 0;
  let blinkTimer = null;
  let popGroup = null;

  function typeLine(text) {
    const el = $('noel-line');
    clearInterval(typeTimer);
    if (reduceMotion) return void (el.textContent = text);
    let i = 0;
    el.textContent = '';
    typeTimer = setInterval(() => {
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) clearInterval(typeTimer);
    }, 38);
  }

  // 그 섬에서 공감을 가장 많이 받은 공개 사연
  function topStory(gid) {
    return [...S.ents.values()].filter((e) => e.group === gid && e.story).sort((a, b) => b.likes - a.likes)[0] || null;
  }

  function renderPop() {
    const pop = $('landing-pop');
    for (const [gid, it] of lIsles) it.el.classList.toggle('on', gid === popGroup);
    if (!popGroup) return void (pop.hidden = true);
    const g = app.groupOf(popGroup);
    const n = app.counts()[popGroup];
    const top = topStory(popGroup);
    pop.replaceChildren(
      h('h3', { text: `${g.emoji} ${g.name} · 주민 ${n}명` }),
      h('div', { class: 'sub', text: g.about }),
      top ? h('div', { class: 'story', text: `“${top.story}” ♥ ${top.likes}` }) : h('div', { class: 'story private', text: n ? '아직 공개된 사연이 없어요.' : '아직 아무도 없어요. 첫 번째 주민이 되어 주세요.' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn light', type: 'button', text: '닫기', onclick: () => { popGroup = null; renderPop(); } }),
        h('button', { class: 'btn primary', type: 'button', text: '이 섬 구경하기', onclick: () => { const gid = popGroup; closeLanding(); openGroup(gid); } }),
      ),
    );
    pop.hidden = false;
  }

  function renderLanding() {
    if (landing.hidden) return;
    if (S.me) return closeLanding();
    const c = app.counts();
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    $('landing-total').textContent = `지금 ${total}명 표류 중`;
    for (const g of S.groups) {
      let it = lIsles.get(g.id);
      if (!it) {
        const canvas = h('canvas', { width: 132, height: 104 });
        const nm = h('span', { text: g.name });
        const cnt = h('b');
        const tag = h('span', { class: 'l-tag' }, nm, cnt);
        const el = h('button', { class: 'l-isle', type: 'button', onclick: () => { popGroup = popGroup === g.id ? null : g.id; renderPop(); } }, canvas, tag);
        it = { el, canvas, cnt, sig: null };
        lIsles.set(g.id, it);
        $('landing-isles').append(el);
      }
      const shown = [...S.ents.values()].filter((e) => e.group === g.id).sort((a, b) => b.likes - a.likes).slice(0, 7);
      const sig = shown.map((e) => e.id).join(',');
      if (sig !== it.sig) {
        it.sig = sig;
        const ctx = it.canvas.getContext('2d');
        ctx.clearRect(0, 0, 132, 104);
        ctx.drawImage(app.miniIsland(g.id, shown.map((e) => app.avatarSprite(e.look)), 0), 0, 0);
      }
      it.cnt.textContent = `${c[g.id]}명`;
      it.el.setAttribute('aria-label', `${g.name} ${c[g.id]}명, 눌러서 대표 사연 보기`);
    }
    if (popGroup) renderPop();
  }

  // 눈송이. 작은 캔버스에 그려서 픽셀 느낌으로 늘린다.
  function startSnow() {
    const cv = $('landing-snow');
    const ctx = cv.getContext('2d');
    const flakes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), v: 0.03 + Math.random() * 0.07, s: Math.random() < 0.25 ? 2 : 1, p: Math.random() * 6 }));
    let last = performance.now();
    const step = (now) => {
      if (landing.hidden) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = Math.max(160, Math.round(landing.clientWidth / 4));
      const hgt = Math.max(90, Math.round(landing.clientHeight / 4));
      if (cv.width !== w || cv.height !== hgt) { cv.width = w; cv.height = hgt; }
      ctx.clearRect(0, 0, w, hgt);
      for (const f of flakes) {
        f.y += f.v * dt;
        if (f.y > 1) { f.y = -0.02; f.x = Math.random(); }
        const x = Math.round((f.x + Math.sin(now / 1400 + f.p) * 0.012) * w);
        ctx.fillStyle = f.s === 2 ? 'rgba(255,255,255,0.95)' : 'rgba(255,246,220,0.7)';
        ctx.fillRect(x, Math.round(f.y * hgt), f.s, f.s);
      }
      // 바다 위 반짝임
      for (let i = 0; i < 14; i++) {
        if (Math.sin(now / 420 + i * 2.1) > 0.75) {
          ctx.fillStyle = 'rgba(255,212,90,0.8)';
          ctx.fillRect(Math.round(((i * 0.173) % 1) * w), Math.round((0.62 + ((i * 0.37) % 0.3)) * hgt), 2, 1);
        }
      }
      snowRaf = requestAnimationFrame(step);
    };
    cancelAnimationFrame(snowRaf);
    if (!reduceMotion) snowRaf = requestAnimationFrame(step);
  }

  function openLanding() {
    landing.hidden = false;
    popGroup = null;
    renderLanding();
    typeLine(NOEL_HELLO);
    startSnow();
    scheduleBlink();
  }
  // 눈 뜬 그림 위에 눈 감은 그림을 잠깐 겹쳐 깜빡인다. 가끔은 두 번 연달아.
  function scheduleBlink() {
    clearTimeout(blinkTimer);
    if (reduceMotion) return;
    blinkTimer = setTimeout(() => {
      if (landing.hidden) return;
      const once = (after) => {
        landing.classList.add('blink');
        // 감는 데 0.26초, 감은 채로 잠깐 머문 뒤 0.42초에 걸쳐 뜬다.
        setTimeout(() => { landing.classList.remove('blink'); after?.(); }, 400);
      };
      once(Math.random() < 0.2 ? () => setTimeout(once, 520) : null);
      scheduleBlink();
    }, 3200 + Math.random() * 2600);
  }
  function closeLanding() {
    if (landing.hidden) return;
    landing.hidden = true;
    clearTimeout(blinkTimer);
    clearInterval(typeTimer);
    cancelAnimationFrame(snowRaf);
  }
  // 마우스를 따라 노엘의 시선(그림 전체)이 살짝 움직인다.
  landing.addEventListener('pointermove', (ev) => {
    if (reduceMotion || ev.pointerType === 'touch') return;
    const inner = $('noel-inner');
    if (!inner) return;
    inner.style.setProperty('--gx', `${((ev.clientX / window.innerWidth) - 0.7) * 16}px`);
    inner.style.setProperty('--gy', `${((ev.clientY / window.innerHeight) - 0.4) * 10}px`);
  });
  $('landing-cta').addEventListener('click', () => openStory());
  $('landing-skip').addEventListener('click', closeLanding);

  // ---- 노엘과 대화, 미션 -----------------------------------------------------

  const MISSIONS = [['like', '이웃 사연에 공감 보내기'], ['chat', '채팅으로 한마디 건네기'], ['visit', '다른 섬 구경하기']];
  let missionState = {};
  try {
    missionState = JSON.parse(localStorage.getItem('solo-shelter-missions') || '{}') || {};
  } catch { /* 저장소 없음 */ }
  function mission(key) {
    if (!S.me || missionState[key]) return;
    missionState[key] = true;
    try {
      localStorage.setItem('solo-shelter-missions', JSON.stringify(missionState));
    } catch { /* 저장소 없음 */ }
    const left = MISSIONS.filter(([k]) => !missionState[k]).length;
    if (left === 0) {
      toast('🎁 노엘의 미션을 모두 해냈어요! 섬에 축하를 띄울게요.', 5200);
      app.noelSay('미션 완료! 정말 멋진 이웃이에요.');
      if (S.emotes?.length) app.emote(S.emotes[0]);
    } else toast(`✔ 노엘의 미션 달성! ${left}개 남았어요.`);
    if (sheetKind === 'noel' && rerender) rerender();
  }

  let noelReply = '무엇이든 물어보세요. 스노우볼로 섬을 보고 있을게요.';
  let noelBusy = false;
  function openNoel() {
    const input = h('input', { type: 'text', maxlength: 60, placeholder: '노엘에게 말 걸기', autocomplete: 'off', enterkeyhint: 'send', 'aria-label': '노엘에게 보낼 말' });
    const send = h('button', { class: 'btn primary', type: 'button', text: '보내기' });
    const ask = async (text) => {
      text = text.trim();
      if (!text || noelBusy) return;
      noelBusy = true;
      noelReply = '음, 스노우볼을 들여다보는 중이에요…';
      render();
      try {
        noelReply = (await app.askNoel(text)).reply;
      } catch {
        noelReply = '눈보라 때문에 잘 안 들렸어요. 한 번만 더 말해 줄래요?';
      }
      noelBusy = false;
      app.noelSay(noelReply);
      if (sheetKind === 'noel') render();
    };
    send.addEventListener('click', () => { const v = input.value; input.value = ''; ask(v); });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); send.click(); }
    });
    const render = () => {
      openSheet('noel', [
        keeperSays(noelReply),
        S.me ? h('div', {}, h('b', { text: '🎁 노엘의 오늘 미션' }), h('ul', { class: 'missions' }, MISSIONS.map(([k, label]) => h('li', { class: missionState[k] ? 'done' : '', text: `${missionState[k] ? '✔' : '□'} ${label}` })))) : h('p', { class: 'sub', text: '입소하면 노엘의 미션을 받을 수 있어요.' }),
        h('div', { class: 'chips' }, ['지금 섬 분위기 어때요?', '오늘 미션 뭐예요?', '크리스마스에 뭐 하면 좋을까요?'].map((q) => h('button', { class: 'chip', type: 'button', text: q, onclick: () => ask(q) }))),
        h('div', { class: 'noel-form' }, input, send),
      ], { soft: true, onRefresh: null });
    };
    render();
  }

  // ---- 섬별 AI 이웃(NPC)과 대화 ----------------------------------------------
  const npcLogs = {}; // npc id -> [{ role, content }]
  let npcBusy = false;
  function openNpc(id) {
    const npc = app.npcs().find((n) => n.id === id);
    if (!npc) return;
    const g = app.groupOf(npc.group);
    const log = (npcLogs[id] ||= []);
    const input = h('input', { type: 'text', maxlength: 60, placeholder: `${npc.name}에게 말 걸기`, autocomplete: 'off', enterkeyhint: 'send', 'aria-label': `${npc.name}에게 보낼 말` });
    const send = h('button', { class: 'btn primary', type: 'button', text: '보내기' });
    const ask = async (text) => {
      text = text.trim();
      if (!text || npcBusy) return;
      npcBusy = true;
      const history = log.slice(-6);
      log.push({ role: 'user', content: text });
      render(true);
      let reply;
      try {
        reply = (await app.askNpc(id, text, history)).reply;
      } catch {
        reply = '어, 눈바람 소리에 잘 못 들었어요. 한 번만 더 말해 줄래요?';
      }
      npcBusy = false;
      log.push({ role: 'assistant', content: reply });
      if (log.length > 20) log.splice(0, log.length - 20);
      app.npcSay(id, reply);
      mission('visit');
      if (sheetKind === `npc-${id}`) render();
    };
    send.addEventListener('click', () => { const v = input.value; input.value = ''; ask(v); });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.isComposing) { ev.preventDefault(); send.click(); }
    });
    const render = (waiting = false) => {
      const lines = log.slice(-6).map((m) => h('div', { class: `npc-line ${m.role === 'user' ? 'mine' : 'theirs'}`, text: m.content }));
      if (waiting) lines.push(h('div', { class: 'npc-line theirs wait', text: '…' }));
      const logBox = h('div', { class: 'npc-log', 'aria-live': 'polite' }, lines);
      openSheet(`npc-${id}`, [
        h('div', { class: 'keeper-row' },
          h('img', { class: 'keeper-face npc-face', src: app.npcPortraitUrl(id), alt: npc.name, width: 72, height: 72 }),
          h('div', { class: 'speech' }, h('span', { class: 'who', text: `${npc.name} · ${npc.role} · AI` }), h('span', { text: log.length ? `${g.emoji} ${g.name}에 사는 ${npc.species}예요.` : npc.hello }))),
        log.length ? logBox : null,
        h('div', { class: 'chips' }, npc.chips.map((q) => h('button', { class: 'chip', type: 'button', text: q, onclick: () => ask(q) }))),
        h('div', { class: 'noel-form' }, input, send),
      ], { soft: true, onRefresh: null });
      logBox.scrollTop = logBox.scrollHeight;
    };
    render();
  }

  // ---- 하단 바와 HUD -------------------------------------------------------

  // ---- 채팅 -----------------------------------------------------------------

  const chatInput = h('input', { type: 'text', id: 'chat-input', placeholder: '이웃에게 한마디', autocomplete: 'off', enterkeyhint: 'send', 'aria-label': '채팅 메시지' });
  const chatSend = h('button', { class: 'btn primary', type: 'button', text: '전송', 'aria-label': '메시지 보내기' });
  const chatForm = h('div', { class: 'panel chat-form' }, chatInput, chatSend);
  let lastChatAt = 0;
  function submitChat() {
    const text = chatInput.value.trim();
    if (!text) return;
    if (!S.connected) return toast('서버와 다시 연결하는 중이에요.');
    if (Date.now() - lastChatAt < 1000) return;
    lastChatAt = Date.now();
    app.chat(text);
    mission('chat');
    chatInput.value = '';
  }
  chatSend.addEventListener('click', submitChat);
  chatInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.isComposing) {
      ev.preventDefault();
      submitChat();
    } else if (ev.key === 'Escape') chatInput.blur();
  });

  const chatLog = $('chat-log');
  function addChat(nick, text, mine) {
    const row = h('div', { class: `chat-line${mine ? ' mine' : ''}` }, h('b', { text: nick }), h('span', { text: ` ${text}` }));
    chatLog.append(row);
    while (chatLog.children.length > 6) chatLog.firstChild.remove();
    setTimeout(() => row.classList.add('fade'), 9000);
    setTimeout(() => row.remove(), 10000);
  }

  let barKey = '';
  function viewToggle(mode) {
    const me = S.ents.get(S.me);
    return h('button', {
      class: 'btn', type: 'button', text: mode === 'overview' ? (me ? '내 위치로' : '가까이 보기') : '섬 전체 보기',
      onclick: () => { app.setView(mode === 'overview' ? (me ? 'follow' : 'focus') : 'overview'); renderBar(); },
    });
  }
  function renderBar() {
    const me = S.ents.get(S.me);
    const compact = app.isCompact();
    const mode = app.viewMode();
    const key = [S.ready, me?.id, me?.nick, me?.group, compact, mode, app.SCREEN_MODE].join('|');
    if (key === barKey) return;
    barKey = key;
    if (!S.ready) return bar.replaceChildren();
    if (!me) {
      if (app.SCREEN_MODE) return bar.replaceChildren();
      const items = [h('button', { class: 'btn primary big', type: 'button', text: '🚨 긴급 대피하기', onclick: openStory })];
      if (compact) items.push(viewToggle(mode));
      return bar.replaceChildren(...items);
    }
    const g = app.groupOf(me.group);
    chatInput.maxLength = S.chatMax || 40;
    bar.replaceChildren(
      chatForm,
      h('div', { class: 'panel emotes' }, S.emotes.map((e) => h('button', { type: 'button', text: e, 'aria-label': `${e} 보내기`, onclick: () => app.emote(e) }))),
      h('div', { class: 'bar-row' },
        h('button', { class: 'btn', type: 'button', text: '🎅 노엘', 'aria-label': '노엘과 대화하기', onclick: openNoel }),
        h('button', { class: 'btn', id: 'me-chip', type: 'button', onclick: () => { app.setView('follow'); openResident(me.id); } }, h('b', { text: '내 위치' }), h('span', { text: `${me.nick} · ${g.name}` })),
        ...(compact ? [viewToggle(mode)] : []),
      ),
    );
  }

  function renderQr() {
    const url = S.publicUrl || location.origin + '/';
    $('qr-url').textContent = url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!window.qrcode) return;
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const cv = h('canvas', { width: n + 4, height: n + 4 });
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, n + 4, n + 4);
    ctx.fillStyle = '#151a4a';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) ctx.fillRect(x + 2, y + 2, 1, 1);
    cv.style.cssText = 'width:164px;height:164px;image-rendering:pixelated;display:block;margin:0 auto';
    $('qr-code').replaceChildren(cv);
  }

  function refresh({ first = false } = {}) {
    const c = app.counts();
    const total = Object.values(c).reduce((a, b) => a + b, 0);
    $('total-text').textContent = `현재 ${total}명 대피 중`;
    $('stick').hidden = !(S.me && touchDevice);
    renderBar();
    if (rerender) rerender();
    renderAtlas();
    renderLanding();
    if (first) {
      renderQr();
      if (app.SCREEN_MODE) $('qr-card').hidden = false;
      else if (!S.me) openLanding();
    }
  }

  function init() {
    $('btn-board').addEventListener('click', openBoard);
    $('atlas-close').addEventListener('click', closeAtlas);
    $('atlas-cta').addEventListener('click', () => {
      closeAtlas();
      if (S.me) {
        app.setView('follow');
        openGroup(S.ents.get(S.me).group);
      } else openStory();
    });
    atlas.style.backgroundImage = `url(${app.seaTileUrl()})`;
    landing.style.backgroundImage = atlas.style.backgroundImage;
    $('btn-qr').addEventListener('click', () => {
      renderQr();
      $('qr-card').hidden = !$('qr-card').hidden;
    });
  }

  return {
    init, refresh, toast, showBroadcast, closeSheet, onJoined, nudgeJoin,
    openResident, openList, openGroup, openBoard, openNoel, openNpc,
    setConnected: (on) => $('conn-dot').classList.toggle('off', !on),
    // 입소 흐름처럼 화면을 덮는 카드가 떠 있으면 키보드 이동을 막는다.
    addChat,
    focusChat: () => chatInput.isConnected && chatInput.focus(),
    isBlocking: () => !landing.hidden || !atlas.hidden || (!wrap.hidden && !wrap.classList.contains('soft')),
  };
}
