# 테레비:ZONE TV 화면 — React + Tailwind + JS

> 12/14: 따로 있던 앱 `frontend/zone-tv` 를 `frontend` 앱 안(`src/tv/`)으로 합침. 화면 코드 `src/tv/`, 사진 `public/img/`, 나란히 비교 `compare.html`·`tools/parity.mjs`, 설정은 `frontend/` 의 `package.json`·`vite.config.ts` 하나. 옛 WebSocket 뼈대(`App.tsx`)는 `legacy/ws-app/`.

옛 확인 화면 `frontend/legacy/zone-flow/index.html`(한 파일, 그리기를 글자로 이어 붙임)을 **React + Tailwind + JavaScript** 로 옮긴 TV 화면.
12/15: 모든 화면을 옮겼고 옛 화면과 같은 것을 확인해서(서버 없이·서버 편성 둘 다 "모두 같음"), CI 의 옛 화면 비교(`pnpm parity`)는 뺐다. 이제 React 판이 기준이라 옛 화면과 달라져도 된다. 옛 `index.html` 은 참고용으로 남김 (`old.html` · `/voice/tv-old`), `pnpm parity` 는 손으로 돌려 볼 수 있다.

## 배포 (12/14 부터 React 판이 기본)
| 어디 | React 판 | 옛 한 파일 화면 (비상용) |
| --- | --- | --- |
| 백엔드 EC2 (release 에 올리면 `deploy-backend` 가 여기서 빌드해 `dist/` 를 올림) | `/api/zones/{id}/voice/tv` (옆 파일 `…/voice/assets/*`, 사진 `…/voice/img/*`) | `/api/zones/{id}/voice/tv-old` |
| Vercel (`frontend` 의 `pnpm build`) | `/preview/zone-flow/index.html` | `/preview/zone-flow/old.html` |

백엔드는 `frontend/dist/index.html` 이 있을 때만 React 판을 내주고, 없으면(빌드 안 한 로컬) 옛 화면을 내준다. 서버와 진짜로 이어지는 건 EC2 주소로 열었을 때뿐(Vercel 은 고정 예시).

| 화면 | 상태 |
| --- | --- |
| s00 이지 TV 홈 · s01 장르 고르기 · s01b 최근 본 프로그램 | 옮김 (그림 차이 0~0.05%) |
| s03 자동 재생 (정보 띠 · 5초 뒤 숨김 · 되돌리기 · 유튜브 대체 영상) | 옮김 (그림 차이 0%). 확인 두 번 = 사이드바, 방송 끝 = 07 은 그 화면을 옮길 때 |
| s04 서비스 메인 홈 · s05 전체 편성표 | 옮김 (그림 차이 0~0.05%). 홈 마이크 버튼의 말하기 판은 flows.js 판을 옮길 때 |
| s06 ZONE 화면 · s07 취향 묻기(방송 끝 · 30초 건너뛰기 · 더하기/넓히기) · s09 추천 ZONE | 옮김 (그림 차이 0~0.05%). 09 는 옛 화면에서 드로어로만 열려서 비교 순서는 드로어를 옮길 때 |
| s10 My Point (저게 뭐야? · 저장 · 내 폰으로 보내기 미리 보기 · ZONE 들어가기) · 음성 예시 문장(TVRemote.say) | 옮김 (그림 차이 0~0.22%). 서버가 있으면 …/features/where·ask·places 를 부름 |
| fx ZONE 기능 (레시피 · 방송 속 곳·지도 · 취미 · 동물 앨범 · 최애·공연 · 팬 캘린더 · 운동 · 보내기·LG 연동 창 · 인분 ◀▶) | 옮김. 서버 없이 = 안내 글 (그림 차이 0%), 서버가 있으면 …/features/* (단위 테스트로 확인) |
| s11 · s12 · 광고 · s13 (AI 맞춤 서비스 · 유료 기능 문: 광고 1편 = 1번 · 1회 이용권 · 구독) | 옮김 (그림 차이 0%). 서버 없이 못 가는 화면이라 비교는 `goto:` 로 바로 엶 |
| 나의 ZONE 드로어(홈 전체보기 · 방송 중 확인 두 번 · "나의 ZONE 보여줘") · 새 ZONE 만들기(예시 문장·말) · 홈 말로 찾기 | 옮김 (그림 차이 0%). 서버가 있으면 …/tv/make · …/tv/search |
| s08 변경된 편성 확인 (옛 화면에도 가는 길은 없고 그림만 있음) | 옮김 (그림 차이 0%, 비교는 `goto:`) |
| 음량·채널 옆 단추 · 번호로 채널(TVRemote.channel) · 음량/채널 알림 | 옮김 (그림 차이 0%) |
| 말 한 마디(TVRemote.voice · 폰 voice.text): 서버 없이 = 예시 문장만, 서버가 있으면 …/voice | 옮김 (서버 없이 그림 차이 0%, 서버 쪽은 단위 테스트) |
| 폰 리모컨 중계 (우리 백엔드 /api/zones/relay 하나, `?room=` · `?zrelay=` · `?zrelay=off`. 12/14 팀 중계 뺌) | 옮김 (`src/tv/remote/relay.js`, 가짜 WebSocket 테스트) |
| 화면 보고 답하기 ("저 동물 뭐야" → 탭 화면 한 장을 `POST …/features/look`, 기본 켬 · `?eye=off` 로 끔. 부스 크롬 `--auto-accept-this-tab-capture` 면 허락 창 없음, 자세히는 `legacy/zone-flow/README.md` 7절) | 옮김 (`ui/eye.js`, `state/tv.js` mpLook) |
| 하루표 엔진 (POST …/tv/plan: 하루표 · ZONE 편성 · 셋톱 채널표 ▲▼ · 채널 띠 · 07 더하기/넓히기 · 09 추천 조합 · 영상 고르기 · 30분마다 다시 받기 · 진행자 빨리 감기 Shift+F/R · `?remember=1`) | 옮김 (`src/tv/state/eng.js`). 서버를 켜고 비교 `pnpm parity:server` 5가지 순서 그림 차이 0% |

## 실행
```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:5173/ = 새 화면, /compare.html = 옛 화면과 나란히 (키 하나로 둘 다 누름)
pnpm test           # 상태·리모컨·화면 테스트 (vitest)
pnpm parity         # 옛 화면과 같은 순서로 눌러 상태·스크린샷 비교 (크롬 필요: CHROME_PATH)
pnpm parity:server  # 백엔드를 켜고(루트에서 pnpm sample · pnpm dev:be) 엔진 편성으로 비교. 옛 화면 = :8000/api/zones/demo/voice/tv-old, 새 화면 = ?senior=demo
pnpm build          # dist/ (사진 frontend/public/img 는 dist/img 로)
```

## 짜임
- `src/tv/state/tv.js` — 상태와 리모컨 동작 (옛 `st` · `GRID` · `key` · `act` · `back` · `home`). React 와 따로라 `TVRemote.state()` 가 바로 답함
- `src/tv/state/eng.js` — 하루표 엔진 연결 (옛 `ENG` · `eng*`). 받은 편성으로 화면 표(PG · DAY · LIST · ZONES · CHANGE)를 바꿈, 서버 없으면 아무것도 안 함
- `src/tv/remote/relay.js` — 폰 리모컨 중계 두 곳 연결 (버튼 · 말 · 대답 · 버디 글/사진), 왼쪽 아래 배지
- `src/tv/remote/remote.js` — `window.TVRemote` (press · channel · voice · say · state · subscribe), 키보드(webOS 뒤로 461), `postMessage({tvRemote})`, `BroadcastChannel("tv-remote")`. 옛 화면 README 1절과 같은 약속
- `src/tv/screens/*.jsx` — 화면 하나 = 파일 하나. 좌표는 피그마 그대로(1920×1080), 모양은 Tailwind
- `src/tv/ui/figma.jsx` — 피그마 조각 (글자 기준선 `FT`, 머리줄, 버튼 `FB`, 체크, 포커스)
- 사진은 `frontend/public/img/*.webp` (옛 화면도 같은 사진을 씀, 두 벌로 두지 않음. 출처 `frontend/public/img/SOURCES.md`)

## 화면 하나 옮기는 순서
1. 옛 `index.html` 에서 그 화면의 `GRID` 줄·`render` 블록·`act`/`back` 줄을 찾는다
2. `gridOf` · `act` · `back` 에 옮기고 `src/tv/screens/` 에 화면을 만든 뒤 `App.jsx` 의 `SCREENS`, `tv.js` 의 `PORTED` 에 넣는다
3. `frontend/tools/parity.mjs` 의 `RUNS` 에 그 화면을 지나는 키 순서를 더하고 `pnpm parity` 가 "모두 같음" 이 될 때까지 맞춘다
