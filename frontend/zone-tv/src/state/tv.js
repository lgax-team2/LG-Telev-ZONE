// TV 화면 상태와 리모컨 동작 (옛 확인 화면의 st · GRID · key · act · back · home 을 옮긴 것).
// React 와 따로 둠 → TVRemote.state() 가 바로(동기로) 답하고, 테스트도 DOM 없이 돎. 화면은 subscribe 로 다시 그림.
import { BYGEN, EZ_TILES, EZ_ROW2, GEN, HOME_DEF, NAMES, ONB_MAX } from '../data/setup.js'
import { engShort, enc, jfetch, makeZf, zapiFrom } from './server.js'
import { CHANGE, DAY, LIST, NEWZONE, PG, SIDE_ZONE, THEME_OF, ZN, ZONES } from '../data/demo.js'
import { curVideo as pickVideo, dvNext, setVideo } from './video.js'
import { focusId, moveFocus } from './grid.js'

export const ONB_COLS = 4
export const ONB_ROWS = 2
export const TOAST_MS = 5000
export const CAP_MS = 8000

import { PORTED } from './ported.js'
export { PORTED }
export const INFO_IDLE = 5000, INFO_IDLE_FOC = 10000, OK2 = 300

const fresh = () => ({
  s: 's00', f: 0, genres: [], picked: [], hist: [], toast: '', gTop: 0, q: null, pTop: 0,
  prog: '걸어서 세계속으로', zone: null, fromZone: false, info: true, zi: 0, applied: {}, demo: null, vol: 30, cap: null,
  pinned: [], dropped: [], added: false, homeOff: 0,
  auto: false, cd: 30, s07p: null, skips: 0, askDone: null, askOff: false, change: null, fx: null, mp: null, saved: false, other: null,
})

// 지금 ZONE (취향 더하기·넓히기를 반영했으면 바뀐 편성)
export function zoneOf(st) {
  const z = st.zone === 'new' ? NEWZONE : ZONES[st.zi]
  const ch = st.zone !== 'new' && st.applied[st.zi]
  return ch ? { ...z, items: CHANGE[ch].items.map(([t, tag, w], i) => [t, w || ['지금 방송 · 10:00', '다음 방송 · 11:00', '이어서 · 12:00'][i], tag === '새롭게 추가']) } : z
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
  return st.fromZone ? zoneOf(st).items.filter(([n]) => n !== st.prog).slice(0, 3).map(([n, when, ch]) => [n, when.split(' · ')[1] || '', ch])
    : DAY.filter(([, n]) => n !== st.prog).slice(0, 3).map(([t, n]) => [n, t, false])
}
// 04 홈 '나의 ZONE' 줄: 고정한 ZONE 먼저, 숨은·뺀 ZONE 빼고 6개 (새로 만든 ZONE 이 있으면 맨 앞)
export function homeOrder(st, order = HOME_DEF) {
  const base = order.filter(i => !ZONES[i].hidden && !st.pinned.includes(i) && !st.dropped.includes(i))
  const o = [...st.pinned, ...base]; return st.added ? ['new', ...o.slice(0, 5)] : o.slice(0, 6)
}
export const HOME_HERO = { title: '요리 대결의 맛있고 짜릿한 순간', line: '즐겨 보신 요리 서바이벌 취향을 담았어요', prog: '요리 대결 서바이벌' }
// ZONE 기능 (옛 FX 의 열쇠만. 기능 화면은 fx 를 옮길 때)
export const FX_KEYS = ['food', 'travel', 'memory', 'culture', 'note', 'animal', 'sports', 'exercise']
// 06 ZONE 화면의 기능 단추: 요리 ZONE 은 없음(레시피는 My Point·음성으로), 기능이 없는 ZONE 도 없음
export const zmore = st => { const k = zoneOf(st).key.split('+')[0]; return k !== 'food' && FX_KEYS.includes(k) }
export const FX_NAME = { travel: '가고 싶은 곳 지도', memory: '최애·공연 일정', culture: '취미 가이드' }
export const eul = t => { const c = String(t).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0); return (c - 0xAC00) % 28 ? '을' : '를' }
// My Point(10) 도움 (옛 mpPlace · mpDish · MP_BARE · mpHead · ida)
export const ida = w => { const c = (w || ' ').slice(-1); return c >= '가' && c <= '힣' && (c.charCodeAt(0) - 0xAC00) % 28 === 0 ? '예요' : '이에요' }
export const mpPlace = st => st.mp && st.mp.ep && st.mp.ep.places[0]
export const mpDish = st => st.mp && st.mp.ep && !mpPlace(st) && (st.mp.ep.dishes || [])[0]
export const mpBare = (st, zapi) => !!(zapi && st.mp && st.mp.ep && !mpPlace(st) && !mpDish(st))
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

export function gridOf(st, bygen = BYGEN, zapi = null) {
  switch (st.s) {
    case 's00': return [EZ_TILES.map((_, i) => 'ez' + i), EZ_ROW2.map((_, i) => 'ey' + i)]
    case 's01': return [['next'], ...cardRows(GEN.length, 'g')]
    case 's01b': return [st.q ? ['sall', 'skip', 'next'] : ['skip', 'next'], ...cardRows(onbList(st, bygen).length, 'p')]
    case 's03': return st.info && changed(st) ? [['undo3']] : [['noop']]   // 정보 띠 위 버튼은 12/11 에 없앰 (사이드바 = 확인 두 번)
    case 's04': return [['nmic'], ['watch', 'sched'], ['all'], homeOrder(st).map(k => 'z' + k), ['resume']]
    case 's05': return [['watch'], ...LIST.slice(1, 5).map((_, i) => ['l' + (i + 1)])]
    case 's06': return [['start', 'fork', ...(zmore(st) ? ['more'] : [])], zoneOf(st).items.map((_, i) => 'c' + i)]
    case 's07': return st.s07p ? [['p7']] : [st.auto ? ['keep', 'skip7'] : ['keep'], ['deeper', 'wider']]
    case 's08': return [['undo', 'apply']]
    case 's09': return [['later', 'add']]
    case 's10': return st.mp && st.mp.preview ? [['pclose']] : mpBare(st, zapi) ? [['close'], ['adv']] : [['kakao', 'save'], ['adv']]
    default: return [['noop']]
  }
}

// 뒤로 갈 곳 (옛 back() 의 기본값. 방송 중 정보 띠·미리 보기 닫기 같은 세부는 그 화면을 옮길 때)
const BACK = { s02: 's01b', s03: 's04', s04: 's03', s05: 's04', s06: 's04', s07: 's06', s08: 's07', s09: 's04', s10: 's03', s11: 's10', s12: 's11', s13: 's03' }

const SETUP = s => ['s00', 's01', 's01b', 's02'].includes(s)

export function createTv({ setTimer = setTimeout, clearTimer = clearTimeout, zapi = zapiFrom(), fetchJson = jfetch } = {}) {
  let st = fresh()
  let api = ''
  const listeners = new Set()
  let toastWas = '', toastT = 0
  const bygen = BYGEN.map(l => [...l])   // 서버가 있으면 그날 편성표 후보로 바뀜
  const found = new Set()                 // 찾기로 나온 프로그램 (장르를 바꿔 다시 와도 고른 것 유지)
  const series = {}                       // 짧은 제목 → 서버 series_key (엔진에 보냄)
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
  const grid = () => gridOf(st, bygen, zapi)
  const zf = makeZf(zapi, fetchJson)
  const foc = () => focusId(grid(), st.f)
  let said = 0
  const say = t => { st.toast = t; said++ }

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
    const infoNow = infoOn() ? st.prog || ' ' : ''
    if (infoNow && infoNow !== infoWas) { st.f = -1; infoArm() }   // 띠가 막 떴을 때(방송이 바뀌어 새로 떴을 때도)는 아무 버튼도 안 골라져 있음
    infoWas = infoNow
    if (st.s === 's01') scrollCards('g', 'gTop', GEN.length)
    if (st.s === 's01b') scrollCards('p', 'pTop', onbList(st, bygen).length)
    if (st.s === 's04') {   // ZONE 칸은 4칸이 보이고, 포커스가 넘어가면 줄이 옆으로 밀림 (TV 가로 줄처럼)
      const HO = homeOrder(st), fi = HO.findIndex(k => 'z' + k === String(foc() || ''))
      if (fi >= 0) st.homeOff = Math.min(Math.max(0, HO.length - 4), Math.max(fi - 3, Math.min(st.homeOff || 0, fi)))
    }
    toastArm()
    st = { ...st }   // 새 객체 → React 가 바뀐 걸 앎
    const s = state()
    listeners.forEach(fn => fn(s))
  }

  function go(s, f = s === 's09' ? 1 : 0) { st.hist.push(st.s); st.s = s; st.f = f; st.toast = ''; if (s === 's10') mpLoad() }
  const homeFocus = () => { st.s = 's04'; st.f = grid().flat().indexOf('watch') }
  function play(name, fromZone = false) { st.demo = null; st.other = null; st.prog = name; st.fromZone = fromZone; st.info = true; go('s03') }
  function backTo() { if (st.fromZone) return 's06'; for (let i = st.hist.length - 1; i >= 0; i--) if (st.hist[i] === 's04' || st.hist[i] === 's05') return st.hist[i]; return 's04' }
  function setupDone() { st.hist = []; play('걸어서 세계속으로'); api = `POST /api/schedules/{id}/interests  {genres:[${st.genres.map(i => GEN[i][0]).join(', ')}], series:[${st.picked.length ? st.picked.join(', ') : '건너뜀'}]} → GET /api/schedules/{id}` }
  // ZONE 다음 방송으로 (취향 바꾸기·건너뛰기·방송 끝)
  function nextInZone(msg) { const z = zoneOf(st), i = z.items.findIndex(x => x[0] === st.prog); play(z.items[Math.min(i + 1, z.items.length - 1)][0], true); if (msg) say(msg) }
  // 05.1: 고른 뒤 3.5초(또는 확인) 바뀐 편성을 보여 주고 다음 방송으로
  let s07t = 0, cdT = 0
  function s07go() { clearTimer(s07t); const id = st.s07p; st.s07p = null; nextInZone(`‘${CHANGE[id].label}’를 반영했어요. 바뀐 방송에 ‘바뀜’ 표시를 했어요.`); st.info = true }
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
  // ZONE 기능 화면 (fx 는 아직 옮기지 않음 → 화면 id 만 옛 화면과 같게)
  function openFx(zoneKey, items) {
    const k = String(zoneKey || '').split('+')[0], i = Math.max(0, FX_KEYS.indexOf(k))
    st.fx = { tab: i, ti: 0, items: items || [], view: null, preview: false, fromProg: ['s03', 's10'].includes(st.s) }; go('fx', i)
  }
  // ── My Point(10) "저게 뭐야?": 첫 대답 = 무슨 방송인지, 그다음 방송 속 곳·음식 (출처 있는 회차 정보만, 없으면 없다고) ──
  let mpAskQ = ''
  const MP_WANT = ['food', 'travel', 'culture']
  const mpLocal = t => { const where = ((PG[t] || {}).sub || '').split(' · ')[0]; return `지금 보시는 건 ${where ? where + ' ' : ''}‘${t}’${ida(t)}.` }
  function mpAsk(mp, t, th) {
    const u = `ask?q=${enc(mp.ask)}&title=${enc(t)}&theme=${th || 'culture'}`
    zf(u).then(a => {
      if (st.mp !== mp) return
      const ep = a.episode && a.episode.status === 'found' ? { ...a.episode, say: a.say } : { status: ['found', 'schedule', 'general'].includes(a.status) ? 'answer' : 'none', places: [], dishes: [], about: a.about, title: a.title, say: a.say }
      api = `GET …/features/${decodeURIComponent(u)} → ${a.kind} · ${a.status}${(a.names || []).length ? ' · ' + a.names.join(', ') : ''}`
      mp.ep = ep; emit()
    }).catch(() => { if (st.mp === mp) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: mpLocal(t) + ' 그건 지금 찾아 드리지 못했어요.' }; emit() } })
  }
  function mpLoad() {
    st.mp = { ep: null, share: '', preview: false, q: '', voice: false, ask: mpAskQ, sentDone: false }; mpAskQ = ''; st.saved = false
    if (!zapi) return
    const t = st.prog, mp = st.mp, th = THEME_OF[t] || '', k = MP_WANT.includes(th) ? th : ''
    if (mp.ask) return mpAsk(mp, t, th)
    const u = `where?title=${enc(t)}&theme=${k || th || 'travel'}`
    zf(u).then(e => {
      if (st.mp !== mp) return
      if (!e.about && e.status !== 'found') e.say = mpLocal(t) + (k ? ' 오늘 나온 곳·음식은 방송 정보에 없어요.' : '')
      api = `GET …/features/${decodeURIComponent(u)} → ${e.status}${e.about ? ' · about' : ''}`
      mp.ep = e; emit()
    }).catch(() => { if (st.mp === mp) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: mpLocal(t) }; emit() } })   // 서버가 못 찾아도 화면이 아는 건 답함
  }
  // 내 폰으로 보내기 (LG 버디 자리): 같은 방의 폰 리모컨에 글이 도착. 연결된 폰이 없으면 붙을 때 다시 보냄 (중계는 폰 리모컨 연동 PR 에서)
  let buddyPost = () => 0
  function buddySend(title, text) {
    text = String(text || '').trim(); if (!text) { say('보낼 내용이 아직 없어요.'); return null }
    const n = buddyPost('buddy.note', { title, text: text.slice(0, 1500), from: 'TV' })
    say(n ? `‘${title}’${eul(title)} 내 폰으로 보냈어요.` : '지금 연결된 폰이 없어요. 폰 리모컨을 열면 도착해요.')
    st.buddy = { title, text, sent: n, got: 0 }
  }
  async function mpSave(share) {
    const p = mpPlace(st), e = st.mp && st.mp.ep
    if (!zapi) {
      if (share) { Object.assign(st.mp, { share: '[가고 싶은 곳]\n· 포지타노 (이탈리아 남부)\n(서버 없이 연 화면의 고정 예시)', preview: true }); st.f = 0; buddySend('가고 싶은 곳', st.mp.share) }
      else { st.saved = true; say('저장했어요. (서버 없이 연 화면이라 실제로 저장되지는 않아요)') }
      return
    }
    if (!p) { say(e ? e.say : '방송 정보를 찾는 중이에요.'); return }
    try {
      if (!st.saved) { await zf('places', { method: 'POST', body: { name: p.name, program_id: e.program_id } }); st.saved = true }
      const list = await zf('places')
      if (share) { Object.assign(st.mp, { share: list.share_text, preview: true }); st.f = 0; buddySend('가고 싶은 곳', st.mp.share) } else say(`‘${p.name}’${eul(p.name)} 가고 싶은 곳 지도에 저장했어요.`)
      api = `POST …/features/places {name: ${p.name}} → GET …/features/places (저장 ${list.places.length}곳)${share ? ' · share_text 미리 보기' : ''}`
    } catch (err) { say(`저장하지 못했어요: ${err.message}`) }
    emit()
  }
  function recipeNow() { const t = THEME_OF[st.prog] === 'food' ? st.prog : '한국인의 밥상'; openFx('food', [t]) }
  function openZone(key) {
    if (SETUP(st.s)) return false
    const zi = ZONES.findIndex(z => z.key === key); if (zi < 0) return false
    st.zone = null; st.zi = zi; go('s06'); api = `GET /api/zones/{senior_id}/theme:${key}?at=… → ZONE 편성`; return true
  }
  // "담아 줘" · "내 폰으로 보내 줘": 리모컨과 같은 버튼을 누름 (기능 화면 = fx 를 옮길 때)
  function voiceKeep(share) {
    if (SETUP(st.s)) return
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
    ['다음 방송 틀어줘', () => { if (SETUP(st.s)) return; const i = DAY.findIndex(d => d[1] === st.prog); play(DAY[(i + 1) % DAY.length][1], st.fromZone) }],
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
    ['저게 뭐야?', () => { if (SETUP(st.s)) return; go('s10'); st.mp.q = st.mp.ask || '저게 뭐야?'; st.mp.voice = true; api = "POST /api/zones/{senior_id}/voice {text:'저게 뭐야?'} → where → My Point(10)" }],
    ['담아 줘', () => voiceKeep(false)],
    ['내 폰으로 보내 줘', () => voiceKeep(true)],
    ['뭐라고 말하면 돼?', () => say('이렇게 말씀해 보세요. “요리 틀어줘”, “저게 뭐야?”, “소리 키워줘”.')],
    ['지금 뭐 해?', () => { if (SETUP(st.s)) return; say(`지금은 ‘${st.prog}’ 방송이에요.`) }],
    ['자막 켜줘', () => { capHook(true); say('자막을 켰어요. (자막이 있는 영상만)') }],
    ['자막 꺼줘', () => { capHook(false); say('자막을 껐어요.') }],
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
  function onbClear() { st.q = null; st.pTop = 0; onbTok++; st.f = grid()[0].length }

  function act(id) {
    const s = st.s; st.toast = ''
    if (s === 's00') {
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
      if (id === 'watch') { play(HOME_HERO.prog); api = '하루표 지금 칸(취향 1순위 요리)을 바로 재생 → GET /api/schedules/{id}/now?at=…' }
      else if (id === 'sched') go('s05')
      else if (id === 'resume') play(st.prog)
      else if (id === 'nmic') say('리모컨의 마이크 버튼을 누르고 말씀하세요. 예: “요리 ZONE 열어줘”')
      else if (id === 'all') {
        if (!st.added) { go('s09'); api = 'GET /api/zones/{senior_id} → mix_suggestion (취향 조합 ZONE)' }
        else say(`나의 ZONE: ${NEWZONE.name} · ${homeOrder(st).filter(k => k !== 'new').map(k => ZONES[k].name.replace(/\s*ZONE$/, '')).join(' · ')}`)
      } else if (/^z/.test(id)) {
        const k = id.slice(1); if (k === 'new') st.zone = 'new'; else { st.zone = null; st.zi = +k }
        go('s06'); api = 'GET /api/zones/{senior_id}/{ref}?at=… → ZONE 편성'
      }
    } else if (s === 's05') { play(LIST[id === 'watch' ? 0 : +id.slice(1)][1]) }
    else if (s === 's06') {
      const z = zoneOf(st)
      if (id === 'start') play(z.items[0][0], true)
      else if (id === 'fork') { go('s07'); st.auto = false; st.s07p = null; st.f = grid().flat().indexOf('deeper'); api = 'GET /api/zones/{senior_id}/{ref}/taste → 고를 수 있는 세부 주제' }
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
        s07t = setTimer(() => { if (st.s === 's07' && st.s07p) { s07go(); emit() } }, 3500)
        api = `POST /api/zones/{senior_id}/{ref}/taste  {direction: "${id}"} → 편성 + items[].changed + change.why`
      }
    } else if (s === 's08') {
      if (id === 'undo') { st.s = 's06'; st.f = 0; say('되돌렸어요. 원래 편성이에요.'); api = 'POST /api/zones/{senior_id}/{ref}/taste/undo' }
      else { if (st.zone !== 'new') st.applied = { ...st.applied, [st.zi]: st.change }; st.s = 's06'; st.f = 0; say('편성을 바꿨어요. 전체 편성표에도 반영돼요.') }
    } else if (s === 's10') {
      if (id === 'pclose') { st.mp.preview = false; st.f = 0 }
      else if ((id === 'save' || id === 'kakao') && mpDish(st)) recipeNow()
      else if (id === 'save') mpSave(false)
      else if (id === 'kakao') { st.mp.sentDone = true; mpSave(true) }
      else if (id === 'close') { st.s = 's03'; st.f = 0 }
      else if (id === 'adv') {
        if (progZone(st) >= 0) {   // My Point → 그 방송의 ZONE (안에서 레시피·가고 싶은 곳 등 기능). 포커스는 ZONE 기능 버튼에
          st.zone = null; st.zi = progZone(st); go('s06'); st.f = Math.max(0, grid().flat().indexOf('more'))
          api = `My Point → GET /api/zones/{senior_id}/theme:${ZONES[st.zi].key}?at=… → ZONE 화면 (뒤로 = My Point)`
        } else if (mpDish(st)) openFx('food', [st.prog])
        else openFx('travel', [st.prog])
      }
    } else if (s === 's09') {
      if (id === 'add') { st.added = true; st.zone = 'new'; go('s06'); say(`‘${NEWZONE.name}’${eul(NEWZONE.name)} 나의 ZONE에 추가했어요.`); api = `POST /api/zones/{senior_id}/mix  {key: ${NEWZONE.key}} → 201 ZoneCard (이름·소개는 copy.json)` }
      else { homeFocus(); say('알겠어요. 다음에 다시 알려 드릴게요.') }
    }
  }

  function back() {
    const s = st.s; st.toast = ''
    if (s === 's01b' && st.q) { onbClear(); return }   // 찾은 목록이면 뒤로 = 전체 목록
    if (s === 's03') { if (st.info) st.info = false; else st.s = backTo() }
    else if (s === 'ad' || s === 's00') { /* 갈 곳 없음 */ }
    else if (s === 's01') st.s = 's00'
    else if (s === 's01b') st.s = 's01'
    else if (s === 'fx') st.s = st.hist.pop() || 's06'
    else if (s === 's04') st.s = 's03'
    else if (s === 's06' && ['s03', 's10'].includes(st.hist[st.hist.length - 1])) st.s = st.hist.pop()   // 방송 중 사이드바·My Point 에서 들어온 ZONE
    else if (s === 's06' || s === 's05' || s === 's09') st.s = 's04'
    else if (s === 's07') { if (st.auto) { act('skip7'); return } st.s = st.fromZone ? 's03' : 's06' }
    else if (s === 's08') st.s = 's07'
    else if (s === 's10') { if (st.mp && st.mp.preview) { st.mp.preview = false; st.f = 0; return } st.s = 's03' }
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
    if (!['Escape', 'Home', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return false
    if (k === 'Enter') {   // 방송 중 확인 두 번 빠르게(0.3초 안) = 이 방송의 ZONE 사이드 드로어 (드로어는 아직 안 옮김 → 정보 띠만)
      const now = Date.now(), quick = now - okAt < OK2 && okS === 's03'; okAt = quick ? 0 : now; okS = st.s
      if (quick && st.s !== 's03') { emit(); return true }
    }
    if (k === 'Escape') back()
    else if (k === 'Home') home()
    else if (infoOn() && st.f < 0) { if (k === 'Enter') st.info = false; else st.f = Math.max(0, grid().flat().indexOf('more3')) }
    else if (k === 'Enter') { if (st.s === 's03' && !st.info) st.info = true; else act(foc()) }
    else if (st.s === 's03' && !st.info) st.info = true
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
    if (fromVoice) reply({ heard: text, status: 'do', say: answer })
  }
  // 처음 설정 2단계에서 한 말: 건너뛰기 · 다 골랐어 · 전체 목록 · 그 밖엔 모두 찾기
  function onbVoice(text) {
    const t = squash(text)
    const done = r => { emit(); reply({ heard: text, status: 'do', say: st.toast || r }) }
    if (/^(건너뛰|넘어가|없어)/.test(t)) { act('skip'); return done() }
    if (/^(다골랐|다음|이제됐|됐어|만들어)/.test(t)) { act('next'); return done() }
    if (/^(전체|처음목록|다보여|목록|검색(지워|취소))/.test(t)) { onbClear(); return done('전체 목록으로 돌아왔어요.') }
    return onbFind(text, true)
  }
  // 폰 리모컨에서 말한 글자. 지금은 01-2 찾기만 (나머지 음성 명령은 음성 화면을 옮길 때)
  function voice(text) {
    text = String(text || '').trim(); if (!text) return false
    if (st.s === 's01b') { onbVoice(text); return true }
    return false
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
      volume: st.vol, toast: st.toast || null, lastApi: api || null, ported: PORTED.includes(st.s) }
  }

  return {
    key, voice, wheel, onbFind, endShow, say: sayText, VOICE: VOICE.map(v => v[0]),
    setBuddy(fn) { buddyPost = fn }, setCaptionHook(fn) { capHook = fn },
    zapiOn: !!zapi,
    video: () => (st.s === 's03' || st.s === 's10' ? pickVideo(st.prog, curTheme(st)) : null),
    toast(t) { st.toast = t; emit() },
    // 마우스로 칸 누르기 (옛 tv click): 그 칸으로 포커스 옮기고 실행
    click(id) { const i = grid().flat().indexOf(id); if (i >= 0) st.f = i; act(id); emit() },
    reset() { st = fresh(); api = ''; emit() },
    onReply(fn) { replyOut = fn },
    state,
    view: () => st,
    cards: () => (st.s === 's01' ? GEN.map(([t, k], i) => [t, k, '', i]) : onbList(st, bygen)),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    zapi,
  }
}
