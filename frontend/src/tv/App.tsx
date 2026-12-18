import { useEffect,useState,useSyncExternalStore } from 'react'
import TvFrame from './components/TvFrame.tsx'
import { TvContext } from './lib/context.ts'
import { ytDead,ytStore } from './lib/yt.ts'
import Caption from './overlays/Caption.tsx'
import { EngBand,EngWait } from './overlays/EngLayer.tsx'
import Opening from './overlays/Opening.tsx'
import Osd from './overlays/Osd.tsx'
import Panel from './overlays/Panel.tsx'
import JudgeLayer from './overlays/JudgeLayer.tsx'
import Toast from './overlays/Toast.tsx'
import YtLayer from './overlays/YtLayer.tsx'
import Changed from './pages/ChangedPage.tsx'
import EasyHome from './pages/EasyHomePage.tsx'
import Home from './pages/MainPage.tsx'
import Point,{ MpListen } from './pages/MyPointPage.tsx'
import Play from './pages/PlayPage.tsx'
import { Plus } from './pages/PlusPage.tsx'
import { Ad,S11,S12,S13 } from './pages/PremiumPage.tsx'
import Suggest from './pages/RecommendPage.tsx'
import Saved from './pages/SavedPage.tsx'
import { Sub } from './pages/SubscribePage.tsx'
import Schedule from './pages/SchedulePage.tsx'
import SetupCards from './pages/SetupPage.tsx'
import Ask from './pages/TastePage.tsx'
import Fx from './pages/ZoneFeaturePage.tsx'
import type { TvController } from './state/types.ts'

const SCREENS = { s00: EasyHome, s01: SetupCards, s01b: SetupCards, s03: Play, s04: Home, s05: Schedule, s07: Ask, s08: Changed, s09: Suggest, s10: Point, fx: Fx, s11: S11, s12: S12, s13: S13, ad: Ad, sv: Saved, sub: Sub, mpp: Plus }

export default function App({ tv }: { tv: TvController }) {
  const st = useSyncExternalStore(tv.subscribe, tv.view)
  useSyncExternalStore(ytStore.subscribe, ytStore.get)
  const focus = tv.state().focus
  const [judge, setJudge] = useState(false)   // 진행자 Shift+J = 입력 반영 비교 판
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyJ') setJudge(j => !j) }; addEventListener('keydown', f); return () => removeEventListener('keydown', f) }, [])
  const Screen = SCREENS[st.s] || Home
  const video = st.off || ytDead() ? null : tv.video()   // 꺼 둔 동안은 영상·소리도 멈춤
  return (
    <TvContext.Provider value={{ tv, st, focus }}>
      <TvFrame dark={st.s === 's03' || !!video}>
        <YtLayer video={video} />
        <Screen video={video} />
        {/* 판(드로어·만들기·찾기)이 열려 있으면 안내 글은 왼쪽으로, 판 아래·위에 한 번씩 (옛 화면과 같은 겹침). 완료 화면(04.4)은 위 배지가 알림 */}
        {st.toast && <Toast text={st.toast} left={!!st.panel} under={!!st.panel} />}
        {st.off && <div style={{ position: 'absolute', inset: 0, background: '#000', zIndex: 9000 }} />}
        {st.cap && st.s !== 's10' && !st.hear && <Caption cap={st.cap} left={!!st.panel} />}
        {st.hear && st.s !== 's10' && <MpListen h={st.hear} />}   {/* 12/15 팀원: 말하는 동안 My Point 판에 바로 (s10 은 판 안 질문 칸에) */}
        <Osd st={st} />
        {st.wsug && st.s === 's03' && <WatchSuggest g={st.wsug} />}
        <EngBand st={st} />
        <EngWait st={st} />
        {st.panel && <Panel />}
        {!!st.op && <Opening kind={Number(st.op)} />}   {/* 12/16 처음 열 때 레트로 TV 오프닝 (아무 버튼 = 건너뜀) */}
        {st.panel && st.toast && !(st.panel.kind === 'drawer' && st.panel.badge && !st.panel.touched) && <Toast text={st.toast} left />}
        {judge && <JudgeLayer />}
      </TvFrame>
    </TvContext.Provider>
  )
}

// 12/15: 직접 튼 방송 보호 중 제안 띠 (서버 watch API). 한 번에 메시지 하나, 확인·뒤로로만 답함
function WatchSuggest({ g }) {
  return (
    <div className="absolute bottom-[60px] left-1/2 z-50 flex max-w-[1500px] -translate-x-1/2 items-center gap-8 rounded-[24px] bg-black/85 px-10 py-6 text-white" style={{ boxShadow: '0 8px 40px rgba(0,0,0,.5)' }}>
      <span className="text-[36px] font-bold leading-tight">{g.text}</span>
      <span className="whitespace-nowrap text-[28px] text-[#C9CCD2]">확인 = {g.title ? '틀기' : '네'} · 뒤로 = 그대로</span>
    </div>
  )
}
