import { absPic } from '../data/pics.ts'
import { createInitialState } from './initial-state.ts'
import { createPointController } from './point.ts'
import { PORTED } from './ported.ts'
import { activityPlan,musicPlan } from '../data/plus.ts'
import { AD_SEC,adLeft,createPremiumController } from './premium.ts'
import { eunNeun,svView } from './saved.ts'
import { ytReplay } from '../lib/yt.ts'
import { bandAll,CAP_MS,durOf,curTheme,ida,nextItems,yoStyle,eul,gridOf,HOME_HERO,homeOrder,INFO_IDLE,INFO_IDLE_FOC,mpDish,mpHead,mpPlace,OK2,ONB_COLS,ONB_ROWS,onbAll,onbList,onbWords,bandChanged,progZone,s13New,schedRows,tasteTarget,squash,TOAST_MS,zoneOf } from './selectors.ts'
import type { SpeechOutput,VoiceReply } from './types.ts'
import { createVoiceSession } from './voice.ts'
export { PORTED } from './ported.ts'
export * from './selectors.ts'
// TV 화면 상태와 리모컨 동작 (옛 확인 화면의 st · GRID · key · act · back · home 을 옮긴 것).
// React 와 따로 둠 → TVRemote.state() 가 바로(동기로) 답하고, 테스트도 DOM 없이 돎. 화면은 subscribe 로 다시 그림.
import { CHANGE,DAY,NEWZONE,PG,THEME_OF,ZN,ZONES } from '../data/demo.ts'
import { BYGEN,GEN,NAMES } from '../data/setup.ts'
import { ENG,engAt,engCtx,engHm,engItemOf,engSrc,engSync,makeEngine,resetEng } from './eng.ts'
import { ALBUM,fxAtQ,makeFx } from './fx.ts'
import { focusId,moveFocus } from './grid.ts'
import { dropMade,makePanel } from './panel.ts'
import { enc,engShort,jfetch,makeZf,zapiFrom } from './server.ts'
import { DV,dvNext,curVideo as pickVideo,setVideo } from './video.ts'

// 뒤로 갈 곳 (옛 back() 의 기본값. 방송 중 정보 띠·미리 보기 닫기 같은 세부는 그 화면을 옮길 때)
const BACK = { s02: 's01b', s03: 's04', s04: 's03', s05: 's04', s07: 's03', s08: 's07', s09: 's04', s10: 's03', s11: 's10', s12: 's11', s13: 's03' }

const SETUP = s => ['s00', 's01', 's01b', 's02'].includes(s)
const REMEMBER = typeof location !== 'undefined' && new URLSearchParams(location.search).get('remember') === '1', USER_KEY = 'tz_user'
export function rememberedUser() { try { const u = JSON.parse(localStorage.getItem(USER_KEY) || 'null'); return u && Array.isArray(u.genres) && u.genres.length ? u : null } catch { return null } }

// 채널표 (음성 "7번 틀어줘" · 채널 ▲▼). 표에 없는 번호는 방송 목록에서 번호마다 늘 같은 방송 (옛 CH · STATION_ONLY)
export const CH = [[7, 'KBS2', '불후의 명곡'], [9, 'KBS1', '역사저널 그날'], [11, 'MBC', '나 혼자 산다'], [19, 'TV조선', '미스터트롯3'],
  [101, 'LG Channels', '추억의 콘서트'], [102, 'LG Channels', '동물의 왕국'], [103, 'LG Channels', '주말 텃밭 교실'], [104, 'LG Channels', '그때 그 거리'], [105, 'LG Channels', '손으로 만드는 하루']]
const STATION_ONLY = { 5: 'SBS', 13: 'EBS', 15: 'JTBC', 16: 'MBN', 17: 'tvN', 18: '채널A' }   // backend channels.STATIONS
export const RC_SIDE = { volUp: +1, volDown: -1, volMute: 0, volUnmute: 0, chUp: +1, chDown: -1 }
export const OSD_MS = 2500
const KEYS = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'Escape', home: 'Home' }
const LIKE_WORD = { love: '로맨스', drama: '드라마', variety: '예능', news: '뉴스', sports: '스포츠', exercise: '운동', food: '요리', travel: '여행', memory: '옛날 노래', culture: '교양', animal: '동물' }
const DATA_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/

// 화면 질문 (띄어쓰기 뺀 말): 저게/저건/저거/저기/저기가/저 ○○ + 뭐·어디·누구·무슨, 20자 안
export const SCREEN_Q = /^(저게|저건|저거|저기|저긴|저기가|저곳|저(사람|동물|새|꽃|음식|요리|마을|동네|곳|건물|절|산|섬|바다|강|나라|도시|노래|가수|배우|강아지|고양이))(은|는|이|가)?(뭐|어디|누구|무슨|무엇|어느)[가-힣?!.]{0,10}$/
export function createTv({ setTimer = setTimeout, clearTimer = clearTimeout, zapi = zapiFrom(), fetchJson = jfetch } = {}) {
  dropMade()   // 지난번에 말로 만든 ZONE 은 지움 (옛 ready)
  let snapshot = createInitialState()
  let lastApi = ''
  const listeners = new Set<(snapshot: ReturnType<typeof state>) => void>()
  let previousToast = '', toastTimer = 0
  const programsByGenre = BYGEN.map(l => [...l])   // 서버가 있으면 그날 편성표 후보로 바뀜
  const searchResults = new Set()                 // 찾기로 나온 프로그램 (장르를 바꿔 다시 와도 고른 것 유지)
  const seriesKeys = ENG.series                 // 짧은 제목 → 서버 series_key (엔진에 보냄)
  let searchRequestId = 0
  let sendVoiceReply: (reply: VoiceReply) => void = () => {}                 // 말 대답을 폰에 돌려줌 (remote.js 가 바꿔 끼움)
  let captionTimer = 0
  // 말 대답: 폰에 돌려주고, TV 화면에도 '내가 한 말 + 대답'을 자막처럼 8초 (My Point 화면은 질문·답이 이미 보여서 뺌)
  function reply(d) {
    if (d && (d.heard || d.say)) {
      snapshot.cap = { heard: String(d.heard || ''), say: String(d.say || '') }
      if (snapshot.toast && snapshot.toast === d.say) snapshot.toast = ''
      clearTimer(captionTimer); captionTimer = setTimer(() => { snapshot.cap = null; emit() }, CAP_MS)
      emit()
    }
    sendVoiceReply(d)
  }

  let previousInfoProgram = '', infoTimer = 0, lastConfirmAt = 0, lastConfirmScreen = ''
  const grid = () => (snapshot.panel ? panel.panelGrid(snapshot.panel) : gridOf(snapshot, programsByGenre, zapi, featuresController))
  const requestFeature = makeZf(zapi, fetchJson)
  const focusedId = () => focusId(grid(), snapshot.f)
  let said = 0
  // 말로 물은 뒤 5초(처음 설정 찾기는 8초) 안의 화면 대답은 TV 가 소리로도 읽음 (리모컨 버튼을 누르면 닫음). 소리 = lib/speech.js
  let speech: SpeechOutput = { out: () => false, drop: () => {}, set: () => false, on: () => false }, voiceUntil = 0
  let lastSaid = ''   // 12/21 "다시 말해 줘"·"뭐라고?" = 마지막으로 읽어 드린 말
  const say = t => { t = t && yoStyle(t); snapshot.toast = t; said++; if (t && Date.now() < voiceUntil) { speech.out(t); lastSaid = t } }
  // ZONE 기능 화면(fx) · 유료 기능 문(gate) · AI 맞춤 서비스(prem): 옛 index.html fx* + flows.js gate · prem* 을 옮긴 것
  const featuresController = makeFx({ st: () => snapshot, zf: requestFeature, say: t => say(t), emit: () => emit(), go: (s, f) => go(s, f), play: (n, z) => play(n, z), api: t => { lastApi = t }, grid: () => grid(),
    buddySend: (t, x, c) => buddySend(t, x, c), shot: () => shotAsk(), gate: (l, r) => gate(l, r), travelPlan: v => travelPlan(v), plus: (k, o) => plusOpen(k, o), vid: t => { try { return (pickVideo(t, curTheme(snapshot)) || {}).id || null } catch { return null } }, pay: () => ({ ...snapshot.pass, gate: snapshot.gate ? snapshot.gate.label : null }) })
  // 나의 ZONE 드로어 · 새 ZONE 만들기 · 말로 찾기 판 (옛 flows.js)
  const engReq = () => engine.req()
  const panel = makePanel({ st: () => snapshot, setTimer: (f, ms) => setTimer(f, ms), clearTimer: t => clearTimer(t), zapi, fetchJson, emit: () => emit(), go: (s, f) => go(s, f), play: (n, z) => play(n, z), say: t => say(t), api: t => { lastApi = t },
    grid: () => grid(), setup: () => SETUP(snapshot.s), reply: d => reply(d), engReq, engStart: () => engine.start(false), openZone: k => openZone(k),
    zonePlay: zi => { snapshot.zone = null; snapshot.zi = zi; play(zoneOf(snapshot).items[0][0], true) } })
  // 하루표 엔진 (POST …/tv/plan). 서버가 없으면 아무것도 안 함
  const engine = makeEngine({ st: () => snapshot, zapi, fetchJson, setTimer: (f, ms) => setTimer(f, ms), clearTimer: t => clearTimer(t), emit: () => emit(), say: t => say(t), api: t => { lastApi = t },
    play: (n, z) => play(n, z), setup: () => SETUP(snapshot.s), browseAsk })

  const { tripPre, gate, gateAct, adTick, premOpen, travelPlan, premRun, premAct } = createPremiumController({
    get state() { return snapshot }, set lastApi(message) { lastApi = message },
    zapi, zf: requestFeature, say, emit, go, grid, buddySend, setTimer,
  })

  const point = createPointController({
    get state() { return snapshot }, get speech() { return speech }, set lastApi(message) { lastApi = message },
    zapi, zf: requestFeature, ytNow: () => ytNow(), say, emit, talkAdd, buddySend, setTimer, clearTimer,
  })

  // 안내 글은 새 글이 뜨고 5초 뒤 저절로 지움. '…' 로 끝나는 진행 중 글은 그대로 (옛 toastArm)
  function toastArm() {
    if (snapshot.toast === previousToast) return
    previousToast = snapshot.toast; clearTimer(toastTimer)
    if (!snapshot.toast || /…$/.test(snapshot.toast)) return
    const t = snapshot.toast
    toastTimer = setTimer(() => { if (snapshot.toast === t) { snapshot = { ...snapshot, toast: '' }; emit() } }, TOAST_MS)
  }
  // 카드 줄 스크롤: 포커스 줄이 늘 두 줄 안에 보이게 위 줄을 옮김 (옛 cardGrid)
  function scrollCards(pre, top, n) {
    const rows = Math.ceil(n / ONB_COLS), id = focusedId()
    let t = snapshot[top] || 0
    if (id && id.startsWith(pre) && /^\d+$/.test(id.slice(pre.length))) { const r = Math.floor(+id.slice(pre.length) / ONB_COLS); if (r < t) t = r; if (r > t + ONB_ROWS - 1) t = r - ONB_ROWS + 1 }
    snapshot[top] = Math.max(0, Math.min(t, rows - ONB_ROWS))
  }
  // 방송을 틀면 정보 띠가 뜨고 가만히 두면 저절로 숨음: 아무것도 안 골랐으면 5초, 버튼을 골랐으면 마지막 키 뒤 10초
  const infoOn = () => snapshot.s === 's03' && snapshot.info
  function infoArm() {
    clearTimer(infoTimer)
    if (!infoOn()) return
    infoTimer = setTimer(() => { if (infoOn()) { snapshot.info = false; snapshot.f = -1; emit() } }, snapshot.f < 0 ? INFO_IDLE : INFO_IDLE_FOC)
  }
  let preAt: string | null = null   // 기능 답 미리 받은 시각 열쇠
  const recipeAsked = new Set<string>()
  function emit() {
    if (snapshot.shot && (!dexOpen() || Date.now() - snapshot.shot.at > SHOT_MS)) shotEnd()   // 도감에서 나가면 폰 카드도 닫음
    if (zapi && fxAtQ() !== preAt) { preAt = fxAtQ(); fxPre() }
    // 12/21 전수 점검: 처음 누르는 레시피가 5~13초 (AI 가 처음 정리) → My Point 답에 음식이 뜨는 순간 뒤에서 미리 부탁 (서버가 기억해 둬서 버튼을 누르면 바로)
    if (zapi && snapshot.s === 's10') { const d = mpDish(snapshot), ep = snapshot.mp && snapshot.mp.ep; if (d && d.name && !d.recipe && !recipeAsked.has(d.name)) { recipeAsked.add(d.name); requestFeature('recipe', { method: 'POST', body: { dish: d.name, ...(ep && ep.program_id ? { program_id: ep.program_id } : {}) } }).catch(() => recipeAsked.delete(d.name)) } }   // 12/16 사용자 'ZONE 기능 3초 안': 켜자마자·편성 시각이 10분 넘어갈 때마다 기능 답을 미리 받아 둠
    panel.sync(SETUP(snapshot.s))   // 다른 화면으로 넘어갔으면 판을 닫고, 판 포커스를 맞춤
    engine.beforeDraw()          // 처음 설정을 막 끝냈으면 엔진 하루표로 · 정보 띠·더하기/넓히기를 지금 상태에 맞춤
    const infoNow = infoOn() ? snapshot.prog || ' ' : ''
    if (infoNow && infoNow !== previousInfoProgram) { snapshot.f = -1; infoArm() }   // 띠가 막 떴을 때(방송이 바뀌어 새로 떴을 때도)는 아무 버튼도 안 골라져 있음
    previousInfoProgram = infoNow
    if (snapshot.s === 's01') scrollCards('g', 'gTop', GEN.length)
    if (snapshot.s === 's01b') scrollCards('p', 'pTop', onbList(snapshot, programsByGenre).length)
    if (snapshot.s === 's04') {   // ZONE 칸은 4칸이 보이고, 포커스가 넘어가면 줄이 옆으로 밀림 (TV 가로 줄처럼)
      const HO = homeOrder(snapshot), fi = HO.findIndex(k => 'z' + k === String(focusedId() || ''))
      if (fi >= 0) snapshot.homeOff = Math.min(Math.max(0, HO.length - 4), Math.max(fi - 3, Math.min(snapshot.homeOff || 0, fi)))
    }
    if (snapshot.s === 's13' && snapshot.prem) premRun()
    if (snapshot.s !== 's13') snapshot.trip = false   // Travel+ 연동 창은 13 에서만
    toastArm()
    snapshot = { ...snapshot }   // 새 객체 → React 가 바뀐 걸 앎
    engCtx.st = snapshot
    const s = state()
    listeners.forEach(fn => fn(s))
  }

  function go(s, f = s === 'sv' ? 3 : s === 's09' || s === 'mpp' || (s === 's13' && s13New(snapshot)) ? 1 : 0) { snapshot.hist.push(snapshot.s); snapshot.s = s; snapshot.f = f; snapshot.toast = ''; if (s === 's10') point.load(); if (s === 's04') fxPre(); if (s === 's04' || s === 'sv') svLoad() }
  // 저장한 정보 = 서버에 저장한 곳 (최근 것 먼저). 홈 띠 문구·07.1 목록이 씀. GET 은 1분 기억, 저장하면 비워져 새로 받음
  function svLoad() {
    if (!zapi) return
    requestFeature('places').then(l => { snapshot.svPlaces = ((l && l.places) || []).slice().reverse(); emit(); tripPre(svView(snapshot, null, mpPlace, mpHead).all.filter(x => x.place).slice(0, 3).map(x => x.place)) }).catch(() => {})
  }
  // 여행 계획(AI 일정, 처음 한 번 약 10초)을 07.1 에 들어올 때 미리 → '이 정보로 여행 계획' 을 누르면 바로 (12/15 빨리빨리)
  function fxPre() {
    if (!zapi || !requestFeature.pre) return
    const at = fxAtQ()
    requestFeature.pre(['prefs', 'places', 'concerts', 'favorites' + at, 'animals' + at, 'exercise' + at])
  }
  const homeFocus = () => { snapshot.s = 's04'; snapshot.f = grid().flat().indexOf('watch'); svLoad() }
  function play(name, fromZone = false) { snapshot.seen = true; snapshot.playAt = Date.now(); snapshot.demo = null; snapshot.other = null; snapshot.prog = name; snapshot.fromZone = fromZone; snapshot.info = true; snapshot.bi = -1; go('s03') }
  // 방송 화면에서 뒤로 = 진짜 바로 전 화면 (12/15 사용자: 홈 ZONE 카드에서 왔으면 홈, 전체 편성표면 편성표)
  function backTo() { for (let i = snapshot.hist.length - 1; i >= 0; i--) if (['s04', 's05'].includes(snapshot.hist[i])) return snapshot.hist[i]; return 's04' }
  // ?remember=1: 처음 설정을 이 브라우저에 기억 → 다시 열면 이지 TV 홈의 테레비:ZONE 타일에서 설정 없이 바로 (옛 ZF.user · resume)
  // 12/18 사용자: 처음 설정 뒤 편성 기다림 줄이기 → 장르를 고르고 '다음'을 누른 순간·프로그램을 고를 때(1초 쉬면) 미리 편성을 부탁해 둠.
  //   같은 취향이면 끝낼 때 받아 둔 답을 그대로 씀(eng.fetchPlan 기억). 서버 없으면 안 함
  let warmT = null
  function prewarm(now = false) {
    if (!zapi || !snapshot.genres.length) return
    if (warmT) clearTimeout(warmT)
    const go = () => { warmT = null; if (SETUP(snapshot.s)) engine.fetchPlan(engine.req()).catch(() => {}) }
    if (now) go(); else warmT = setTimeout(go, 1000)
  }
  function setupDone() {
    if (REMEMBER) try { localStorage.setItem(USER_KEY, JSON.stringify({ genres: snapshot.genres, picked: snapshot.picked, at: Date.now() })) } catch { /* 기억 못 해도 그대로 */ }
    snapshot.hist = []
    if (zapi && !ENG.hero) { snapshot.waitPlay = true; go('s04'); say('고르신 취향으로 오늘 편성을 만들고 있어요.'); setTimer(() => { if (snapshot.waitPlay) { snapshot.waitPlay = false; if (snapshot.s === 's04') play(ENG.hero ? ENG.hero.title : '걸어서 세계속으로'); emit() } }, 25000) }   // 12/21 QA: 8초면 편성이 오기 전에 예시 '걸어서 세계속으로'가 먼저 틀려 늘 같은 방송으로 시작 → 25초까지 기다림 (편성이 오면 바로 지금 칸)
    else play(ENG.hero ? ENG.hero.title : '걸어서 세계속으로')
    lastApi = `POST /api/schedules/{id}/interests  {genres:[${snapshot.genres.map(i => GEN[i][0]).join(', ')}], series:[${snapshot.picked.length ? snapshot.picked.join(', ') : '건너뜀'}]} → GET /api/schedules/{id}` }
  // 기억한 취향으로 설정 없이 바로 자동 편성 재생. 기억이 없으면 false (처음 설정으로)
  function resume() {
    const u = rememberedUser(); if (!u) return false
    const genres = u.genres.filter(i => GEN[i]); if (!genres.length) return false
    snapshot.genres = genres; snapshot.picked = (u.picked || []).slice(); engine.fromSetup(); setupDone(); return true
  }
  // ZONE 다음 방송으로 (취향 바꾸기·건너뛰기·방송 끝)
  // 12/16 사용자: "이런 거 더 보여줘"(more_like)·"다른 분위기로"(other_mood) = 지금 방송 ZONE 에 취향 더하기·넓히기
  // → 엔진이 다시 짠 그 ZONE 편성의 새 방송을 오늘의 편성표에 끼우고, 편성표를 열어 새 칸에 포커스 ('아 바뀌었구나'가 보이게)
  // 12/17 사용자: 취향 키우기 결과 = 따로 결과 화면 없이 실시간 편성(지금 방송)으로 돌아감 + 고른 쪽(비슷한 것/새 분야) 방송이 편성에 들어감
  // + 아래 띠에서 바뀐 칸 색을 바꿔 표시 (채널을 직접 바꾸면 표시 사라짐). 음성 "이런 거 더"·"다른 분위기로" 도 같은 길
  function tasteVoice(d, chosen = false) {
    if (SETUP(snapshot.s)) return
    const zi = snapshot.fromZone && snapshot.zone !== 'new' ? snapshot.zi : progZone(snapshot), i = zi >= 0 ? zi : snapshot.zi || 0
    const pick = chosen ? tasteTarget(snapshot, d) : ''   // 카드에 보인 '다음에 볼 프로그램' (바꾸기 전 상태로 계산)
    const was = snapshot.applied, news = dd => schedRows({ ...snapshot, applied: { ...was, [i]: dd } }).filter(r => r[2]).length
    if (!chosen && !news(d) && news(d === 'deeper' ? 'wider' : 'deeper')) d = d === 'deeper' ? 'wider' : 'deeper'   // 말로 했을 때만: 더할 방송이 없으면 넓히기로 (반대도)
    snapshot.zone = null; snapshot.zi = i; snapshot.askDone = d; snapshot.change = d; snapshot.s07p = null
    snapshot.applied = { ...was, [i]: d }; snapshot.hl = true; engSync(snapshot)
    // 12/17 사용자: 편성이 바뀌는 순간 바뀐 방송(카드의 '다음에 볼 프로그램')을 바로 틂. 새 칸이 없으면 실시간 편성 지금 칸
    const rows = schedRows(snapshot), tgt = chosen && (rows.find(r => r[2] && r[1] === pick) || rows.find(r => r[2])), r0 = rows[0], to = tgt ? tgt[1] : r0 && r0[1]   // 말로 하면 보던 방송 그대로
    if (to && (snapshot.s !== 's03' || snapshot.fromZone || snapshot.prog !== to)) play(to, false)
    else if (snapshot.s !== 's03') snapshot.s = 's03'
    snapshot.fromZone = false; snapshot.info = true
    const n = tgt ? rows.filter(r => r[2]).length : bandChanged(snapshot)
    if (bandChanged(snapshot)) snapshot.f = -1   // 12/17 사용자: 띠에 단추가 없음 → 고른 칸도 없음
    const what = d === 'deeper' ? '비슷한 방송' : '새로운 분야 방송'
    // 12/17 사용자: 오른쪽 위 '…를 반영해…' 말풍선은 없앰 (바뀐 칸 흰 테두리로 보임). 말로 시켰을 때만 소리로 알려 드림
    const tasteSay = n && tgt ? `‘${CHANGE[d].label}’를 반영해 ‘${to}’${eul(to)} 틀었어요. 편성에 ${what} ${n}개를 넣었어요.` : n ? `‘${CHANGE[d].label}’를 반영했어요. 아래 편성에 ${what} ${n}개를 넣었어요.` : `‘${CHANGE[d].label}’를 반영했어요. 오늘은 더 넣을 ${what}이 없어 편성 그대로예요.`
    if (Date.now() < voiceUntil) speech.out(yoStyle(tasteSay))
    lastApi = `POST /api/zones/{senior_id}/theme:${ZONES[i].key}/taste {direction: "${d}"} → 실시간 편성으로 복귀 · 띠에 바뀐 칸 표시`
  }
  function nextInZone(msg) { const z = zoneOf(snapshot), i = z.items.findIndex(x => x[0] === snapshot.prog); play(z.items[Math.min(i + 1, z.items.length - 1)][0], true); if (msg) say(msg) }
  // 05.1: 고른 뒤 8초(또는 확인) 바뀐 편성을 보여 주고 다음 방송으로
  let s07t = 0, cdT = 0
  function s07go() { clearTimer(s07t); const id = snapshot.s07p; snapshot.s07p = null; nextInZone(`‘${CHANGE[id].label}’를 반영했어요. ${CHANGE[id].why || ''}`.trim()); snapshot.info = true }
  // 07 이 저절로 뜰 때: 건너뛰기가 30초 동안 차오르고, 다 차면 무응답으로 넘어감
  function startAsk() {
    snapshot.hist = []; go('s07'); snapshot.auto = true; snapshot.cd = 30; snapshot.s07p = null; snapshot.f = grid().flat().indexOf('deeper'); clearTimer(cdT)
    const tick = () => { cdT = setTimer(() => { if (snapshot.s !== 's07' || !snapshot.auto) return; snapshot.cd--; if (snapshot.cd <= 0) act('skip7'); else tick(); emit() }, 1000) }
    tick()
  }
  // 방송 끝 (옛 '방송 끝까지 보기' 단추 · 유튜브 영상 끝): ZONE 방송이면 취향 묻기(07), 아니면 하루표 다음 방송
  function endShow() {
    if (snapshot.s !== 's03') return
    // 12/17: 영상이 편성 칸보다 짧아 먼저 끝났으면(칸 길이를 아는 방송) 채널을 넘기지 않고 같은 영상을 처음부터 다시 틂
    const slot = durOf(snapshot.prog)
    if (slot > 3 && snapshot.playAt && (Date.now() - snapshot.playAt) / 6e4 < slot - 1 && ytReplay()) return
    // 12/22: ZONE 사이 짧은 영상(3분 이하)이 끝나도 취향 카드가 떴음 → 본 방송이 끝났을 때만 물음
    if (snapshot.fromZone && slot > 0 && slot <= 3) nextInZone('')
    else if (snapshot.fromZone) {
      lastApi = 'GET /api/zones/{senior_id}/{ref}/taste/ask?program_id=…&watched_min=60 → ask'
      const no = snapshot.askOff ? '‘묻지 않기’를 켜 두셔서 묻지 않아요.' : snapshot.askDone ? '오늘은 이미 고르셔서 그대로 이어 볼게요.' : snapshot.skips >= 2 ? '오늘은 두 번 넘기셔서 더 묻지 않아요.' : ''
      if (no) nextInZone(no); else startAsk()
    } else { const i = DAY.findIndex(d => d[1] === snapshot.prog); play(DAY[(i + 1) % DAY.length][1]); say('다음 편성 방송으로 이어서 볼게요.') }
    emit()
  }
  // 서버가 잦은 채널 전환을 감지하면 취향 카드로 안내한다. 묻지 않는 조건이면 기존 한 줄 제안을 사용한다.
  function browseAsk(byVoice = false) {
    if (snapshot.s !== 's03' || snapshot.askOff || !ZONES.length) return false
    // 12/21 사용자: 채널 5번 넘길 때마다 카드가 다시 뜸 → 하루 한 번만. 이미 띄웠거나 오늘 골랐거나(방송 끝 카드 포함)
    // 두 번 넘겼으면 조용히 넘어감 (true = 처리함 → 한 줄 제안도 안 띄움). 말로 직접 청하면 늘 엶
    if (!byVoice && (snapshot.browsed || snapshot.askDone || snapshot.skips >= 2)) return true
    snapshot.browsed = true
    // 12/21 사용자: 카드 추천이 늘 같은 방송 → 예전 ZONE 번호(zi, 기본 0)를 그대로 써서 늘 같은 ZONE 의 첫 새 방송이었음.
    // 지금 보던 방송의 ZONE 을 쓰고, 모르면 홈 앞줄 첫 ZONE (취향 순)
    const own = THEME_OF[snapshot.prog] ? progZone({ ...snapshot, fromZone: false }) : -1, home = homeOrder(snapshot).find(k => k !== 'new')
    snapshot.zi = own >= 0 ? own : typeof home === 'number' ? home : Math.max(0, Math.min(snapshot.zi || 0, ZONES.length - 1))
    snapshot.fromZone = true
    if (snapshot.zone === 'new') snapshot.zone = null
    startAsk()
    say(byVoice ? '우리 ZONE에서 취향에 맞춰 골라 드릴까요?' : '채널을 여러 번 넘기셔서, 취향에 맞춰 골라 드릴까요?')
    lastApi = 'POST …/watch/event channel ×5 (1분) → suggest browsing → 취향 더하기·넓히기 (07)'
    emit()
    return true
  }

  // 진행자 Shift+T: 기존 시연용 취향 카드 바로 열기. 처음 설정 중에는 실행하지 않는다.
  function tasteDemo() {
    if (SETUP(snapshot.s)) return
    if (snapshot.s !== 's03') {
      snapshot.zone = null
      snapshot.zi = snapshot.zi || 0
      play(zoneOf(snapshot).items[0][0], true)
    }
    snapshot.fromZone = true
    startAsk()
    lastApi = '[진행자 Shift+T] 방송 끝 조건(1시간↑ 90%↑ 시청·10분↑, 서버 should_ask) 대신 바로 07'
    emit()
  }

  const openFx = (...a: Parameters<typeof featuresController.openFx>) => featuresController.openFx(...a)
  let hearT: ReturnType<typeof setTimeout>
  let ytNow = () => null
  // 내 폰으로 보내기 (LG 버디 자리): 같은 방의 폰 리모컨에 글이 도착. 연결된 폰이 없으면 붙을 때 다시 보냄 (중계는 폰 리모컨 연동 PR 에서)
  let buddyPost: (type: string, data: { id: string; title: string; text: string; from: string; card?: unknown }) => number = () => 0
  // card = 폰이 글 대신 보기 좋게 그릴 내용 (요리 레시피·여행 계획, 12/16 사용자). 없으면 글만
  function buddySend(title, text, card?) {
    text = String(text || '').trim(); if (!text) { say('보낼 내용이 아직 없어요.'); return null }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n = buddyPost('buddy.note', { id, title, text: text.slice(0, 1500), from: 'TV', ...(card ? { card } : {}) })
    say(n ? `‘${title}’${eul(title)} 내 폰으로 보냈어요.` : '지금 연결된 폰이 없어요. 폰 리모컨을 열면 도착해요.')
    lastApi = `LG 버디로 내 폰에 보내기 → 중계 buddy.note ‘${title}’ (${n ? '폰 ' + n + '대' : '연결된 폰 없음, 붙으면 다시 보냄'}) · 실제 LG 버디 연동 자리`
    engine.track('send')   // KPI: 생활 연계 이용 (폰 전송)
    snapshot.buddy = { id, title, text, card, sent: n, got: 0 }; return snapshot.buddy
  }
  // 12/21 사용자: 도감 화면에서 '폰으로 찍기' → 폰에 '사진을 찍어 주세요' 카드(buddy.shot). 폰이 찍으면 buddy.photo 가 도감 칸으로. 폰이 없으면 붙을 때 다시 보냄
  // 12/21 사용자 "도감 안에서만": 요청은 도감 화면이 열려 있는 동안만 살아 있음. 나가면 폰 카드도 닫음(buddy.shot.cancel), 2분 지나도 끝
  //   이미 보낸 요청이 살아 있으면(폰 카드가 떠 있음) 확인을 또 눌러도 다시 안 보냄
  const SHOT_MS = 120000
  const dexOpen = () => snapshot.s === 'fx' && !!snapshot.fx && snapshot.fx.preview === 'dex'
  function shotAsk() {
    const old = snapshot.shot
    if (old && old.sent && Date.now() - old.at < SHOT_MS) { lastApi = '동식물 도감 폰으로 찍기 → 이미 폰에 요청해 둠 (다시 안 보냄)'; return old.sent }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n = buddyPost('buddy.shot', { id, title: '도감', text: '도감에 넣을 꽃이나 동물을 찍어 주세요.', from: 'TV' })
    snapshot.shot = { id, sent: n, at: Date.now() }; lastApi = `동식물 도감 폰으로 찍기 → 중계 buddy.shot (${n ? '폰 ' + n + '대' : '연결된 폰 없음, 붙으면 다시 보냄'})`
    return n
  }
  function shotEnd() {
    const sh = snapshot.shot; if (!sh) return
    snapshot.shot = null
    if (sh.sent) buddyPost('buddy.shot.cancel', { id: sh.id, title: '', text: '', from: 'TV' })
  }
  // 12/16 2차 점검: 지금 보는 방송의 ZONE 기능 열기 (방송 띠 단추 · My Point '…기능 열기' 같이 씀). ZONE 이 없으면 false
  function zoneFx(from) {
    const zi = progZone(snapshot)
    if (zi == null || zi < 0 || !ZONES[zi]) return false
    snapshot.zone = null; snapshot.zi = zi
    const z = zoneOf(snapshot), k = z.key.split('+')[0]
    if (k === 'travel') { if (snapshot.s === 's10') go('sv'); else go('s10') }   // 여행 = 화면 속 곳을 먼저 찾아 담기 (My Point)
    else openFx(z.key, z.items.map(x => x[0]))
    lastApi = `${from} → ${z.key} 기능`
    return true
  }
  function recipeNow() { const t = THEME_OF[snapshot.prog] === 'food' ? snapshot.prog : '한국인의 밥상'; openFx('food', [t]) }
  function openZone(key) {
    if (SETUP(snapshot.s)) return false
    const zi = ZONES.findIndex(z => z.key === key); if (zi < 0) return false
    snapshot.zone = null; snapshot.zi = zi; play(zoneOf(snapshot).items[0][0], true)
    if (ZONES[zi].hidden && !ZONES[zi].eng && !snapshot.called.includes(zi)) { snapshot.called = [...snapshot.called, zi]; engine.start(false) }   // 숨김 ZONE 편성은 부를 때 가져옴
    lastApi = `GET /api/zones/{senior_id}/theme:${key}?at=… → ZONE 편성`; return true
  }
  // "담아 줘" · "내 폰으로 보내 줘": 리모컨과 같은 버튼을 누름 (기능 화면 = fx 를 옮길 때)
  function voiceKeep(share) {
    if (SETUP(snapshot.s)) return
    if (snapshot.s === 'fx') {
      snapshot.toast = ''
      if (share) return featuresController.fxAct('share')
      const id = focusedId(), fn = ((snapshot.fx.view || {}).pick || [])[id && id[0] === 'c' ? +id.slice(1) : 0]
      if (fn) return fn()
      say('여기서는 담을 게 없어요. 사진 카드가 있는 화면에서 말씀해 주세요.'); return
    }
    if (snapshot.s !== 's10') { if (snapshot.s !== 's03') { say('방송을 보다가 말씀하시면 화면에 나온 걸 담아 드려요.'); return } go('s10') }
    const press = (n = 0) => { if (snapshot.s !== 's10') return; if (!zapi || (snapshot.mp && snapshot.mp.ep)) { act(share ? 'kakao' : 'save'); emit() } else if (n < 20) setTimer(() => press(n + 1), 150) }
    press()
  }
  // 음성 예시 (옛 VOICE). 폰 리모컨의 예시 단추와 TVRemote.say(말) 이 부름. 말 이해는 서버(voice API) 연결 PR 에서
  const VOICE: [string, () => unknown][] = [
    ['홈 화면 보여줘', () => home()],
    ['전체 편성표 보여줘', () => { if (!SETUP(snapshot.s)) go('s05') }],
    ['금강산도 식후경 틀어줘', () => openZone('food')],
    ['요리 ZONE 열어줘', () => openZone('food')],
    ['추억 ZONE 열어줘', () => openZone('memory')],
    ['다음 방송 틀어줘', () => { if (engine.nextProgram()) return; if (SETUP(snapshot.s)) return; const i = DAY.findIndex(d => d[1] === snapshot.prog); play(DAY[(i + 1) % DAY.length][1], snapshot.fromZone) }],
    ['다른 분위기 추천해줘', () => tasteVoice('wider')],
    ['이런 거 더 보여줘', () => tasteVoice('deeper')],
    // 이거 말고 딴 거: 같은 시간 같은 장르의 다른 방송 (실시간 후보 2번 → LG 채널·VOD 1번 → 더 없으면 그대로)
    ['이거 말고 딴 거 볼래', () => {
      if (SETUP(snapshot.s) || snapshot.s !== 's03') return
      const k = curTheme(snapshot), A = 'GET /api/zones/{id}/theme:' + k + '/other?at=<지금>&program_id=<보던 방송>&exclude=<넘긴 방송>'
      snapshot.other = snapshot.other && snapshot.other.k === k ? snapshot.other : { k, n: 0 }; const n = ++snapshot.other.n
      if (n > 3) { snapshot.info = true; say(`지금은 바꿔 드릴 다른 ${ZN[k]} 방송이 없어요. 보시던 방송을 그대로 틀어 둘게요.`); lastApi = A + ' → status none'; return }
      const v = dvNext(k); if (!v) return
      if (n === 3) { snapshot.demo = k; snapshot.prog = `LG 채널 ${ZN[k]} 방송`; setVideo(snapshot.prog, k, v); snapshot.info = true; say(`지금 하는 다른 방송이 없어서 LG 채널의 ${ZN[k]} 방송을 틀어 드릴게요.`); lastApi = A + ' → status lg (LG 채널·VOD)'; return }
      const was = snapshot.prog; snapshot.demo = k; snapshot.prog = v.program && !THEME_OF[v.program] ? v.program : `다른 ${ZN[k]} 방송`; setVideo(snapshot.prog, k, v); snapshot.info = true
      say(`‘${was}’ 대신 지금 하는 다른 ${ZN[k]} 방송으로 바꿨어요.`); lastApi = A + ' → status switch (같은 시각 그 ZONE 의 다음 후보)'
    }],
    ['이 방송 빼줘', () => { if (SETUP(snapshot.s) || !snapshot.prog) return; engine.off(snapshot.prog, false); say(`‘${snapshot.prog}’${eul(snapshot.prog)} 오늘 편성에서 뺐어요. 오늘의 편성표에서 확인해 보세요.`) }],
    ['이 레시피 정리해줘', () => { if (SETUP(snapshot.s)) return; recipeNow() }],
    ['저게 뭐야?', () => { if (SETUP(snapshot.s)) return; go('s10'); snapshot.mp.q = snapshot.mp.q || snapshot.mp.ask || '저게 뭐야?'; snapshot.mp.voice = true; if (snapshot.mp.ep) point.speak(snapshot.mp); lastApi = "POST /api/zones/{senior_id}/voice {text:'저게 뭐야?'} → where → My Point(10)" }],
    ['담아 줘', () => voiceKeep(false)],
    ['내 폰으로 보내 줘', () => voiceKeep(true)],
    ['뭐라고 말하면 돼?', () => say('이렇게 말씀해 보세요. “요리 틀어줘”, “저게 뭐야?”, “소리 키워줘”.')],
    ['지금 뭐 해?', () => { if (SETUP(snapshot.s)) return; say(`지금은 ‘${snapshot.prog}’ 방송이에요.`) }],
    ['자막 켜줘', () => { capHook(true); say('자막을 켰어요. (자막이 있는 영상만)') }],
    ['자막 꺼줘', () => { capHook(false); say('자막을 껐어요.') }],
    // 판 여는 말 (옛 flows.js 가 예시 줄에 더한 문장)
    ['나의 ZONE 보여줘', () => panel.openDrawer()],
    ['새 ZONE 만들어 줘', () => panel.openMake(null, false)],
    ['가요무대 찾아 줘', () => panel.openSearch('가요무대', true)],
  ]
  let capHook: (on: boolean) => void = () => {}
  // 말 하나 (예시 문장 그대로). 그 동작이 아무 말도 안 했으면 reply 를 안내로
  function sayText(text, replyText) {
    const v = VOICE.find(([t]) => t === text); if (!v) return false
    const n = said
    v[1]()
    if (said === n && replyText) say(replyText)
    emit(); return true
  }
  // ── 음량 · 채널 (옛 side · tune · osd) ──
  let osdT = 0, volHook: (unmute: boolean) => void = () => {}
  function osd(o) { snapshot.osd = { ...o, until: Date.now() + OSD_MS }; clearTimer(osdT); osdT = setTimer(() => { snapshot.osd = null; emit() }, OSD_MS + 100) }
  let muteFrom = 0
  function side(b) {
    if (snapshot.off) { snapshot.off = false; emit(); return }
    if (!/^vol/.test(b)) snapshot.hl = false   // 채널을 직접 바꾸면 바뀐 칸 표시 끔
    if (engine.surf(b)) { emit(); return }   // 엔진 채널표가 있으면 셋톱 번호순
    const d = RC_SIDE[b]
    if (/^vol/.test(b)) {
      if (snapshot.s === 'ad') return
      // 12/21 전수 점검: 음소거("소리 꺼 줘") = 0 으로, 풀면("소리 켜 줘"·소리 키우기) 끄기 전 음량으로
      if (b === 'volMute') { if (snapshot.vol > 0) muteFrom = snapshot.vol; snapshot.vol = 0 }
      else if (b === 'volUnmute' || (b === 'volUp' && snapshot.vol === 0 && muteFrom)) { snapshot.vol = muteFrom || 30; muteFrom = 0 }
      else snapshot.vol = Math.max(0, Math.min(100, snapshot.vol + d))
      volHook(true); osd({ kind: 'vol' })
      lastApi = `음량 ${snapshot.vol} (${b === 'volUp' ? '＋' : '－'}) — 진짜 TV 음량은 LG 가 TV 에 얹을 때 webOS 음량으로`; emit(); return
    }
    if (SETUP(snapshot.s) || snapshot.s === 'ad') return
    const i = CH.findIndex(c => c[2] === snapshot.prog), n = CH.length
    const [num, station, title] = CH[i < 0 ? (d > 0 ? 0 : n - 1) : (i + d + n) % n]
    play(title, false); snapshot.info = true; osd({ kind: 'ch', n: num, station, title })
    lastApi = `채널 ${b === 'chUp' ? '▲' : '▼'} → ${num}번 ${station} ${title} · 직접 돌린 채널 → 그 시간대 자동 편성 멈춤, 끝날 때쯤 예고 띠로 하루표 복귀 (실제 셋톱 전환은 연동 몫)`; emit()
  }
  // 번호로 바로 (음성 "7번 틀어줘"). 어느 번호든 그 채널로 (1~999)
  function tune(num) {
    if (SETUP(snapshot.s) || snapshot.s === 'ad' || !(num >= 1 && num <= 999)) return false
    snapshot.hl = false
    const e = engine.tune(num, (CH.find(x => x[0] === num) || [])[1] === 'LG Channels'); if (e !== null) { emit(); return e }   // 엔진 채널표
    const others = Object.keys(PG).filter(t => !CH.some(c => c[2] === t))
    const [, station, title] = CH.find(x => x[0] === num) || [num, STATION_ONLY[num] || '', others[num % others.length]]
    play(title, false); snapshot.info = true; snapshot.tuned = [num, title]; osd({ kind: 'ch', n: num, station, title })
    lastApi = `음성 → ${num}번 ${station} ${title} · 직접 돌린 채널과 같음 → 그 시간대 자동 편성 멈춤 (실제 셋톱 전환은 연동 몫)`; emit(); return true
  }
  // "요리 좋아해" · "뉴스 안 좋아해" = 그 ZONE 을 홈 앞줄에 올리고 내림 (옛 likeZone)
  function likeZone(ref, off) {
    const k = /^theme:(\w+)$/.exec(ref || ''), zi = k ? ZONES.findIndex(z => z.key === k[1]) : -1
    if (zi < 0 || SETUP(snapshot.s)) return false
    const z = ZONES[zi], nm = z.name.replace(/ ZONE$/, ''), w = LIKE_WORD[z.key] || z.tile, front = homeOrder(snapshot).includes(zi), was = snapshot.s === 's04' ? focusedId() : null
    const eun = eul(nm) === '을' ? '은' : '는'
    if (off) {
      if (!front) say(`‘${nm}’${eun} 지금도 홈 앞줄에 없어요.`)
      else if (homeOrder(snapshot).filter(x => x !== 'new').length < 2) say('홈에 ZONE이 하나는 있어야 해서 그대로 둘게요.')
      else { snapshot.pinned = snapshot.pinned.filter(i => i !== zi); if (!z.hidden) snapshot.dropped = [...snapshot.dropped, zi]; say(`알겠어요. ‘${nm}’${eul(nm)} 홈 앞줄에서 내렸어요. 다시 보시려면 “${w} 좋아해”라고 말씀해 주세요.`); lastApi = `DELETE /api/zones/{senior_id}/theme:${z.key} → 앞줄에서 내림` }
    } else if (front) say(`‘${nm}’${eun} 이미 홈 앞줄에 있어요.`)
    else {
      snapshot.dropped = snapshot.dropped.filter(i => i !== zi); if (z.hidden) snapshot.pinned = [zi, ...snapshot.pinned.filter(i => i !== zi)].slice(0, 3)
      say(`좋아하시는군요. ‘${nm}’${eul(nm)} 홈 앞줄에 올렸어요. 빼시려면 “${w} 안 좋아해”라고 말씀해 주세요.`); lastApi = `POST /api/zones/{senior_id}/theme:${z.key}/show → 홈 앞줄로`
      if (z.hidden && !z.eng) engine.start(false)
    }
    if (was) { const at = grid().flat().indexOf(was); snapshot.f = at < 0 ? grid().flat().indexOf('z' + homeOrder(snapshot).find(x => x !== 'new')) : at }
    return true
  }
  // 대답을 화면 안내로: fn 이 아무 말도 안 했을 때만 (옛 asVoice)
  function asVoice(fn, text) { voiceUntil = Date.now() + 5000; const n = said; const r = fn ? fn() : undefined; if (said === n && text) say(text); return r }
  // "나훈아 좋아해" = 좋아하는 가수에 저장하고, 공연 화면(My Point+ 최애 모음·추억 기능)이 열려 있으면 그 가수 공연으로 바로 바꿈 (12/21: 말만 하고 화면은 임영웅 그대로이던 것)
  function singerLike(name: string, off: boolean) {
    if (!zapi) return
    requestFeature('prefs').then(p => {
      const list = (p.artists || []).filter(a => a !== name)
      return requestFeature('prefs', { method: 'PUT', body: { ...p, artists: off ? list : [name, ...list].slice(0, 5) } })
    }).then(async p => {
      lastApi = `PUT …/features/prefs {artists: [${(p.artists || []).join(', ')}]} → 공연 일정(…/features/concerts)이 이 이름으로 찾음`
      const pl = snapshot.plus
      if (snapshot.s === 'mpp' && pl && pl.kind === 'music') {
        const con = await requestFeature('concerts')
        const view = musicPlan((p.artists || [])[0] || (con.artists || [])[0] || '', con.concerts || [])
        snapshot.plus = { kind: 'music', view, sel: [0, 0], done: {}, sent: false }; snapshot.f = 5; lastApi = view.note
      } else if (snapshot.s === 'fx' && snapshot.fx && snapshot.fx.tab === featuresController.FX.findIndex(t => t.key === 'memory')) {
        featuresController.fxLoad()
      }
      emit()
    }).catch(() => { say('좋아하는 가수에 넣지 못했어요. 한 번 더 말씀해 주시거나, 공연 화면에서 가수를 골라 주세요.'); emit() })
  }
  // 음성 API 응답의 ZONE 동작 (옛 fromVoice): 'ZONE 틀어줘'(zone_on) · '좋아해'(zone_like)
  function zoneVoice(r) {
    const a0 = (r.actions || [])[0], k = a0 && a0.intent === 'zone_on' && /^theme:(\w+)$/.exec(a0.zone_ref || '')
    if (a0 && a0.intent === 'zone_like' && likeZone(a0.zone_ref, a0.value === 'off')) return
    if (a0 && a0.intent === 'singer_like' && a0.query) { singerLike(String(a0.query), a0.value === 'off'); return }
    if (k && !openZone(k[1]) && !SETUP(snapshot.s)) say(`이 확인 화면에는 아직 없는 ZONE이에요: ‘${a0.zone_name || k[1]}’`)
  }
  // 말 한 마디 (폰 리모컨 · TVRemote.voice). 서버가 있으면 음성 API 가 알아듣고, 없으면 예시 문장과 똑같을 때만
  const voiceSession = createVoiceSession({
    seniorId: zapi, fetchJson,
    context: () => ({ screen: snapshot.s, program: snapshot.prog || null, zone_ref: snapshot.fromZone ? 'theme:' + curTheme(snapshot) : null, at: engAt() || null }),
    candidates: () => VOICE.map(([text]) => text),
  })
  function talkAdd(question: string, answer: string, subject: string, kind: string) {
    voiceSession.remember(question, answer, subject, kind)
  }
  let lastKeys = null   // 마지막으로 말로 누른 리모컨 버튼 ("한 번 더" 용)
  async function voiceText(text, alts = []) {
    const y0 = zapi && snapshot.s === 's03' ? ytNow() : null, shot0 = y0 && y0.shot ? y0.shot() : ''   // 말한 순간의 화면 (서버 답을 기다리는 1초 사이 장면이 바뀌지 않게)
    // 12/16 2차 점검: "가수 공연 언제 해?"·"공연 보여 줘" 가 웹 검색 실패·배움 ZONE 으로 새던 것 → 추억 ZONE 공연 화면으로 바로
    const sq = squash(text)
    if (!SETUP(snapshot.s) && /공연|콘서트|디너쇼|예매/.test(sq) && !/좋아|싫어|빼|그만|팬이/.test(sq)) {
      const mz = ZONES.find(z => !z.hidden && z.key.split('+')[0] === 'memory') || ZONES.find(z => z.key.split('+')[0] === 'memory')
      lastApi = `음성 '${text}' → 추억 ZONE 공연 화면`
      asVoice(() => openFx('memory', mz ? mz.items.map(x => x[0]) : [snapshot.prog]), '좋아하는 가수를 고르시면 그분 공연을 찾아 드려요.')
      reply({ heard: text, status: 'do', say: '좋아하는 가수를 고르시면 그분 공연을 찾아 드려요.' }); return { status: 'do', actions: [], say: '좋아하는 가수를 고르시면 그분 공연을 찾아 드려요.', heard: text }
    }
    // 12/17 레드팀: 서버를 거치지 않고 바로 답할 말 (시연에서 갈리면 안 되는 것)
    const local = (say0: string, fn: (() => void) | null = null) => { lastApi = `음성 '${text}' → 화면에서 바로 답함`; asVoice(fn, say0); reply({ heard: text, status: 'answer', say: say0 }); return { status: 'answer', actions: [], say: say0, heard: text } as any }
    // 위기 말: 공감 한 줄 + 상담전화 109 안내까지만 (가족 자동 알림 X)
    if (/죽고싶|죽고만싶|자살|살기싫|살고싶지않|죽어버리|죽을것같/.test(sq)) return local('많이 힘드셨겠어요. 혼자 견디지 마시고 자살예방 상담전화 109에 전화해 보세요. 언제든 받아요.')
    // 약 시간 알림은 아직 없는 기능 → 없다고만
    if (/약(먹|드실|드시|복용|챙겨)|약시간|약먹을/.test(sq)) return local('약 드실 시간을 알려 드리는 기능은 아직 없어요.')
    // "다음 방송 뭐야" = 내 편성표로 바로 (웹 검색으로 새지 않게)
    if (!SETUP(snapshot.s) && /다음(방송|프로|거|에뭐|엔뭐|은뭐|에는뭐)|이다음에?(뭐|뭘)|이따(뭐|뭘)해/.test(sq)) {
      const nx = nextItems(snapshot)[0]
      return local(nx ? `다음은 ${nx[1] ? nx[1] + ' ' : ''}‘${nx[0]}’${ida(nx[0])}.` : '오늘 편성에 이어지는 방송이 더 없어요.')
    }
    // 12/21 전수 점검: 서버가 '못 해요'로 답하거나 멈춘 척만 하던 말 → 화면에서 바로 (소리 끄기·켜기 · 멈춤·다시 재생·되감기 · 다시 말해 줘 · 언제 끝나)
    if (/^(방금|아까)?(뭐라고|뭐라구|뭐래|뭐라했|뭐라고했|다시말해|다시한번말해|한번더말해|못알아들었|잘못들었|못들었)/.test(sq) && !/(말|해|하)(하면|해야|면돼|야돼|야해|할까)|할수있/.test(sq))
      return local(lastSaid || '아직 드린 말씀이 없어요. 궁금한 걸 말씀해 주세요.')
    if (!SETUP(snapshot.s)) {
      if (/^(음소거|무음|소리(를|좀)?(꺼|끄|끌|없애|죽여)|조용히(해|좀|하)|소리(좀)?그만)/.test(sq) && !/(꺼|끄)지마/.test(sq))
        return local('소리를 껐어요. “소리 켜 줘”라고 하시면 다시 나와요.', () => side('volMute'))
      if (/^(소리|음량|볼륨)(를|좀)?(다시)?(켜|틀어|나오게)|음소거(풀|해제|꺼|끄)/.test(sq))
        return local(snapshot.vol > 0 ? '소리는 지금 켜져 있어요.' : '소리를 다시 켰어요.', () => { if (snapshot.vol === 0) side('volUnmute') })
      const y = snapshot.s === 's03' ? ytNow() : null, live = !(y && y.cur), ctl = (c: string) => !!(y && y.ctl && y.ctl(c))
      const LIVE = '지금은 실시간 방송이라 멈추거나 되감을 수 없어요.'
      if (snapshot.s === 's03' && /^(잠깐|잠시|일단)?(멈춰|멈춤|멈춰봐|정지|일시정지|스톱|스탑|세워)(줘|봐|라|요|주세요)?$|^(일시정지|잠깐멈춰|잠시멈춰)/.test(sq))
        return local(live ? LIVE : ctl('pause') ? '잠깐 멈췄어요. “다시 틀어 줘”라고 하시면 이어서 나와요.' : LIVE)
      if (snapshot.s === 's03' && /^(다시|계속|이어서)(틀어|재생|봐|볼래|보자|켜)|^재생(해|시켜)?(줘|봐)?$/.test(sq) && !live && y && y.paused)
        return local('이어서 틀어 드릴게요.', () => { ctl('play') })
      if (snapshot.s === 's03' && /되감|뒤로감|뒤로돌려|조금(만)?전으로|앞(부분|장면)(다시|으로)/.test(sq))
        return local(live ? LIVE : ctl('back') ? '조금 앞으로 돌려 드렸어요.' : LIVE)
      if (snapshot.s === 's03' && /빨리감|앞으로감|건너뛰어|넘겨봐|빨리넘겨/.test(sq) && !/채널|방송|다음/.test(sq))
        return local(live ? LIVE : ctl('fwd') ? '조금 앞으로 넘겼어요.' : LIVE)
      if (snapshot.s === 's03' && /^처음부터(다시)?(볼래|봐|틀어|보여|시작|재생)/.test(sq))
        return local(live ? LIVE : ctl('start') ? '처음부터 다시 틀어 드릴게요.' : LIVE)
      // "이거 몇 시에 끝나" = 지금 보는 칸 (편성표에서 같은 이름 다음 회를 찾아 답하던 것)
      if (snapshot.s === 's03' && /^(이거|이것|이방송|이프로|지금거|지금방송|이건)?(는|은)?(몇시에|언제|몇시쯤)(끝나|끝내|마쳐|끝이)/.test(sq)) {
        const nx = nextItems(snapshot)[0]
        if (nx && nx[1]) return local(`‘${snapshot.prog}’${eul(snapshot.prog) === '을' ? '은' : '는'} ${nx[1]}에 끝나고, 다음은 ‘${nx[0]}’${ida(nx[0])}.`)
      }
    }
    // 12/16 시연 녹화: "저기 어디야"(포지타노) 다음 "거기 뭐 먹어?" 를 웹 검색이 'TV 가 뭘 먹냐'로 알아들음 → 방금 찾은 곳 이름으로 바꿔 물음
    const pl = snapshot.s === 's10' && mpPlace(snapshot)
    if (pl && pl.name && /거기|저기|그곳|그 동네|그 나라/.test(text)) text = /먹|음식|맛집|요리/.test(text) ? `${pl.name}에서 유명한 음식이 뭐예요?` : text.replace(/(거기|저기|그곳|그 동네|그 나라)(에서는|에선|에서|서|는|엔|에)?/, `${pl.name}에서 `).replace(/\s{2,}/g, ' ')
    // 12/17: "저게 뭐야"·"저기 어디야" 같은 화면 질문은 시연 핵심 장면 → 서버 말 알아듣기(/voice, 바쁠 때 10초 넘음·실패)를 거치지 않고
    // 바로 화면 보고 답하기로. 방송 화면(03·10)에서 '저게·저기·저 ○○' 로 시작해 뭐·어디·누구를 묻는 짧은 말만
    const screenQ = (snapshot.s === 's03' || snapshot.s === 's10') && SCREEN_Q.test(squash(text))
    let r = screenQ ? { heard: text, status: 'do', actions: [{ intent: 'where', topic: 'ask' }], say: '화면에 나온 걸 찾아 드릴게요.', via: 'local' } as any : await voiceSession.request(text, alts)
    if (snapshot.hear && snapshot.hear.done && !snapshot.hear.look) { clearTimer(hearT); snapshot.hear = null }   // 말 판(My Point 모양)은 서버 답이 오면 닫음 → 묻는 말이면 My Point 가 이어서 열림
    if (r.status === 'ignore') {   // 12/14 Clef: TV 에게 한 말이 아님(혼잣말·계획·남 얘기) → 실행도 대답도 안 함
      speech.drop(); lastApi = `음성 → POST /api/zones/{id}/voice {text:'${text}'} → ignore (${r.via})`
      snapshot.toast = '혹시 TV에게 하신 말씀이면 한 번 더 말씀해 주세요.'; emit()   // 12/15: 반응이 없으면 고장으로 보임 → 읽지는 않고 글자만 짧게
      reply({ heard: r.heard || text, status: r.status, say: '' }); return r
    }
    // 12/16 "한 번 더"·"조금 더": 서버가 못 알아들었고 30초 안에 리모컨 버튼 같은 말(소리·채널)을 했으면 그걸 한 번 더
    if (!['do', 'confirm'].includes(r.status) && lastKeys && Date.now() - lastKeys.at < 30000 && /^(한번만?더|조금만?더|좀더|더|하나더|또|또해|더해)(줘|주세요|해줘|해)?$/.test(squash(text)))
      r = { ...r, status: 'do', actions: lastKeys.actions, say: lastKeys.say, via: 'rule' }
    const speak = r.say || '', a0 = r.actions[0], keys = r.actions.filter(a => a.press), num = r.actions.find(a => a.number)
    lastKeys = r.status === 'do' && keys.length && keys.length === r.actions.length ? { actions: r.actions, say: speak, at: Date.now() } : (r.status === 'do' ? null : lastKeys)
    if (r.status === 'do' && a0 && a0.intent === 'where' && !SETUP(snapshot.s)) { const y = ytNow(); point.prepareLook(r.heard || text, shot0 || (y && y.shot ? y.shot() : '')) }   // 영상이 나오면 화면 보고 답하기
    // 12/16 시연 녹화: My Point 판이 열린 채 이어 물으면("저기 어디야" → "거기 뭐 먹어?") 답이 폰에만 가고 TV 판은 앞 답 그대로였음 → 판을 새 질문으로
    if (r.status === 'answer') pointAnswer(r.heard || text, r.web ? null : speak)
    if (r.status !== 'do') asVoice(null, speak)
    else if (a0 && a0.intent === 'where' && a0.topic === 'ask' && !SETUP(snapshot.s)) { point.prepareAsk(r.heard || text); asVoice(VOICE.find(([t]) => t === '저게 뭐야?')[1], speak) }
    // 12/16 "꺼 줘" = 화면 암전(진짜 전원 아님) / "볼 거 없어" = 우리 ZONE 으로 (방송 중이면 취향 카드, 아니면 ZONE 목록)
    else if (a0 && a0.intent === 'schedule' && !SETUP(snapshot.s)) asVoice(() => go('s05'), speak)   // 12/20: "편성표 보여줘"·"다음 방송 뭐야" = 오늘 하루표(05)
    else if (a0 && a0.intent === 'trip' && !SETUP(snapshot.s)) asVoice(() => tripVoice(), speak)   // 12/20: "여행 일정 짜 줘" = 저장한 곳으로 '일정 만들기' 버튼과 같은 길(이용 방법 12)
    else if (a0 && a0.intent === 'power') asVoice(() => { snapshot.off = a0.value !== 'on' }, speak)
    else if (a0 && a0.intent === 'browse') asVoice(() => { if (!browseAsk(true) && !SETUP(snapshot.s)) panel.openDrawer() }, speak)
    else if (a0 && a0.intent === 'caption') { const on = a0.value !== 'off'; asVoice(() => capHook(on), on ? '자막을 켰어요.' : '자막을 껐어요.') }
    else if (a0 && a0.intent === 'exclude' && a0.topic) asVoice(() => engine.off(a0.topic), speak)   // 12/15: 갈래 통째로 빼기
    else if (num) asVoice(() => tune(num.number), speak)
    else if (keys.length) {
      // 12/16 사용자: 말로 소리를 바꾸면 실제 TV 처럼 음량 바가 뜨고 한 칸씩 움직이게 (첫 칸은 바로, 다음 칸은 0.25초마다)
      keys.forEach(a => { for (let i = 0; i < (a.count || 1); i++) {
        if (/^vol/.test(a.press) && i > 0) setTimer(() => { side(a.press); emit() }, i * 250)
        else if (a.press in RC_SIDE) side(a.press); else key(KEYS[a.press] || a.press)
      } })
      asVoice(null, speak)
    }
    else if (a0 && (a0.intent === 'more_like' || a0.intent === 'other_mood')) asVoice(() => tasteVoice(a0.intent === 'more_like' ? 'deeper' : 'wider'), '')
    else if (r.match) asVoice(VOICE.find(([t]) => t === r.match)[1], speak)
    else asVoice(() => zoneVoice(r), speak)
    // 판을 여는 말 (서버가 알아들은 뜻)
    if (a0 && r.status === 'do') { if (a0.intent === 'zone_list') panel.openDrawer(); else if (a0.intent === 'zone_make') panel.openMake(null, false) }
    lastApi = `음성 → POST /api/zones/{id}/voice {text:'${text}'} → ${r.status} ${r.actions.map(a => a.intent).join('+')}`
    // 12/16 이어 말하기: 시킨 말도 대화에 남김 (대상 = 지금 틀어진 방송). "그거 언제 끝나?"·"왜 이거 틀었어?"가 앞 말을 앎
    if (r.status === 'do' && !(a0 && a0.intent === 'where')) talkAdd(text, speak, snapshot.prog || '', snapshot.prog ? 'show' : '')
    emit()
    reply({ heard: r.heard || text, status: r.status, say: snapshot.toast || speak })
    if (r.web) webAsk(r.heard || text)
    return r
  }
  // 12/15 총괄 오케스트레이터 마지막 길: 아는 데서 못 찾은 질문 → '찾아볼게요' 뒤 웹 검색 답으로 바꿈 (시연 때만 서버가 켬)
  // 12/15: 9초 안에 못 받으면 '조금만 더'라고 말하고 20초까지 기다림 (늦은 답도 버리지 않음)
  const WEB_WAIT_MS = 9000, WEB_MAX_MS = 20000
  let webTok = 0
  function pointAnswer(q, ans) {
    if (snapshot.s !== 's10') return
    snapshot.mp = { ep: ans == null ? null : { status: 'answer', places: [], dishes: [], about: null, say: ans }, share: '', preview: false, q, voice: false, ask: q, sentDone: false }
    snapshot.f = 0; emit()
  }
  function webMiss(prog) {
    const n = String(prog || '').replace(/^(\[[^\]]*\]\s*)+/, '').trim()
    return n ? `그건 지금 바로 찾지 못했어요. 지금 보시는 건 ‘${n}’${ida(n)}.` : '그건 지금 바로 찾지 못했어요. 다르게 한 번 더 물어봐 주세요.'
  }
  async function webAsk(q) {
    const tok = ++webTok, recent = voiceSession.beforeLast()
    const got = fetchJson(`/api/zones/${enc(zapi)}/voice/web`, { method: 'POST', body: { text: q, program: snapshot.prog || '', recent } }).catch(() => null)
    const wait = ms => new Promise(res => setTimer(() => res(undefined), ms))
    let r = await Promise.race([got, wait(WEB_WAIT_MS)])
    if (r === undefined && tok === webTok) {
      asVoice(null, '조금만 더 찾아볼게요.'); emit()
      r = await Promise.race([got, wait(WEB_MAX_MS - WEB_WAIT_MS)])
    }
    if (r === undefined) r = null
    if (tok !== webTok) return   // 그사이 새 질문
    // 12/21 사용자: '잠시 뒤에 다시'로 끝내지 않음 → 못 찾았으면 지금 보는 방송이 무엇인지라도
    const ans = r && r.status === 'found' ? r.say : webMiss(snapshot.prog)
    voiceSession.replaceAnswer(q, ans)
    lastApi = `웹 검색 → POST /api/zones/{id}/voice/web → ${r ? r.status + ' · ' + r.ms + 'ms' + (r.cached ? ' · 기억' : '') : '시간 초과'}`
    if (snapshot.s === 's10' && snapshot.mp && snapshot.mp.q === q) pointAnswer(q, ans)
    asVoice(null, ans); emit()
    reply({ heard: q, status: 'answer', say: ans })
  }
  // 폰이 보낸 사진 → 우리 집 동물 앨범 (옛 albumAdd)
  function albumAdd(d) {
    if (!d || !DATA_IMG.test(d.src || '') || d.src.length > 240000) return false
    if (featuresController.dexFill(d.src)) { snapshot.shot = null; lastApi = '중계 buddy.photo → 동식물 도감 사진 판별'; return true }   // 사진이 왔으면 요청은 끝 (다음 '폰으로 찍기'는 새 요청)   // 도감 화면이 열려 있으면 앨범 대신 도감 칸
    ALBUM.unshift({ src: d.src, from: String(d.from || '가족').slice(0, 10), note: String(d.note || '').slice(0, 40), at: new Date().toISOString() }); ALBUM.splice(12)
    say('새 사진이 도착했어요. 우리 집 동물 앨범에 담았어요.'); lastApi = `중계 buddy.photo → 우리 집 동물 앨범 ${ALBUM.length}장 (LG 버디 가족 사진 연동 자리)`
    if (snapshot.s === 'fx' && snapshot.fx && featuresController.FX[snapshot.fx.tab].key === 'animal' && !snapshot.fx.preview) featuresController.fxLoad()
    emit()
    return true
  }
  // 폰이 TV 가 보낸 글을 받았다고 알림 · 폰이 새로 붙으면 못 보낸 글을 다시
  function buddyGot(id) { const b = snapshot.buddy; if (b && b.id === id) { b.got++; if (b.got === 1) say('내 폰에 도착했어요.'); emit() } }
  function shotDone(id) { if (snapshot.shot && snapshot.shot.id === id) snapshot.shot = null }   // 폰에서 '나중에' → 요청 끝 (다시 고르면 새로 보냄)
  function buddyRetry(phones) { const sh = snapshot.shot; if (sh && !sh.sent && phones > 0 && dexOpen() && Date.now() - sh.at < SHOT_MS) sh.sent = buddyPost('buddy.shot', { id: sh.id, title: '도감', text: '도감에 넣을 꽃이나 동물을 찍어 주세요.', from: 'TV' }); const b = snapshot.buddy; if (b && !b.sent && phones > 0) b.sent = buddyPost('buddy.note', { id: b.id, title: b.title, text: b.text.slice(0, 1500), from: 'TV', ...(b.card ? { card: b.card } : {}) }) }
  function onbClear() { snapshot.q = null; snapshot.pTop = 0; searchRequestId++; snapshot.f = grid()[0].length }

  function act(id) {
    if (snapshot.panel) { panel.act(id); return }
    if (snapshot.ff) { engine.ffClose(true); return }
    engSync(snapshot)
    const s = snapshot.s; snapshot.toast = ''
    if (s === 's04' && id === 'all') { panel.openDrawer(); return }   // 홈 '전체보기' = 나의 ZONE 드로어
    if (s === 's04' && id === 'nmic') { panel.openSearch(); return }   // 홈 마이크 = 말로 찾기
    if (s === 's10' && id === 'adv' && premOpen()) return
    if (s === 's12' && /^o[012]$/.test(id)) engine.track('plus_pick', { o0: 'ad', o1: 'once', o2: 'sub' }[id])   // KPI: My Point+ 유료 전환율
    if (snapshot.gate && s === 's12') { gateAct(id); return }
    if (s === 'mpp') { plusAct(id); return }
    if (snapshot.prem && ['s11', 's12', 's13'].includes(s) && premAct(s, id)) return
    if (s === 's00') {
      if (id === 'ez0' && !snapshot.genres.length && REMEMBER && resume()) return
      if (id === 'ez0') { if (snapshot.genres.length) setupDone(); else { go('s01', 1); snapshot.hist = [] } lastApi = '이지 TV 홈 → 테레비:ZONE 타일 = 앱 실행 (처음이면 처음 설정, 아니면 바로 방송)' }
      else say('시연에서는 ‘테레비:ZONE’ 타일만 열려요.')
    } else if (s === 's01') {
      if (id === 'next') {
        if (snapshot.genres.length >= 1) {
          const shown = onbAll(snapshot, programsByGenre).map(x => x[0]); snapshot.picked = snapshot.picked.filter(t => shown.includes(t) || searchResults.has(t))
          snapshot.q = null; snapshot.pTop = 0; go('s01b', 2); prewarm(true)
        } else say('좋아하는 장르를 하나 이상 골라 주세요.')
      } else if (/^g\d+$/.test(id)) {
        const i = +id.slice(1)
        snapshot.genres = snapshot.genres.includes(i) ? snapshot.genres.filter(x => x !== i) : [...snapshot.genres, i]
      }
    } else if (s === 's01b') {
      if (id === 'skip') { snapshot.picked = []; setupDone(); say('건너뛰었어요. 고른 장르로 편성할게요.') }
      else if (id === 'next') { if (snapshot.picked.length >= 1) setupDone(); else say('하나 이상 고르거나 건너뛰기를 눌러 주세요.') }
      else if (id === 'sall') onbClear()
      else if (/^p\d+$/.test(id)) { const t = onbList(snapshot, programsByGenre)[+id.slice(1)][0]; snapshot.picked = snapshot.picked.includes(t) ? snapshot.picked.filter(x => x !== t) : [...snapshot.picked, t]; prewarm() }
    } else if (s === 's03') {
      if (id === 'mp3') { if (!zoneFx('방송 띠')) go('s10') }   // 12/16 2차 점검: 방송 중 리모컨만으로 ZONE 기능 가는 길
      else snapshot.info = !snapshot.info
    } else if (s === 's04') {
      if (id === 'watch') { play(ENG.hero ? ENG.hero.title : HOME_HERO.prog); lastApi = ENG.hero ? `하루표 지금 칸 바로 재생 → ${ENG.hero.api}` : '하루표 지금 칸(취향 1순위 요리)을 바로 재생 → GET /api/schedules/{id}/now?at=…' }
      else if (id === 'sched') go('s05')   // 12/16 사용자: 편성표 보기 = 오늘 하루표 전체(05). 12/15 'ZONE 줄로 초점만 옮김'은 되돌림
      else if (id === 'resume') play(snapshot.seen || !ENG.hero ? snapshot.prog : ENG.hero.title)   // 12/17: 아직 아무것도 안 봤으면 '이어서' = 하루표 지금 칸 (처음 기본 방송 아님)
      else if (id === 'svgo') go('sv')   // 저장한 정보 띠 → 07.1
      else if (id === 'nmic') say('리모컨의 마이크 버튼을 누르고 말씀하세요. 예: “금강산도 식후경 틀어줘”, “음식 방송 틀어줘”')
      else if (id === 'all') {
        if (!snapshot.added) { go('s09'); lastApi = 'GET /api/zones/{senior_id} → mix_suggestion (취향 조합 ZONE)' }
        else say(`나의 ZONE: ${NEWZONE.name} · ${homeOrder(snapshot).filter(k => k !== 'new').map(k => ZONES[k].name.replace(/\s*ZONE$/, '')).join(' · ')}`)
      } else if (/^z/.test(id)) {
        const k = id.slice(1); if (k === 'new') snapshot.zone = 'new'; else { snapshot.zone = null; snapshot.zi = +k }
        play(zoneOf(snapshot).items[0][0], true); lastApi = 'GET /api/zones/{senior_id}/{ref}?at=… → ZONE 편성 첫 칸 바로 재생 (12/15 사용자: 카드 = ZONE 홈 대신 바로 방송 + 아래 그 ZONE 편성표)'
      }
    } else if (s === 's05') {
      if (id === 'undo5') { snapshot.applied = {}; snapshot.askDone = null; snapshot.f = 0; say('바꾸기 전 편성으로 되돌렸어요.'); lastApi = 'POST /api/zones/{senior_id}/{ref}/taste/undo → 오늘의 편성표 원래대로' }
      else {
        // 12/17 녹화: 15시에 18:10 '가요무대'를 고르면 바로 틀었음 → 실시간 방송은 지금 하는 것만 틀고, 나중 칸은 시작할 때 자동으로 (지금 방송 그대로)
        const rows = schedRows(snapshot), r = rows[id === 'watch' ? 0 : +id.slice(1)]
        // 12/21 QA: 유튜브·LG VOD 칸은 다시 보기라 시각을 기다릴 필요 없음 → 바로 틂 (실시간 방송만 시작할 때 자동)
        const rx = r && (engItemOf(r[1], snapshot) || ENG.item[r[1]]), vod = !!rx && (engSrc(rx) === 'yt' || /VOD/.test(rx.channel_id || ''))
        if (r === rows[0] || !r[0] || vod) play(r[1])
        else { say(`‘${r[1]}’${eunNeun(r[1])} ${r[0]}에 시작해요. 시작하면 자동으로 틀어 드릴게요.`); lastApi = `편성표 ${r[0]} ‘${r[1]}’ → 아직 안 한 실시간 방송이라 지금 안 틂 (그 시각 자동 전환)` }
      }
    }
    else if (s === 's07') {
      const was = snapshot.auto; snapshot.auto = false; clearTimer(cdT)
      if (id === 'skip7') {
        snapshot.skips++; nextInZone(snapshot.skips >= 2 ? '두 번 넘기셔서 오늘은 더 묻지 않을게요.' : '지금 편성 그대로 이어서 볼게요.')
        lastApi = `POST /api/zones/{senior_id}/{ref}/taste  {direction: "skip"} (무응답 ${snapshot.skips}번)`
      } else if (id === 'keep') {
        snapshot.askDone = 'keep'
        if (was) nextInZone('지금 편성 그대로 볼게요. 오늘은 더 묻지 않아요.'); else { snapshot.s = snapshot.hist.pop() || 's03'; snapshot.f = 0; say('지금 편성 그대로 볼게요.') }
        lastApi = 'POST /api/zones/{senior_id}/{ref}/taste  {direction: "keep"}'
      } else if (id === 'p7') s07go()
      else if (id === 'deeper' || id === 'wider') { clearTimer(s07t); if (snapshot.zone === 'new') snapshot.zone = null; tasteVoice(id, true) }
    } else if (s === 's08') {
      if (id === 'undo') { play(zoneOf(snapshot).items[0][0], true); say('되돌렸어요. 원래 편성이에요.'); lastApi = 'POST /api/zones/{senior_id}/{ref}/taste/undo' }
      else { if (snapshot.zone !== 'new') snapshot.applied = { ...snapshot.applied, [snapshot.zi]: snapshot.change }; play(zoneOf(snapshot).items[0][0], true); say('편성을 바꿨어요. 전체 편성표에도 반영돼요.') }
    } else if (s === 's10') {
      if (id === 'pclose') { snapshot.mp.preview = false; snapshot.f = 0 }
      else if ((id === 'save' || id === 'kakao') && mpDish(snapshot)) recipeNow()
      else if (id === 'save') { go('sv'); point.save(false); engine.track('save') }   // 피그마 07.1 저장한 정보
      else if (id === 'kakao') { snapshot.mp.sentDone = true; point.save(true) }
      else if (id === 'close') { snapshot.s = 's03'; snapshot.f = 0 }
      else if (id === 'adv') {
        // 12/16 2차 점검: 정보 없는 방송이어도 '비슷한 방송'(= 보던 방송 다시 틀기)으로 돌리지 않고 그 ZONE 기능으로 바로
        if (!zoneFx('My Point')) { if (mpDish(snapshot)) openFx('food', [snapshot.prog]); else openFx('travel', [snapshot.prog]) }
      }
    } else if (s === 'fx') featuresController.fxAct(id)
    else if (s === 's11') {
      if (id === 'make') { go('s12'); lastApi = 'GET /api/schedules/{id}/premium/pass?at=…  → 이용권 0장이면 이 화면' } else { snapshot.s = 's10'; snapshot.f = grid().flat().indexOf('adv') }
    } else if (s === 's12') {
      lastApi = `이용 방식 선택: ${{ o0: 'ad', o1: 'buy', o2: 'subscribe' }[id]} (시연: 결제 없음)`
      if (id === 'o0' && !adLeft()) return   // 오늘 광고 3번 다 씀
      if (id === 'o0') { snapshot.s = 'ad'; snapshot.ad = AD_SEC; adTick() } else { go('s13'); say(id === 'o1' ? '시연: 결제 없이 넘어가요.' : '시연: 구독 없이 넘어가요.') }
    } else if (s === 's13') {
      if (id === 'trip') snapshot.trip = !snapshot.trip
      else if (id === 'thinq') { snapshot.saved13 = true; say('모바일 저장함에 저장했어요.') } else { snapshot.s = 's03'; snapshot.f = 0; snapshot.info = true }
    } else if (s === 'sv') {   // 07.1 저장한 정보: 이 정보로 계획 · 저장 한도 늘리기 → 07.2 이용권, 저장한 칸 → My Point
      const v = svView(snapshot, null, mpPlace, mpHead), cur = v.cur || {}
      if ((id === 'plan' || /^i\d+$/.test(id)) && cur.fx) openFx(cur.fx, [], null, true)   // 기능 주제 칸 = 그 기능 화면
      // 12/16 사용자: 저장한 곳·음식 칸을 눌러도 방송(여행 ZONE 편성)이 아니라 유료 기능(AI 여행 계획·요리 정리)으로
      else if (id === 'plan' || (/^i\d+$/.test(id) && (cur.place || cur.dish))) {
        // 고른 칸으로 바로 계획 (12/15 사용자: 예시 칸도 따로 저장 없이). 곳 = 여행 계획, 음식 = 요리 정리
        const pl = cur.place, dish = cur.dish
        if (pl || dish) { snapshot.prem = { kind: pl ? 'travel' : 'food', place: pl || null, dish: dish || null, ep: { places: pl ? [pl] : [], dishes: dish ? [dish] : [] }, result: null, loading: false, sent: null }; go('s12') }
        else if (premOpen()) { snapshot.s = 's12'; snapshot.f = 0 } else if (zapi) svPlan(); else { go('s12'); snapshot.f = 0 }
      }
      else if (id === 'sort') snapshot.svOld = !snapshot.svOld
      else if (id === 'tz') {   // 12/16 사용자: 펼침 목록 — 확인 = 열기, 열린 채 확인 = 그 주제로 바꾸고 닫기
        if (!snapshot.svMenu) { snapshot.svMenu = true; snapshot.svMenuI = Math.max(0, v.tags.indexOf(v.tag)) }
        else { snapshot.svTag = v.tags[snapshot.svMenuI || 0]; snapshot.svi = 0; snapshot.svMenu = false }
      }
      else if (id === 'more' || id === 'lock') go('sub')   // 저장 한도 늘리기 · 잠금 칸 = ZONE+ 구독 안내   // 12/16 사용자: 저장 한도 늘리기 = ZONE+ 구독 안내
      else if (/^i\d+$/.test(id) && (cur.show || cur.prog)) play(cur.show || cur.prog)   // 12/15 사용자: 저장한 칸 = 그 방송으로 (My Point 안 띄움)
    } else if (s === 'sub') {   // ZONE+ 구독 안내 (시연: 결제 없음)
      if (id === 'go' && !snapshot.pass.sub) { snapshot.pass.sub = true; lastApi = '구독 시작 (시연: 결제 없음)'; say('ZONE+ 구독을 시작했어요. 이제 마음껏 저장하세요.') }
      snapshot.s = snapshot.hist.pop() || 'sv'; snapshot.f = 0
    } else if (s === 's09') {
      if (id === 'add') { snapshot.added = true; snapshot.zone = 'new'; play(zoneOf(snapshot).items[0][0], true); say(`‘${NEWZONE.name}’${eul(NEWZONE.name)} 나의 ZONE에 추가했어요.`); lastApi = `POST /api/zones/{senior_id}/mix  {key: ${NEWZONE.key}} → 201 ZoneCard (이름·소개는 copy.json)` }
      else { homeFocus(); say('알겠어요. 다음에 다시 알려 드릴게요.') }
    }
  }

  // 07.1 에서 계획: 지금 본 곳이 없으면 서버에 마지막으로 저장한 곳으로 (아말피 예시 X)
  function svPlan() {
    const none = () => say('계획에 넣을 곳이 아직 없어요. 방송 보다가 “저기 어디야?” 하고 정보 저장해 주세요.')
    requestFeature('places').then(l => {
      const pl = ((l && l.places) || []).slice(-1)[0]; if (snapshot.s !== 'sv') return
      if (!pl) { none(); emit(); return }
      snapshot.prem = { kind: 'travel', place: pl, dish: null, ep: { places: [pl] }, result: null, loading: false, sent: null }; go('s12'); emit()
    }).catch(() => { none(); emit() })
  }
  // 12/20 말로 "여행 일정 짜 줘": 07.1 에서 '이 정보로 여행 계획' 누른 것과 같은 길 (svPlan 과 달리 어느 화면에서든). 저장한 곳이 없으면 안내만
  function tripVoice() {
    const none = () => say('저장해 둔 곳이 아직 없어요. 방송 보다가 “저기 어디야?” 하고 정보를 저장해 주세요.')
    if (!zapi) { none(); return }
    requestFeature('places').then(l => {
      const pl = ((l && l.places) || []).slice(-1)[0]
      if (!pl) { none(); emit(); return }
      snapshot.prem = { kind: 'travel', place: pl, dish: null, ep: { places: [pl] }, result: null, loading: false, sent: null }; go('s12'); emit()
    }).catch(() => { none(); emit() })
  }
  // 07.1 저장한 정보: 왼쪽 어느 칸에서든 → = 오른쪽 계획 카드, 계획에서 ← = 마지막에 고른 칸 (보던 정보로 계획)
  function svKey(k) {
    const g = grid(), id = focusedId(), at = x => g.flat().indexOf(x)
    if (snapshot.svMenu) {   // 펼친 목록 안: ↑↓ = 고르기, ← → = 닫기
      const n = svView(snapshot, null, mpPlace, mpHead).tags.length
      if (k === 'ArrowUp' || k === 'ArrowDown') snapshot.svMenuI = Math.min(n - 1, Math.max(0, (snapshot.svMenuI || 0) + (k === 'ArrowDown' ? 1 : -1)))
      else snapshot.svMenu = false
      return
    }
    if (k === 'ArrowRight' && id !== 'plan' && id !== 'sort') snapshot.f = at('plan')
    else if (k === 'ArrowLeft' && id === 'plan') snapshot.f = at('i' + (snapshot.svi || 0))
    else snapshot.f = moveFocus(g, snapshot.f, k)
    const now = focusedId(); if (/^i\d+$/.test(now)) snapshot.svi = +now.slice(1)
  }

  function back() {
    const s = snapshot.s; snapshot.toast = ''
    if (s === 's01b' && snapshot.q) { onbClear(); return }   // 찾은 목록이면 뒤로 = 전체 목록
    if (s === 's03') { if (snapshot.info) snapshot.info = false; else snapshot.s = backTo() }
    else if (s === 's12' && snapshot.gate) { const g = snapshot.gate; snapshot.gate = null; snapshot.s = g.from; snapshot.f = g.f; return }
    else if (s === 'ad' || s === 's00') { /* 갈 곳 없음 */ }
    else if (s === 's01') snapshot.s = 's00'
    else if (s === 's01b') snapshot.s = 's01'
    else if (s === 'fx') { if (snapshot.fx.preview) { snapshot.fx.preview = false; snapshot.f = 0; return } snapshot.s = snapshot.hist.pop() || 's03' }
    else if (s === 's04') snapshot.s = 's03'
    else if (s === 's05' || s === 's09') snapshot.s = 's04'
    else if (s === 's07') { if (snapshot.auto) { act('skip7'); return } snapshot.s = snapshot.fromZone ? 's03' : 's04' }
    else if (s === 's08') snapshot.s = 's07'
    else if (s === 'sub') snapshot.s = snapshot.hist.pop() || 'sv'
    else if (s === 's13') {   // 12/16 사용자: AI 결과에서 뒤로 = 방송이 아니라 직전 화면 (이용권·광고 단계는 건너뜀)
      if (snapshot.trip) { snapshot.trip = false; return }
      let to = snapshot.hist.pop(); while (to && ['s11', 's12', 's13', 'ad'].includes(to)) to = snapshot.hist.pop()
      snapshot.prem = null; snapshot.s = to || 's03'; snapshot.f = 0; if (snapshot.s === 's04') homeFocus(); return
    }
    else if (s === 'sv') {   // 12/16 2차 점검: 뒤로 = 연 곳(홈이면 홈). 예전엔 늘 My Point(10)로 가서 안 물어본 '찾는 중이에요'가 떴음
      if (snapshot.svMenu) { snapshot.svMenu = false; return }
      let to = snapshot.hist.pop(); while (to === 'sv' || to === 'sub') to = snapshot.hist.pop()
      snapshot.s = to || 's04'; snapshot.f = snapshot.s === 's10' ? 1 : 0; if (snapshot.s === 's04') homeFocus(); return
    }
    else if (s === 'mpp') { snapshot.plus = null; snapshot.s = snapshot.hist.pop() || 's03' }   // My Point+ → 연 곳(ZONE 기능 화면)
    else if ((s === 's12' || s === 's11') && snapshot.hist.includes('sv')) { while (snapshot.hist.length && snapshot.hist[snapshot.hist.length - 1] !== 'sv') snapshot.hist.pop(); snapshot.s = snapshot.hist.pop() || 'sv'; snapshot.f = 0; return }   // 07.1 에서 온 07.2 → 뒤로 = 07.1
    else if (s === 's10') { if (snapshot.mp && snapshot.mp.preview) { snapshot.mp.preview = false; snapshot.f = 0; return } snapshot.s = 's03' }
    else snapshot.s = BACK[s] || 's00'   // 아직 안 옮긴 화면: 옛 화면의 기본 갈 곳 (상황 따라 바뀌는 건 옮길 때 그대로)
    snapshot.f = 0
    if (snapshot.s === 's04') homeFocus()
  }

  // ── My Point+ (12/16 사용자: ZONE 안 유료 추가 기능 이름 통일). 결과 = data/plus.ts 시연 내용, 돈 문(gate) 지난 뒤 열림 ──
  function plusOpen(kind, o: any = {}) {
    // 12/16 사용자: 체험 순서 = 오늘 본 방송 (지금 방송 + 하루표에서 지금까지 나온 칸)
    const seen = () => [snapshot.prog, ...((ENG.day || []).slice(0, (ENG.now ?? 0) + 1).map(x => x && x.title)).reverse()].filter(Boolean)
    const view = kind === 'music' ? musicPlan(o.artist, o.concerts || []) : activityPlan(seen())
    snapshot.plus = { kind, view, sel: [0, 0], done: {}, sent: false }; go('mpp', 5); lastApi = view.note; emit()   // 처음 포커스 = 제휴 랜딩(p2)
  }
  function plusAct(id) {
    const p = snapshot.plus; if (!p) { snapshot.s = snapshot.hist.pop() || 's03'; snapshot.f = 0; return }
    const v = p.view
    if (id === 'tv') { snapshot.plus = null; snapshot.s = 's03'; snapshot.f = 0; return }
    if (id === 'send') { p.sent = true; const cd = v.card ? v.card(p.sel) : null; buddySend(v.shareTitle, v.share(p.sel), cd ? { ...cd, img: absPic(cd.img) } : undefined); lastApi = `My Point+ → LG 버디로 내 폰에 보냄 (중계 buddy.note) · ${v.note}`; return }
    if (/^[kj]\d$/.test(id)) { p.sel[id[0] === 'k' ? 0 : 1] = +id[1]; p.done.p2 = false; p.sent = false; return }   // 고르면 예매 버튼 글이 바뀜
    if (id === 'p2') {
      const c = v.cta(p.sel); p.done.p2 = true; say(c.say); lastApi = `My Point+ ‘${c.label}’ = 제휴사 랜딩 자리 (시연, 실제 예매·예약 없음)`
      if (c.sendNow) { p.sent = true; const cd = v.card ? v.card(p.sel) : null; buddySend(v.shareTitle, v.share(p.sel), cd ? { ...cd, img: absPic(cd.img) } : undefined); lastApi += ' · 예약 알림을 LG 버디로 내 폰에 보냄 (중계 buddy.note)' }
      return
    }
    const a = v.acts.find(x => x.id === id); if (!a) return
    p.done[id] = true; say(a.say); lastApi = `My Point+ ‘${a.label}’ = 연동 자리 (시연, 실제 알림·결제 없음)`
  }

  function home() {
    panel.closePanel(); snapshot.prem = null
    if (snapshot.s === 'ad') return
    const skipped = SETUP(snapshot.s); snapshot.toast = ''
    if (skipped) { if (!snapshot.genres.length) snapshot.genres = /^demo[2-9]$/.test(String(zapi || '')) ? [2, 3] : [0];   // 12/17: demo2 = 다른 취향(트로트·추억) → '같은 시간, 다른 편성표'
      snapshot.hist = [] }
    if (skipped && zapi && !ENG.plan) engine.start(false)   // 12/17 사용자: 설정을 건너뛰어도 예시(12/8) 말고 시연 날짜 편성을 받음
    homeFocus()
    if (skipped) say('처음 설정은 건너뛰었어요. 새로 고치면 다시 정할 수 있어요.')
    lastApi = '홈 버튼 = 서비스 홈 (webOS 홈 버튼과 다른 버튼)'
  }

  // 12/21 사용자 QA: 띠에서 고른 칸으로 이동. 아직 시작 안 한 실시간 방송 = 그 채널로 가서 지금 하는 방송을 틀고 '알림 예약해 드릴까요?' 팝업
  function bandGo(it) {
    const x: any = engItemOf(it[0], snapshot) || ENG.item[it[0]], n = x && Number(x.channel_number)
    if (x && n && engSrc(x) === 'live' && String(x.start) > engAt() && engine.tune(n, false) === true) {
      snapshot.rsv = { title: it[0], hm: engHm(x.start), n }; snapshot.f = -1
      lastApi = `띠에서 고른 실시간 방송 '${it[0]}' (${engHm(x.start)} 시작) → ${n}번 채널로 이동 + 알림 예약 묻기 (실제 알림 전송은 연동 몫)`; return
    }
    play(it[0], snapshot.fromZone); lastApi = `띠에서 고른 방송 '${it[0]}' 으로 이동 (채널 ▲▼ 아님)`
  }
  // k = 키보드 이름 (ArrowUp … Enter · Escape · Home)
  function key(k) {
    if (!['Escape', 'Home', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return false
    if (snapshot.off) { snapshot.off = false; emit(); return true }   // 꺼 둔 화면: 아무 버튼 = 다시 켜기
    if (snapshot.op) { snapshot.op = 0; emit(); return true }     // 12/16 오프닝: 아무 버튼 = 건너뛰고 이지 TV 홈
    if (!snapshot.info) snapshot.bi = -1
    if (snapshot.rsv) {   // 알림 예약 팝업: 확인 = 예약, 그 밖의 버튼 = 닫기
      const r = snapshot.rsv; snapshot.rsv = null
      if (k === 'Enter') { snapshot.rsvDone = [...(snapshot.rsvDone || []), r.title]; say(`알림을 예약했어요. ${r.hm}에 ‘${r.title}’이 시작하면 알려 드릴게요.`) }
      emit(); return true
    }
    voiceUntil = 0; speech.drop()   // 버튼을 누르면 말 대답 차례 끝 (버튼 결과는 읽지 않음, 늦게 온 대답 소리도 버림)
    if (snapshot.panel && panel.key(k)) { emit(); return true }   // 판이 열려 있으면 판이 받음 (홈은 판을 닫고 원래 길로)
    if (snapshot.ff) { engine.ffKey(k); return true }                 // 빨리 감기 전/후 판: 확인 = 바뀐 편성으로, 뒤로·홈 = 닫기
    if (snapshot.wsug && snapshot.s === 's03' && (k === 'Enter' || k === 'Escape')) return engine.sugAnswer(k === 'Enter')   // 12/15: 직접 시청 제안 띠 — 확인 = 틀기, 뒤로 = 그대로
    if (k === 'Enter') {   // 방송 중 확인 두 번 빠르게(0.3초 안) = 나의 ZONE 사이드 드로어
      const now = Date.now(), quick = now - lastConfirmAt < OK2 && lastConfirmScreen === 's03'; lastConfirmAt = quick ? 0 : now; lastConfirmScreen = snapshot.s
      if (quick) {
        if (snapshot.s === 's03') { snapshot.info = false; panel.openDrawer(); lastApi = '방송 중 ZONE 사이드 드로어 (확인 두 번) = 피그마 04 · 목록 = GET /api/zones/{senior_id}' }
        emit(); return true
      }
    }
    if (k === 'Escape') back()
    else if (k === 'Home') home()
    else if (snapshot.s === 'fx' && featuresController.fxKey(k, focusedId())) return true
    // 12/21 사용자 QA: 띠가 떠 있을 때 ◀▶ 로 다음 방송 칸을 고르고 확인 = 그 방송으로 (고른 칸이 없으면 확인은 옛 동작)
    else if (infoOn() && (k === 'ArrowLeft' || k === 'ArrowRight' || (k === 'Enter' && (snapshot.bi ?? -1) >= 0)) && bandAll(snapshot).length && (snapshot.f < 0 || focusedId() === 'noop')) {
      const its = bandAll(snapshot), cur = snapshot.bi ?? -1
      if (k === 'Enter') { const it = its[cur]; if (it) bandGo(it) }
      else snapshot.bi = Math.max(0, Math.min(its.length - 1, cur + (k === 'ArrowRight' ? 1 : -1)))
    }
    else if (infoOn() && (snapshot.f < 0 || focusedId() === 'noop')) { if (k === 'Enter') snapshot.info = false; else snapshot.f = bandChanged(snapshot) ? -1 : 0 }
    else if (k === 'Enter') { if (snapshot.s === 's03' && !snapshot.info) snapshot.info = true; else act(focusedId()) }
    else if (snapshot.s === 's03' && !snapshot.info) snapshot.info = true
    else if (snapshot.s === 'sv') svKey(k)
    else if (snapshot.s === 's04' && k === 'ArrowDown' && ['watch', 'sched'].includes(focusedId()) && grid().flat().some(x => /^z/.test(x))) snapshot.f = grid().flat().findIndex(x => /^z/.test(x))   // 12/15 사용자: 아래 = 나의 ZONE 첫 칸 바로 (작은 '전체보기'는 ZONE 칸에서 위로)
    else if (snapshot.s === 's04' && k === 'ArrowUp' && ['watch', 'sched'].includes(focusedId())) snapshot.f = grid().flat().indexOf('nmic')   // 위 = 프로그램 검색하기 먼저, → 하면 이어서 보기
    else if (snapshot.s === 's04' && k === 'ArrowDown' && ['resume', 'nmic'].includes(focusedId())) snapshot.f = grid().flat().indexOf('watch')   // 맨 위 줄에서 아래 = 지금 시청하기
    else snapshot.f = moveFocus(grid(), snapshot.f, k)
    emit()
    infoArm()   // 키를 누를 때마다 정보 띠 숨김 시간을 다시 잼
    return true
  }

  // 01-2 찾기: 서버가 있으면 그 주 편성표의 실제 프로그램(제목·출연자·장르), 없으면 예시 목록의 제목만
  async function onbFind(text, fromVoice = false, jump = false) {
    text = String(text).trim(); if (!text) { onbClear(); emit(); return }
    const was = focusedId(), keep = () => { const i = grid().flat().indexOf(was); snapshot.f = i >= 0 ? i : 0 }   // 목록 모양이 바뀌어도 포커스 칸 유지
    const tok = ++searchRequestId; snapshot.q = { text, list: (snapshot.q && snapshot.q.list) || [], say: '찾는 중이에요…', busy: true }; keep(); emit()
    let list, answer
    if (zapi) {
      try {
        const r = await fetchJson(`/api/zones/${enc(zapi)}/tv/setup/search?q=${enc(text)}`)
        list = r.programs.map(x => { const n = engShort(x.title); seriesKeys[n] = x.series_key; return [n, x.thumb ? `https://i.ytimg.com/vi/${enc(x.thumb)}/mqdefault.jpg` : 'village', /^출연/.test(x.why) ? x.why : (x.genres || [])[0] || ''] })
        answer = r.say; lastApi = `GET /api/zones/${zapi}/tv/setup/search?q=${text} → 낱말 [${r.words.join(', ')}] · ${r.programs.length}개 (편성표 ${r.date_from}~${r.date_to}, 제목·출연자·장르)`
      } catch (e) { list = []; answer = '지금은 찾지 못했어요. 목록에서 방향키로 고르시거나 ‘건너뛰기’를 누르셔도 돼요.'; lastApi = `…/tv/setup/search 실패: ${e.message}` }
    } else {
      const ws = onbWords(text), seen = new Set()
      list = ws.length ? programsByGenre.flatMap((l, gi) => l.map(([t, k]) => [t, k, GEN[gi][0]])).filter(([t]) => {
        const f = t.replace(/\s/g, '').toLowerCase()
        if (seen.has(t) || !ws.every(w => f.includes(w))) return false
        seen.add(t); return true
      }) : []
      answer = !ws.length ? '찾을 프로그램 이름을 말씀해 주세요. 예: “동물농장”' : list.length ? `‘${ws.join(' ')}’ 프로그램을 ${list.length}개 찾았어요. 보신 걸 골라 주세요.` : `‘${ws.join(' ')}’ 프로그램을 못 찾았어요. 다른 이름으로 말씀해 보세요.`
      lastApi = '서버 없이 연 화면: 고정 예시 목록의 제목만 찾음 (서버로 열면 편성표 1주치 제목·출연자·장르)'
    }
    if (tok !== searchRequestId || snapshot.s !== 's01b') return
    list.forEach(([t]) => searchResults.add(t))
    snapshot.q = { text, list, say: answer, busy: false }; snapshot.pTop = 0; keep()
    if (jump || fromVoice) snapshot.f = list.length ? grid()[0].length : 0   // 말로 찾았거나 Enter 면 첫 카드로
    snapshot.toast = ''
    emit()
    if (fromVoice) { if (Date.now() < voiceUntil) speech.out(answer); reply({ heard: text, status: 'do', say: answer }) }
  }
  // 처음 설정 2단계에서 한 말: 건너뛰기 · 다 골랐어 · 전체 목록 · 그 밖엔 모두 찾기
  function onbVoice(text) {
    voiceUntil = Date.now() + 8000
    const t = squash(text)
    const done = (r = '') => { emit(); reply({ heard: text, status: 'do', say: snapshot.toast || r }) }
    if (/^(건너뛰|넘어가|없어)/.test(t)) { act('skip'); return done() }
    if (/^(다골랐|다음|이제됐|됐어|만들어)/.test(t)) { act('next'); return done() }
    if (/^(전체|처음목록|다보여|목록|검색(지워|취소))/.test(t)) { onbClear(); return done('전체 목록으로 돌아왔어요.') }
    return onbFind(text, true)
  }
  // 폰 리모컨에서 말한 글자. 지금은 01-2 찾기만 (나머지 음성 명령은 음성 화면을 옮길 때)
  function voice(text, alts = []) {
    snapshot.op = 0   // 오프닝 중 말하면 오프닝 닫고 그대로 처리
    text = String(text || '').trim(); if (!text) return false
    if (snapshot.off) { snapshot.off = false; emit(); return true }   // 꺼 둔 화면: 말을 걸면 다시 켜짐
    if (snapshot.panel && panel.voice(text)) { emit(); return true }
    if (snapshot.s === 's01b') { onbVoice(text); return true }   // 처음 설정 2단계에선 말 = 프로그램 찾기 (음성 명령 API 안 거침)
    voiceText(text, alts)
    return true
  }
  // 마우스 휠로 01-2 카드 줄 넘기기 (포커스 카드가 안 보이면 보이는 칸으로)
  function wheel(down) {
    // 12/18 사용자: 처음 설정 1단계(장르)도 마우스 휠로 내려가게 (전엔 2단계만)
    const one = snapshot.s === 's01'; if (!one && snapshot.s !== 's01b') return
    const pre = one ? 'g' : 'p', key = one ? 'gTop' : 'pTop'
    const n = one ? GEN.length : onbList(snapshot, programsByGenre).length, rows = Math.ceil(n / ONB_COLS); if (rows <= ONB_ROWS) return
    snapshot[key] = Math.max(0, Math.min(rows - ONB_ROWS, (snapshot[key] || 0) + (down ? 1 : -1)))
    const id = focusedId(), r = id && id[0] === pre ? Math.floor(+id.slice(1) / ONB_COLS) : -1
    if (r >= 0 && (r < snapshot[key] || r >= snapshot[key] + ONB_ROWS)) snapshot.f = grid()[0].length + Math.min(n - 1, snapshot[key] * ONB_COLS + (+id.slice(1) % ONB_COLS))
    snapshot = { ...snapshot }; listeners.forEach(fn => fn(state()))   // 스크롤은 포커스 줄 맞춤(scrollCards)을 건너뜀
  }

  // 12/17 녹화: 홈 '저장한 정보 2개'인데 들어가면 3/3 → 홈이 서버 목록(2~16초)을 받기 전 예시 개수를 보여 줌. 켜자마자 미리 받아 둠
  svLoad()
  // 서버가 있으면 01-2 후보 = 그날 편성표에 있는 프로그램 (그 프로그램 공식 유튜브 썸네일)
  if (zapi) fetchJson(`/api/zones/${enc(zapi)}/tv/setup?per=16`).then(r => {
    r.genres.forEach(g => {
      const i = GEN.findIndex(x => x[0] === g.label); if (i < 0) return
      programsByGenre[i] = g.programs.map(x => { const n = engShort(x.title); seriesKeys[n] = x.series_key; return [n, x.thumb ? `https://i.ytimg.com/vi/${enc(x.thumb)}/mqdefault.jpg` : 'village'] })
    })
    if (SETUP(snapshot.s)) emit()
  }).catch(() => {})

  function state() {
    return { screen: snapshot.s, screenName: NAMES[snapshot.s] || snapshot.s, focus: focusedId() || null, focusIndex: snapshot.f, grid: grid(), program: snapshot.prog, fromZone: snapshot.fromZone, infoShown: snapshot.info,
      volume: snapshot.vol, channel: snapshot.tuned && snapshot.tuned[1] === snapshot.prog ? snapshot.tuned[0] : (CH.find(c => c[2] === snapshot.prog) || [null])[0], toast: snapshot.toast || null, lastApi: lastApi || null, ported: PORTED.includes(snapshot.s),
      // 옛 state() 와 같은 칸: 말 예시 목록 · 지금 나오는 시연용 대체 영상 (03 에서만. 옛 화면처럼 이때 영상을 골라 둠 → 영상 순서가 옛 화면과 같음)
      voice: VOICE.map(v => v[0]), video: videoState() }
  }
  function videoState() {
    const v = snapshot.s === 's03' ? pickVideo(snapshot.prog, curTheme(snapshot)) : null
    if (!v) return null
    const y = ytNow()
    return { id: v.id, zone: v.zone, title: v.title, playing: !!(y && y.playing), notice: DV.notice }
  }

  return {
    key, voice, wheel, onbFind, endShow, say: sayText, VOICE: VOICE.map(v => v[0]),
    fx: featuresController, panel, side, channel: n => tune(Number(n)), albumAdd, buddyGot, buddyRetry, shotDone,
    setVolHook(fn) { volHook = fn }, setYtHook(fn) { ytNow = fn },
    fromVoice(r, text) { asVoice(() => zoneVoice(r), text); emit() },   // 다른 창의 {tvVoice: 응답}
    speak(text) { asVoice(null, text); emit() },                          // 대답만 ({speak} · {tvSpeak})
    // 확인용: 화면 바로 열기 (옛 화면 비교 도구가 서버 없이 못 가는 화면 11~13·광고를 볼 때)
    goto(s) { if (s === 's06') { play(zoneOf(snapshot).items[0][0], true); emit(); return } snapshot.s = PORTED.includes(s) ? s : 's04'; snapshot.f = 0; if (s === 'ad') snapshot.ad = 3; if (s === 'mpp' && !snapshot.plus) { const view = /activity/.test(String(globalThis.location && location.hash)) ? activityPlan() : musicPlan('임영웅'); snapshot.plus = { kind: view.kind, view, sel: [0, 0], done: {}, sent: false }; snapshot.f = 5 } emit() },   // 주소로 바로 열면 시연 예시(최애 모음)
    // 주소 #/zone/{key} 로 바로 들어올 때 (12/15: 화면마다 주소). 홈 ZONE 카드와 같음 = 그 ZONE 첫 칸 바로 재생
    playZone(key) {
      if (key === 'new') { if (!snapshot.added) return false; snapshot.zone = 'new' } else { const zi = ZONES.findIndex(z => z.key === key); if (zi < 0) return false; snapshot.zone = null; snapshot.zi = zi }
      play(zoneOf(snapshot).items[0][0], true); emit(); return true
    },
    setSpeakHook(h) { speech = h }, speech: on => (on == null ? speech.on() : speech.set(on)),
    setBuddy(fn) { buddyPost = fn }, setCaptionHook(fn) { capHook = fn },
    zapiOn: !!zapi,
    video: () => (snapshot.s === 's03' || snapshot.s === 's10' ? pickVideo(snapshot.prog, curTheme(snapshot)) : null),
    toast(t) { snapshot.toast = t; emit() },
    // 12/14 사용자: 폰으로 말하는 동안 TV 아래 자막 바에 들리는 대로 실시간 (done = 손 뗌 → 4초 뒤 사라짐)
    hearing(text, done) { if (speech.listening) speech.listening(!done); clearTimer(hearT); snapshot.hear = text || !done ? { text, done } : null; if (done) hearT = setTimer(() => { snapshot.hear = null; emit() }, 4000); emit() },
    opening(kind: number | boolean) { snapshot.op = kind === true ? 1 : Number(kind) || 0; emit() },   // 12/16 오프닝 켜기(시안 번호)·끄기 (main.tsx 가 처음 열 때만 켬, 테스트는 꺼진 채)
    refresh() { emit() },   // 바깥에서 그림이 바뀌었을 때 (유튜브 큰 썸네일 등)
    // 마우스로 칸 누르기 (옛 tv click): 그 칸으로 포커스 옮기고 실행
    click(id) { const i = grid().flat().indexOf(id); if (i >= 0) snapshot.f = i; act(id); emit() },
    reset() { dropMade(); resetEng(); engine.reset(); snapshot = createInitialState(); lastApi = ''; emit() },
    judgeBase: () => engine.baseline(), fastForward: () => engine.fastForward(), fastForwardUndo: () => engine.ffUndo(), tasteDemo, tick: () => engine.tick(),
    onReply(fn) { sendVoiceReply = fn },
    state,
    view: () => snapshot,
    cards: () => (snapshot.s === 's01' ? GEN.map(([t, k], i) => [t, k, '', i]) : onbList(snapshot, programsByGenre)),
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    zapi,
  }
}
