// TV 화면 상태와 리모컨 동작 (옛 확인 화면의 st · GRID · key · act · back · home 을 옮긴 것).
// React 와 따로 둠 → TVRemote.state() 가 바로(동기로) 답하고, 테스트도 DOM 없이 돎. 화면은 subscribe 로 다시 그림.
import { BYGEN, EZ_TILES, EZ_ROW2, GEN, HOME_DEF, NAMES, ONB_MAX } from '../data/setup.js'
import { engShort, enc, jfetch, zapiFrom } from './server.js'
import { focusId, moveFocus } from './grid.js'

export const ONB_COLS = 4
export const ONB_ROWS = 2
export const TOAST_MS = 5000
export const CAP_MS = 8000

// 아직 React 로 옮기지 않은 화면. 들어가면 '옛 화면에서 보기' 안내만 그리고, 포커스 줄은 옛 화면과 같게 둠 (나란히 비교가 어긋나지 않게)
export const PORTED = ['s00', 's01', 's01b']

const fresh = () => ({ s: 's00', f: 0, genres: [], picked: [], hist: [], toast: '', gTop: 0, q: null, pTop: 0 })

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

export function gridOf(st, bygen = BYGEN) {
  switch (st.s) {
    case 's00': return [EZ_TILES.map((_, i) => 'ez' + i), EZ_ROW2.map((_, i) => 'ey' + i)]
    case 's01': return [['next'], ...cardRows(GEN.length, 'g')]
    case 's01b': return [st.q ? ['sall', 'skip', 'next'] : ['skip', 'next'], ...cardRows(onbList(st, bygen).length, 'p')]
    case 's04': return [['nmic'], ['watch', 'sched'], ['all'], HOME_DEF.map(k => 'z' + k), ['resume']]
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

  const grid = () => gridOf(st, bygen)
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
  // 카드 줄 스크롤: 포커스 줄이 늘 두 줄 안에 보이게 위 줄을 옮김 (옛 cardGrid)
  function scrollCards(pre, top, n) {
    const rows = Math.ceil(n / ONB_COLS), id = foc()
    let t = st[top] || 0
    if (id && id.startsWith(pre) && /^\d+$/.test(id.slice(pre.length))) { const r = Math.floor(+id.slice(pre.length) / ONB_COLS); if (r < t) t = r; if (r > t + ONB_ROWS - 1) t = r - ONB_ROWS + 1 }
    st[top] = Math.max(0, Math.min(t, rows - ONB_ROWS))
  }
  function emit() {
    if (st.s === 's01') scrollCards('g', 'gTop', GEN.length)
    if (st.s === 's01b') scrollCards('p', 'pTop', onbList(st, bygen).length)
    toastArm()
    st = { ...st }   // 새 객체 → React 가 바뀐 걸 앎
    const s = state()
    listeners.forEach(fn => fn(s))
  }

  function go(s, f = s === 's09' ? 1 : 0) { st.hist.push(st.s); st.s = s; st.f = f; st.toast = '' }
  const homeFocus = () => { st.s = 's04'; st.f = grid().flat().indexOf('watch') }
  function setupDone() { st.hist = []; go('s03'); api = `POST /api/schedules/{id}/interests  {genres:[${st.genres.map(i => GEN[i][0]).join(', ')}], series:[${st.picked.length ? st.picked.join(', ') : '건너뜀'}]} → GET /api/schedules/{id}` }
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
    }
  }

  function back() {
    const s = st.s; st.toast = ''
    if (s === 's01b' && st.q) { onbClear(); return }   // 찾은 목록이면 뒤로 = 전체 목록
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
    return { screen: st.s, screenName: NAMES[st.s] || st.s, focus: foc() || null, focusIndex: st.f, grid: grid(), toast: st.toast || null, lastApi: api || null, ported: PORTED.includes(st.s) }
  }

  return {
    key, voice, wheel, onbFind,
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
