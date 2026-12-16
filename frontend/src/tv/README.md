# 테레비:ZONE TV 화면 — React + TypeScript + Tailwind

현재 TV 운영 코드는 `src/tv/`의 `.ts`·`.tsx`로 구성한다. 테스트는 기존 Vitest 설정에 맞춰 `.test.js`·`.test.jsx`로 둔다. `frontend/legacy/`의 이전 화면은 참고·비상용으로 보존하며 빌드 복사와 백엔드 fallback도 유지한다.

## 실행과 서버 연결

`frontend`에서 `pnpm dev`로 TV(`/`)와 폰 리모컨(`/remote.html`)을 실행한다. `pnpm build`는 두 화면과 기존 미리보기 주소를 `dist/`로 만든다.


- 백엔드: `/api/zones/{id}/voice/tv`. 빌드가 없으면 기존 확인 화면으로 대체된다.
- Vercel: `/tv/` 또는 `/preview/zone-flow/index.html`. 기본 `demo1`로 서버에 연결한다.
- 로컬 개발: `/?senior=demo1`. Vite가 `/api`를 로컬 8000번 포트로 넘긴다. 다른 포트는 Vite 실행 때 `ZONE_API=http://127.0.0.1:8016`으로 지정한다.
- 서버 없이 보기: `?senior=off`.
- 리모컨: TV와 폰의 `room`을 같게 한다. 백엔드가 제공한 TV 화면은 같은 서버 중계에 연결한다. 개발 서버에서 별도 중계에 붙일 때는 `zrelay=ws://127.0.0.1:8016/api/zones/relay`를 지정한다.
- 이전 화면: 백엔드 `/api/zones/{id}/voice/tv-old`, 정적 배포 `/preview/zone-flow/old.html`.

## 코드 위치

| 위치 | 역할 |
| --- | --- |
| `App.tsx`, `main.tsx` | 화면 조합·실행 시작점 |
| `pages/` | 화면별 React 컴포넌트 |
| `components/` | 공통 화면 틀·버튼·사진·글자 |
| `overlays/` | 자막·드로어·알림·채널 안내·영상 층 |
| `state/initial-state.ts`, `state/types.ts` | 상태 초기값과 공통 타입 |
| `state/selectors.ts` | 표시값·포커스 목록 계산 |
| `state/tv.ts` | 상태 변경·리모컨 입력 조율 |
| `state/point.ts` | 방송 질문·화면 질문·정보 저장 |
| `state/premium.ts` | 이용권 선택·여행/요리 결과 처리 |
| `state/voice.ts` | 음성 API 요청·되물음·최근 대화 |
| `state/server.ts` | HTTP 호출·사용자 확인·기능 조회 캐시 |
| `state/eng.ts`, `state/fx.ts`, `state/panel.ts` | 편성 연결·ZONE 기능·드로어 동작 |
| `state/route.ts` | 화면과 해시 주소 연결 (`#/main`, `#/schedule`, `#/zone/food`) |
| `lib/` | React 컨텍스트·화면 표시값·유튜브·음성 출력·화면 캡처 |
| `remote/` | 키보드·다른 창·폰 리모컨 입력과 WebSocket 중계 |

API 계약은 `src/shared/api/`의 자동 생성 타입을 사용한다. 화면 카드·입력·공통 부품에도 타입을 추가했지만, 일부 기능 화면과 동적 서버 결과에는 기존 `any`·추론 타입이 남아 있다. 전체 strict 타입 검증까지 끝난 상태는 아니다.

## 검증

`frontend`에서 `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`를 실행한다. 저장소 루트의 `pnpm test`는 백엔드 테스트와 프론트 타입 검사를 실행한다.

`LiveBackend.test.jsx`는 실제 HTTP·WebSocket으로 별도 FastAPI 서버와 연결한다. 일반 `pnpm test`에서는 건너뛰고, `TV_INTEGRATION_URL`을 지정했을 때만 실행한다. 운영 서버를 지정하지 않는다. 테스트는 장소 저장·삭제를 수행한다.

첫 번째 터미널, 저장소 루트에서:

```bash
cd backend
TV_TEST_DIR=$(mktemp -d /tmp/lg-tune-integration.XXXXXX)
export PROFILE=test TEAM_DB_URL='' ENGINE_DB_SCHEMA=''
export MYMODE_DB_PATH="$TV_TEST_DIR/mymode.db" DB_PATH="$TV_TEST_DIR/chat.db"
export ZONE_DEMO_DATE=2026-12-01 ZONE_TTS=browser
uv run python -c 'import os; from app.api.schedules import open_session; next(open_session(os.environ["MYMODE_DB_PATH"])).close()'
uv run uvicorn app.main:app --host 127.0.0.1 --port 8016
```

두 번째 터미널, 저장소 루트에서:

```bash
TV_INTEGRATION_URL=http://127.0.0.1:8016 pnpm --dir frontend exec vitest run src/tv/LiveBackend.test.jsx
```

검증 범위는 처음 설정 → 서버 편성 → ZONE 재생, 하루표 주소, 레시피 조회·인분 변경, 장소 저장·조회·삭제, WebSocket 버튼·음성 명령·응답 왕복, 음성 업로드 API와 TTS 비활성 시 대체 응답이다. React DOM까지 확인하며 실제 TV 장치·마이크·유튜브 재생·외부 AI 품질은 이 검사에 포함하지 않는다. `PROFILE=test`의 외부 서비스는 fake 어댑터다.

12/16 서버 연동 검사에서 확인한 기존 제약:

- 빈 DB에서 첫 요청이 동시에 들어오면 테이블 생성이 충돌할 수 있다. 위 실행 절차는 서버 시작 전에 샘플 DB를 먼저 준비한다. 백엔드 초기화 자체의 동시 실행 보호는 별도 작업이다.
- 홈의 “편성표 보기”는 오늘 하루표 전체 화면(05, `#/schedule`)을 연다 (12/16 사용자, 12/15 ZONE 줄 초점 이동은 되돌림).
- 로컬 음성 예시 “전체 편성표 보여줘”는 서버의 지원 명령이 아니다. 실제 서버에서는 `guide`와 미지원 안내가 반환된다. 서버 지원 확인은 “홈 화면 보여줘” 등 지원 명령으로 진행한다.

화면 캡처는 `lib/eye.ts`, 입력 목록은 `remote/remote.ts`를 참고한다. 사진은 `frontend/public/img/`를 현재 화면과 이전 화면이 함께 쓰며 출처는 해당 폴더의 `SOURCES.md`에 있다.
