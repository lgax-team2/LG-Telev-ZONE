import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './ui/legacy.css'
import { installRemote } from './remote/remote.js'
import { installRelay } from './remote/relay.js'
import { createTv } from './state/tv.js'
import { setCaption, ytDuck, ytHooks, ytPos, ytStore, ytVolume } from './ui/yt.js'
import { makeSpeech } from './ui/speech.js'
import { eyeShot, installEye } from './ui/eye.js'
import { onPic } from './state/eng.js'

const tv = createTv()
installRemote(tv)
installRelay(tv, window.TVRemote)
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
