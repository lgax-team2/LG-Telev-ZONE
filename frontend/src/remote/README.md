# 테레비:ZONE 폰 리모컨

폰 리모컨 화면(이 폴더) → 백엔드 중계 `/api/zones/relay` (`backend/app/zone/relay.py`) → TV 화면(`src/tv`).

> 12/14: 팀원 저장소 lgax-team2/remote-controller 를 복사해 말하기를 붙였던 `remote-controller/` 폴더를 없앰.
> 화면은 여기(frontend 빌드의 `remote.html`), 중계는 백엔드 하나 (예전 EC2 8787 중계 `relay.mjs` 는 백엔드 중계가 같은 일을 다 해서 뺌).

## 열기
| 어디 | 주소 | 붙는 중계 |
| --- | --- | --- |
| 백엔드 (시연) | `/api/zones/{id}/voice/phone?room=demo` | 같은 서버 `/api/zones/relay` (TV `/voice/tv?room=demo` 와 같은 방) |
| Vercel | `https://lg-telev-zone.vercel.app/preview/phone/index.html?room=demo` | 배포 백엔드 `wss://d3gg6c84ek76tu.cloudfront.net/api/zones/relay` |
| 로컬 개발 | `cd frontend && pnpm dev` → `http://localhost:5173/remote.html` (같은 와이파이 폰: `http://노트북IP:5173/remote.html`) | 배포 백엔드. 로컬 백엔드로 붙이려면 `?server=노트북IP:8000` |

TV 화면과 **같은 `?room=`** 으로 열어야 이어진다. 중계 주소 고르는 순서는 `connection.ts` 맨 위.

## 신호 (JSON 하나씩)
- 접속: `{"type":"ui.ready","data":{"screen":"remote"}}`
- 버튼: `{"type":"remote.press","data":{"button":"up"}}` (리모컨 → TV)
- 말: `{"type":"voice.text","data":{"text":"소리 키워줘","alts":["소리 키워 줘"]}}` (리모컨 → TV). 눌러서 말하기를 누른 채 말하고 떼면 브라우저 받아쓰기(ko-KR) 결과
- 대답: `{"type":"voice.reply","data":{"heard":"소리 키워줘","status":"do","say":"소리를 2칸 키웠어요."}}` (TV → 리모컨). 소리로 읽고 글자로도 보여 줌
- 보낸 글: `buddy.note` (TV → 폰, 장보기 목록·나들이 계획 등) · `buddy.ack` (폰 → TV, 받았음) · `buddy.photo` (폰 → TV 동물 앨범 사진)
- 방 인원: `{"type":"relay.peers","data":{"tv":1,"remote":1}}` (중계 → 모두)

## 폰에서 말하기 (https 필요)
마이크(받아쓰기)는 https 주소나 localhost 에서만 켜진다. 시연은 https 인 백엔드·Vercel 주소로 열면 된다.
로컬에서 폰으로 시험할 땐 cloudflared 터널 (무료, 가입 없음): `cloudflared tunnel --url http://localhost:5173` → 나오는 `https://….trycloudflare.com/remote.html`
