import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { installRemote } from './remote/remote.js'
import { createTv } from './state/tv.js'

const tv = createTv()
installRemote(tv)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App tv={tv} />
  </StrictMode>,
)
