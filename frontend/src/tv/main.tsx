import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'
import { eyeShot,installEye } from './lib/eye.ts'
import { makeSpeech } from './lib/speech.ts'
import { setCaption,ytDuck,ytHooks,ytPos,ytStore,ytVolume } from './lib/yt.ts'
import { installRelay } from './remote/relay.ts'
import { installRemote } from './remote/remote.ts'
import { onPic } from './state/eng.ts'
import { installRoute } from './state/route.ts'
import { createTv } from './state/tv.ts'
import { OPENING_KINDS } from './overlays/Opening.tsx'

const OPENING_KIND = 1   // 기본 오프닝 시안

const tv = createTv()
installRemote(tv)
installRelay(tv, window.TVRemote)
const opBoot = location.hash   // 오프닝 시안 주소(#op2)는 화면 주소로 바뀌기 전에 읽어 둠
installRoute(tv)   // 화면마다 주소 (#/main · #/zone/food …). 크롬 ← 는 remote.js 가 리모컨 뒤로로
// 12/16 오프닝: 첫 화면(이지 TV 홈)으로 열 때만. ?op=off = 건너뜀, #/main 같은 바로가기 주소로 열면 안 띄움
// 시안 = 주소 #op2 또는 ?op=2 (1~4, 기본 OPENING_KIND). 진행자 Shift+O = 다음 시안으로 다시 보기
const opQ = new URLSearchParams(location.search).get('op'), opH = /^#op([1-9])$/.exec(opBoot)
let opKind = Number(opH?.[1] || opQ) || OPENING_KIND
if (tv.view().s === 's00' && opQ !== 'off') tv.opening(opKind)
addEventListener('keydown', e => { if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyO') { opKind = opKind % OPENING_KINDS + 1; tv.opening(opKind) } })
tv.setVolHook(ytVolume)
tv.setYtHook(() => ({ ...ytStore.get(), pos: ytPos, shot: eyeShot }))
installEye({ on: tv.zapiOn, videoOnly: () => { const s = tv.state(); return s.screen === 's03' && !tv.view().panel && ytStore.get().playing }, log: t => console.info('[eye]', t), busy: () => !!tv.view().op })
onPic(() => tv.refresh())
if (tv.zapiOn) setInterval(() => tv.tick(), 20e3)   // 지금 칸이 끝났거나 30분 지났으면 편성을 다시 받음
tv.setCaptionHook(setCaption)
tv.setSpeakHook(makeSpeech({ zapi: tv.zapi, duck: () => ytDuck(Math.round(tv.view().vol * 0.3)), restore: () => ytVolume(false) }))
ytHooks({ say: t => tv.toast(t), vol: () => tv.view().vol, onEnd: () => tv.endShow() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App tv={tv} />
  </StrictMode>,
)
