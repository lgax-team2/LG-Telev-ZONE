import { useSyncExternalStore } from 'react'
import { TvContext } from './tv/context.js'
import TvFrame from './tv/TvFrame.jsx'
import Toast from './tv/Toast.jsx'
import Caption from './tv/Caption.jsx'
import EasyHome from './screens/EasyHome.jsx'
import SetupCards from './screens/SetupCards.jsx'
import NotPorted from './screens/NotPorted.jsx'
import Play from './screens/Play.jsx'
import Home from './screens/Home.jsx'
import Schedule from './screens/Schedule.jsx'
import Zone from './screens/Zone.jsx'
import Ask from './screens/Ask.jsx'
import Suggest from './screens/Suggest.jsx'
import Point from './screens/Point.jsx'
import Fx from './screens/Fx.jsx'
import { Ad, S11, S12, S13 } from './screens/Premium.jsx'
import YtLayer from './tv/YtLayer.jsx'
import { ytDead, ytStore } from './tv/yt.js'

const SCREENS = { s00: EasyHome, s01: SetupCards, s01b: SetupCards, s03: Play, s04: Home, s05: Schedule, s06: Zone, s07: Ask, s09: Suggest, s10: Point, fx: Fx, s11: S11, s12: S12, s13: S13, ad: Ad }

export default function App({ tv }) {
  const st = useSyncExternalStore(tv.subscribe, tv.view)
  useSyncExternalStore(ytStore.subscribe, ytStore.get)
  const focus = tv.state().focus
  const Screen = SCREENS[st.s] || NotPorted
  const video = ytDead() ? null : tv.video()
  return (
    <TvContext.Provider value={{ tv, st, focus }}>
      <TvFrame>
        <YtLayer video={video} />
        <Screen video={video} />
        {st.toast && <Toast text={st.toast} />}
        {st.cap && st.s !== 's10' && <Caption cap={st.cap} />}
      </TvFrame>
    </TvContext.Provider>
  )
}
