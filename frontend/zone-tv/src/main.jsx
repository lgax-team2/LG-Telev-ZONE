import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './tv/legacy.css'
import { installRemote } from './remote/remote.js'
import { createTv } from './state/tv.js'
import { setCaption, ytHooks } from './tv/yt.js'

const tv = createTv()
installRemote(tv)
tv.setCaptionHook(setCaption)
ytHooks({ say: t => tv.toast(t), vol: () => tv.view().vol, onEnd: () => tv.endShow() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App tv={tv} />
  </StrictMode>,
)
