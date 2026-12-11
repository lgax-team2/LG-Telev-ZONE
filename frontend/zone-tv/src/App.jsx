import { useSyncExternalStore } from 'react'
import { TvContext } from './tv/context.js'
import TvFrame from './tv/TvFrame.jsx'
import Toast from './tv/Toast.jsx'
import Caption from './tv/Caption.jsx'
import EasyHome from './screens/EasyHome.jsx'
import SetupCards from './screens/SetupCards.jsx'
import NotPorted from './screens/NotPorted.jsx'

const SCREENS = { s00: EasyHome, s01: SetupCards, s01b: SetupCards }

export default function App({ tv }) {
  const st = useSyncExternalStore(tv.subscribe, tv.view)
  const focus = tv.state().focus
  const Screen = SCREENS[st.s] || NotPorted
  return (
    <TvContext.Provider value={{ tv, st, focus }}>
      <TvFrame>
        <Screen />
        {st.toast && <Toast text={st.toast} />}
        {st.cap && st.s !== 's10' && <Caption cap={st.cap} />}
      </TvFrame>
    </TvContext.Provider>
  )
}
