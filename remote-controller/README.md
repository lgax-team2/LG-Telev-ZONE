# 폰 리모컨 ↔ TV 중계 서버

폰 리모컨 웹 → **중계 서버** → TV 웹 화면. 이 폴더에는 중계 서버(`server/relay.mjs`)만 있다.

> 12/14: 리모컨 **화면**은 `frontend/src/remote/` 로 옮김 (frontend 빌드의 `remote.html`). 원래 팀원 저장소 [lgax-team2/remote-controller](https://github.com/lgax-team2/remote-controller) 를 12/10 에 복사해 말하기를 붙인 것.
> 폴더 이름을 그대로 둔 까닭: EC2 배포(`deploy-backend` 의 '리모컨 중계 다시 켜기')가 `~/app/remote-controller` 에서 `npm ci` 후 중계를 켬.

## 실행 (저장소 맨 위에서)
```bash
pnpm remote:setup   # 처음 한 번 (ws 설치)
pnpm relay          # 중계 서버 :8787
pnpm dev:fe         # 리모컨 화면 http://localhost:5173/remote.html (같은 와이파이의 폰: http://노트북IP:5173/remote.html)
```

## 배포
- 중계 서버(AWS EC2 8787 → CloudFront): `wss://d3gg6c84ek76tu.cloudfront.net/relay` (버튼). release 에 올리면 `deploy-backend` 가 다시 켬
- 말하기까지 되는 중계는 백엔드 안 `/api/zones/relay` (`backend/app/zone/relay.py`)
- 리모컨 화면: Vercel `https://lg-telev-zone.vercel.app/preview/phone/index.html?room=demo`, 백엔드 `/api/zones/{id}/voice/phone?room=demo`. TV 화면과 같은 `?room=` 으로 열어야 이어짐

## 신호
- 접속: `{"type":"ui.ready","data":{"screen":"remote"}}`
- 버튼: `{"type":"remote.press","data":{"button":"up"}}` (리모컨 → TV)
- 말: `{"type":"voice.text","data":{"text":"소리 키워줘","alts":["소리 키워 줘"]}}` (리모컨 → TV). 눌러서 말하기를 누른 채 말하고 떼면 브라우저 받아쓰기(ko-KR) 결과를 보냄
- 대답: `{"type":"voice.reply","data":{"heard":"소리 키워줘","status":"do","say":"소리를 2칸 키웠어요."}}` (TV → 리모컨). TV 가 음성 API 에 묻고 실행한 뒤 대답을 소리로 읽고, 리모컨 화면에도 글자로 보여 줌

## 폰에서 말하기 (https 필요)
마이크(받아쓰기)는 https 주소나 localhost 에서만 켜진다. 폰에서 `http://노트북IP:5173` 으로 열면 마이크가 안 켜져서 말하기 버튼에 그 안내가 나옴. cloudflared 터널 (무료, 가입 없음):
```
cloudflared tunnel --url http://localhost:5173
```
나오는 `https://….trycloudflare.com/remote.html` 을 폰에서 열면 마이크가 켜지고, 중계는 같은 주소의 `/ws` 로 붙는다 (frontend vite 가 8787 로 넘김).
