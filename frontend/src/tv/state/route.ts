// 화면마다 주소 (12/15 사용자: 화면을 옮기면 주소도 바뀌어야 함). 해시 주소라 Vercel 루트 · 백엔드 /api/zones/{id}/voice/tv 어디서든 됨
//   화면이 바뀌면 → 주소를 바꿈 (history.replaceState: 뒤로 칸은 remote.js 가 리모컨 뒤로와 같게 다룸)
//   주소를 직접 치거나 붙여 넣으면 → 그 화면으로 (#/zone/food = 그 ZONE 바로 방송)
import { ZONES } from '../data/demo.ts'

// 화면 id → 주소 (pages/*.tsx 이름과 같은 뜻)
export const PATHS = {
  s00: 'tv-home', s01: 'setup', s01b: 'setup/shows', s04: 'main', s05: 'schedule', s07: 'taste',
  s08: 'changed', s09: 'recommend', s10: 'mypoint', fx: 'feature', s11: 'premium', s12: 'premium/plan', s13: 'premium/result', ad: 'ad', sv: 'saved', sub: 'subscribe', mpp: 'mypoint-plus',
}
const SCREEN_OF = Object.fromEntries(Object.entries(PATHS).map(([k, v]) => [v, k]))

// 지금 상태 → 주소 ('main', 'zone/food', 'play' …)
export function pathOf(v) {
  if (v.s === 's03') {
    if (v.fromZone && v.zone === 'new') return 'zone/new'
    if (v.fromZone && ZONES[v.zi]) return `zone/${ZONES[v.zi].key}`
    return 'play'
  }
  return PATHS[v.s] || v.s
}

// 주소 → 화면으로 가기. 모르는 주소면 false
export function openPath(tv, path) {
  const p = String(path || '').replace(/^#?\/?/, '').replace(/\/+$/, '')
  if (!p) return false
  const z = p.match(/^zone\/([\w+-]+)$/)
  if (z) return tv.playZone(z[1])
  if (p === 'zone-home') { tv.goto('s06'); return true }   // 이전 주소도 ZONE 방송으로 연결
  if (p === 'play') { tv.goto('s03'); return true }
  if (p === 'mypoint-plus/activity') { tv.goto('mpp'); return true }   // My Point+ 체험 예약 예시 (tv.goto 가 주소를 봄)
  const s = SCREEN_OF[p]
  if (!s) return false
  tv.goto(s); return true
}

export function installRoute(tv, win = window) {
  const hist = win.history, loc = win.location
  if (!hist || !hist.replaceState) return () => {}
  let popAt = 0
  const now = () => (win.performance ? win.performance.now() : Date.now())
  const write = () => {
    const want = '#/' + pathOf(tv.view())
    if (loc.hash !== want) hist.replaceState(hist.state, '', want)
  }
  // 처음 열 때 주소가 있으면 그 화면으로 (없거나 모르면 그대로 두고 주소만 맞춤)
  if (loc.hash) openPath(tv, loc.hash)
  write()
  const off = tv.subscribe(write)
  const onPop = e => { const x = e && e.state; if (x && (x.tvBack || x.tvBase)) popAt = now() }   // 크롬 ← = 리모컨 뒤로 (remote.js). 그때 따라오는 hashchange 는 무시
  const onHash = () => {
    if (now() - popAt < 400) return
    if (!openPath(tv, loc.hash)) write()
  }
  win.addEventListener('popstate', onPop)
  win.addEventListener('hashchange', onHash)
  return () => { off(); win.removeEventListener('popstate', onPop); win.removeEventListener('hashchange', onHash) }
}
