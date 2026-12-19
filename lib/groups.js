// 다섯 모임 정의. 서버(AI 프롬프트, 규칙 기반 힌트)와 클라이언트(스냅샷으로 전달)가 함께 쓴다.
export const GROUPS = [
  {
    id: 'overtime',
    name: '야근 대피반',
    place: '방송 부스 앞',
    emoji: '💻',
    color: '#5b8def',
    about: '일, 회사, 야근, 배포, 당직, 알바, 시험이나 과제처럼 일정이 꽉 차서 솔로인 사람',
    example: '24일 밤에 배포가 있어요.',
    welcome: '이브 일정이 이미 꽉 찼네요. 오늘 당직은 산타한테 넘겨요.',
    keywords: ['야근', '회사', '배포', '출근', '당직', '근무', '업무', '마감', '프로젝트', '알바', '과제', '시험', '공부', '출장', '해커톤', '코딩', '개발', '일정', '바빠', '바쁘', '퇴근', '회의', '논문', '취준'],
  },
  {
    id: 'blanket',
    name: '이불 수호대',
    place: '대피소 현관',
    emoji: '🛏️',
    color: '#e8a04a',
    about: '집, 이불 속, 혼자 있는 시간이 제일 좋아서 스스로 솔로를 택한 사람',
    example: '약속이 취소되면 솔직히 기뻐요.',
    welcome: '가장 따뜻한 실내 자리를 비워뒀어요. 이불도 한 채 드릴게요.',
    keywords: ['이불', '집', '침대', '넷플', '영화', '혼자', '귀찮', '집순', '집돌', '나가기', '추워', '추운', '게임', '잠', '눕', '누워', '취소', '편해', '편한', '자유', '유튜브', '드라마', '전기장판'],
  },
  {
    id: 'firstword',
    name: '첫마디 준비반',
    place: '왼쪽 벤치',
    emoji: '💌',
    color: '#e86a8a',
    about: '좋아하는 사람이나 마음은 있는데 연락, 고백, 첫마디를 꺼내지 못한 사람',
    example: '좋아하는데 연락할 타이밍을 놓쳤어요.',
    welcome: '여기선 하트 하나로 인사해도 돼요. 첫마디는 천천히 골라요.',
    keywords: ['연락', '고백', '말을', '말 걸', '타이밍', '용기', '짝사랑', '좋아하는', '좋아하는데', '썸', '답장', '카톡', '먼저', '수줍', '낯가', '망설', '읽씹', 'dm', '디엠'],
  },
  {
    id: 'waiting',
    name: '인연 대기조',
    place: '트리 앞',
    emoji: '🎄',
    color: '#4caf7a',
    about: '만나고 싶지만 만날 기회나 소개받을 곳이 없어서 인연을 기다리는 사람',
    example: '만나고 싶은데 소개받을 곳이 없어요.',
    welcome: '산타의 배송 목록에 인연이 빠졌나 봐요. 트리 앞에서 같이 기다려요.',
    keywords: ['소개', '만날', '만나고', '기회', '인연', '주변에', '남중', '남고', '공대', '여초', '남초', '소개팅', '없어요', '없어서', '어디서', '기다', '운명', '모태', '자만추'],
  },
  {
    id: 'thaw',
    name: '마음 해동반',
    place: '모닥불',
    emoji: '🔥',
    color: '#e8703a',
    about: '지난 인연, 이별, 추억이 아직 마음에 남아 있어 천천히 녹이는 중인 사람',
    example: '작년 크리스마스에 만난 사람이 생각나요.',
    welcome: '추억까지 두고 올 필요는 없어요. 불 가까운 쪽에 앉아요.',
    keywords: ['헤어', '이별', '전 애인', '전남친', '전여친', '전 남친', '전 여친', '작년', '생각나', '추억', '잊', '차였', '차여', '미련', '구남친', '구여친', '그 사람', '그사람', '보고 싶', '보고싶', '상처', '끝났'],
  },
];

export const GROUP_IDS = GROUPS.map((g) => g.id);
export const groupById = (id) => GROUPS.find((g) => g.id === id);

// AI가 응답하지 못할 때 쓰는 규칙 기반 힌트. 확신이 없으면 null을 돌려 직접 고르게 한다.
export function ruleHint(story) {
  const s = String(story || '').toLowerCase();
  let best = null;
  let bestScore = 0;
  let tie = false;
  for (const g of GROUPS) {
    let score = 0;
    for (const k of g.keywords) if (s.includes(k)) score += k.length >= 3 ? 2 : 1;
    if (score > bestScore) {
      best = g.id;
      bestScore = score;
      tie = false;
    } else if (score === bestScore && score > 0) tie = true;
  }
  return bestScore > 0 && !tie ? best : null;
}

const ADJ = ['졸린', '따뜻한', '수줍은', '씩씩한', '말랑한', '포근한', '느긋한', '용감한', '배고픈', '반짝이는', '조용한', '신난', '든든한', '엉뚱한', '다정한', '뽀송한', '꿋꿋한', '소심한', '설레는', '멍때리는'];
const NOUN = ['눈사람', '붕어빵', '루돌프', '귤', '호빵', '목도리', '펭귄', '물범', '장갑', '코코아', '군고구마', '핫팩', '눈송이', '고드름', '산타', '순록', '털모자', '트리', '양말', '군밤'];

export function randomNick(taken) {
  for (let i = 0; i < 40; i++) {
    const n = `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`;
    if (!taken.has(n)) return n;
  }
  for (let i = 2; ; i++) {
    const n = `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]} ${i}`;
    if (!taken.has(n)) return n;
  }
}

// 공개 문구에서 연락처처럼 보이는 것을 가린다. AI가 다듬은 문구에도 한 번 더 적용한다.
export function scrubContact(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/gi, '○○')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '○○')
    .replace(/01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g, '○○')
    .replace(/\d{2,4}[-.\s]\d{3,4}[-.\s]\d{4}/g, '○○')
    .replace(/@[A-Za-z0-9_.]{3,}/g, '○○')
    .replace(/\s+/g, ' ')
    .trim();
}

// 실시간 채팅용: 연락처를 가리고, 흔한 욕설은 눈송이로 덮는다. 완벽한 필터가 아니라 발표장용 안전망이다.
const ROUGH = /(씨\s*발|시\s*발|ㅅ\s*ㅂ|ㅆ\s*ㅂ|병\s*신|ㅂ\s*ㅅ|지\s*랄|ㅈ\s*ㄹ|좆|존\s*나|ㅈ\s*ㄴ|개\s*새|새\s*끼|ㅅ\s*ㄲ|꺼\s*져|닥\s*쳐|미\s*친\s*[놈년]|fuck|shit|bitch)/gi;
export function cleanChat(text) {
  return scrubContact(String(text || '').replace(/[\u0000-\u001f]/g, ' ')).replace(ROUGH, (m) => '❄'.repeat(Math.min(3, m.length)));
}
