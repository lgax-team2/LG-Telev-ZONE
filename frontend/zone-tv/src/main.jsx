import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { installRemote } from './remote/remote.js'
import { createTv } from './state/tv.js'
import { ytHooks } from './tv/yt.js'

const tv = createTv()
installRemote(tv)
ytHooks({ say: t => tv.say(t), vol: () => tv.view().vol, onEnd: () => tv.endShow() })

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App tv={tv} />
  </StrictMode>,
)
