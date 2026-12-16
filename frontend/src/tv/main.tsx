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

const tv = createTv()
installRemote(tv)
installRelay(tv, window.TVRemote)
installRoute(tv)   // 화면마다 주소 (#/main · #/zone/food …). 크롬 ← 는 remote.js 가 리모컨 뒤로로
// 12/16 오프닝: 첫 화면(이지 TV 홈)으로 열 때만. ?op=off = 건너뜀, #/main 같은 바로가기 주소로 열면 안 띄움
if (tv.view().s === 's00' && new URLSearchParams(location.search).get('op') !== 'off') tv.opening(true)
tv.setVolHook(ytVolume)
tv.setYtHook(() => ({ ...ytStore.get(), pos: ytPos, shot: eyeShot }))
installEye({ on: tv.zapiOn, videoOnly: () => { const s = tv.state(); return s.screen === 's03' && !tv.view().panel && ytStore.get().playing }, log: t => console.info('[eye]', t) })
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
