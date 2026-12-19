# 솔로 대피소

> 전국에 커플주의보가 발령됐습니다. 이번 크리스마스, 당신은 어디로 대피하시겠어요?

솔로인 이유를 한 줄 쓰면 AI 대피소장이 비슷한 사연의 주민들이 모인 곳으로 안내하는 2D 픽셀아트 섬입니다.
참가자는 QR로 로그인 없이 들어오고, 발표 화면에서는 섬이 실시간으로 북적이는 모습을 볼 수 있습니다.

## 실행

Node.js 20 이상이 필요합니다.

```bash
npm install
ant auth login            # 또는 export ANTHROPIC_API_KEY=...
SOLO_ADMIN_KEY=원하는값 npm start
```

- 참가자 화면: `http://localhost:3000/`
- 발표 화면: `http://localhost:3000/?screen=1` (입소 안내 없이 섬 전체와 QR을 보여 줍니다)

AI 자격 증명이 없어도 서버는 뜹니다. 그때는 참가자가 다섯 모임 중 하나를 직접 고르고, 키워드로 찾은 후보에 "혹시 여기?" 표시가 붙습니다.

### 발표장에서 휴대폰으로 접속하게 하려면

참가자 휴대폰이 접속할 수 있는 주소가 필요합니다. 둘 중 편한 쪽을 쓰세요.

1. **노트북에서 터널 열기** (계정 없이 가장 빠름)
   ```bash
   npm start
   npx cloudflared tunnel --url http://localhost:3000   # 또는 ngrok http 3000
   ```
   터널이 준 `https://....trycloudflare.com/?screen=1` 주소를 발표 화면에 띄우면 QR이 그 주소로 만들어집니다.
2. **호스팅에 올리기**: 포함된 `Dockerfile`로 Render, Railway, Fly.io 같은 곳에 그대로 배포할 수 있습니다. WebSocket을 쓰므로 인스턴스는 1개로 두세요(상태를 메모리에 둡니다).

### 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `PORT` | `3000` | 서버 포트 |
| `ANTHROPIC_API_KEY` | 없음 | AI 대피소장용. `ant auth login` 프로필이 있으면 생략 가능 |
| `SOLO_AI_MODEL` | `claude-opus-5-5` | 분류와 방송 멘트에 쓰는 모델. 응답 속도가 더 중요하면 `claude-haiku-5-5` |
| `SOLO_AI_TIMEOUT_MS` | `9000` | 이 시간 안에 AI가 답하지 않으면 직접 고르기로 넘어감 |
| `SOLO_AI` | 없음 | `off`로 두면 AI를 부르지 않음 |
| `SOLO_ADMIN_KEY` | 없음 | 섬 비우기에 쓰는 비밀 값 |
| `SOLO_PUBLIC_URL` | 접속한 주소 | QR에 넣을 주소를 고정하고 싶을 때 |
| `SOLO_IDLE_MINUTES` | `30` | 연결이 끊긴 주민을 퇴소 처리하기까지의 시간 |

### 리허설 뒤 섬 비우기

```bash
curl -X POST "http://localhost:3000/api/admin/reset?key=원하는값"
```

## 배포

서비스는 Google Cloud Run(프로젝트 `solo-shelter-a47629`, 서울 리전 `asia-northeast3`, 서비스 이름 `solo-shelter`)에서 돕니다. 레포 루트의 `Dockerfile`로 이미지를 만들어 올립니다.

**배포하면 주민 데이터가 초기화됩니다.** 주민 상태는 인스턴스 메모리와 컨테이너 안의 파일에만 있기 때문입니다. 발표나 시연 중에는 배포하지 마세요.

### 자동 배포 (GitHub Actions)

`.github/workflows/deploy.yml` 이 `main` 브랜치에 push될 때마다 배포합니다. 문서(`*.md`)만 바꾼 push는 건너뜁니다. Actions 탭의 "Run workflow"로 직접 돌릴 수도 있습니다.

이 워크플로는 키 파일 없이 Workload Identity Federation으로 Google Cloud에 로그인합니다. 처음 한 번, GCP 프로젝트 소유자가 아래를 설정해야 합니다. 설정 전에는 배포 작업이 실패하지 않고 건너뜁니다.

```bash
PROJECT=solo-shelter-a47629
REPO=yapp-29-hackathon/solo-shelter
NUM=$(gcloud projects describe $PROJECT --format='value(projectNumber)')

# 1. 배포용 서비스 계정과 권한
gcloud iam service-accounts create github-deployer --project $PROJECT
SA=github-deployer@$PROJECT.iam.gserviceaccount.com
for ROLE in roles/run.admin roles/cloudbuild.builds.editor roles/artifactregistry.writer \
            roles/storage.admin roles/iam.serviceAccountUser roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT --member "serviceAccount:$SA" --role $ROLE --condition None
done

# 2. 이 레포의 GitHub Actions만 그 서비스 계정을 쓸 수 있게 연결
gcloud iam workload-identity-pools create github --project $PROJECT --location global
gcloud iam workload-identity-pools providers create-oidc github --project $PROJECT --location global \
  --workload-identity-pool github --issuer-uri https://token.actions.githubusercontent.com \
  --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition "assertion.repository == '$REPO'"
gcloud iam service-accounts add-iam-policy-binding $SA --project $PROJECT \
  --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$NUM/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

# 3. 레포 변수 두 개 등록 (비밀값이 아니라 식별자라서 secret이 아닌 variable)
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --repo $REPO \
  --body "projects/$NUM/locations/global/workloadIdentityPools/github/providers/github"
gh variable set GCP_SERVICE_ACCOUNT --repo $REPO --body "$SA"
```

### 직접 배포

GCP 프로젝트 권한이 있는 계정으로:

```bash
gcloud run deploy solo-shelter --source . --project solo-shelter-a47629 --region asia-northeast3
```

### 서비스 설정

배포 명령과 워크플로는 아래 값을 바꾸지 않고 유지합니다.

- 인스턴스 1개 고정(`--min-instances=1 --max-instances=1`). 실시간 상태가 메모리에 있어 2개 이상이면 주민이 서로 보이지 않습니다.
- CPU 항상 할당(`--no-cpu-throttling`), 요청 제한 시간 3600초(WebSocket 연결 유지).
- 환경 변수 `ANTHROPIC_API_KEY`(AI 배정과 노엘 대화), `SOLO_ADMIN_KEY`(섬 비우기)는 Cloud Run 서비스에만 설정돼 있고 레포에는 없습니다. 바꿀 때는 `gcloud run services update solo-shelter --update-env-vars 이름=값 --project solo-shelter-a47629 --region asia-northeast3`.

## 시연 순서 (기획서 7장)

1. 발표 화면에 `/?screen=1`을 띄웁니다.
2. 두 사람이 각각 "이브에 야근해요", "24일 밤은 회사 배포 일정이랑 보내요"로 입소합니다. 둘 다 야근 대피반으로 안내되고 전체와 모임 인원이 2명씩 늘어납니다.
3. 세 번째 사람이 "혼자 이불 속에서 영화 보는 게 제일 좋아요"로 입소합니다. 이불 수호대에 새 아바타가 등장합니다.
4. 사연을 공개한 사람의 캐릭터를 다른 사람이 눌러 **나도 그래요 ♥**를 보냅니다. 두 화면과 발표 화면에 하트가 뜨고 공감 수가 바뀝니다.
5. 새로고침해도 별명과 소속이 유지되고 인원은 늘지 않습니다.

## 구현된 것

- 로그인 없는 QR 입장, 첫 방문자에게만 커플주의보 안내
- 한 장의 2D 겨울 섬: 대피소, 게시판, 벤치, 모닥불, 트리와 우체통, 방송 부스, 선착장과 배 (이미지 파일 없이 캔버스에 그린 픽셀아트)
- 사연 입력(예시 사연 선택 가능), AI 배정과 환영 멘트, 다른 모임 고르기, 익명 공개 선택
- 선착장 입소 연출, 모임별 자리 배치, 눈길 자유 이동, 전체·모임별 실시간 인원
- 주민 카드와 공감(한 사람당 한 번), 하트 효과, 게시판(가장 붐비는 모임, 대표 사연)
- 실제 순위 변화가 있을 때만 나오는 한 줄 방송, 눈발, 이모지 인사
- 휴대폰: 내 캐릭터 중심 보기, 끌어서 둘러보기, 섬 전체 보기 전환
- 모임마다 사는 AI 이웃(NPC) 다섯: 부엉 대리(야근 대피반), 포근이(이불 수호대), 두근이(첫마디 준비반), 설기(인연 대기조), 모락이(마음 해동반). 눌러서 대화하고, 가끔 혼잣말을 하며, 새 주민이 오면 반겨 줍니다.

### AI 이웃(NPC)이 움직이는 방식

- 정의는 `lib/npcs.js` 한 곳에 있습니다. NPC마다 모임, 서 있는 자리(x, y), 첫인사, 성격 설명(persona), 추천 질문, 혼잣말, 준비된 답(키워드 규칙과 기본 답)을 적습니다. NPC를 늘리거나 말투를 바꾸려면 이 파일만 고치면 됩니다. 새 캐릭터 그림은 `public/js/art.js`의 `NPC_ART`에 같은 id로 추가합니다.
- 서버는 접속한 브라우저에 공개 정보(이름, 자리, 첫인사, 추천 질문, 혼잣말)만 보내고, 성격 설명과 준비된 답은 서버에만 둡니다.
- 대화는 `POST /api/npc` (`{cid, npc, text, history}`)로 갑니다. 서버가 NPC의 성격 설명과 모임 소개, 확인된 사실(모임 인원, 말을 건 주민의 별명과 모임)로 시스템 프롬프트를 만들고 Claude에 물어 80자 안팎의 한두 문장을 받습니다(`lib/ai.js`의 `npcReply`).
- 지난 대화는 서버에 저장하지 않습니다. 브라우저가 최근 여섯 마디를 들고 있다가 함께 보내 맥락을 잇습니다.
- API 키가 없거나 7초 안에 답이 없거나 한 사람이 40번을 넘기면 준비된 답으로 대신합니다. 연속 요청은 1.2초 간격으로 제한합니다.
- 혼잣말과 새 주민 환영 인사는 AI를 부르지 않고 준비된 대사를 브라우저에서 띄웁니다.

## 공개 범위

- 사연 원문은 저장하지 않습니다. 입소 전 확인서에만 잠시 머물고 입소하면 지웁니다.
- 본인이 "익명으로 공개하기"를 켠 경우에만, 화면에서 확인한 문구가 별명과 함께 보입니다. AI가 실명·연락처·비방을 덜어 내고, 서버가 전화번호·이메일·링크를 한 번 더 가립니다.
- 비공개 주민도 모임 인원에는 포함됩니다.

## 구조

```
server.js        정적 파일, /api/classify, /api/noel, /api/npc, WebSocket(/ws), 방송 판단, 상태 저장(data/state.json)
lib/ai.js        Claude 호출(구조화 출력), 시간 초과와 실패 처리
lib/groups.js    다섯 모임 정의, 키워드 힌트, 별명, 연락처 가리기
lib/npcs.js      모임별 AI 이웃(NPC) 정의: 자리, 성격, 대사
public/js/art.js    픽셀 스프라이트(건물, 나무, 대피소장, 아바타)
public/js/world.js  섬 지형, 소품 배치, 모임 자리
public/js/main.js   실시간 상태, 그리기, 입력
public/js/ui.js     입소 흐름, 주민 카드, 게시판
```

글꼴은 [Galmuri](https://github.com/quiple/galmuri)(SIL OFL), QR은 qrcode-generator(MIT)를 `public/vendor`에 넣어 두었습니다.
