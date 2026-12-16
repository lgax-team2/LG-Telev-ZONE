// TV 화면 상태와 리모컨 동작 (옛 확인 화면의 st · GRID · key · act · back · home 을 옮긴 것).
// React 와 따로 둠 → TVRemote.state() 가 바로(동기로) 답하고, 테스트도 DOM 없이 돎. 화면은 subscribe 로 다시 그림.
import { BYGEN, EZ_TILES, EZ_ROW2, GEN, HOME_DEF, NAMES, ONB_MAX } from '../data/setup.js'
import { engShort, enc, jfetch, makeZf, zapiFrom } from './server.js'
import { CHANGE, DAY, LIST, NEWZONE, PG, SIDE_ZONE, THEME_OF, ZN, ZONES } from '../data/demo.js'
import { curVideo as pickVideo, DV, dvNext, setVideo } from './video.js'
import { focusId, moveFocus } from './grid.js'
import { ALBUM, makeFx } from './fx.js'
import { dropMade, makePanel } from './panel.js'
import { ENG, engAt, engBand, engCtx, engSync, makeEngine, mpItem, resetEng, engSrc, engSrcName } from './eng.js'

export const ONB_COLS = 4
export const ONB_ROWS = 2
export const TOAST_MS = 5000
export const CAP_MS = 8000

import { PORTED } from './ported.js'
import { svView } from './saved.js'
export { PORTED }
export const INFO_IDLE = 5000, INFO_IDLE_FOC = 10000, OK2 = 300

const fresh = () => ({
  s: 's00', f: 0, genres: [], picked: [], hist: [], toast: '', gTop: 0, q: null, pTop: 0,
  prog: '걸어서 세계속으로', zone: null, fromZone: false, info: true, zi: 0, applied: {}, demo: null, vol: 30, cap: null,
  pinned: [], dropped: [], added: false, homeOff: 0,
  auto: false, cd: 30, s07p: null, skips: 0, askDone: null, askOff: false, change: null, fx: null, mp: null, saved: false, other: null,
  pass: { free: 0, sub: false }, called: [], fresh: false, ff: null, engOsd: null, gate: null, panel: null, osd: null, tuned: null, prem: null, ad: 0, saved13: false, buddy: null,
})

// 지금 ZONE (취향 더하기·넓히기를 반영했으면 바뀐 편성)
export function zoneOf(st) {
  const z = st.zone === 'new' ? NEWZONE : ZONES[st.zi]
  const ch = st.zone !== 'new' && st.applied[st.zi]
  return ch ? { ...z, items: (CHANGE[ch].all || CHANGE[ch].items).map(([t, tag, w], i) => [t, w || ['지금 방송 · 10:00', '다음 방송 · 11:00', '이어서 · 12:00'][i], tag === '새롭게 추가']) } : z
}
// 오늘 취향 더하기·넓히기를 반영한 ZONE 을 보고 있으면 (정보 띠에 바뀐 칸 + 되돌리기)
export const changed = st => !!(st.fromZone && st.zone !== 'new' && st.applied[st.zi])
// 지금 방송의 장르 (대체 영상 고르기)
export function curTheme(st) {
  if (st.demo) return st.demo
  if (!st.fromZone) return THEME_OF[st.prog] || 'travel'
  const z = zoneOf(st), parts = z.key.split('+'), own = THEME_OF[st.prog]
  return parts.includes(own) ? own : parts[Math.max(0, z.items.findIndex(x => x[0] === st.prog)) % parts.length]
}
// 정보 띠 다음 3칸: ZONE 에서 틀었으면 그 ZONE 편성, 아니면 하루표 [이름, 시각, 바뀜]
export function nextItems(st) {
  const band = st.fromZone && engBand(st); if (band) return band.filter(([n]) => n !== st.prog).slice(0, 3).map(([n, when, ch, was]) => [n, when.split(' · ')[1] || '', ch, was])
  return st.fromZone ? zoneOf(st).items.filter(([n]) => n !== st.prog).slice(0, 3).map(([n, when, ch]) => [n, when.split(' · ')[1] || '', ch])
    : DAY.filter(([, n]) => n !== st.prog).slice(0, 3).map(([t, n]) => [n, t, false])
}
// 04 홈 '나의 ZONE' 줄: 고정한 ZONE 먼저, 숨은·뺀 ZONE 빼고 6개 (새로 만든 ZONE 이 있으면 맨 앞)
export function homeOrder(st, order = ENG.order || HOME_DEF) {
  const base = order.filter(i => !ZONES[i].hidden && !st.pinned.includes(i) && !st.dropped.includes(i))
  // 12/14 사용자: 홈 앞줄에 같은 이름 ZONE 이 두 번 나오면 안 됨 → 이름(ZONE 뗀 것)이 같으면 앞의 것만
  const seen = new Set(), uniq = k => { const z = k === 'new' ? NEWZONE : ZONES[k]; const n = z && z.name.replace(/\s*ZONE$/, ''); if (!z || seen.has(n)) return false; seen.add(n); return true }
  const o = [...(st.added ? ['new'] : []), ...new Set([...st.pinned, ...base])].filter(k => k === 'new' || !ZONES[k].gone).filter(uniq); return o.slice(0, 6)
}
export const HOME_HERO = { title: '요리 대결의 맛있고 짜릿한 순간', line: '즐겨 보신 요리 서바이벌 취향을 담았어요', prog: '요리 대결 서바이벌' }
// ZONE 기능 열쇠 (state/fx.js 의 FX 와 같은 순서)
export const FX_KEYS = ['food', 'travel', 'memory', 'culture', 'note', 'animal', 'sports', 'exercise']
// 06 ZONE 화면의 기능 단추: 요리 ZONE 은 없음(레시피는 My Point·음성으로), 기능이 없는 ZONE 도 없음
export const zmore = st => { const k = zoneOf(st).key.split('+')[0]; return k !== 'food' && FX_KEYS.includes(k) }
export const FX_NAME = { travel: '가고 싶은 곳 지도', memory: '최애·공연 일정', culture: '취미 가이드' }
export const eul = t => { const c = String(t).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0); return (c - 0xAC00) % 28 ? '을' : '를' }
// My Point(10) 도움 (옛 mpPlace · mpDish · MP_BARE · mpHead · ida)
export const ida = w => { const c = (w || ' ').slice(-1); return c >= '가' && c <= '힣' && (c.charCodeAt(0) - 0xAC00) % 28 === 0 ? '예요' : '이에요' }
export const mpPlace = st => st.mp && st.mp.ep && st.mp.ep.places[0]
export const mpDish = st => st.mp && st.mp.ep && !mpPlace(st) && (st.mp.ep.dishes || [])[0]
// 답을 못 찾았을 때만 '닫기' 하나 (12/14 사용자: 답이 있으면 피그마 07 처럼 나에게 보내기·정보 저장하기)
export const mpBare = (st, zapi) => !!(zapi && st.mp && st.mp.ep && !mpPlace(st) && !mpDish(st) && ['none', 'error', 'not_topic'].includes(st.mp.ep.status))
export const mpHead = e => e && e.about ? `${e.about.number ? e.about.number + '번 ' : ''}${e.about.channel} ‘${e.title}’${e.about.rerun ? ' 재방송' : e.about.live ? ' 생방송' : ''}` : ''
// 지금 방송의 ZONE (My Point → ZONE 들어가기)
export const progZone = st => { const k = curTheme(st); return ZONES.findIndex(z => !z.hidden && z.key === (SIDE_ZONE[k] || k)) }
export const pgOf = n => PG[n] || { sub: '', img: 'coast' }

// 01-2 후보: 고른 장르의 프로그램을 장르마다 번갈아 섞음 (최대 ONB_MAX). [제목, 사진 열쇠, 장르]
export function onbAll(st, bygen = BYGEN) {
  const lists = st.genres.map(g => bygen[g].map(([t, k]) => [t, k, GEN[g][0]])), out = [], seen = new Set()
  for (let r = 0; out.length < ONB_MAX && lists.some(l => r < l.length); r++)
    for (const l of lists) if (r < l.length && !seen.has(l[r][0]) && out.length < ONB_MAX) { seen.add(l[r][0]); out.push(l[r]) }
  return out
}
// 말로 찾기 중이면 찾은 프로그램이 카드 목록
export const onbList = (st, bygen) => st.q && st.q.list ? st.q.list : onbAll(st, bygen)

// 말 → 찾을 낱말 (서버 setup_search.words_of 와 같은 생각, 서버 없이 열 때만)
const ONB_DROP = /(이|가|을|를|은|는|도)?(나오는|나온|출연하는|하는|하던|보던|봤던|본)?(거|것|프로그램|프로|방송)?(좀)?(찾아|보여|틀어|검색해)?(줘|주세요|봐)?$/
export const onbWords = t => String(t).toLowerCase().split(/[\s.,!?~“”"‘’'·]+/).map(w => w.replace(ONB_DROP, '')).filter(w => w && !/^(나오는|거|것|좀|그|그거|찾아줘|보여줘|틀어줘|프로그램|방송)$/.test(w))
const squash = t => String(t || '').replace(/[\s.,!?~“”"‘’]/g, '')
const cardRows = (n, pre) => { const rows = []; for (let r = 0; r * ONB_COLS < n; r++) rows.push([...Array(ONB_COLS).keys()].map(c => r * ONB_COLS + c).filter(i => i < n).map(i => pre + i)); return rows }

// 피그마 07.3 새 결과 화면 = 여행(또는 서버 없이 연 기본). 음식 결과는 옛 틀
export const s13New = st => !(st.prem && st.prem.kind !== 'travel')

export function gridOf(st, bygen = BYGEN, zapi = null, fx = null) {
  switch (st.s) {
    case 's00': return [EZ_TILES.map((_, i) => 'ez' + i), EZ_ROW2.map((_, i) => 'ey' + i)]
    case 's01': return [['next'], ...cardRows(GEN.length, 'g')]
    case 's01b': return [st.q ? ['sall', 'skip', 'next'] : ['skip', 'next'], ...cardRows(onbList(st, bygen).length, 'p')]
    case 's03': return st.info && changed(st) ? [['undo3']] : [['noop']]   // 정보 띠 위 버튼은 12/11 에 없앰 (사이드바 = 확인 두 번)
    case 's04': return [['nmic', 'resume'], ['watch', 'sched'], ['all'], homeOrder(st).map(k => 'z' + k), ['svgo']]   // 12/15: 이어보기 = 검색창 왼쪽, 아래 띠 = 저장한 정보
    case 's05': return [['watch'], ...LIST.slice(1, 5).map((_, i) => ['l' + (i + 1)])]
    case 's06': return [['start', ...(zmore(st) ? ['more'] : [])], zoneOf(st).items.map((_, i) => 'c' + i)]   // 12/14 사용자: 취향 확인(07)은 버튼 X, 방송이 끝나면 조건 맞을 때 저절로 (endShow)
    case 's07': return st.s07p ? [['p7']] : [st.auto ? ['keep', 'skip7'] : ['keep'], ['deeper', 'wider']]
    case 's08': return [['undo', 'apply']]
    case 's09': return [['later', 'add']]
    case 's10': return st.mp && st.mp.preview ? [['pclose']] : mpBare(st, zapi) ? [['close'], ['adv']] : [['kakao', 'save'], ['adv']]
    case 'fx': return fx && st.fx ? fx.fxGrid(st) : [['close']]
    case 's11': return [['make', 'skip']]
    case 's12': return [['o0', 'o1', 'o2']]
    case 's13': return s13New(st) ? [['tv', 'thinq'], ['trip']] : [['thinq'], ['tv']]   // 피그마 07.3 (여행): 위 버튼 가로 + 여행 상품 보기
    case 'sv': { const v = svView(st, null, mpPlace, mpHead); return [['more'], ['tz', 'sort'], ...v.list.map((_, i) => (i ? ['i' + i] : ['i0', 'plan']))] }   // tz = ZONE 이름 토글
    default: return [['noop']]
  }
}

// 뒤로 갈 곳 (옛 back() 의 기본값. 방송 중 정보 띠·미리 보기 닫기 같은 세부는 그 화면을 옮길 때)
const BACK = { s02: 's01b', s03: 's04', s04: 's03', s05: 's04', s06: 's04', s07: 's06', s08: 's07', s09: 's04', s10: 's03', s11: 's10', s12: 's11', s13: 's03' }

const SETUP = s => ['s00', 's01', 's01b', 's02'].includes(s)
const REMEMBER = typeof location !== 'undefined' && new URLSearchParams(location.search).get('remember') === '1', USER_KEY = 'tz_user'
export function rememberedUser() { try { const u = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); return u && Array.isArray(u.genres) && u.genres.length ? u : null } catch { return null } }

// 채널표 (음성 "7번 틀어줘" · 채널 ▲▼). 표에 없는 번호는 방송 목록에서 번호마다 늘 같은 방송 (옛 CH · STATION_ONLY)
export const CH = [[7, 'KBS2', '불후의 명곡'], [9, 'KBS1', '역사저널 그날'], [11, 'MBC', '나 혼자 산다'], [19, 'TV조선', '미스터트롯3'],
  [101, 'LG Channels', '추억의 콘서트'], [102, 'LG Channels', '동물의 왕국'], [103, 'LG Channels', '주말 텃밭 교실'], [104, 'LG Channels', '그때 그 거리'], [105, 'LG Channels', '손으로 만드는 하루']]
const STATION_ONLY = { 5: 'SBS', 13: 'EBS', 15: 'JTBC', 16: 'MBN', 17: 'tvN', 18: '채널A' }   // backend channels.STATIONS
export const RC_SIDE = { volUp: +1, volDown: -1, chUp: +1, chDown: -1 }
export const OSD_MS = 2500
const KEYS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'Escape', home: 'Home' }
const LIKE_WORD = { love: '로맨스', drama: '드라마', variety: '예능', news: '뉴스', sports: '스포츠', exercise: '운동', food: '요리', travel: '여행', memory: '옛날 노래', culture: '교양', animal: '동물' }
const DATA_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

export function createTv({ setTimer = setTimeout, clearTimer = clearTimeout, zapi = zapiFrom(), fetchJson = jfetch } = {}) {
  dropMade()   // 지난번에 말로 만든 ZONE 은 지움 (옛 ready)
  let st = fresh()
  let api = ''
  const listeners = new Set()
  let toastWas = '', toastT = 0
  const bygen = BYGEN.map(l => [...l])   // 서버가 있으면 그날 편성표 후보로 바뀜
  const found = new Set()                 // 찾기로 나온 프로그램 (장르를 바꿔 다시 와도 고른 것 유지)
  const series = ENG.series                 // 짧은 제목 → 서버 series_key (엔진에 보냄)
  let onbTok = 0
  let replyOut = () => {}                 // 말 대답을 폰에 돌려줌 (remote.js 가 바꿔 끼움)
  let capT = 0
  // 말 대답: 폰에 돌려주고, TV 화면에도 '내가 한 말 + 대답'을 자막처럼 8초 (My Point 화면은 질문·답이 이미 보여서 뺌)
  function reply(d) {
    if (d && (d.heard || d.say)) {
      st.cap = { heard: String(d.heard || ''), say: String(d.say || '') }
      if (st.toast && st.toast === d.say) st.toast = ''
      clearTimer(capT); capT = setTimer(() => { st.cap = null; emit() }, CAP_MS)
      emit()
    }
    replyOut(d)
  }

  let infoWas = '', infoT = 0, okAt = 0, okS = ''
  const grid = () => (st.panel ? panel.panelGrid(st.panel) : gridOf(st, bygen, zapi, fx))
  const zf = makeZf(zapi, fetchJson)
  const foc = () => focusId(grid(), st.f)
  let said = 0
  // 말로 물은 뒤 5초(처음 설정 찾기는 8초) 안의 화면 대답은 TV 가 소리로도 읽음 (리모컨 버튼을 누르면 닫음). 소리 = ui/speech.js
  let speech = { out: () => false, drop: () => {}, set: () => false, on: () => false }, voiceUntil = 0
  const say = t => { st.toast = t; said++; if (t && Date.now() < voiceUntil) speech.out(t) }
  // ZONE 기능 화면(fx) · 유료 기능 문(gate) · AI 맞춤 서비스(prem): 옛 index.html fx* + flows.js gate · prem* 을 옮긴 것
  const fx = makeFx({ st: () => st, zf, say: t => say(t), emit: () => emit(), go: (s, f) => go(s, f), play: (n, z) => play(n, z), api: t => { api = t }, grid: () => grid(),
    buddySend: (t, x) => buddySend(t, x), gate: (l, r) => gate(l, r), travelPlan: v => travelPlan(v), vid: t => { try { return (pickVideo(t, curTheme(st)) || {}).id || null } catch { return null } }, pay: () => ({ ...st.pass, gate: st.gate ? st.gate.label : null }) })
  // 나의 ZONE 드로어 · 새 ZONE 만들기 · 말로 찾기 판 (옛 flows.js)
  const engReq = () => eng.req()
  const panel = makePanel({ st: () => st, setTimer: (f, ms) => setTimer(f, ms), clearTimer: t => clearTimer(t), zapi, fetchJson, emit: () => emit(), go: (s, f) => go(s, f), play: (n, z) => play(n, z), say: t => say(t), api: t => { api = t },
    grid: () => grid(), setup: () => SETUP(st.s), reply: d => reply(d), engReq, engStart: () => eng.start(false), openZone: k => openZone(k),
    zonePlay: zi => { st.zone = null; st.zi = zi; play(zoneOf(st).items[0][0], true) } })
  // 하루표 엔진 (POST …/tv/plan). 서버가 없으면 아무것도 안 함
  const eng = makeEngine({ st: () => st, zapi, fetchJson, setTimer: (f, ms) => setTimer(f, ms), clearTimer: t => clearTimer(t), emit: () => emit(), say: t => say(t), api: t => { api = t },
    play: (n, z) => play(n, z), setup: () => SETUP(st.s), browseAsk: () => browseAsk() })

  // 안내 글은 새 글이 뜨고 5초 뒤 저절로 지움. '…' 로 끝나는 진행 중 글은 그대로 (옛 toastArm)
  function toastArm() {
    if (st.toast === toastWas) return
    toastWas = st.toast; clearTimer(toastT)
    if (!st.toast || /…$/.test(st.toast)) return
    const t = st.toast
    toastT = setTimer(() => { if (st.toast === t) { st = { ...st, toast: '' }; emit() } }, TOAST_MS)
  }
  // 카드 줄 스크롤: 포커스 줄이 늘 두 줄 안에 보이게 위 줄을 옮김 (옛 cardGrid)
  function scrollCards(pre, top, n) {
    const rows = Math.ceil(n / ONB_COLS), id = foc()
    let t = st[top] || 0
    if (id && id.startsWith(pre) && /^\d+$/.test(id.slice(pre.length))) { const r = Math.floor(+id.slice(pre.length) / ONB_COLS); if (r < t) t = r; if (r > t + ONB_ROWS - 1) t = r - ONB_ROWS + 1 }
    st[top] = Math.max(0, Math.min(t, rows - ONB_ROWS))
  }
  // 방송을 틀면 정보 띠가 뜨고 가만히 두면 저절로 숨음: 아무것도 안 골랐으면 5초, 버튼을 골랐으면 마지막 키 뒤 10초
  const infoOn = () => st.s === 's03' && st.info
  function infoArm() {
    clearTimer(infoT)
    if (!infoOn()) return
    infoT = setTimer(() => { if (infoOn()) { st.info = false; st.f = -1; emit() } }, st.f < 0 ? INFO_IDLE : INFO_IDLE_FOC)
  }
  function emit() {
    panel.sync(SETUP(st.s))   // 다른 화면으로 넘어갔으면 판을 닫고, 판 포커스를 맞춤
    eng.beforeDraw()          // 처음 설정을 막 끝냈으면 엔진 하루표로 · 정보 띠·더하기/넓히기를 지금 상태에 맞춤
    const infoNow = infoOn() ? st.prog || ' ' : ''
    if (infoNow && infoNow !== infoWas) { st.f = -1; infoArm() }   // 띠가 막 떴을 때(방송이 바뀌어 새로 떴을 때도)는 아무 버튼도 안 골라져 있음
    infoWas = infoNow
    if (st.s === 's01') scrollCards('g', 'gTop', GEN.length)
    if (st.s === 's01b') scrollCards('p', 'pTop', onbList(st, bygen).length)
    if (st.s === 's04') {   // ZONE 칸은 4칸이 보이고, 포커스가 넘어가면 줄이 옆으로 밀림 (TV 가로 줄처럼)
      const HO = homeOrder(st), fi = HO.findIndex(k => 'z' + k === String(foc() || ''))
      if (fi >= 0) st.homeOff = Math.min(Math.max(0, HO.length - 4), Math.max(fi - 3, Math.min(st.homeOff || 0, fi)))
    }
    if (st.s === 's13' && st.prem) premRun()
    toastArm()
    st = { ...st }   // 새 객체 → React 가 바뀐 걸 앎
    engCtx.st = st
    const s = state()
    listeners.forEach(fn => fn(s))
  }

  function go(s, f = s === 's09' || (s === 's13' && s13New(st)) ? 1 : 0) { st.hist.push(st.s); st.s = s; st.f = f; st.toast = ''; if (s === 's10') mpLoad(); if (s === 's04' || s === 's06') fxPre(); if (s === 's04' || s === 'sv') svLoad() }
  // 저장한 정보 = 서버에 저장한 곳 (최근 것 먼저). 홈 띠 문구·07.1 목록이 씀. GET 은 1분 기억, 저장하면 비워져 새로 받음
  function svLoad() {
    if (!zapi) return
    zf('places').then(l => { st.svPlaces = ((l && l.places) || []).slice().reverse(); emit(); tripPre(svView(st, null, mpPlace, mpHead).all.filter(x => x.place).slice(0, 3).map(x => x.place)) }).catch(() => {})
  }
  // 여행 계획(AI 일정, 처음 한 번 약 10초)을 07.1 에 들어올 때 미리 → '이 정보로 여행 계획' 을 누르면 바로 (12/15 빨리빨리)
  const tripMemo = {}
  const tripBody = pl => ({ place: pl.name, region: pl.region || '', sights: (pl.sights || []).slice(0, 5) })
  function tripOf(pl) { const k = pl.name + '|' + (pl.region || ''); return tripMemo[k] || (tripMemo[k] = zf('trip', { method: 'POST', body: tripBody(pl) }).catch(() => { delete tripMemo[k]; return null })) }
  function tripPre(pls) { if (zapi) pls.forEach(pl => pl && pl.name && tripOf(pl)) }
  // 홈·ZONE 화면에 들어오면 ZONE 기능이 쓸 읽기 답을 미리 받아 둠 (1분 기억) → 기능 버튼을 누르면 바로
  function fxPre() {
    if (!zapi || !zf.pre) return
    const at = ENG.plan && ENG.plan.at ? `?date=${ENG.plan.date}&at=${enc(ENG.plan.at)}` : ''
    zf.pre(['prefs', 'places', 'concerts', 'favorites' + at, 'animals' + at, 'exercise' + at])
  }
  const homeFocus = () => { st.s = 's04'; st.f = grid().flat().indexOf('watch'); svLoad() }
  function play(name, fromZone = false) { st.demo = null; st.other = null; st.prog = name; st.fromZone = fromZone; st.info = true; go('s03') }
  // 방송 화면에서 뒤로 = 진짜 바로 전 화면 (12/15 사용자: 홈 ZONE 카드에서 왔으면 홈, ZONE 홈에서 왔으면 ZONE 홈, 전체 편성표면 편성표)
  function backTo() { for (let i = st.hist.length - 1; i >= 0; i--) if (['s04', 's05', 's06'].includes(st.hist[i])) return st.hist[i]; return st.fromZone ? 's06' : 's04' }
  // ?remember=1: 처음 설정을 이 브라우저에 기억 → 다시 열면 이지 TV 홈의 테레비:ZONE 타일에서 설정 없이 바로 (옛 ZF.user · resume)
  function setupDone() {
    if (REMEMBER) try { localStorage.setItem(USER_KEY, JSON.stringify({ genres: st.genres, picked: st.picked, at: Date.now() })) } catch { /* 기억 못 해도 그대로 */ }
    st.hist = []; play('걸어서 세계속으로'); api = `POST /api/schedules/{id}/interests  {genres:[${st.genres.map(i => GEN[i][0]).join(', ')}], series:[${st.picked.length ? st.picked.join(', ') : '건너뜀'}]} → GET /api/schedules/{id}` }
  // 기억한 취향으로 설정 없이 바로 자동 편성 재생. 기억이 없으면 false (처음 설정으로)
  function resume() {
    const u = rememberedUser(); if (!u) return false
    const genres = u.genres.filter(i => GEN[i]); if (!genres.length) return false
    st.genres = genres; st.picked = (u.picked || []).slice(); eng.fromSetup(); setupDone(); return true
  }
  // ZONE 다음 방송으로 (취향 바꾸기·건너뛰기·방송 끝)
  function nextInZone(msg) { const z = zoneOf(st), i = z.items.findIndex(x => x[0] === st.prog); play(z.items[Math.min(i + 1, z.items.length - 1)][0], true); if (msg) say(msg) }
  // 05.1: 고른 뒤 8초(또는 확인) 바뀐 편성을 보여 주고 다음 방송으로
  let s07t = 0, cdT = 0
  function s07go() { clearTimer(s07t); const id = st.s07p; st.s07p = null; nextInZone(`‘${CHANGE[id].label}’를 반영했어요. ${CHANGE[id].why || ''}`.trim()); st.info = true }
  // 07 이 저절로 뜰 때: 건너뛰기가 30초 동안 차오르고, 다 차면 무응답으로 넘어감
  function startAsk() {
    st.hist = []; go('s07'); st.auto = true; st.cd = 30; st.s07p = null; st.f = grid().flat().indexOf('deeper'); clearTimer(cdT)
    const tick = () => { cdT = setTimer(() => { if (st.s !== 's07' || !st.auto) return; st.cd--; if (st.cd <= 0) act('skip7'); else tick(); emit() }, 1000) }
    tick()
  }
  // 방송 끝 (옛 '방송 끝까지 보기' 단추 · 유튜브 영상 끝): ZONE 방송이면 취향 묻기(07), 아니면 하루표 다음 방송
  function endShow() {
    if (st.s !== 's03') return
    if (st.fromZone) {
      api = 'GET /api/zones/{senior_id}/{ref}/taste/ask?program_id=…&watched_min=60 → ask'
      const no = st.askOff ? '‘묻지 않기’를 켜 두셔서 묻지 않아요.' : st.askDone ? '오늘은 이미 고르셔서 그대로 이어 볼게요.' : st.skips >= 2 ? '오늘은 두 번 넘기셔서 더 묻지 않아요.' : ''
      if (no) nextInZone(no); else startAsk()
    } else { const i = DAY.findIndex(d => d[1] === st.prog); play(DAY[(i + 1) % DAY.length][1]); say('다음 편성 방송으로 이어서 볼게요.') }
    emit()
  }
  // 12/15 사용자: 채널을 1분 안에 5번 넘기면(서버 watch 'browsing') 볼 거 찾는 중 → 취향 더하기·넓히기 카드 (안 묻는 조건이면 false → 한 줄 제안)
  function browseAsk() {
    if (st.s !== 's03' || st.askOff || st.askDone || st.skips >= 2 || !ZONES.length) return false
    st.fromZone = true; if (st.zone === 'new') st.zone = null; st.zi = Math.max(0, Math.min(st.zi || 0, ZONES.length - 1))
    startAsk(); say('채널을 여러 번 넘기셔서, 취향에 맞춰 골라 드릴까요?')
    api = 'POST …/watch/event channel ×5 (1분) → suggest browsing → 취향 더하기·넓히기 (07)'
    emit(); return true
  }
  // 진행자 Shift+T: '계속 보면 뜨는' 취향 카드를 바로 (설명용 — 실제 조건 = ZONE 방송 1시간↑ 90%↑ 보고 끝남·서버 should_ask)
  function tasteDemo() {
    if (SETUP(st.s)) return
    if (st.s !== 's03') { st.zone = null; st.zi = st.zi || 0; play(zoneOf(st).items[0][0], true) }
    st.fromZone = true; startAsk(); say('(시연) ZONE 방송을 끝까지 보시면 이렇게 여쭤봐요.')
    api = '[진행자 Shift+T] 방송 끝 조건(1시간↑ 90%↑ 시청·10분↑, 서버 should_ask) 대신 바로 07'
    emit()
  }
  const openFx = (...a) => fx.openFx(...a)
  // ── My Point(10) "저게 뭐야?": 첫 대답 = 무슨 방송인지, 그다음 방송 속 곳·음식 (출처 있는 회차 정보만, 없으면 없다고) ──
  let mpAskQ = '', mpLookQ = '', mpLookShot = '', hearT = 0, lookT = 0
  const MP_WANT = ['food', 'travel', 'culture']
  // 서버 편성표에 없는 칸(LG 채널·유튜브·예시 방송): 화면에 이미 보이는 정보(어디서 하는지·전체 제목)만으로 한 줄
  const mpLocal = t => { const it = mpItem(t), n = (it && it.title ? String(it.title).replace(/^(\[[^\]]*\]\s*)+/, '').trim() : '') || t, where = ((PG[t] || {}).sub || '').split(' · ')[0]; return `지금 보시는 건 ${where ? where + ' ' : ''}‘${n}’${ida(n)}.` }
  // 지금 재생 중인 시연용 대체 영상 제목 (앞 [..] 꼬리표·끝 '방송사 날짜 방송' 뗌). 안 나오는 중이면 ''
  let ytNow = () => null
  function mpVideo() {
    const y = ytNow(), v = y && !y.dead && (st.s === 's03' || st.s === 's10') ? pickVideo(st.prog, curTheme(st)) : null
    if (!v || !(y.playing && y.cur === v.id)) return ''
    return String(v.title || '').replace(/^(\s*\[[^\]]*\])+\s*/, '').replace(/\s*[A-Za-z가-힣]+\s*\d{6}\s*방송\s*$/, '').replace(/[“”"]/g, '').trim()
  }
  // 말로 물었을 때만: 서버의 짧은 대답('찾아 드릴게요')이 먼저 나간 뒤에 진짜 답으로 바꿔 읽음 (0초 뒤 = 그 대답 다음 차례)
  const mpSpeakText = e => !e ? '' : e.status === 'found' ? (e.about ? `${mpHead(e)}${ida(e.about.rerun || e.about.live ? '방송' : e.title)}. ` : '') + e.say : e.say
  function mpSpeak(mp) {
    if (!mp.voice) return
    setTimer(() => { if (st.mp !== mp || !mp.ep) return; speech.out(mpSpeakText(mp.ep)); if (st.s === 's10') { st.toast = ''; emit() } }, 0)
  }
  function mpAsk(mp, t, th) {
    const it = mpItem(t), where = it && engSrc(it) === 'live' && it.program_id ? `program_id=${enc(it.program_id)}` : `title=${enc(t)}&theme=${th || 'culture'}`
    const u = `ask?q=${enc(mp.ask)}&${where}`
    zf(u).then(a => {
      if (st.mp !== mp) return
      const ep = a.episode && a.episode.status === 'found' ? { ...a.episode, say: a.say } : { status: ['found', 'schedule', 'general'].includes(a.status) ? 'answer' : 'none', places: [], dishes: [], about: a.about, title: a.title, say: a.say }
      if (ep.status === 'none') { const v = mpVideo(); if (v) ep.say += ` 지금 화면엔 ‘${v}’ 영상이 나와요.` }
      api = `GET …/features/${decodeURIComponent(u)} → ${a.kind} · ${a.status}${(a.names || []).length ? ' · ' + a.names.join(', ') : ''}`
      mp.ep = ep; emit(); mpSpeak(mp)
    }).catch(() => { if (st.mp === mp) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: mpLocal(t) + ' 그건 지금 찾아 드리지 못했어요.' }; emit(); mpSpeak(mp) } })
  }
  // 영상(유튜브)이 나오는 중에 말로 물은 화면 질문 → 화면 한 장(없으면 유튜브 장면)을 보고 답함 (서버 scene.py, 옛 mpLook)
  function mpLook(mp, t, th, q) {
    const y = ytNow() || {}, v = pickVideo(st.prog, curTheme(st)), it = mpItem(t), live = it && engSrc(it) === 'live' && it.program_id, shot = mpLookShot; mpLookShot = ''
    const p = y.pos ? y.pos() : {}, body = { q, image: shot || null, video_id: v.id, t: p.t ?? null, duration: p.dur || v.duration_sec || null, video_title: mpVideo(), ...(live ? { program_id: it.program_id } : { title: t, theme: th || 'culture' }) }
    const epOf = a => {
      const ep = a.episode && a.episode.status === 'found' ? { ...a.episode, say: a.say } : { status: ['found', 'schedule', 'general', 'seen'].includes(a.status) ? 'answer' : 'none', places: [], dishes: [], about: a.about, title: a.title, say: a.say }
      // 화면 보고 찾은 곳도 저장·여행 계획이 그곳으로 (이미지 AI 가 말한 이름 그대로, 지역은 서버가 좌표로 찾음)
      const seenAt = a.status === 'seen' && a.kind === 'place' && (a.names || [])[0]
      if (seenAt && !ep.places.length) ep.places = [{ name: seenAt, region: '', kind: '', note: '', sources: [], sights: [] }]
      if (!ep.program_id && a.program_id) ep.program_id = a.program_id
      return ep
    }
    // 12/15 사용자 확정: 답은 한 번만 나오고 안 바뀜. 화면 인식(Haiku)과 제목 낱말(fast)을 같이 돌려 1.5초 경주 →
    // 그 안에 화면 답이 오면 그것, 아니면 제목 답으로 확정. 제목에 낱말이 없을 때만 화면 답을 최대 5초 기다림(자막 바 '화면 보는 중…').
    // 확정 뒤 늦게 온 화면 답: 같은 대상이면 사진·설명만 덧붙이고, 다르면 버림. 장소·동물·음식 모두 같은 규칙
    const t0 = Date.now(), WAIT = 1500, MAX = 5000
    let fast = null, fastDone = false, full = null, fullDone = false, locked = null
    const good = a => a && (a.status === 'seen' || a.status === 'found')
    const nameOf = a => ((a && a.names) || [])[0] || ''
    const lock = (a, how) => {
      if (locked || st.mp !== mp) return
      locked = a; clearTimer(lookT); if (st.hear && st.hear.look) st.hear = null
      if (a) { mp.ep = epOf(a); talkAdd(q, a.say || '', nameOf(a), a.kind); mpSpeak(mp); api = `POST …/features/look → ${how} · ${a.kind} · ${a.status}${nameOf(a) ? ' · ' + nameOf(a) : ''} · ${Date.now() - t0}ms` } else { mp.ask = q; mpAsk(mp, t, th) }
      emit()
    }
    const decide = () => {   // 지금 확정할 수 있나
      if (locked) return
      const late = Date.now() - t0 >= WAIT
      // 공유 화면이 없어 서버가 유튜브 썸네일(다른 시점 장면)로 본 답은 제목 답보다 뒤 (12/15: '박서진' 썸네일이 지금 화면 '성리'를 덮음)
      const thumb = full && full.seen_from === 'thumbnail'
      // 12/15 사용자: 영상 정보 카드(제목·설명을 Claude 가 미리 읽어 둔 것) 답이 오면 그게 제일 먼저 (화면 답·제목 낱말보다 정확)
      if (good(fast) && fast.seen_from === 'meta') return lock(fast, '영상 정보 답')
      if (good(full) && full.seen_from === 'meta') return lock(full, '영상 정보 답')
      if (good(full) && !thumb) return lock(full, '화면 답')
      if (good(fast) && (late || (thumb && fullDone))) return lock(fast, thumb ? '제목 답 (화면 답이 썸네일이라 뒤로)' : '제목 답 (1.5초 안에 화면 답 없음)')
      if (good(full) && thumb && fastDone) return lock(full, '썸네일 답 (제목 답 없음)')
      if (fullDone && fastDone) return lock(good(fast) ? fast : full && full.status !== 'none' ? full : null, '둘 다 받음')
      if (late && fastDone && !good(fast) && !(st.hear && st.hear.look)) { st.hear = { text: '', done: true, look: true }; emit() }   // 제목에 낱말 없음 → 화면 답 기다림
    }
    const enrich = a => {   // 확정 뒤 늦게 온 화면 답: 같은 대상일 때 사진·설명만
      if (st.mp !== mp || !locked || !good(a) || a === locked) return
      const n = nameOf(locked), m = nameOf(a)
      if (!n || !m || !(n.includes(m) || m.includes(n))) return
      const ep = mp.ep, p0 = ep && ep.places && ep.places[0], p1 = a.episode && a.episode.places && a.episode.places[0]
      if (p0 && p1) { if (!p0.image && p1.image) Object.assign(p0, { image: p1.image, image_credit: p1.image_credit }); if (!p0.note && p1.note) p0.note = p1.note }
      if (a.status === 'seen' && a.say && ep && !ep.say.includes(a.say)) ep.say = `${ep.say} ${a.say}`
      emit()
    }
    zf('look', { method: 'POST', body: { q, video_id: body.video_id, video_title: body.video_title, ...(live ? { program_id: it.program_id } : { title: t, theme: th || 'culture' }), fast: true } })
      .then(a => { fast = a }).catch(() => {}).finally(() => { fastDone = true; if (st.mp === mp) decide() })
    zf('look', { method: 'POST', body })
      .then(a => { full = a; if (locked) enrich(a) }).catch(() => {}).finally(() => { fullDone = true; if (st.mp === mp) decide() })
    clearTimer(lookT)
    lookT = setTimer(() => { decide(); lookT = setTimer(() => { if (!locked) lock(good(fast) ? fast : null, '5초 넘음') }, MAX - WAIT) }, WAIT)
  }
  function mpLoad() {
    st.mp = { ep: null, share: '', preview: false, q: mpLookQ || mpAskQ, voice: false, ask: mpAskQ, sentDone: false }; mpAskQ = ''; st.saved = false   // q = 말한 그대로 보임
    if (!zapi) return
    const t = st.prog, mp = st.mp, it = mpItem(t), th = THEME_OF[t] || '', k = MP_WANT.includes(th) ? th : ''
    // 어느 길이든 6초 안에 답이 없으면 편성표로 아는 것으로 확정 ('찾는 중이에요…'에 멈추지 않게)
    setTimer(() => { if (st.mp === mp && !mp.ep) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: mpLocal(t) }; api = 'My Point: 6초 안에 답 없음 → 편성표 정보로 답'; emit() } }, 6000)
    const lq = mpLookQ || mp.ask; mpLookQ = ''
    if (lq && mpVideo()) return mpLook(mp, t, th, lq)
    if (mp.ask) return mpAsk(mp, t, th)
    // LG 채널·유튜브 칸은 방송 회차가 아니라 서버에 묻지 않음 (회차 정보로 곳·음식을 찾는 건 편성표 방송만)
    // 영상이 나오는 중이면 그 영상 제목도 같이 (…/point: 회차 정보 → 제목에 쓰인 지명·음식, 사전에 없는 지명도 뽑음)
    const vt = mpVideo(), q0 = it && engSrc(it) === 'live' && it.program_id ? `program_id=${enc(it.program_id)}` : !it || vt ? `title=${enc(t)}&theme=${k || th || 'travel'}` : ''
    const u = !q0 ? '' : vt ? `point?${q0}&video=${enc(vt.slice(0, 300))}${q0.includes('theme=') ? '' : '&theme=' + (k || th || 'travel')}` : `where?${q0}`
    // 시연용 대체 영상이 나오는 중이면 화면에 보이는 건 그 영상 → 곳·음식을 못 찾았을 때 영상 제목(사실)으로 덧붙임
    const done = e => { const v = mpVideo(); if (v && !(e.places || []).length && !(e.dishes || []).length) e.say = `${e.say} 지금 화면엔 ‘${v}’ 영상이 나와요.`; mp.ep = e; emit(); mpSpeak(mp) }
    if (!u) { api = `My Point: ${t} = ${engSrcName(it) || '편성표 밖'} 칸 → 화면 정보로 답 (서버 안 부름)`; done({ status: 'not_topic', places: [], dishes: [], about: null, say: mpLocal(t) }); return }
    zf(u).then(e => {
      if (st.mp !== mp) return
      if (!e.about && e.status !== 'found') e.say = mpLocal(t) + (k ? ' 오늘 나온 곳·음식은 방송 정보에 없어요.' : '')
      api = `GET …/features/${decodeURIComponent(u)} → ${e.status}${e.about ? ' · about' : ''}`
      done(e)
    }).catch(() => { if (st.mp === mp) done({ status: 'error', places: [], dishes: [], about: null, say: mpLocal(t) }) })   // 서버가 못 찾아도 화면이 아는 건 답함
  }
  // 내 폰으로 보내기 (LG 버디 자리): 같은 방의 폰 리모컨에 글이 도착. 연결된 폰이 없으면 붙을 때 다시 보냄 (중계는 폰 리모컨 연동 PR 에서)
  let buddyPost = () => 0
  function buddySend(title, text) {
    text = String(text || '').trim(); if (!text) { say('보낼 내용이 아직 없어요.'); return null }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n = buddyPost('buddy.note', { id, title, text: text.slice(0, 1500), from: 'TV' })
    say(n ? `‘${title}’${eul(title)} 내 폰으로 보냈어요.` : '지금 연결된 폰이 없어요. 폰 리모컨을 열면 도착해요.')
    api = `LG 버디로 내 폰에 보내기 → 중계 buddy.note ‘${title}’ (${n ? '폰 ' + n + '대' : '연결된 폰 없음, 붙으면 다시 보냄'}) · 실제 LG 버디 연동 자리`
    st.buddy = { id, title, text, sent: n, got: 0 }; return st.buddy
  }
  async function mpSave(share) {
    const p = mpPlace(st), e = st.mp && st.mp.ep
    if (!zapi) {
      if (share) { Object.assign(st.mp, { share: '[가고 싶은 곳]\n· 포지타노 (이탈리아 남부)\n(서버 없이 연 화면의 고정 예시)', preview: true }); st.f = 0; buddySend('가고 싶은 곳', st.mp.share) }
      else { st.saved = true; say('저장했어요. (서버 없이 연 화면이라 실제로 저장되지는 않아요)') }
      return
    }
    if (!p) { if (e && !share) { st.saved = true; say('저장한 정보에 담았어요.') } else say(e ? e.say : '방송 정보를 찾는 중이에요.'); return }
    try {
      if (!st.saved) { await zf('places', { method: 'POST', body: { name: p.name, program_id: e.program_id } }); st.saved = true }
      const list = await zf('places')
      tripPre([(list.places || []).filter(x => x.name === p.name).slice(-1)[0] || p]) // 저장하는 순간 그곳 2일 일정 미리 (계획 누를 때 바로)
      if (share) { Object.assign(st.mp, { share: list.share_text, preview: true }); st.f = 0; buddySend('가고 싶은 곳', st.mp.share) } else say(`‘${p.name}’${eul(p.name)} 가고 싶은 곳 지도에 저장했어요.`)
      api = `POST …/features/places {name: ${p.name}} → GET …/features/places (저장 ${list.places.length}곳)${share ? ' · share_text 미리 보기' : ''}`
    } catch (err) { say(`저장하지 못했어요: ${err.message}`) }
    emit()
  }
  // ── 유료 기능 문 (12/11 사용자: 보내기는 무료, '스마트 가전으로 요리하기'·'여행 계획 짜기'는 유료) ──
  // 광고 1편 = 1번 · 1회 이용권 = 1번 · ZONE+ 구독 = 계속. 결제는 시연용 가짜 (flows.js PAY)
  const AD_SEC = 3
  function gate(label, run) {
    if (st.pass.sub) { api = `유료 기능 ‘${label}’ → ZONE+ 구독 중이라 바로`; return run() }
    if (st.pass.free > 0) { st.pass.free--; api = `유료 기능 ‘${label}’ → 받아 둔 이용권 1장 씀 (남은 ${st.pass.free}장)`; return run() }
    st.gate = { from: st.s, f: st.f, label, run }; go('s12')
    api = `유료 기능 ‘${label}’ → 이용 방법 선택 (광고 1편 = 1번 · 1회 이용권 = 1번 · ZONE+ 구독 = 계속, 결제 없음)`
  }
  function gateDone(msg) { const g = st.gate; if (!g) return; st.gate = null; st.s = g.from; st.f = g.f; if (msg) say(msg); g.run() }
  function gateAct(id) {
    if (id === 'o0') {
      st.s = 'ad'; st.ad = AD_SEC
      const t = () => { if (st.s !== 'ad' || !st.gate) return; if (st.ad <= 0) { gateDone('광고를 다 보셨어요. 한 번 쓸 수 있어요.'); emit(); return } emit(); setTimer(() => { st.ad--; t() }, 1000) }
      return t()
    }
    if (id === 'o2') st.pass.sub = true
    gateDone(id === 'o1' ? '시연: 결제 없이 1회 이용권을 드렸어요.' : '시연: ZONE+ 구독으로 계속 쓸 수 있어요.')
  }
  // 광고 보는 중(게이트 없이 11 → 12 에서 고른 길): 3초 뒤 13
  function adTick() { if (st.s !== 'ad') return; if (st.ad <= 0) { st.s = 's13'; st.f = 0; emit(); return } emit(); setTimer(() => { st.ad--; adTick() }, 1000) }
  // ── AI 맞춤 서비스 (My Point 10 → 11 → 12 → 13). 결과는 지어내지 않음: 여행 = 담기 + 가까운 순서(…/outing), 음식 = 일반 요리법(…/recipe) ──
  function premOpen() {
    const place = mpPlace(st), dish = mpDish(st); st.prem = null
    if (!zapi || !(place || dish)) return false
    st.prem = { kind: place ? 'travel' : 'food', place, dish, ep: st.mp.ep, result: null, loading: false, sent: null }
    go('s11'); api = 'My Point ‘AI 맞춤 서비스’ → 고급 AI 기능 제안 (11)'; return true
  }
  function travelPlan(v) {
    const e = v && v.e, pl = e && (e.places || [])[0]; if (!pl) { say('계획에 넣을 곳이 아직 없어요.'); return }
    st.prem = { kind: 'travel', place: pl, dish: null, ep: e, result: null, loading: false, sent: null }; go('s13')
  }
  function premRun() {   // 13 에 들어오면 한 번만
    const m = st.prem; if (!m || m.result || m.loading) return
    m.loading = true
    const fail = e => { if (st.prem !== m) return; m.loading = false; m.result = { error: '지금은 만들지 못했어요. 잠시 뒤에 다시 해 주세요.' }; api = `AI 맞춤 서비스 실패: ${e.message}`; emit() }
    if (m.kind === 'travel') {
      const places = (m.ep.places || []).slice(0, 3)
      // 12/15 사용자: 피그마 07.3 처럼 DAY 1·2 시간별 일정이 늘 채워져야 함 → …/trip (AI 일정, 꺼져 있으면 기본 일정). 담기·가까운 순서(…/outing)는 보내는 글에
      const tripP = tripOf(m.place)
      Promise.all(places.map(pl => zf('places', { method: 'POST', body: { name: pl.name, program_id: m.ep.program_id } }).catch(() => null)))
        .then(() => Promise.all([zf(`outing${m.place.region ? '?region=' + enc(m.place.region) : ''}`).catch(() => null), tripP])).then(([r, t]) => {
          if (st.prem !== m) return
          m.loading = false
          if (t && (t.days || []).length) {
            const one = x => String(x || '').replace(/\n/g, ' ')
            m.result = { title: '여행 계획이 준비됐어요.', name: t.title, note: t.note, shareTitle: '여행 계획',
              days: t.days.map(d => ({ label: d.label, title: d.title, stops: d.stops, items: d.stops.map(x => `${x.time} ${x.title}`) })),
              share: [`[여행 계획] ${t.title}`, ...t.days.flatMap(d => [`■ ${d.label} ${one(d.title)}`, ...d.stops.map(x => `· ${x.time} ${x.title} — ${one(x.desc)}`)]), r && r.share_text].filter(Boolean).join('\n') }
            api = `POST …/features/trip → ${t.days.length}일 (${t.source === 'ai' ? 'AI 일정' : '기본 일정'})`; emit(); return
          }
          if (!r) { m.result = { error: '지금은 만들지 못했어요. 잠시 뒤에 다시 해 주세요.' }; emit(); return }
          const stops = (r.days && r.days.length ? r.days : [r.stops]).filter(d => d.length), two = stops.length > 1
          // 근처 밥집 = 서버가 TourAPI 에서 받은 실제 가게만. 해외는 '프리미엄 준비 중' 한 줄
          const line = x => x.name + (x.from_prev_km != null ? ` (앞 곳에서 약 ${x.from_prev_km}km)` : '') + ((x.eats || []).length ? ` · 근처 밥집 ${x.eats.map(e => e.name).join(', ')}` : x.eats_note ? ` · ${x.eats_note}` : '')
          if (!stops.length) { m.result = { error: r.say || '담아 둔 곳이 없어 계획을 만들지 못했어요.' }; emit(); return }
          const sights = (m.place.sights || []).slice(0, 5), smp = r.sample || (m.place.sources || []).some(x => /샘플/.test(x.title || ''))
          const days = sights.length ? [{ label: stops.flat().length > 1 ? '가는 순서' : '담아 둔 곳', items: stops.flatMap((d, i) => d.map(x => (two ? `${i + 1}일째 · ` : '') + line(x))).slice(0, 7) }, { label: `‘${m.place.name}’ 둘러볼 곳`, items: sights }]
            : stops.map((d, i) => ({ label: `DAY ${i + 1}`, items: d.map(line) }))
          m.result = { title: '나들이 계획이 준비됐어요.', sub: (sights.length ? '담아 두신 곳을 가까운 순서로 잇고, 그 곳의 널리 알려진 볼거리를 붙였어요.' : '방송 속 장소와 담아 두신 곳을 가까운 순서로 이었어요.') + (smp ? ' (시연 샘플 장소 · 방송 내용 아님)' : ''),
            name: `${r.region || m.place.name} 나들이 ${two ? '이틀' : '하루'} 계획`, note: (r.tips || [])[0] || '여는 날과 시간은 가기 전에 확인해 주세요.', days, shareTitle: '나들이 계획',
            share: [r.share_text, ...(sights.length ? [`■ ‘${m.place.name}’ 둘러볼 곳 (널리 알려진 곳 · 방송 일정 아님)`, ...sights.map(x => '· ' + x)] : [])].filter(Boolean).join('\n') }
          api = `POST …/features/places ×${places.length} → GET …/features/outing${r.region ? '?region=' + r.region : ''} → ${r.stops.length}곳 (가까운 순서, AI 안 씀)${r.sample ? ' · sample=true' : ''}`; emit()
        }).catch(fail)
    } else {
      zf('recipe', { method: 'POST', body: { dish: m.dish.name, ...(m.ep.program_id ? { program_id: m.ep.program_id } : {}) } }).then(r => {
        if (st.prem !== m) return
        m.loading = false
        if (!r.steps.length) { m.result = { error: r.label }; api = `POST …/features/recipe {dish: ${r.dish}} → 요리법 없음 (지어내지 않음)`; emit(); return }
        // 재료가 7줄을 넘으면 뒤에서부터 두 개씩 한 줄에 (빠지는 재료가 없게)
        const pack = (a, n) => { const out = a.slice(); for (let i = out.length - 2; out.length > n && i >= 0; i -= 2) out.splice(i, 2, out[i] + ' · ' + out[i + 1]); return out.slice(0, n) }
        const NUM = '①②③④⑤⑥⑦', ing = r.ingredients.map(i => `${i.name} ${i.amount}`.trim()), cook = r.appliance || []
        const share = [`[요리 준비] ${r.dish} ${r.servings}인분`, '■ 재료', ...ing.map(x => '· ' + x), '■ 만드는 순서', ...r.steps.map((x, i) => `${i + 1}. ${x}`),
          ...(cook.length ? ['■ LG 스마트 가전이 있으면 (ThinQ 연동 자리)', ...cook.map(x => '· ' + x)] : []), `(${r.label})`].join('\n')
        m.result = { title: '요리 준비가 정리됐어요.', sub: r.label, name: `${r.dish} ${r.servings}인분`, note: '재료와 분량, 만드는 순서를 한 장에 정리했어요.',
          days: [{ label: `재료 (${r.servings}인분)`, items: pack(ing, 7) }, { label: '만드는 순서', items: r.steps.slice(0, 5).map((x, i) => `${NUM[i]} ${x}`) }], cook, shareTitle: `${r.dish} 요리 준비`, share }
        api = `POST …/features/recipe {dish: ${r.dish}} → 재료 ${r.ingredients.length} · 순서 ${r.steps.length} · 가전 설정 제안 ${cook.length} (${r.label})`; emit()
      }).catch(fail)
    }
  }
  // true = 여기서 끝, false = 원래 길로
  function premAct(s, id) {
    const m = st.prem
    if (s === 's11') {
      if (id === 'make') {
        if (st.pass.sub || st.pass.free > 0) { if (!st.pass.sub) st.pass.free--; go('s13'); say(st.pass.sub ? 'ZONE+ 구독 중이라 바로 만들어 드려요.' : '받아 두신 무료 이용권을 썼어요.') }
        else { go('s12'); api = '이용권 0장 → 이용 방법 선택 (피그마 07.1). 실제 앱은 이용권 장부 API 가 필요 (지금은 이 화면 안 상태, 결제 없음)' }
      } else { st.s = 's10'; st.toast = ''; st.f = Math.max(0, grid().flat().indexOf('adv')) }
      return true
    }
    if (s === 's12') { if (id === 'o2') st.pass.sub = true; return false }
    if (s === 's13') {
      if (id === 'trip') { say('여행 상품은 LG Travel+ 연결 자리예요. (시연)'); return true }
      if (id === 'thinq') {
        const r = m && m.result; if (!r || r.error || !r.share) { say('아직 보낼 내용이 없어요.'); return true }
        m.sent = r.shareTitle; buddySend(r.shareTitle, r.share)
        api = m.kind === 'food' ? 'ThinQ로 레시피 보내기 = LG 가전 연동 자리 (가전을 직접 움직이지 않음) → 지금은 LG 버디로 내 폰에 재료·순서·불 세기를 보냄' : 'ThinQ에 저장 = 연동 자리 → 지금은 LG 버디로 내 폰에 보냄 (중계 buddy.note)'
        return true
      }
      st.prem = null; return false
    }
    return false
  }
  function recipeNow() { const t = THEME_OF[st.prog] === 'food' ? st.prog : '한국인의 밥상'; openFx('food', [t]) }
  function openZone(key) {
    if (SETUP(st.s)) return false
    const zi = ZONES.findIndex(z => z.key === key); if (zi < 0) return false
    st.zone = null; st.zi = zi; go('s06')
    if (ZONES[zi].hidden && !ZONES[zi].eng && !st.called.includes(zi)) { st.called = [...st.called, zi]; eng.start(false) }   // 숨김 ZONE 편성은 부를 때 가져옴
    api = `GET /api/zones/{senior_id}/theme:${key}?at=… → ZONE 편성`; return true
  }
  // "담아 줘" · "내 폰으로 보내 줘": 리모컨과 같은 버튼을 누름 (기능 화면 = fx 를 옮길 때)
  function voiceKeep(share) {
    if (SETUP(st.s)) return
    if (st.s === 'fx') {
      st.toast = ''
      if (share) return fx.fxAct('share')
      const id = foc(), fn = ((st.fx.view || {}).pick || [])[id && id[0] === 'c' ? +id.slice(1) : 0]
      if (fn) return fn()
      say('여기서는 담을 게 없어요. 사진 카드가 있는 화면에서 말씀해 주세요.'); return
    }
    if (st.s !== 's10') { if (st.s !== 's03') { say('방송을 보다가 말씀하시면 화면에 나온 걸 담아 드려요.'); return } go('s10') }
    const press = (n = 0) => { if (st.s !== 's10') return; if (!zapi || (st.mp && st.mp.ep)) { act(share ? 'kakao' : 'save'); emit() } else if (n < 20) setTimer(() => press(n + 1), 150) }
    press()
  }
  // 음성 예시 (옛 VOICE). 폰 리모컨의 예시 단추와 TVRemote.say(말) 이 부름. 말 이해는 서버(voice API) 연결 PR 에서
  const VOICE = [
    ['홈 화면 보여줘', () => home()],
    ['전체 편성표 보여줘', () => { if (!SETUP(st.s)) go('s05') }],
    ['요리 ZONE 열어줘', () => openZone('food')],
    ['추억 ZONE 열어줘', () => openZone('memory')],
    ['다음 방송 틀어줘', () => { if (eng.nextProgram()) return; if (SETUP(st.s)) return; const i = DAY.findIndex(d => d[1] === st.prog); play(DAY[(i + 1) % DAY.length][1], st.fromZone) }],
    ['다른 분위기 추천해줘', () => { if (SETUP(st.s)) return; st.zone = null; st.zi = 0; st.fromZone = true; st.askDone = 'wider'; st.applied = { ...st.applied, 0: 'wider' }; nextInZone('‘취향 넓히기’를 반영했어요.'); st.info = true }],
    // 이거 말고 딴 거: 같은 시간 같은 장르의 다른 방송 (실시간 후보 2번 → LG 채널·VOD 1번 → 더 없으면 그대로)
    ['이거 말고 딴 거 볼래', () => {
      if (SETUP(st.s) || st.s !== 's03') return
      const k = curTheme(st), A = 'GET /api/zones/{id}/theme:' + k + '/other?at=<지금>&program_id=<보던 방송>&exclude=<넘긴 방송>'
      st.other = st.other && st.other.k === k ? st.other : { k, n: 0 }; const n = ++st.other.n
      if (n > 3) { st.info = true; say(`지금은 바꿔 드릴 다른 ${ZN[k]} 방송이 없어요. 보시던 방송을 그대로 틀어 둘게요.`); api = A + ' → status none'; return }
      const v = dvNext(k); if (!v) return
      if (n === 3) { st.demo = k; st.prog = `LG 채널 ${ZN[k]} 방송`; setVideo(st.prog, k, v); st.info = true; say(`지금 하는 다른 방송이 없어서 LG 채널의 ${ZN[k]} 방송을 틀어 드릴게요.`); api = A + ' → status lg (LG 채널·VOD)'; return }
      const was = st.prog; st.demo = k; st.prog = v.program && !THEME_OF[v.program] ? v.program : `다른 ${ZN[k]} 방송`; setVideo(st.prog, k, v); st.info = true
      say(`‘${was}’ 대신 지금 하는 다른 ${ZN[k]} 방송으로 바꿨어요.`); api = A + ' → status switch (같은 시각 그 ZONE 의 다음 후보)'
    }],
    ['이 방송 빼줘', () => { if (SETUP(st.s)) return; say(`‘${st.prog}’${eul(st.prog)} 오늘 편성에서 뺐어요.`) }],
    ['이 레시피 정리해줘', () => { if (SETUP(st.s)) return; recipeNow() }],
    ['저게 뭐야?', () => { if (SETUP(st.s)) return; go('s10'); st.mp.q = st.mp.q || st.mp.ask || '저게 뭐야?'; st.mp.voice = true; if (st.mp.ep) mpSpeak(st.mp); api = "POST /api/zones/{senior_id}/voice {text:'저게 뭐야?'} → where → My Point(10)" }],
    ['담아 줘', () => voiceKeep(false)],
    ['내 폰으로 보내 줘', () => voiceKeep(true)],
    ['뭐라고 말하면 돼?', () => say('이렇게 말씀해 보세요. “요리 틀어줘”, “저게 뭐야?”, “소리 키워줘”.')],
    ['지금 뭐 해?', () => { if (SETUP(st.s)) return; say(`지금은 ‘${st.prog}’ 방송이에요.`) }],
    ['자막 켜줘', () => { capHook(true); say('자막을 켰어요. (자막이 있는 영상만)') }],
    ['자막 꺼줘', () => { capHook(false); say('자막을 껐어요.') }],
    // 판 여는 말 (옛 flows.js 가 예시 줄에 더한 문장)
    ['나의 ZONE 보여줘', () => panel.openDrawer()],
    ['새 ZONE 만들어 줘', () => panel.openMake(null, false)],
    ['가요무대 찾아 줘', () => panel.openSearch('가요무대', true)],
  ]
  let capHook = () => {}
  // 말 하나 (예시 문장 그대로). 그 동작이 아무 말도 안 했으면 reply 를 안내로
  function sayText(text, replyText) {
    const v = VOICE.find(([t]) => t === text); if (!v) return false
    const n = said
    v[1]()
    if (said === n && replyText) say(replyText)
    emit(); return true
  }
  // ── 음량 · 채널 (옛 side · tune · osd) ──
  let osdT = 0, volHook = () => {}
  function osd(o) { st.osd = { ...o, until: Date.now() + OSD_MS }; clearTimer(osdT); osdT = setTimer(() => { st.osd = null; emit() }, OSD_MS + 100) }
  function side(b) {
    if (eng.surf(b)) { emit(); return }   // 엔진 채널표가 있으면 셋톱 번호순
    const d = RC_SIDE[b]
    if (/^vol/.test(b)) {
      if (st.s === 'ad') return
      st.vol = Math.max(0, Math.min(100, st.vol + d)); volHook(true); osd({ kind: 'vol' })
      api = `음량 ${st.vol} (${b === 'volUp' ? '＋' : '－'}) — 진짜 TV 음량은 LG 가 TV 에 얹을 때 webOS 음량으로`; emit(); return
    }
    if (SETUP(st.s) || st.s === 'ad') return
    const i = CH.findIndex(c => c[2] === st.prog), n = CH.length
    const [num, station, title] = CH[i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n]
    play(title, false); st.info = true; osd({ kind: 'ch', n: num, station, title })
    api = `채널 ${b === 'chUp' ? '▲' : '▼'} → ${num}번 ${station} ${title} · 직접 돌린 채널 → 그 시간대 자동 편성 멈춤, 끝날 때쯤 예고 띠로 하루표 복귀 (실제 셋톱 전환은 연동 몫)`; emit()
  }
  // 번호로 바로 (음성 "7번 틀어줘"). 어느 번호든 그 채널로 (1~999)
  function tune(num) {
    if (SETUP(st.s) || st.s === 'ad' || !(num >= 1 && num <= 999)) return false
    const e = eng.tune(num, (CH.find(x => x[0] === num) || [])[1] === 'LG Channels'); if (e !== null) { emit(); return e }   // 엔진 채널표
    const others = Object.keys(PG).filter(t => !CH.some(c => c[2] === t))
    const [, station, title] = CH.find(x => x[0] === num) || [num, STATION_ONLY[num] || '', others[num % others.length]]
    play(title, false); st.info = true; st.tuned = [num, title]; osd({ kind: 'ch', n: num, station, title })
    api = `음성 → ${num}번 ${station} ${title} · 직접 돌린 채널과 같음 → 그 시간대 자동 편성 멈춤 (실제 셋톱 전환은 연동 몫)`; emit(); return true
  }
  // "요리 좋아해" · "뉴스 안 좋아해" = 그 ZONE 을 홈 앞줄에 올리고 내림 (옛 likeZone)
  function likeZone(ref, off) {
    const k = /^theme:(\w+)$/.exec(ref || ''), zi = k ? ZONES.findIndex(z => z.key === k[1]) : -1
    if (zi < 0 || SETUP(st.s)) return false
    const z = ZONES[zi], nm = z.name.replace(/ ZONE$/, ''), w = LIKE_WORD[z.key] || z.tile, front = homeOrder(st).includes(zi), was = st.s === 's04' ? foc() : null
    const eun = eul(nm) === '을' ? '은' : '는'
    if (off) {
      if (!front) say(`‘${nm}’${eun} 지금도 홈 앞줄에 없어요.`)
      else if (homeOrder(st).filter(x => x !== 'new').length < 2) say('홈에 ZONE이 하나는 있어야 해서 그대로 둘게요.')
      else { st.pinned = st.pinned.filter(i => i !== zi); if (!z.hidden) st.dropped = [...st.dropped, zi]; say(`알겠어요. ‘${nm}’${eul(nm)} 홈 앞줄에서 내렸어요. 다시 보시려면 “${w} 좋아해”라고 말씀해 주세요.`); api = `DELETE /api/zones/{senior_id}/theme:${z.key} → 앞줄에서 내림` }
    } else if (front) say(`‘${nm}’${eun} 이미 홈 앞줄에 있어요.`)
    else {
      st.dropped = st.dropped.filter(i => i !== zi); if (z.hidden) st.pinned = [zi, ...st.pinned.filter(i => i !== zi)].slice(0, 3)
      say(`좋아하시는군요. ‘${nm}’${eul(nm)} 홈 앞줄에 올렸어요. 빼시려면 “${w} 안 좋아해”라고 말씀해 주세요.`); api = `POST /api/zones/{senior_id}/theme:${z.key}/show → 홈 앞줄로`
      if (z.hidden && !z.eng) eng.start(false)
    }
    if (was) { const at = grid().flat().indexOf(was); st.f = at < 0 ? grid().flat().indexOf('z' + homeOrder(st).find(x => x !== 'new')) : at }
    return true
  }
  // 대답을 화면 안내로: fn 이 아무 말도 안 했을 때만 (옛 asVoice)
  function asVoice(fn, text) { voiceUntil = Date.now() + 5000; const n = said; const r = fn ? fn() : undefined; if (said === n && text) say(text); return r }
  // 음성 API 응답의 ZONE 동작 (옛 fromVoice): 'ZONE 틀어줘'(zone_on) · '좋아해'(zone_like)
  function zoneVoice(r) {
    const a0 = (r.actions || [])[0], k = a0 && a0.intent === 'zone_on' && /^theme:(\w+)$/.exec(a0.zone_ref || '')
    if (a0 && a0.intent === 'zone_like' && likeZone(a0.zone_ref, a0.value === 'off')) return
    if (k && !openZone(k[1]) && !SETUP(st.s)) say(`이 확인 화면에는 아직 없는 ZONE이에요: ‘${a0.zone_name || k[1]}’`)
  }
  // 말 한 마디 (폰 리모컨 · TVRemote.voice). 서버가 있으면 음성 API 가 알아듣고, 없으면 예시 문장과 똑같을 때만
  let voicePending = null
  // 12/15 사용자 '티키타카': 최근 대화 3턴(물은 말·답·대상). "저기 어디야"→고흥 뒤 "거기 뭐 먹어?" = 서버가 '거기'를 고흥으로 바꿔 알아들음
  const TALK = []
  let lastKeys = null   // 마지막으로 말로 누른 리모컨 버튼 ("한 번 더" 용)
  function talkAdd(q, a, subject, kind) {
    if (!q) return
    TALK.push({ q: String(q).slice(0, 120), a: String(a).slice(0, 200), subject: String(subject || '').slice(0, 40), kind: kind || '' }); TALK.splice(0, Math.max(0, TALK.length - 3))
  }
  async function voiceText(text, alts = []) {
    let r
    const y0 = zapi && st.s === 's03' ? ytNow() : null, shot0 = y0 && y0.shot ? y0.shot() : ''   // 말한 순간의 화면 (서버 답을 기다리는 1초 사이 장면이 바뀌지 않게)
    if (!zapi) {
      const v = VOICE.find(([t]) => squash(t) === squash(text))
      r = { heard: text, status: v ? 'do' : 'guide', actions: [], say: v ? '' : '이 화면은 서버 없이 열려서 목록에 있는 문장만 알아들어요.', match: v ? v[0] : null }
    } else {
      const ask = t => fetchJson(`/api/zones/${enc(zapi)}/voice`, { method: 'POST', body: { text: t, pending: voicePending, screen: st.s, program: st.prog || null, zone_ref: st.fromZone ? 'theme:' + curTheme(st) : null, candidates: VOICE.map(([x]) => x), recent: TALK.slice(-3), at: engAt() || null } })
      try {
        r = await ask(text)
        if (['guide', 'retry'].includes(r.status)) for (const alt of alts.filter(a => a && a !== text).slice(0, 2)) { const again = await ask(alt); if (['do', 'confirm'].includes(again.status)) { r = again; break } }   // 받아쓰기 다른 후보
      } catch { r = { heard: text, status: 'retry', actions: [], say: '지금은 대답을 가져오지 못했어요. 잠시 뒤에 다시 말씀해 주세요.' } }
    }
    voicePending = r.status === 'confirm' ? r.actions[0] : null   // 되물음이면 다음 말에 같이 보냄
    if (r.status === 'answer') { const l = TALK[TALK.length - 1]; talkAdd(text, r.say || '', l ? l.subject : '', l ? l.kind : '') }   // 이어 묻기 (12/15): 대상은 새로 찾기 전까지 이어 감
    if (st.hear && st.hear.done && !st.hear.look) { clearTimer(hearT); st.hear = null }   // 말 판(My Point 모양)은 서버 답이 오면 닫음 → 묻는 말이면 My Point 가 이어서 열림
    if (r.status === 'ignore') {   // 12/14 Clef: TV 에게 한 말이 아님(혼잣말·계획·남 얘기) → 실행도 대답도 안 함
      speech.drop(); api = `음성 → POST /api/zones/{id}/voice {text:'${text}'} → ignore (${r.via})`
      st.toast = '혹시 TV에게 하신 말씀이면 한 번 더 말씀해 주세요.'; emit()   // 12/15: 반응이 없으면 고장으로 보임 → 읽지는 않고 글자만 짧게
      reply({ heard: r.heard || text, status: r.status, say: '' }); return r
    }
    // 12/16 "한 번 더"·"조금 더": 서버가 못 알아들었고 30초 안에 리모컨 버튼 같은 말(소리·채널)을 했으면 그걸 한 번 더
    if (!['do', 'confirm'].includes(r.status) && lastKeys && Date.now() - lastKeys.at < 30000 && /^(한번만?더|조금만?더|좀더|더|하나더|또|또해|더해)(줘|주세요|해줘|해)?$/.test(squash(text)))
      r = { ...r, status: 'do', actions: lastKeys.actions, say: lastKeys.say, via: 'again' }
    const speak = r.say || '', a0 = r.actions[0], keys = r.actions.filter(a => a.press), num = r.actions.find(a => a.number)
    lastKeys = r.status === 'do' && keys.length && keys.length === r.actions.length ? { actions: r.actions, say: speak, at: Date.now() } : (r.status === 'do' ? null : lastKeys)
    if (r.status === 'do' && a0 && a0.intent === 'where' && !SETUP(st.s)) { mpLookQ = r.heard || text; const y = ytNow(); mpLookShot = shot0 || (y && y.shot ? y.shot() : '') }   // 영상이 나오면 화면 보고 답하기
    if (r.status !== 'do') asVoice(null, speak)
    else if (a0 && a0.intent === 'where' && a0.topic === 'ask' && !SETUP(st.s)) { mpAskQ = r.heard || text; asVoice(VOICE.find(([t]) => t === '저게 뭐야?')[1], speak) }
    else if (a0 && a0.intent === 'caption') { const on = a0.value !== 'off'; asVoice(() => capHook(on), on ? '자막을 켰어요.' : '자막을 껐어요.') }
    else if (a0 && a0.intent === 'exclude' && a0.topic) asVoice(() => eng.off(a0.topic), speak)   // 12/15: 갈래 통째로 빼기
    else if (num) asVoice(() => tune(num.number), speak)
    else if (keys.length) { keys.forEach(a => { for (let i = 0; i < (a.count || 1); i++) { if (RC_SIDE[a.press]) side(a.press); else key(KEYS[a.press] || a.press) } }); asVoice(null, speak) }
    else if (r.match) asVoice(VOICE.find(([t]) => t === r.match)[1], speak)
    else asVoice(() => zoneVoice(r), speak)
    // 판을 여는 말 (서버가 알아들은 뜻)
    if (a0 && r.status === 'do') { if (a0.intent === 'zone_list') panel.openDrawer(); else if (a0.intent === 'zone_make') panel.openMake(null, false) }
    api = `음성 → POST /api/zones/{id}/voice {text:'${text}'} → ${r.status} ${r.actions.map(a => a.intent).join('+')}`
    // 12/16 이어 말하기: 시킨 말도 대화에 남김 (대상 = 지금 틀어진 방송). "그거 언제 끝나?"·"왜 이거 틀었어?"가 앞 말을 앎
    if (r.status === 'do' && !(a0 && a0.intent === 'where')) talkAdd(text, speak, st.prog || '', st.prog ? 'show' : '')
    emit()
    reply({ heard: r.heard || text, status: r.status, say: st.toast || speak })
    if (r.web) webAsk(r.heard || text)
    return r
  }
  // 12/15 총괄 오케스트레이터 마지막 길: 아는 데서 못 찾은 질문 → '찾아볼게요' 뒤 웹 검색 답으로 바꿈 (시연 때만 서버가 켬)
  const WEB_WAIT_MS = 9000
  let webTok = 0
  async function webAsk(q) {
    const tok = ++webTok, recent = TALK.slice(0, -1).slice(-3)
    let r = null
    try {
      r = await Promise.race([
        fetchJson(`/api/zones/${enc(zapi)}/voice/web`, { method: 'POST', body: { text: q, program: st.prog || '', recent } }),
        new Promise(res => setTimer(() => res(null), WEB_WAIT_MS)),
      ])
    } catch { r = null }
    if (tok !== webTok) return   // 그사이 새 질문
    const ans = r && r.status === 'found' ? r.say : '지금은 확인이 어려워요. 잠시 뒤에 다시 물어봐 주세요.'
    const l = TALK[TALK.length - 1]; if (l && l.q === String(q).slice(0, 120)) l.a = ans.slice(0, 200)   // 이어 묻기에 진짜 답이 남게
    api = `웹 검색 → POST /api/zones/{id}/voice/web → ${r ? r.status + ' · ' + r.ms + 'ms' + (r.cached ? ' · 기억' : '') : '시간 초과'}`
    asVoice(null, ans); emit()
    reply({ heard: q, status: 'answer', say: ans })
  }
  // 폰이 보낸 사진 → 우리 집 동물 앨범 (옛 albumAdd)
  function albumAdd(d) {
    if (!d || !DATA_IMG.test(d.src || '') || d.src.length > 240000) return
    ALBUM.unshift({ src: d.src, from: String(d.from || '가족').slice(0, 10), note: String(d.note || '').slice(0, 40), at: new Date().toISOString() }); ALBUM.splice(12)
    try { localStorage.setItem('tz_album', JSON.stringify(ALBUM)) } catch { /* 저장 자리가 없으면 이번 화면에서만 */ }
    say('새 사진이 도착했어요. 우리 집 동물 앨범에 담았어요.'); api = `중계 buddy.photo → 우리 집 동물 앨범 ${ALBUM.length}장 (LG 버디 가족 사진 연동 자리)`
    if (st.s === 'fx' && st.fx && fx.FX[st.fx.tab].key === 'animal' && !st.fx.preview) fx.fxLoad()
    emit()
  }
  // 폰이 TV 가 보낸 글을 받았다고 알림 · 폰이 새로 붙으면 못 보낸 글을 다시
  function buddyGot(id) { const b = st.buddy; if (b && b.id === id) { b.got++; if (b.got === 1) say('내 폰에 도착했어요.'); emit() } }
  function buddyRetry(phones) { const b = st.buddy; if (b && !b.sent && phones > 0) b.sent = buddyPost('buddy.note', { id: b.id, title: b.title, text: b.text.slice(0, 1500), from: 'TV' }) }
  function onbClear() { st.q = null; st.pTop = 0; onbTok++; st.f = grid()[0].length }

  function act(id) {
    if (st.panel) { panel.act(id); return }
    if (st.ff) { eng.ffClose(true); return }
    engSync(st)
    const s = st.s; st.toast = ''
    if (s === 's04' && id === 'all') { panel.openDrawer(); return }   // 홈 '전체보기' = 나의 ZONE 드로어
    if (s === 's04' && id === 'nmic') { panel.openSearch(); return }   // 홈 마이크 = 말로 찾기
    if (s === 's10' && id === 'adv' && premOpen()) return
    if (st.gate && s === 's12') { gateAct(id); return }
    if (st.prem && ['s11', 's12', 's13'].includes(s) && premAct(s, id)) return
    if (s === 's00') {
      if (id === 'ez0' && !st.genres.length && REMEMBER && resume()) return
      if (id === 'ez0') { if (st.genres.length) setupDone(); else { go('s01', 1); st.hist = [] } api = '이지 TV 홈 → 테레비:ZONE 타일 = 앱 실행 (처음이면 처음 설정, 아니면 바로 방송)' }
      else say('시연에서는 ‘테레비:ZONE’ 타일만 열려요.')
    } else if (s === 's01') {
      if (id === 'next') {
        if (st.genres.length >= 1) {
          const shown = onbAll(st, bygen).map(x => x[0]); st.picked = st.picked.filter(t => shown.includes(t) || found.has(t))
          st.q = null; st.pTop = 0; go('s01b', 2)
        } else say('좋아하는 장르를 하나 이상 골라 주세요.')
      } else if (/^g\d+$/.test(id)) {
        const i = +id.slice(1)
        st.genres = st.genres.includes(i) ? st.genres.filter(x => x !== i) : [...st.genres, i]
      }
    } else if (s === 's01b') {
      if (id === 'skip') { st.picked = []; setupDone(); say('건너뛰었어요. 고른 장르로 편성할게요.') }
      else if (id === 'next') { if (st.picked.length >= 1) setupDone(); else say('하나 이상 고르거나 건너뛰기를 눌러 주세요.') }
      else if (id === 'sall') onbClear()
      else if (/^p\d+$/.test(id)) { const t = onbList(st, bygen)[+id.slice(1)][0]; st.picked = st.picked.includes(t) ? st.picked.filter(x => x !== t) : [...st.picked, t] }
    } else if (s === 's03') {
      if (id === 'undo3') { st.applied = { ...st.applied, [st.zi]: null }; st.f = 0; say('바꾸기 전 편성으로 되돌렸어요.'); api = 'POST /api/zones/{senior_id}/{ref}/taste/undo → 바뀜 표시 사라짐' }
      else st.info = !st.info
    } else if (s === 's04') {
      if (id === 'watch') { play(ENG.hero ? ENG.hero.title : HOME_HERO.prog); api = ENG.hero ? `하루표 지금 칸 바로 재생 → ${ENG.hero.api}` : '하루표 지금 칸(취향 1순위 요리)을 바로 재생 → GET /api/schedules/{id}/now?at=…' }
      else if (id === 'sched') { const g = grid().flat(), z = g.findIndex(x => /^z/.test(x)); if (z >= 0) st.f = z; else go('s05') }   // 12/15 팀원: 편성표 보기 = 아래 나의 ZONE 고르기로 바로 (전체 보기는 그 줄 오른쪽 위)
      else if (id === 'resume') play(st.prog)
      else if (id === 'svgo') go('sv')   // 저장한 정보 띠 → 07.1
      else if (id === 'nmic') say('리모컨의 마이크 버튼을 누르고 말씀하세요. 예: “요리 ZONE 열어줘”')
      else if (id === 'all') {
        if (!st.added) { go('s09'); api = 'GET /api/zones/{senior_id} → mix_suggestion (취향 조합 ZONE)' }
        else say(`나의 ZONE: ${NEWZONE.name} · ${homeOrder(st).filter(k => k !== 'new').map(k => ZONES[k].name.replace(/\s*ZONE$/, '')).join(' · ')}`)
      } else if (/^z/.test(id)) {
        const k = id.slice(1); if (k === 'new') st.zone = 'new'; else { st.zone = null; st.zi = +k }
        play(zoneOf(st).items[0][0], true); api = 'GET /api/zones/{senior_id}/{ref}?at=… → ZONE 편성 첫 칸 바로 재생 (12/15 사용자: 카드 = ZONE 홈 대신 바로 방송 + 아래 그 ZONE 편성표)'
      }
    } else if (s === 's05') { play(LIST[id === 'watch' ? 0 : +id.slice(1)][1]) }
    else if (s === 's06') {
      const z = zoneOf(st)
      if (id === 'start') play(z.items[0][0], true)
      else if (id === 'fork') { go('s07'); st.auto = false; st.s07p = null; st.f = grid().flat().indexOf('deeper'); api = 'GET /api/zones/{senior_id}/{ref}/taste → 고를 수 있는 세부 주제' }
      else if (id === 'more' && z.key.split('+')[0] === 'travel') go('sv')   // 12/14 사용자: 여행 기능 = 피그마 07.1 저장한 정보 (옛 '가고 싶은 곳 지도' 판 안 씀)
      else if (id === 'more') openFx(z.key, z.items.map(x => x[0]))
      else play(z.items[+id.slice(1)][0], true)
    } else if (s === 's07') {
      const was = st.auto; st.auto = false; clearTimer(cdT)
      if (id === 'skip7') {
        st.skips++; nextInZone(st.skips >= 2 ? '두 번 넘기셔서 오늘은 더 묻지 않을게요.' : '지금 편성 그대로 이어서 볼게요.')
        api = `POST /api/zones/{senior_id}/{ref}/taste  {direction: "skip"} (무응답 ${st.skips}번)`
      } else if (id === 'keep') {
        st.askDone = 'keep'
        if (was) nextInZone('지금 편성 그대로 볼게요. 오늘은 더 묻지 않아요.'); else { st.s = st.hist.pop() || 's03'; st.f = 0; say('지금 편성 그대로 볼게요.') }
        api = 'POST /api/zones/{senior_id}/{ref}/taste  {direction: "keep"}'
      } else if (id === 'p7') s07go()
      else if (id === 'deeper' || id === 'wider') {
        st.askDone = id; st.change = id; if (st.zone === 'new') st.zone = null
        st.applied = { ...st.applied, [st.zi]: id }; st.s07p = id; st.f = 0; clearTimer(s07t)
        s07t = setTimer(() => { if (st.s === 's07' && st.s07p) { s07go(); emit() } }, 8000)   // 12/14: 3.5초는 읽기 전에 넘어감
        api = `POST /api/zones/{senior_id}/{ref}/taste  {direction: "${id}"} → 편성 + items[].changed + change.why`
      }
    } else if (s === 's08') {
      if (id === 'undo') { st.s = 's06'; st.f = 0; say('되돌렸어요. 원래 편성이에요.'); api = 'POST /api/zones/{senior_id}/{ref}/taste/undo' }
      else { if (st.zone !== 'new') st.applied = { ...st.applied, [st.zi]: st.change }; st.s = 's06'; st.f = 0; say('편성을 바꿨어요. 전체 편성표에도 반영돼요.') }
    } else if (s === 's10') {
      if (id === 'pclose') { st.mp.preview = false; st.f = 0 }
      else if ((id === 'save' || id === 'kakao') && mpDish(st)) recipeNow()
      else if (id === 'save') { go('sv'); mpSave(false) }   // 피그마 07.1 저장한 정보
      else if (id === 'kakao') { st.mp.sentDone = true; mpSave(true) }
      else if (id === 'close') { st.s = 's03'; st.f = 0 }
      else if (id === 'adv') {
        if (progZone(st) >= 0) {   // My Point → 그 방송의 ZONE (안에서 레시피·가고 싶은 곳 등 기능). 포커스는 ZONE 기능 버튼에
          st.zone = null; st.zi = progZone(st); go('s06'); st.f = Math.max(0, grid().flat().indexOf('more'))
          api = `My Point → GET /api/zones/{senior_id}/theme:${ZONES[st.zi].key}?at=… → ZONE 화면 (뒤로 = My Point)`
        } else if (mpDish(st)) openFx('food', [st.prog])
        else openFx('travel', [st.prog])
      }
    } else if (s === 'fx') fx.fxAct(id)
    else if (s === 's11') {
      if (id === 'make') { go('s12'); api = 'GET /api/schedules/{id}/premium/pass?at=…  → 이용권 0장이면 이 화면' } else { st.s = 's10'; st.f = grid().flat().indexOf('adv') }
    } else if (s === 's12') {
      api = `이용 방식 선택: ${{ o0: 'ad', o1: 'buy', o2: 'subscribe' }[id]} (시연: 결제 없음)`
      if (id === 'o0') { st.s = 'ad'; st.ad = AD_SEC; adTick() } else { go('s13'); say(id === 'o1' ? '시연: 결제 없이 넘어가요.' : '시연: 구독 없이 넘어가요.') }
    } else if (s === 's13') {
      if (id === 'trip') say('여행 상품은 LG Travel+ 연결 자리예요. (시연)')
      else if (id === 'thinq') { st.saved13 = true; say('모바일 저장함에 저장했어요. (시연)') } else { st.s = 's03'; st.f = 0; st.info = true }
    } else if (s === 'sv') {   // 07.1 저장한 정보: 이 정보로 계획 · 저장 한도 늘리기 → 07.2 이용권, 저장한 칸 → My Point
      const v = svView(st, null, mpPlace, mpHead), cur = v.cur || {}
      if ((id === 'plan' || /^i\d$/.test(id)) && cur.fx) openFx(cur.fx, [], null, true)   // 기능 주제 칸 = 그 기능 화면
      else if (id === 'plan') {
        // 고른 칸으로 바로 계획 (12/15 사용자: 예시 칸도 따로 저장 없이). 곳 = 여행 계획, 음식 = 요리 정리
        const pl = cur.place, dish = cur.dish
        if (pl || dish) { st.prem = { kind: pl ? 'travel' : 'food', place: pl || null, dish: dish || null, ep: { places: pl ? [pl] : [], dishes: dish ? [dish] : [] }, result: null, loading: false, sent: null }; go('s12') }
        else if (premOpen()) { st.s = 's12'; st.f = 0 } else if (zapi) svPlan(); else { go('s12'); st.f = 0 }
      }
      else if (id === 'sort') st.svOld = !st.svOld
      else if (id === 'tz') { st.svTag = v.tags[(v.tags.indexOf(v.tag) + 1) % v.tags.length]; st.svi = 0 }   // 토글: 다음 기능 주제 (12/15 사용자)
      else if (id === 'more') go('s12')
      else if (/^i\d$/.test(id) && (cur.show || cur.prog)) play(cur.show || cur.prog)   // 12/15 사용자: 저장한 칸 = 그 방송으로 (My Point 안 띄움)
    } else if (s === 's09') {
      if (id === 'add') { st.added = true; st.zone = 'new'; go('s06'); say(`‘${NEWZONE.name}’${eul(NEWZONE.name)} 나의 ZONE에 추가했어요.`); api = `POST /api/zones/{senior_id}/mix  {key: ${NEWZONE.key}} → 201 ZoneCard (이름·소개는 copy.json)` }
      else { homeFocus(); say('알겠어요. 다음에 다시 알려 드릴게요.') }
    }
  }

  // 07.1 에서 계획: 지금 본 곳이 없으면 서버에 마지막으로 저장한 곳으로 (아말피 예시 X)
  function svPlan() {
    const none = () => say('계획에 넣을 곳이 아직 없어요. 방송 보다가 “저기 어디야?” 하고 정보 저장해 주세요.')
    zf('places').then(l => {
      const pl = ((l && l.places) || []).slice(-1)[0]; if (st.s !== 'sv') return
      if (!pl) { none(); emit(); return }
      st.prem = { kind: 'travel', place: pl, dish: null, ep: { places: [pl] }, result: null, loading: false, sent: null }; go('s12'); emit()
    }).catch(() => { none(); emit() })
  }
  // 07.1 저장한 정보: 왼쪽 어느 칸에서든 → = 오른쪽 계획 카드, 계획에서 ← = 마지막에 고른 칸 (보던 정보로 계획)
  function svKey(k) {
    const g = grid(), id = foc(), at = x => g.flat().indexOf(x)
    if (k === 'ArrowRight' && id !== 'plan' && id !== 'tz') st.f = at('plan')   // 토글 줄은 옆 정렬로
    else if (k === 'ArrowLeft' && id === 'plan') st.f = at('i' + (st.svi || 0))
    else st.f = moveFocus(g, st.f, k)
    const now = foc(); if (/^i\d$/.test(now)) st.svi = +now.slice(1)
  }

  function back() {
    const s = st.s; st.toast = ''
    if (s === 's01b' && st.q) { onbClear(); return }   // 찾은 목록이면 뒤로 = 전체 목록
    if (s === 's03') { if (st.info) st.info = false; else st.s = backTo() }
    else if (s === 's12' && st.gate) { const g = st.gate; st.gate = null; st.s = g.from; st.f = g.f; return }
    else if (s === 'ad' || s === 's00') { /* 갈 곳 없음 */ }
    else if (s === 's01') st.s = 's00'
    else if (s === 's01b') st.s = 's01'
    else if (s === 'fx') { if (st.fx.preview) { st.fx.preview = false; st.f = 0; return } st.s = st.hist.pop() || 's06' }
    else if (s === 's04') st.s = 's03'
    else if (s === 's06' && ['s03', 's10'].includes(st.hist[st.hist.length - 1])) st.s = st.hist.pop()   // 방송 중 사이드바·My Point 에서 들어온 ZONE
    else if (s === 's06' || s === 's05' || s === 's09') st.s = 's04'
    else if (s === 's07') { if (st.auto) { act('skip7'); return } st.s = st.fromZone ? 's03' : 's06' }
    else if (s === 's08') st.s = 's07'
    else if (s === 'sv') { st.s = 's10'; st.f = 1; return }
    else if ((s === 's12' || s === 's11') && st.hist.includes('sv')) { while (st.hist.length && st.hist[st.hist.length - 1] !== 'sv') st.hist.pop(); st.s = st.hist.pop() || 'sv'; st.f = 0; return }   // 07.1 에서 온 07.2 → 뒤로 = 07.1
    else if (s === 's10') { if (st.mp && st.mp.preview) { st.mp.preview = false; st.f = 0; return } st.s = 's03' }
    else st.s = BACK[s] || 's00'   // 아직 안 옮긴 화면: 옛 화면의 기본 갈 곳 (상황 따라 바뀌는 건 옮길 때 그대로)
    st.f = 0
    if (st.s === 's04') homeFocus()
  }

  function home() {
    panel.closePanel(); st.prem = null
    if (st.s === 'ad') return
    const skipped = SETUP(st.s); st.toast = ''
    if (skipped) { if (!st.genres.length) st.genres = [0]; st.hist = [] }
    homeFocus()
    if (skipped) say('처음 설정은 건너뛰었어요. 새로 고치면 다시 정할 수 있어요.')
    api = '홈 버튼 = 서비스 홈 (webOS 홈 버튼과 다른 버튼)'
  }

  // k = 키보드 이름 (ArrowUp … Enter · Escape · Home)
  function key(k) {
    if (!['Escape', 'Home', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return false
    voiceUntil = 0; speech.drop()   // 버튼을 누르면 말 대답 차례 끝 (버튼 결과는 읽지 않음, 늦게 온 대답 소리도 버림)
    if (st.panel && panel.key(k)) { emit(); return true }   // 판이 열려 있으면 판이 받음 (홈은 판을 닫고 원래 길로)
    if (st.ff) { eng.ffKey(k); return true }                 // 빨리 감기 전/후 판: 확인 = 바뀐 편성으로, 뒤로·홈 = 닫기
    if (st.wsug && st.s === 's03' && (k === 'Enter' || k === 'Escape')) return eng.sugAnswer(k === 'Enter')   // 12/15: 직접 시청 제안 띠 — 확인 = 틀기, 뒤로 = 그대로
    if (k === 'Enter') {   // 방송 중 확인 두 번 빠르게(0.3초 안) = 나의 ZONE 사이드 드로어
      const now = Date.now(), quick = now - okAt < OK2 && okS === 's03'; okAt = quick ? 0 : now; okS = st.s
      if (quick) {
        if (st.s === 's03') { st.info = false; panel.openDrawer(); api = '방송 중 ZONE 사이드 드로어 (확인 두 번) = 피그마 04 · 목록 = GET /api/zones/{senior_id}' }
        emit(); return true
      }
    }
    if (k === 'Escape') back()
    else if (k === 'Home') home()
    else if (st.s === 'fx' && fx.fxKey(k, foc())) return true
    else if (infoOn() && st.f < 0) { if (k === 'Enter') st.info = false; else st.f = Math.max(0, grid().flat().indexOf('more3')) }
    else if (k === 'Enter') { if (st.s === 's03' && !st.info) st.info = true; else act(foc()) }
    else if (st.s === 's03' && !st.info) st.info = true
    else if (st.s === 'sv') svKey(k)
    else if (st.s === 's04' && k === 'ArrowDown' && ['watch', 'sched'].includes(foc()) && grid().flat().some(x => /^z/.test(x))) st.f = grid().flat().findIndex(x => /^z/.test(x))   // 12/15 사용자: 아래 = 나의 ZONE 첫 칸 바로 (작은 '전체보기'는 ZONE 칸에서 위로)
    else if (st.s === 's04' && k === 'ArrowUp' && ['watch', 'sched'].includes(foc())) st.f = grid().flat().indexOf('nmic')   // 위 = 프로그램 검색하기 먼저, → 하면 이어서 보기
    else if (st.s === 's04' && k === 'ArrowDown' && ['resume', 'nmic'].includes(foc())) st.f = grid().flat().indexOf('watch')   // 맨 위 줄에서 아래 = 지금 시청하기
    else st.f = moveFocus(grid(), st.f, k)
    emit()
    infoArm()   // 키를 누를 때마다 정보 띠 숨김 시간을 다시 잼
    return true
  }

  // 01-2 찾기: 서버가 있으면 그 주 편성표의 실제 프로그램(제목·출연자·장르), 없으면 예시 목록의 제목만
  async function onbFind(text, fromVoice = false, jump = false) {
    text = String(text).trim(); if (!text) { onbClear(); emit(); return }
    const was = foc(), keep = () => { const i = grid().flat().indexOf(was); st.f = i >= 0 ? i : 0 }   // 목록 모양이 바뀌어도 포커스 칸 유지
    const tok = ++onbTok; st.q = { text, list: (st.q && st.q.list) || [], say: '찾는 중이에요…', busy: true }; keep(); emit()
    let list, answer
    if (zapi) {
      try {
        const r = await fetchJson(`/api/zones/${enc(zapi)}/tv/setup/search?q=${enc(text)}`)
        list = r.programs.map(x => { const n = engShort(x.title); series[n] = x.series_key; return [n, x.thumb ? `https://i.ytimg.com/vi/${enc(x.thumb)}/mqdefault.jpg` : 'village', /^출연/.test(x.why) ? x.why : (x.genres || [])[0] || ''] })
        answer = r.say; api = `GET /api/zones/${zapi}/tv/setup/search?q=${text} → 낱말 [${r.words.join(', ')}] · ${r.programs.length}개 (편성표 ${r.date_from}~${r.date_to}, 제목·출연자·장르)`
      } catch (e) { list = []; answer = '지금은 찾지 못했어요. 잠시 뒤에 다시 말씀해 주세요.'; api = `…/tv/setup/search 실패: ${e.message}` }
    } else {
      const ws = onbWords(text), seen = new Set()
      list = ws.length ? bygen.flatMap((l, gi) => l.map(([t, k]) => [t, k, GEN[gi][0]])).filter(([t]) => {
        const f = t.replace(/\s/g, '').toLowerCase()
        if (seen.has(t) || !ws.every(w => f.includes(w))) return false
        seen.add(t); return true
      }) : []
      answer = !ws.length ? '찾을 프로그램 이름을 말씀해 주세요. 예: “동물농장”' : list.length ? `‘${ws.join(' ')}’ 프로그램을 ${list.length}개 찾았어요. 보신 걸 골라 주세요.` : `‘${ws.join(' ')}’ 프로그램을 못 찾았어요. 다른 이름으로 말씀해 보세요.`
      api = '서버 없이 연 화면: 고정 예시 목록의 제목만 찾음 (서버로 열면 편성표 1주치 제목·출연자·장르)'
    }
    if (tok !== onbTok || st.s !== 's01b') return
    list.forEach(([t]) => found.add(t))
    st.q = { text, list, say: answer, busy: false }; st.pTop = 0; keep()
    if (jump || fromVoice) st.f = list.length ? grid()[0].length : 0   // 말로 찾았거나 Enter 면 첫 카드로
    st.toast = ''
    emit()
    if (fromVoice) { if (Date.now() < voiceUntil) speech.out(answer); reply({ heard: text, status: 'do', say: answer }) }
  }
  // 처음 설정 2단계에서 한 말: 건너뛰기 · 다 골랐어 · 전체 목록 · 그 밖엔 모두 찾기
  function onbVoice(text) {
    voiceUntil = Date.now() + 8000
    const t = squash(text)
    const done = r => { emit(); reply({ heard: text, status: 'do', say: st.toast || r }) }
    if (/^(건너뛰|넘어가|없어)/.test(t)) { act('skip'); return done() }
    if (/^(다골랐|다음|이제됐|됐어|만들어)/.test(t)) { act('next'); return done() }
    if (/^(전체|처음목록|다보여|목록|검색(지워|취소))/.test(t)) { onbClear(); return done('전체 목록으로 돌아왔어요.') }
    return onbFind(text, true)
  }
  // 폰 리모컨에서 말한 글자. 지금은 01-2 찾기만 (나머지 음성 명령은 음성 화면을 옮길 때)
  function voice(text, alts = []) {
    text = String(text || '').trim(); if (!text) return false
    if (st.panel && panel.voice(text)) { emit(); return true }
    if (st.s === 's01b') { onbVoice(text); return true }   // 처음 설정 2단계에선 말 = 프로그램 찾기 (음성 명령 API 안 거침)
    voiceText(text, alts)
    return true
  }
  // 마우스 휠로 01-2 카드 줄 넘기기 (포커스 카드가 안 보이면 보이는 칸으로)
  function wheel(down) {
    if (st.s !== 's01b') return
    const n = onbList(st, bygen).length, rows = Math.ceil(n / ONB_COLS); if (rows <= ONB_ROWS) return
    st.pTop = Math.max(0, Math.min(rows - ONB_ROWS, st.pTop + (down ? 1 : -1)))
    const id = foc(), r = id && id[0] === 'p' ? Math.floor(+id.slice(1) / ONB_COLS) : -1
    if (r >= 0 && (r < st.pTop || r >= st.pTop + ONB_ROWS)) st.f = grid()[0].length + Math.min(n - 1, st.pTop * ONB_COLS + (+id.slice(1) % ONB_COLS))
    st = { ...st }; listeners.forEach(fn => fn(state()))   // 스크롤은 포커스 줄 맞춤(scrollCards)을 건너뜀
  }

  // 서버가 있으면 01-2 후보 = 그날 편성표에 있는 프로그램 (그 프로그램 공식 유튜브 썸네일)
  if (zapi) fetchJson(`/api/zones/${enc(zapi)}/tv/setup?per=16`).then(r => {
    r.genres.forEach(g => {
      const i = GEN.findIndex(x => x[0] === g.label); if (i < 0) return
      bygen[i] = g.programs.map(x => { const n = engShort(x.title); series[n] = x.series_key; return [n, x.thumb ? `https://i.ytimg.com/vi/${enc(x.thumb)}/mqdefault.jpg` : 'village'] })
    })
    if (SETUP(st.s)) emit()
  }).catch(() => {})

  function state() {
    return { screen: st.s, screenName: NAMES[st.s] || st.s, focus: foc() || null, focusIndex: st.f, grid: grid(), program: st.prog, fromZone: st.fromZone, infoShown: st.info,
      volume: st.vol, channel: st.tuned && st.tuned[1] === st.prog ? st.tuned[0] : (CH.find(c => c[2] === st.prog) || [null])[0], toast: st.toast || null, lastApi: api || null, ported: PORTED.includes(st.s),
      // 옛 state() 와 같은 칸: 말 예시 목록 · 지금 나오는 시연용 대체 영상 (03 에서만. 옛 화면처럼 이때 영상을 골라 둠 → 영상 순서가 옛 화면과 같음)
      voice: VOICE.map(v => v[0]), video: videoState() }
  }
  function videoState() {
    const v = st.s === 's03' ? pickVideo(st.prog, curTheme(st)) : null
    if (!v) return null
    const y = ytNow()
    return { id: v.id, zone: v.zone, title: v.title, playing: !!(y && y.playing), notice: DV.notice }
  }

  return {
    key, voice, wheel, onbFind, endShow, say: sayText, VOICE: VOICE.map(v => v[0]),
    fx, panel, side, channel: n => tune(Number(n)), albumAdd, buddyGot, buddyRetry,
    setVolHook(fn) { volHook = fn }, setYtHook(fn) { ytNow = fn },
    fromVoice(r, text) { asVoice(() => zoneVoice(r), text); emit() },   // 다른 창의 {tvVoice: 응답}
    speak(text) { asVoice(null, text); emit() },                          // 대답만 ({speak} · {tvSpeak})
    // 확인용: 화면 바로 열기 (옛 화면 비교 도구가 서버 없이 못 가는 화면 11~13·광고를 볼 때)
    goto(s) { st.s = s; st.f = 0; if (s === 'ad') st.ad = 3; emit() },
    setSpeakHook(h) { speech = h }, speech: on => (on == null ? speech.on() : speech.set(on)),
    setBuddy(fn) { buddyPost = fn }, setCaptionHook(fn) { capHook = fn },
    zapiOn: !!zapi,
    video: () => (st.s === 's03' || st.s === 's10' ? pickVideo(st.prog, curTheme(st)) : null),
    toast(t) { st.toast = t; emit() },
    // 12/14 사용자: 폰으로 말하는 동안 TV 아래 자막 바에 들리는 대로 실시간 (done = 손 뗌 → 4초 뒤 사라짐)
    hearing(text, done) { clearTimer(hearT); st.hear = text || !done ? { text, done } : null; if (done) hearT = setTimer(() => { st.hear = null; emit() }, 4000); emit() },
    refresh() { emit() },   // 바깥에서 그림이 바뀌었을 때 (유튜브 큰 썸네일 등)
    // 마우스로 칸 누르기 (옛 tv click): 그 칸으로 포커스 옮기고 실행
    click(id) { const i = grid().flat().indexOf(id); if (i >= 0) st.f = i; act(id); emit() },
    reset() { dropMade(); resetEng(); eng.reset(); st = fresh(); api = ''; emit() },
    fastForward: () => eng.fastForward(), fastForwardUndo: () => eng.ffUndo(), tasteDemo: () => tasteDemo(), tick: () => eng.tick(),
    onReply(fn) { replyOut = fn },
    state,
    view: () => st,
    cards: () => (st.s === 's01' ? GEN.map(([t, k], i) => [t, k, '', i]) : onbList(st, bygen)),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    zapi,
  }
}
