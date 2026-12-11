import { useSyncExternalStore } from 'react'
import { TvContext } from './tv/context.js'
import TvFrame from './tv/TvFrame.jsx'
import Toast from './tv/Toast.jsx'
import EasyHome from './screens/EasyHome.jsx'
import GenrePick from './screens/GenrePick.jsx'
import NotPorted from './screens/NotPorted.jsx'

const SCREENS = { s00: EasyHome, s01: GenrePick }

export default function App({ tv }) {
  const st = useSyncExternalStore(tv.subscribe, tv.view)
  const focus = tv.state().focus
  const Screen = SCREENS[st.s] || NotPorted
  return (
    <TvContext.Provider value={{ tv, st, focus }}>
      <TvFrame>
        <Screen />
        {st.toast && <Toast text={st.toast} />}
      </TvFrame>
    </TvContext.Provider>
  )
}
