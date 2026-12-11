// TV 화면 상태와 리모컨 동작 (옛 확인 화면의 st · GRID · key · act · back · home 을 옮긴 것).
// React 와 따로 둠 → TVRemote.state() 가 바로(동기로) 답하고, 테스트도 DOM 없이 돎. 화면은 subscribe 로 다시 그림.
import { EZ_TILES, EZ_ROW2, GEN, HOME_DEF, NAMES } from '../data/setup.js'
import { focusId, moveFocus } from './grid.js'

export const ONB_COLS = 4
export const ONB_ROWS = 2
export const TOAST_MS = 5000

// 아직 React 로 옮기지 않은 화면. 들어가면 '옛 화면에서 보기' 안내만 그리고, 포커스 줄은 옛 화면과 같게 둠 (나란히 비교가 어긋나지 않게)
export const PORTED = ['s00', 's01']

const fresh = () => ({ s: 's00', f: 0, genres: [], picked: [], hist: [], toast: '', gTop: 0, q: null, pTop: 0 })

export function gridOf(st) {
  switch (st.s) {
    case 's00': return [EZ_TILES.map((_, i) => 'ez' + i), EZ_ROW2.map((_, i) => 'ey' + i)]
    case 's01': {
      const rows = [['next']]
      for (let r = 0; r * ONB_COLS < GEN.length; r++) rows.push([...Array(ONB_COLS).keys()].map(c => r * ONB_COLS + c).filter(i => i < GEN.length).map(i => 'g' + i))
      return rows
    }
    case 's04': return [['nmic'], ['watch', 'sched'], ['all'], HOME_DEF.map(k => 'z' + k), ['resume']]
    default: return [['noop']]
  }
}

// 뒤로 갈 곳 (옛 back() 의 기본값. 방송 중 정보 띠·미리 보기 닫기 같은 세부는 그 화면을 옮길 때)
const BACK = { s02: 's01b', s03: 's04', s04: 's03', s05: 's04', s06: 's04', s07: 's06', s08: 's07', s09: 's04', s10: 's03', s11: 's10', s12: 's11', s13: 's03' }

const SETUP = s => ['s00', 's01', 's01b', 's02'].includes(s)

export function createTv({ setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let st = fresh()
  let api = ''
  const listeners = new Set()
  let toastWas = '', toastT = 0

  const grid = () => gridOf(st)
  const foc = () => focusId(grid(), st.f)
  const say = t => { st.toast = t }

  // 안내 글은 새 글이 뜨고 5초 뒤 저절로 지움. '…' 로 끝나는 진행 중 글은 그대로 (옛 toastArm)
  function toastArm() {
    if (st.toast === toastWas) return
    toastWas = st.toast; clearTimer(toastT)
    if (!st.toast || /…$/.test(st.toast)) return
    const t = st.toast
    toastT = setTimer(() => { if (st.toast === t) { st = { ...st, toast: '' }; emit() } }, TOAST_MS)
  }
  function emit() {
    // 카드 줄 스크롤: 포커스 줄이 늘 두 줄 안에 보이게 위 줄(gTop)을 옮김 (옛 cardGrid)
    if (st.s === 's01') {
      const rows = Math.ceil(GEN.length / ONB_COLS), id = foc()
      let top = st.gTop || 0
      if (id && /^g\d+$/.test(id)) { const r = Math.floor(+id.slice(1) / ONB_COLS); if (r < top) top = r; if (r > top + ONB_ROWS - 1) top = r - ONB_ROWS + 1 }
      st.gTop = Math.max(0, Math.min(top, rows - ONB_ROWS))
    }
    toastArm()
    st = { ...st }   // 새 객체 → React 가 바뀐 걸 앎
    const s = state()
    listeners.forEach(fn => fn(s))
  }

  function go(s, f = s === 's09' ? 1 : 0) { st.hist.push(st.s); st.s = s; st.f = f; st.toast = '' }
  const homeFocus = () => { st.s = 's04'; st.f = grid().flat().indexOf('watch') }
  function setupDone() { st.hist = []; go('s03'); api = `POST /api/schedules/{id}/interests  {genres:[${st.genres.map(i => GEN[i][0]).join(', ')}], series:[${st.picked.length ? st.picked.join(', ') : '건너뜀'}]} → GET /api/schedules/{id}` }

  function act(id) {
    const s = st.s; st.toast = ''
    if (s === 's00') {
      if (id === 'ez0') { if (st.genres.length) setupDone(); else { go('s01', 1); st.hist = [] } api = '이지 TV 홈 → 테레비:ZONE 타일 = 앱 실행 (처음이면 처음 설정, 아니면 바로 방송)' }
      else say('시연에서는 ‘테레비:ZONE’ 타일만 열려요.')
    } else if (s === 's01') {
      if (id === 'next') {
        if (st.genres.length >= 1) { st.q = null; st.pTop = 0; go('s01b', 2) }
        else say('좋아하는 장르를 하나 이상 골라 주세요.')
      } else if (/^g\d+$/.test(id)) {
        const i = +id.slice(1)
        st.genres = st.genres.includes(i) ? st.genres.filter(x => x !== i) : [...st.genres, i]
      }
    }
  }

  function back() {
    const s = st.s; st.toast = ''
    if (s === 'ad' || s === 's00') { /* 갈 곳 없음 */ }
    else if (s === 's01') st.s = 's00'
    else if (s === 's01b') st.s = 's01'
    else if (s === 'fx') st.s = st.hist.pop() || 's06'
    else st.s = BACK[s] || 's00'   // 아직 안 옮긴 화면: 옛 화면의 기본 갈 곳 (상황 따라 바뀌는 건 옮길 때 그대로)
    st.f = 0
    if (st.s === 's04') homeFocus()
  }

  function home() {
    if (st.s === 'ad') return
    const skipped = SETUP(st.s); st.toast = ''
    if (skipped) { if (!st.genres.length) st.genres = [0]; st.hist = [] }
    homeFocus()
    if (skipped) say('처음 설정은 건너뛰었어요. 새로 고치면 다시 정할 수 있어요.')
    api = '홈 버튼 = 서비스 홈 (webOS 홈 버튼과 다른 버튼)'
  }

  // k = 키보드 이름 (ArrowUp … Enter · Escape · Home)
  function key(k) {
    if (k === 'Escape') back()
    else if (k === 'Home') home()
    else if (k === 'Enter') act(foc())
    else if (k.startsWith('Arrow')) st.f = moveFocus(grid(), st.f, k)
    else return false
    emit()
    return true
  }

  function state() {
    return { screen: st.s, screenName: NAMES[st.s] || st.s, focus: foc() || null, focusIndex: st.f, grid: grid(), toast: st.toast || null, lastApi: api || null, ported: PORTED.includes(st.s) }
  }

  return {
    key,
    // 마우스로 칸 누르기 (옛 tv click): 그 칸으로 포커스 옮기고 실행
    click(id) { const i = grid().flat().indexOf(id); if (i >= 0) st.f = i; act(id); emit() },
    reset() { st = fresh(); api = ''; emit() },
    state,
    view: () => st,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
  }
}
