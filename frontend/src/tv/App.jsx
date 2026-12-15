import { useSyncExternalStore } from 'react'
import { TvContext } from './ui/context.js'
import TvFrame from './ui/TvFrame.jsx'
import Toast from './ui/Toast.jsx'
import Caption from './ui/Caption.jsx'
import Osd from './ui/Osd.jsx'
import { EngBand, EngWait } from './ui/EngLayer.jsx'
import EasyHome from './screens/EasyHome.jsx'
import SetupCards from './screens/SetupCards.jsx'
import NotPorted from './screens/NotPorted.jsx'
import Play from './screens/Play.jsx'
import Home from './screens/Home.jsx'
import Schedule from './screens/Schedule.jsx'
import Zone from './screens/Zone.jsx'
import Ask from './screens/Ask.jsx'
import Suggest from './screens/Suggest.jsx'
import Point, { MpListen } from './screens/Point.jsx'
import Fx from './screens/Fx.jsx'
import { Ad, S11, S12, S13 } from './screens/Premium.jsx'
import Panel from './screens/Panel.jsx'
import Changed from './screens/Changed.jsx'
import Saved from './screens/Saved.jsx'
import YtLayer from './ui/YtLayer.jsx'
import { ytDead, ytStore } from './ui/yt.js'

const SCREENS = { s00: EasyHome, s01: SetupCards, s01b: SetupCards, s03: Play, s04: Home, s05: Schedule, s06: Zone, s07: Ask, s08: Changed, s09: Suggest, s10: Point, fx: Fx, s11: S11, s12: S12, s13: S13, ad: Ad, sv: Saved }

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
        {/* 판(드로어·만들기·찾기)이 열려 있으면 안내 글은 왼쪽으로, 판 아래·위에 한 번씩 (옛 화면과 같은 겹침). 완료 화면(04.4)은 위 배지가 알림 */}
        {st.toast && <Toast text={st.toast} left={!!st.panel} under={!!st.panel} />}
        {st.cap && st.s !== 's10' && !st.hear && <Caption cap={st.cap} />}
        {st.hear && st.s !== 's10' && <MpListen h={st.hear} />}   {/* 12/15 팀원: 말하는 동안 My Point 판에 바로 (s10 은 판 안 질문 칸에) */}
        <Osd st={st} />
        <EngBand st={st} />
        <EngWait st={st} />
        {st.panel && <Panel />}
        {st.panel && st.toast && !(st.panel.kind === 'drawer' && st.panel.badge && !st.panel.touched) && <Toast text={st.toast} left />}
      </TvFrame>
    </TvContext.Provider>
  )
}

