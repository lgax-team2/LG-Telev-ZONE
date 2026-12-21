import { withFeatureControls } from './types.ts'
// ZONE 기능 화면(fx): 옛 확인 화면 index.html 의 FX · openFx · fxLoad · fx* 불러오기 · fxGrid · fxAct 와 flows.js 의 감싸기
// (한 ZONE 것만 · 첫 칸에 없으면 다음 방송 · 인분 ◀▶ · 보내기 창 고르기)를 옮긴 것. 화면 모양은 screens/Fx.jsx.
// 결과는 서버(backend/app/zone/features_api.py)가 준 것만. 서버 없이 열면 '서버 없이 연 화면' 안내.
import { picOf } from '../data/art.ts'
import { THEME_OF } from '../data/demo.ts'
import { ENG } from './eng.ts'
import { enc } from './server.ts'
import { SV_FULL_SAY,svFull } from './saved.ts'
import { type DexCard,DEX_SAMPLE } from '../data/dex.ts'
import { LOVE_SAMPLE } from '../data/love.ts'

export const CULTURE = ['유적', '전시', '공연장', '박물관', '미술관']
export const WD = '일월화수목금토'
export const md = s => { const d = new Date(s); return `${d.getMonth() + 1}월 ${d.getDate()}일` }
export const hm = s => { const d = new Date(s); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
export const ampm = t => { const d = new Date(t), h = d.getHours(), m = d.getMinutes(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}` }
const eul = t => { const context = String(t).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0); return (context - 0xAC00) % 28 ? '을' : '를' }
const SERVINGS = [1, 2, 3, 4, 6]
export const PLAN_LABEL = '여행 계획 짜기 ✦'
// My Point+ = ZONE 안 유료 추가 기능 (12/16 사용자 이름 통일). ✦ = 유료 표시
export const PLUS_MUSIC = 'My Point+ AI 최애 모음 ✦'
export const PLUS_ACTIVITY = 'My Point+ AI 체험 예약 ✦'
export const PLUS_DEX = 'My Point+ AI 동식물 도감 ✦'
// 동식물 도감 (12/21 사용자: 기본은 그냥 앨범, 유료는 '포켓몬 도감 채우는 느낌'). 실제 인식 X = 우리가 넣어 둔 정답(샘플 15종)으로 칸이 채워짐
const DEX_START = ['jindo', 'azalea', 'cat']
// 12/21 사용자: 앨범·도감 사진은 새로고침하면 비워짐 → 브라우저(localStorage)에 안 남김. 예전에 남은 것도 지움
for (const k of ['tz_dex', 'tz_dex_extra', 'tz_dex_pic', 'tz_album']) try { localStorage.removeItem(k) } catch { /* 저장소 없음 */ }
export const DEX_FOUND: string[] = [...DEX_START]
// 12/21: 찍어 보낸 사진(작게 줄인 것)을 칸마다 기억 + 도감에 없던 종은 새 칸(최대 8)
export const DEX_PIC: Record<string, string> = {}
export const DEX_EXTRA: DexCard[] = []
export const dexAll = () => [...DEX_SAMPLE, ...DEX_EXTRA]
export const dexGot = () => DEX_FOUND.length + DEX_EXTRA.length
const dexKeep = () => { /* 이번 화면에서만 (새로고침하면 비워짐) */ }
// 사진 줄이기 (CloudFront 본문 8KB 제한 → 보낼 것 ≈5.5KB 아래 · 칸에 보일 것 320px). DOM 없으면(테스트) null
function dexShrink(src, side, cap) {
  return new Promise(res => {
    try {
      const im = new Image(); im.onerror = () => res(null)
      im.onload = () => { try { const r = Math.min(1, side / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = Math.round(im.width * r); cv.height = Math.round(im.height * r); cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); let q = 0.7, out = cv.toDataURL('image/jpeg', q); while (cap && out.length > cap && q > 0.25) { q -= 0.1; out = cv.toDataURL('image/jpeg', q) } res(cap && out.length > cap ? null : out) } catch { res(null) } }
      im.src = src
    } catch { res(null) }
  })
}

// 우리 집 동물 앨범: 가족이 보낸 사진 (시연 = 폰 리모컨 '사진 보내기' → 중계 buddy.photo)
export const ALBUM: { src: string; from: string; note: string; at: string }[] = []

// ZONE 기능 요청의 시각 = 엔진 하루표 시각을 10분 단위로 내림 (12/16 사용자 '기능 3초 안': 켤 때 미리 받은 답을 같은 열쇠로 다시 씀. 매분 바뀌면 미리 받기가 헛됨)
export const fxAtQ = () => {
  const at = ENG.plan && ENG.plan.at ? String(ENG.plan.at) : ''
  if (!at) return ''
  const m = at.match(/^(.*T\d\d:)(\d)\d(.*)$/), q = m ? `${m[1]}${m[2]}0:00` : at
  return `?date=${ENG.plan.date}&at=${enc(q)}`
}

export function makeFx(c) {
  const st = () => c.st()
  // 엔진 하루표의 날짜·시각 (없으면 방송 시각을 모름 → 지금 방송인지 판단 안 함)
  const fxAt = fxAtQ
  const fullOf = t => t

  const FX = [
    { key: 'food', short: '레시피', name: '오늘 방송 음식 · 우리 집 레시피', zone: 'food', titles: ['한국인의 밥상', '백반기행', '요리 대결 서바이벌'], load: t => fxFood(t) },
    { key: 'travel', short: '여행 지도', name: '방송 속 그곳 · 가고 싶은 곳 지도', zone: 'travel', titles: ['동네 한 바퀴', '걸어서 세계속으로'], load: t => fxPlaces(t, 'travel') },
    { key: 'memory', short: '최애·공연', name: '나의 최애 모음 · 공연 소식', load: () => fxMemory() },
    { key: 'culture', short: '취미', name: '따라 해 보는 취미 가이드', zone: 'culture', titles: ['주말 텃밭 교실', '클래식 산책', '손으로 만드는 하루'], load: t => fxHobby(t) },
    { key: 'note', short: '문화 탐방', name: '문화 탐방 수첩 · 방송 속 유적·전시', titles: ['역사저널 그날', '동네 한 바퀴'], load: t => fxPlaces(t, 'culture') },
    { key: 'animal', short: '동물 앨범', name: '우리 집 동물 앨범 · 동식물 도감', load: () => fxAnimals() },
    // 응원·운동은 숨김 → 그 ZONE 에서 열었을 때만 그 탭 하나가 더 보임
    { key: 'sports', short: '팬 캘린더', name: '응원 팀 팬 캘린더', hidden: true, load: () => fxFan() },
    { key: 'exercise', short: '운동 기록', name: '운동 방송 · 이번 주 도장', hidden: true, load: () => fxExercise() },
    { key: 'love', short: '인물 관계도', name: '사랑 · 인물 관계도', hidden: true, load: () => fxLove() },
  ]
  const fxTabs = () => FX.map((_, i) => i).filter(i => !FX[i].hidden || (st().fx && st().fx.tab === i))
  // solo = 한 기능만 (12/11 사용자: ZONE 기능은 그 ZONE 것 하나만, 탭 줄 없음)
  function openMusic(items?: string[], solo = false) {
    Promise.all([c.zf('concerts'), c.zf('prefs')])
      .then(([con, pref]) => c.plus('music', { artist: (pref.artists || [])[0] || (con.artists || [])[0] || '', concerts: con.concerts || [] }))
      .catch(() => { openFx('memory', items, () => {}, solo) })   // 서버가 안 되면 예전 ZONE 기능 화면(안내)으로
  }
  function openFx(zoneKey?: string, items?: string[], then?: (view: unknown) => void, solo = false) {
    const k = String(zoneKey || '').split('+')[0], i = FX.findIndex(t => t.key === k)
    // 12/16 사용자: 추억(가수) = 공연 고르기·자리·예매 화면(My Point+ 최애 모음)이 기본. 일정 보여 주는 게 좋다고 함 → 돈 문 없이 바로
    if (k === 'memory' && !then) { openMusic(items, solo); return }
    // 12/16 사용자: 배움 '어디 나도 한번 해볼까!' = 취미 가이드 대신 체험 예약 화면(파크골프·스크린골프·아쿠아로빅, 순서 = 오늘 본 방송)이 바로
    if (k === 'culture' && !then) { c.plus('activity'); return }
    solo = solo || i >= 0
    const s = st()
    s.fx = { tab: Math.max(0, i), ti: 0, items: items || [], view: null, preview: false, tok: 0, then, solo, fromProg: ['s03', 's10'].includes(s.s), sent: false }
    c.go('fx', solo ? 0 : Math.max(0, fxTabs().indexOf(Math.max(0, i)))); fxLoad()
  }
  function fxTitles(t) { const f = st().fx; return t.titles ? [...new Set([...f.items.filter(x => THEME_OF[x] === t.zone || t.titles.includes(x)), ...t.titles])] : [] }
  const fxTitle = () => { const f = st().fx, list = fxTitles(FX[f.tab]); return list.length ? list[f.ti % list.length] : '' }
  const watching = t => st().fx.items.includes(t)
  // 방송이 여러 개인 기능은 늘 '다른 방송 보기' 를 맨 끝에
  function fxMore(v) {
    const f = st().fx
    if (fxTitles(FX[f.tab]).length > 1 && !(v.acts || []).some(a => a[0] === '다른 방송 보기 ›')) v.acts = [...(v.acts || []), ['다른 방송 보기 ›', () => { f.ti++; fxLoad() }]]
    return v
  }
  const fxFix = () => { if (st().f >= c.grid().flat().length) st().f = 0 }
  function fxLoad() {
    const f = st().fx, t = FX[f.tab], title = fxTitle(), tok = ++f.tok
    f.view = { kind: 'msg', lines: ['불러오는 중이에요…'], acts: [] }; f.preview = false
    Promise.resolve().then(() => t.load(title)).then(v => {
      if (st().fx !== f || f.tok !== tok) return
      f.view = fxMore(v); if (v.note) c.api(v.note); fxFix(); c.emit()
      if (f.then) { const fn = f.then; f.then = null; fn(v) }
    }).catch(e => { if (st().fx === f && f.tok === tok) { f.view = fxMore({ kind: 'msg', lines: [e.message], acts: [] }); fxFix(); c.emit() } })
  }
  function fxRun(fn, after = undefined) {
    const f = st().fx, tok = ++f.tok
    if (!f.preview) { f.view = { kind: 'msg', lines: ['불러오는 중이에요…'], acts: [] }; c.emit() }   // 보내기 창에서 인분을 바꿀 땐 창을 그대로 두고 바꿈
    fn().then(v => { if (st().fx === f && f.tok === tok) { f.view = fxMore(v); if (v.note) c.api(v.note); if (after) after(v); fxFix(); c.emit() } })
      .catch(e => { if (st().fx === f && f.tok === tok) { f.view = fxMore({ kind: 'msg', lines: [e.message], acts: [] }); c.emit() } })
  }
  // ZONE 에서 열면 그 기능 결과가 바로 → 첫 칸에 음식·곳이 없으면 다음 칸으로 (flows.js firstHit)
  const firstHit = (fn, ok) => async (t, ...rest) => {
    const f = st().fx, v = await fn(t, ...rest)
    if (!f || !f.solo || ok(v)) return v
    const list = fxTitles(FX[f.tab])
    for (let k = 1; k < list.length; k++) { const i = (f.ti + k) % list.length, w = await fn(list[i], ...rest); if (ok(w)) { f.ti = i; return w } }
    return v
  }
  const byTitle = e => /^제목에 나온/.test(((((e && (e.places || [])[0]) || (e && (e.dishes || [])[0]) || {}).sources || [])[0] || {}).title || '')
  const none = (name, r, v) => ({ kind: 'msg', lines: [`‘${name}’`, r.label], acts: [], note: v.note })

  // 요리: 방송 음식을 고르게 하지 않고 첫 음식 레시피를 바로 (식구 수 인분). 다른 음식·인분은 아래 버튼
  // 12/17 레드팀: 방송 회차 정보를 처음 찾는 방송은 서버가 1분 넘게 붙잡혀 '불러오는 중이에요…'에서 멈춤 →
  // 칸 영상 설명에 나온 음식(video_id)은 서버가 바로 답함. 그래도 6초 넘으면 못 찾았다고 (서버는 뒤에서 마저 찾아 다음엔 바로)
  const FOOD_WAIT = 6000
  const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('늦음')), ms))])
  const fxFood = firstHit(async t => {
    t = fullOf(t)
    const vid = c.vid ? c.vid(t) : null, u = `where?title=${enc(t)}&theme=food${vid ? '&video_id=' + enc(vid) : ''}`   // 12/17: 영상 설명에 나온 음식이 있으면 서버가 바로
    let e
    // 12/17 사용자: 모르면 제철 요리로 넘기지 말고(어르신이 더 잘 아심) 방송에 나온 요리를 찾아냄 → 못 찾으면 그렇다고만
    const seasonal = why => ({ kind: 'msg', lines: [`‘${t}’`, '이 방송에 나온 요리를 아직 찾지 못했어요. 다른 요리 방송에서 다시 눌러 주세요.'], acts: [], note: why })
    try { e = await within(c.zf(u), FOOD_WAIT) } catch { return seasonal(`GET …/features/${decodeURIComponent(u)} 6초 넘음`) }
    const note = `GET …/features/${decodeURIComponent(u)} → ${e.status}`
    if (!e.dishes.length) return seasonal(`${note} · 음식 없음`)
    return fxRecipe(e.dishes[0].name, e.program_id, 0, { e, title: t, note })
  }, v => v && v.kind !== 'msg')
  const SEND_PICK = ['list']   // 보내기 창에서 마지막으로 고른 것 (인분을 바꿔 다시 불러도 유지)
  function pickSend(v, i) { const o = (v.sendOpts || [])[i]; if (!o) return; v.sendPick = i; v.share = o.text; v.shareTitle = o.title; SEND_PICK[0] = o.id }
  async function fxRecipe(dish, pid, n, ctx) {
    const r = await c.zf('recipe', { method: 'POST', body: { dish, program_id: pid, ...(n ? { servings: n } : {}) } })
    const p = picOf(r.image, 'dish_table'), next = { 1: 2, 2: 4 }[r.servings] || 1, v = withFeatureControls({ kind: 'recipe', r, pic: p, ex: p.ex, page: 0, acts: [] })
    const t = ctx && ctx.title, others = ctx ? ctx.e.dishes.filter(d => d.name !== dish).slice(0, 1) : []
    v.why = t ? `${watching(t) ? '지금 보신' : '요즘 방송'} ‘${t}’ 음식을 ${n ? '' : '우리 집 식구 수에 맞춰 '}${r.servings}인분으로 정리했어요` : `${r.servings}인분으로 정리했어요`
    if (r.steps.length > 3) v.acts.push(['다음 순서 ›', () => { v.page = (v.page + 1) % Math.ceil(r.steps.length / 3); c.emit() }])
    others.forEach(d => v.acts.push([`${d.name} 보기`, () => fxRun(() => fxRecipe(d.name, pid, n, ctx))]))
    v.acts.push([`${next}인분으로 바꾸기`, () => fxRun(() => fxRecipe(dish, pid, next, ctx))])
    v.share = r.share_text; v.shareLabel = '장보기 목록 내 폰으로 보내기'; v.shareTitle = `${r.dish} 장보기 목록`
    // 스마트 가전: TV → 버디로 내 폰 → 폰의 LG ThinQ 앱 → 가전 (연동 자리)
    v.lg = ['스마트 가전으로 요리하기', { kind: 'thinq', appliance: r.appliance || '', send: { title: `${r.dish} 레시피`, label: '레시피 내 폰으로 보내기',
      text: [`[레시피] ${r.dish} ${r.servings}인분`, '재료: ' + r.ingredients.map(i => `${i.name} ${i.amount}`).join(', '), ...r.steps.map((x, i) => `${i + 1}. ${x}`)].join('\n') } }]
    v.note = `${ctx ? ctx.note + ' → ' : ''}POST …/features/recipe {dish: ${dish}${n ? ', servings: ' + n : ''}} → 일반 요리법 + 장보기 문구`
    // flows.js: 요리법이 없으면 안내 · 인분 ◀▶ · 보내기 창에서 장보기 목록/레시피 고르기
    if (!r.steps.length) return none(dish, r, v)
    v.args = { dish, pid, ctx }
    const rec = v.lg[1].send
    v.sendOpts = [{ id: 'list', label: '장보기 목록', title: v.shareTitle, text: v.share }, { id: 'recipe', label: '레시피', title: rec.title, text: rec.text }]
    v.sendPick = Math.max(0, v.sendOpts.findIndex(o => o.id === SEND_PICK[0])); pickSend(v, v.sendPick)
    if (ctx && byTitle(ctx.e)) v.why = `제목에 나온 ‘${dish}’${eul(dish)} ${r.servings}인분으로 정리했어요`
    return v
  }
  // 여행·문화 탐방: 방송 속 장소 카드(확인 = 담기) + 오른쪽에 내가 모은 곳
  const fxPlaces = firstHit(async (t, theme) => {
    t = fullOf(t)
    const u = `${theme === 'culture' ? 'culture-note' : 'where'}?title=${enc(t)}&theme=${theme}`
    const [e, mine] = await Promise.all([c.zf(u), c.zf('places')])
    const have = new Set(mine.places.map(p => p.name)), fall = theme === 'culture' ? 'place_fortress' : 'place_seaside'
    const cards = e.places.slice(0, 2).map(p => ({ p, pic: picOf(p.image, fall), saved: have.has(p.name) }))
    const v = withFeatureControls({ kind: 'places', theme, e, cards, mine: mine.places, ex: cards.some(x => x.pic.ex), acts: [],
      why: cards.length ? `${watching(t) ? '지금 보신' : ''} ‘${e.title}’ ${md(e.air_date)} 방송에 나온 곳이에요. 확인을 누르면 ${theme === 'culture' ? '탐방 수첩에' : '가고 싶은 곳에'} 담겨요`.trim() : e.say,
      note: `GET …/features/${decodeURIComponent(u)} → ${e.status} · GET …/features/places (${mine.places.length}곳)` })
    v.pick = cards.map(x => () => fxRun(async () => {
      if (!x.saved && svFull(st(), mine.places, x.p.name)) { c.say(SV_FULL_SAY); return fxPlaces(t, theme) }
      if (!x.saved) await c.zf('places', { method: 'POST', body: { name: x.p.name, program_id: e.program_id } })
      c.say(x.saved ? `‘${x.p.name}’${eul(x.p.name) === '을' ? '은' : '는'} 이미 담아 두셨어요.` : `‘${x.p.name}’${eul(x.p.name)} ${theme === 'culture' ? '탐방 수첩에' : '가고 싶은 곳에'} 담았어요.`)
      return fxPlaces(t, theme)
    }))
    v.acts.push([theme === 'culture' ? '내 탐방 수첩 보기 ›' : '내가 담은 곳 모아 보기 ›', () => fxRun(() => fxSaved('', theme))])
    if (theme !== 'culture') v.acts.push(['나들이 계획 짜 주기 ›', () => fxRun(() => fxOuting())])
    v.share = mine.share_text; v.shareLabel = '담은 곳 내 폰으로 보내기'; v.shareTitle = '가고 싶은 곳'
    if (cards.length) v.lg = ['LG Travel+로 여행 영상 보기', { kind: 'travel', place: cards[0].p, pic: cards[0].pic }]
    if (cards.length && byTitle(e)) v.why = `영상 제목에 나온 곳이에요. 확인을 누르면 ${theme === 'culture' ? '탐방 수첩에' : '가고 싶은 곳에'} 담겨요`
    // 12/11 사용자: 여행 계획 짜기 = 유료 (예전 무료 '나들이 계획 짜 주기 ›' 자리) → 이용 방법(12) → 결과(13)
    if (cards.length && theme === 'travel') v.acts = [[PLAN_LABEL, () => c.gate('여행 계획 짜기', () => c.travelPlan(v))], ...v.acts.filter(a => !/^나들이 계획/.test(a[0]))]
    return v
  }, v => v && v.cards && v.cards.length)
  async function fxSaved(head = '', theme = '') {
    theme = theme || (FX[st().fx.tab].key === 'note' ? 'culture' : 'travel')
    const r = await c.zf('places'), list = theme === 'culture' ? r.places.filter(p => CULTURE.includes(p.kind)) : r.places
    const fall = theme === 'culture' ? 'place_fortress' : 'place_seaside', tiles = list.slice(-6).map(p => ({ p, pic: picOf(p.image, fall) }))
    const v = withFeatureControls({ kind: 'saved', theme, tiles, mine: r.places, ex: tiles.some(x => x.pic.ex), acts: [],
      why: head || (list.length ? `방송 보다 담아 두신 곳 ${list.length}곳이에요` : '아직 담아 둔 곳이 없어요. 방송에 나온 곳에서 확인을 눌러 보세요'),
      note: `GET …/features/places (${r.places.length}곳)` })
    const last = list[list.length - 1]
    if (last) v.acts.push([`‘${last.name}’ 빼기`, () => fxRun(async () => { await c.zf(`places/${last.id}`, { method: 'DELETE' }); return fxSaved(`‘${last.name}’${eul(last.name)} 뺐어요.`, theme) })])
    if (last && theme !== 'culture') v.acts.unshift(['나들이 계획 짜 주기 ›', () => fxRun(() => fxOuting())])
    v.share = r.share_text; v.shareLabel = '담은 곳 내 폰으로 보내기'; v.shareTitle = '가고 싶은 곳'
    if (last) v.lg = ['LG Travel+로 여행 영상 보기', { kind: 'travel', place: last, pic: picOf(last.image, fall) }]
    return v
  }
  // 나들이 계획: 담아 둔 곳을 지역으로 묶어 가까운 순서로 하루 3곳 (서버가 좌표 직선거리로만 정함, AI 안 씀)
  async function fxOuting(region = '') {
    const r = await c.zf('outing' + (region ? `?region=${enc(region)}` : '')), stops = r.stops.map(p => ({ p, pic: picOf(p.image, 'place_seaside') }))
    const v = withFeatureControls({ kind: 'outing', r, stops, ex: stops.some(x => x.pic.ex), acts: [],
      why: stops.length ? `담아 두신 곳으로 ${r.region ? r.region + ' ' : ''}나들이 계획을 짰어요. 가까운 곳부터 차례로 돌아요` : r.say,
      note: `GET …/features/outing${region ? '?region=' + region : ''} → ${r.stops.length}곳 (순서 = 좌표 직선거리)` })
    r.regions.filter(x => x !== r.region).slice(0, 2).forEach(x => v.acts.push([`‘${x}’ 나들이로 다시 짜기`, () => fxRun(() => fxOuting(x))]))
    v.acts.push(['내가 담은 곳 모아 보기 ›', () => fxRun(() => fxSaved('', 'travel'))])
    if (stops.length) {
      v.share = r.share_text; v.shareLabel = '나들이 계획 내 폰으로 보내기'; v.shareTitle = `${r.region ? r.region + ' ' : ''}나들이 계획`
      v.lg = ['LG Travel+로 여행 영상 보기', { kind: 'travel', place: stops[0].p, pic: stops[0].pic }]
    }
    return v
  }
  async function fxMemory() {
    const [fav, con, pref] = await Promise.all([c.zf('favorites' + fxAt()), c.zf('concerts'), c.zf('prefs')])
    // 12/14: 시연에서 '없어요'가 아니라 '이때 공연 있어요'가 늘 보이게. 서버가 실제 KOPIS → 받아 둔 KOPIS 일정 → 샘플 순서로 채움.
    // 안 골랐으면 서버가 기본 가수 한 분 공연을 먼저 줌(con.artists). 샘플이면 note(화면 밖)에만 sample 표시
    // 12/16 사용자: 한 화면에서 바로 = 공연 카드 + '○○ 좋아해요' 보기 늘 (고른 분은 ✓, 다른 분을 누르면 바로 바뀜. '다른 분 고르기' 단계 없음)
    const picked = pref.artists[0] || '', choices = [...new Set([...(picked ? [picked] : []), ...(con.artists || []), ...(fav.people || [])])].slice(0, 3)
    const v = withFeatureControls({ kind: 'memory', fav, con, pref, ex: true, acts: [],
      why: picked ? `좋아하시는 ${picked} 공연과 나오는 방송을 모았어요` : '좋아하는 분을 고르면 그분 공연 일정과 출연 방송을 함께 보여 드려요',
      note: `GET …/features/favorites · concerts(source=${con.source || '?'}) · prefs${con.sample ? ' · sample' : ''}${con.credit ? ' · ' + con.credit : ''}` })
    choices.forEach(name => v.acts.push([name === picked ? `‘${name}’ 좋아해요 ✓` : `‘${name}’ 좋아해요`, () => name === picked ? c.say(`이미 ${name} 공연을 보여 드리고 있어요.`) : fxRun(async () => { await c.zf('prefs', { method: 'PUT', body: { ...pref, artists: [name] } }); return fxMemory() })]))
    // 12/16 My Point+ (유료): 공연 일정 비교·예매 오픈 알림·좌석 시야·가는 길·같이 갈 사람 일정
    v.acts.unshift([PLUS_MUSIC, () => c.gate('AI 최애 모음', () => c.plus('music', { artist: pref.artists[0] || (con.artists || [])[0] || '', concerts: con.concerts || [] }))])
    if (con.share_text) { v.share = con.share_text; v.shareLabel = '공연 일정 내 폰으로 보내기'; v.shareTitle = '공연 일정' }
    return v
  }
  async function fxHobby(t) {
    const full = fullOf(t)
    const vid = c.vid ? c.vid(full) : null   // 12/15 팀원 피드백 3: 그 영상 정보 카드(설명 요약)에 맞는 취미로
    const r = await c.zf('hobby', { method: 'POST', body: { topic: full, ...(vid ? { video_id: vid } : {}) } }), p = picOf(r.image, 'hobby_craft')
    const v = withFeatureControls({ kind: 'hobby', r, pic: p, ex: p.ex, page: 0, acts: [], why: `${watching(full) ? '지금 보신' : '즐겨 보시는 배움 방송'} ‘${full}’, 오늘 10분만 따라 해 보세요`, note: `POST …/features/hobby {topic: ${full}${vid ? ', video_id: ' + vid : ''}}${r.about ? ' · 영상 정보 카드' : ''}` })
    if (r.steps.length > 3) v.acts.push(['다음 순서 ›', () => { v.page = (v.page + 1) % Math.ceil(r.steps.length / 3); c.emit() }])
    v.lg = ['LG 이지 TV로 더 해 보기', { kind: 'easy' }]
    if (!r.steps.length) return none(t, r, v)
    if (r.topic !== full) v.why = r.about ? `${r.about} — 그래서 ‘${r.topic}’, 오늘 10분만 따라 해 보세요` : `이 방송과 이어지는 ‘${r.topic}’, 오늘 10분만 따라 해 보세요`
    return v
  }
  async function fxAnimals() {
    const r = await c.zf('animals' + fxAt())
    const v = withFeatureControls({ kind: 'album', key: 'animal', r, photos: ALBUM.slice(0, 6), total: ALBUM.length, acts: [],
      why: ALBUM.length ? `가족이 보내 준 사진 ${ALBUM.length}장이에요. 새 사진이 오면 여기에 바로 담겨요` : '가족이 사진을 보내 주면 여기에 모여요',
      note: `우리 집 동물 앨범 ${ALBUM.length}장 · GET …/features/animals → ${r.groups.length}묶음` })
    // 12/16 사용자: 오른쪽 버튼 = 앨범과 이어지는 것 (크게 보기 · 가족에게 사진 부탁 · 오늘 동물 방송 하나)
    v.acts.push([PLUS_DEX, () => c.gate('AI 동식물 도감', () => { const f = st().fx; f.preview = 'dex'; f.dnew = null; f.dmsg = ''; f.dexAt = Date.now(); st().f = idx('dshot'); c.api(`My Point+ 동식물 도감 → ${dexGot()}/${dexAll().length}종 (사진 판별, 못 하면 샘플 정답)`); c.emit() })])
    if (ALBUM.length) v.acts.push(['사진 크게 보기', () => { const f = st().fx; f.preview = 'photo'; f.pi = 0; st().f = idx('pnext'); c.emit() }])
    v.share = `[우리 집 동물 앨범]\n요즘 우리 집 아이 사진 한 장 더 보내 줄래요?\n폰 리모컨 '사진 보내기'로 보내면 TV 앨범에 바로 담겨요.`
    v.shareLabel = '가족에게 새 사진 부탁하기'; v.shareTitle = '동물 사진 부탁해요'; v.shareHead = '가족에게 새 사진 부탁하기'
    // 12/21 사용자: 무료 화면 버튼이 너무 많음 → '지금 TV동물농장 보기' 같은 동물 방송 버튼 뺌
    return v
  }
  async function fxLove() {
    return { kind: 'love', love: LOVE_SAMPLE, acts: [], why: `‘${LOVE_SAMPLE.title}’ 인물 관계도예요`, note: '사랑 ZONE 인물 관계도 (샘플 · 위키백과 인물 소개 기준)' }
  }
  async function fxFan() {
    const r = await c.zf('fan-calendar' + fxAt())
    return { kind: 'fan', r, acts: [], why: r.teams.length ? `응원하시는 ${r.teams.join(', ')} 경기 방송만 골랐어요` : r.games.length ? '앞으로 7일 편성표의 경기 방송이에요' : r.say,
      lg: r.games.length ? ['My Page 응원 팀 위젯에 담기', { kind: 'mypage', game: r.games[0] }] : null, note: `GET …/features/fan-calendar → 경기 ${r.games.length}건` }
  }
  async function fxExercise() {
    const r = await c.zf('exercise' + fxAt())
    return { kind: 'exercise', r, acts: [[PLUS_ACTIVITY, () => c.gate('AI 체험 예약', () => c.plus('activity'))]], why: r.say, note: `GET …/features/exercise (최근 7일 ${r.record.days}일 · ${r.record.minutes}분)` }
  }

  // ── 보내기 · LG 연동 자리 ──
  function fxShare(v) { const f = st().fx; f.preview = 'buddy'; st().f = 0; if (v.sendOpts) { f.sent = false; return } c.buddySend(v.shareTitle || 'TV에서 보낸 글', v.share) }
  const fxSend = v => st().fx.preview === 'buddy' ? { title: v.shareTitle || 'TV에서 보낸 글', text: v.share, label: v.sendOpts && !st().fx.sent ? '내 폰으로 보내기' : '다시 보내기' } : (v.lg && v.lg[1].send) || null
  function fxServings(d) {
    const v = st().fx && st().fx.view; if (!v || v.kind !== 'recipe' || !v.args) return false
    const i = SERVINGS.indexOf(v.r.servings), n = SERVINGS[Math.min(SERVINGS.length - 1, Math.max(0, (i < 0 ? 1 : i) + d))]
    if (n === v.r.servings) return false; const a = v.args; fxRun(() => fxRecipe(a.dish, a.pid, n, a.ctx)); return n
  }
  function fxSide() {
    const v = st().fx && st().fx.view; if (!v || v.kind !== 'recipe') return null; const i = SERVINGS.indexOf(v.r.servings)
    return { less: i > 0 ? SERVINGS[i - 1] : null, more: i >= 0 && i < SERVINGS.length - 1 ? SERVINGS[i + 1] : null }
  }

  // 12/11 새 틀: 한 ZONE 에서 연 기능이고 결과가 그림 한 장으로 설명되는 것(레시피·취미·방송 속 곳·동물 앨범) = 왼쪽 큰 사진 + 오른쪽 버튼
  function fxHeroVm(v) {
    const f = st().fx; if (!f || !f.solo || !v || f.view !== v) return null
    const pay = c.pay(), paySub = pay.sub ? 'ZONE+ 이용 중' : pay.free > 0 ? `이용권 ${pay.free}장 있음` : '광고 한 편 보고 1번 무료'
    const acts = (v.acts || []).map(([label], i) => ({ id: 'a' + i, label: String(label) })), other = acts.find(a => /^다른 방송/.test(a.label))
    const rest = acts.filter(a => a !== other && !/순서|단계|인분으로/.test(a.label)).map(a => ({ ...a, label: a.label.replace(/\s*›$/, ''), ...(/✦/.test(a.label) ? { sub: paySub, paid: 1 } : {}) }))
    const paid = rest.filter(a => a.paid), free = rest.filter(a => !a.paid)
    const lgPaid = v.kind === 'recipe', lg = v.lg ? [{ id: 'lg', label: v.lg[0] + (lgPaid ? ' ✦' : ''), icon: 'home', ...(lgPaid ? { sub: paySub, paid: 1 } : v.kind === 'hobby' ? { sub: '무료 · 추후 LG 제휴' } : {}) }] : []
    const share = v.share ? [{ id: 'share', label: v.shareLabel || '내 폰으로 보내기', icon: 'phone', sub: '무료' }] : []
    if (v.kind === 'recipe') { const r = v.r; return { pic: v.pic, name: r.dish, sub: `${r.servings}인분 · 일반 요리법`, side: ['레시피 스마트 기능', '요리 시작하기'], btns: [...lg, ...share.map(b => ({ ...b, sub: `무료 · 장보기 목록·레시피 · ${r.servings}인분` })), ...paid, ...free], other } }
    if (v.kind === 'hobby') { const r = v.r; return { pic: v.pic, name: r.topic, sub: (r.prep || []).length ? '준비물 · ' + r.prep.slice(0, 3).join(', ') : '오늘 10분이면 돼요', side: ['취미 가이드', '오늘 따라 해 보기'], btns: [{ id: 'steps', label: 'AI 취미 가이드 ✦', sub: `${r.steps.length}단계 따라 하기 · ${paySub}`, paid: 1 }, ...paid, ...lg, ...share, ...free], other } }
    if (v.kind === 'places' && v.cards.length) {
      const cul = v.theme === 'culture', x = v.cards[0]
      return { pic: x.pic, name: x.p.name, sub: [x.p.region, x.p.kind].filter(Boolean).join(' · ') || x.p.note || '', side: [cul ? '문화 탐방 수첩' : '가고 싶은 곳 지도', cul ? '방송 속 유적·전시' : '방송 속 그곳'],
        btns: [...paid, ...v.cards.slice(0, 2).map((y, i) => ({ id: 'c' + i, label: y.saved ? (cul ? `✓ ‘${y.p.name}’ 수첩에 담음` : `♥ ‘${y.p.name}’ 담았어요`) : `‘${y.p.name}’ ${cul ? '수첩에 담기' : '가고 싶은 곳에 담기'}`, icon: 'heart' })).slice(0, paid.length ? 1 : 2), ...lg, ...share, ...free], other }
    }
    // 12/14 사용자: 사진 한 장 크게 말고 사진첩처럼 → 왼쪽에 받은 사진 격자(최대 6장)
    if (v.kind === 'album' && v.photos.length) {
      const a = v.photos[0], big = free.filter(b => /크게/.test(b.label)).map(b => ({ ...b, sub: `${v.photos.length}장 · 한 장씩 액자처럼` })), watch = free.filter(b => !/크게/.test(b.label)).map(b => ({ ...b, sub: '오늘 동물 방송' }))
      return { gallery: v.photos.slice(0, 6), pic: { src: a.src }, name: '우리 집 식구', sub: `가족이 보낸 사진 ${v.total}장 · 최근 ${a.from}이 보냄`, side: ['우리 집 동물 앨범', '가족이 보낸 사진'], btns: [...paid.map(b => ({ ...b, sub: `${dexGot()}/${dexAll().length}종 발견 · ${b.sub}` })), ...big, ...share.map(b => ({ ...b, sub: '무료 · 가족 폰으로 바로' })), ...lg, ...watch], other }
    }
    return null
  }
  function fxGrid(s) {
    const f = s.fx, v = f.view || {}
    if (f.preview === 'photo') return [['pprev', 'pnext', 'pclose']]
    if (f.preview === 'dex') return [['dshot', 'dreset', 'pclose']]   // 12/21 사용자: '폰 없이 한 칸 채우기' 뺌 → 폰 사진으로만 채움
    if (f.preview) return [...(f.preview === 'buddy' && v.sendOpts ? [v.sendOpts.slice(0, 3).map((_, i) => 'so' + i), ...(v.r && v.r.servings ? [['sserv']] : [])] : []), [...(fxSend(v) ? ['psend'] : []), 'pclose']]
    const hx = fxHeroVm(v); if (hx) return [...hx.btns.slice(0, 4).map(b => [b.id]), [...(hx.other ? [hx.other.id] : []), 'close']]
    return [f.solo ? [] : fxTabs().map(i => 't' + i), (v.cards || []).map((_, i) => 'c' + i), (v.acts || []).map((_, i) => 'a' + i), [...(v.lg ? ['lg'] : []), ...(v.share ? ['share'] : []), 'close']].filter(r => r.length)
  }
  const idx = id => c.grid().flat().indexOf(id)
  function fxAct(id) {
    const s = st(), f = s.fx, v = f.view || {}; if (!id) return
    if (id === 'pclose') { const back = f.preview === 'buddy' ? 'share' : f.preview === 'steps' ? 'steps' : f.preview === 'photo' || f.preview === 'dex' ? 'a0' : 'lg'; f.preview = false; s.f = Math.max(0, idx(back)) }
    // 다음 조가 오면 처음 3종으로 (책갈피 골든 리트리버가 다시 첫 칸)
    else if (id === 'dshot' && Date.now() - (f.dexAt || 0) < 1500) return   // 12/21: 도감에 들어오며(확인 연타) 누른 확인이 '폰으로 찍기'까지 눌리지 않게
    else if (id === 'dshot') { const n = c.shot(); f.dnew = null; f.dmsg = n ? '폰에 ‘사진 찍기’ 요청을 보냈어요. 폰 화면의 ‘찍기’를 눌러 주세요.' : '연결된 폰이 없어요. 폰 리모컨을 열면 요청이 가요.'; c.say(f.dmsg) }
    else if (id === 'dreset') { DEX_FOUND.splice(0, DEX_FOUND.length, ...DEX_START); DEX_EXTRA.splice(0); Object.keys(DEX_PIC).forEach(k => delete DEX_PIC[k]); dexKeep(); f.dnew = null; f.dmsg = ''; c.say('도감을 처음 3종으로 되돌렸어요.') }
    else if (id === 'pprev' || id === 'pnext') { const n = Math.max(1, (v.photos || []).length); f.pi = ((f.pi || 0) + (id === 'pnext' ? 1 : -1) + n) % n }
    else if (id === 'close') { s.s = s.hist.pop() || 's03'; s.f = 0 }
    // 12/18 사용자 표: 취미 = 무료(활동 방법·준비물 = 이 화면) / My Point+ 'AI 취미 가이드'(단계별 따라 하기) = 유료
    else if (id === 'steps') { const open = () => { f.preview = 'steps'; st().f = idx('pclose') }; if (v.kind === 'hobby') c.gate('AI 취미 가이드', open); else open() }
    else if (id === 'psend') { const x = fxSend(v); if (x && c.buddySend(x.title, x.text)) f.sent = true }
    else if (/^so\d$/.test(id)) { f.sent = false; pickSend(v, +id.slice(2)) }
    else if (id === 'sserv') c.say('인분은 리모컨 ◀ ▶ 로 줄이고 늘려요.')
    else if (id === 'share') { if (v.share) { fxShare(v); s.f = idx('pclose') } else c.say('보낼 내용이 아직 없어요.') }
    else if (id === 'lg') {
      if (!v.lg) return
      // 12/11 사용자: '스마트 가전으로 요리하기' = 유료 (광고 1편 = 1번 · 이용권 · 구독)
      const open = () => { f.preview = v.lg[1].kind; st().f = idx('pclose') }
      if (v.kind === 'recipe') c.gate('스마트 가전으로 요리하기', open); else open()
    }
    else if (id[0] === 't') { f.tab = +id.slice(1); f.ti = 0; s.f = Math.max(0, fxTabs().indexOf(f.tab)); fxLoad() }
    else if (id[0] === 'c') { const fn = (v.pick || [])[+id.slice(1)]; if (fn) fn() }
    else if (id[0] === 'a') { const a = (v.acts || [])[+id.slice(1)]; if (a) a[1]() }
  }
  // 보내기 창의 인분 칸에서 ◀▶ = 인분 바꾸기. true = 여기서 처리함
  function fxKey(k, focus) {
    if ((focus === 'serv' || focus === 'sserv') && (k === 'ArrowLeft' || k === 'ArrowRight')) { fxServings(k === 'ArrowLeft' ? -1 : 1); return true }
    return false
  }
  // 12/21 사용자: 찍어서 채우는 느낌 → 칸이 채워질 때 카메라 셔터 소리 (짧은 잡음 두 번, 소리 장치가 없으면 조용히 넘어감)
  function shutter() {
    try {
      const A = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext; if (!A) return
      const ac = new A(), len = Math.floor(ac.sampleRate * 0.05)
      ;[0, 0.09].forEach(t => {
        const b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0)
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3)
        const src = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.35
        src.buffer = b; src.connect(g); g.connect(ac.destination); src.start(ac.currentTime + t)
      })
      setTimeout(() => { try { ac.close() } catch { /* 이미 닫힘 */ } }, 600)
    } catch { /* 소리 없이 */ }
  }
  // 도감 한 칸 채우기 (12/21 사용자: 폰으로 찍어 보내야 채워짐 → 같은 날 '실제 인식(B)'). photo = 폰이 보낸 사진
  // 서버 …/features/dex (Claude 비전) 가 종을 정함: 도감 칸 / 새 종(새 칸) / 동물·꽃 아님. 10초 안에 못 오거나 오류면 예전처럼 빈칸 순서대로(샘플 정답) → 화면에 오류 없음
  function dexFill(photo) {
    const f = st().fx; if (!f || f.preview !== 'dex' || (f.dnew && f.dnew.wait)) return false
    if (!photo) return false
    const t0 = Date.now()
    f.dnew = { key: null, wait: true, photo }; f.dmsg = ''; shutter(); c.say('사진이 왔어요. 이름을 찾고 있어요.'); c.emit()
    const ask = dexShrink(photo, 192, 7400).then(img => (img ? c.zf('dex', { method: 'POST', body: { image: img } }) : null))
    // 12/21 전수 점검: 5초로는 배포 직후 첫 판별(6초대)이 늘 샘플 정답(엉뚱한 동물)으로 채워졌음 → 10초까지 기다리고, 5초 넘으면 한 번 안내
    const slow = setTimeout(() => { if (st().fx === f && f.dnew && f.dnew.wait) { c.say('조금만 더 살펴볼게요.'); c.emit() } }, 5000)
    const late = new Promise(res => setTimeout(() => res(null), 10000))
    Promise.all([Promise.race([ask.catch(() => null), late]), dexShrink(photo, 320, 0)]).then(([r, thumb]) => {
      clearTimeout(slow)
      const wait = Math.max(0, 1500 - (Date.now() - t0))   // 찰칵 화면은 잠깐이라도 보이게
      setTimeout(() => { if (st().fx === f && f.preview === 'dex') dexPut(f, r && r.status ? r : { status: 'unknown' }, thumb || photo) }, wait)
    })
    return true
  }
  function dexPut(f, r, pic) {
    if (r.status === 'none') {
      f.dnew = null; f.dmsg = '사진에서 동물이나 꽃을 찾지 못했어요. 가까이 찍어 다시 보내 주세요.'
      c.say(f.dmsg); c.api('동식물 도감 사진 판별 → 동물·꽃 아님'); c.emit(); return
    }
    let k = r.status === 'match' ? r.key : null, x = k ? DEX_SAMPLE.find(y => y.key === k) : null
    if (r.status === 'new') {
      x = DEX_EXTRA.find(y => y.name === r.name) || null
      if (!x) { x = { key: 'x' + Date.now(), src: '', name: r.name, kind: r.kind, line: r.line || '도감에 처음 들어온 친구예요.', from: '사진' }; DEX_EXTRA.push(x); if (DEX_EXTRA.length > 8) delete DEX_PIC[DEX_EXTRA.shift().key] } else k = x.key
      k = x.key
    }
    let by = '사진 판별'
    if (!x) {   // 판별 못 함 → 빈칸 순서대로 (샘플 정답)
      if (DEX_FOUND.length >= DEX_SAMPLE.length) DEX_FOUND.splice(0, DEX_FOUND.length, ...DEX_START)
      k = DEX_SAMPLE.map(y => y.key).find(y => !DEX_FOUND.includes(y)); x = DEX_SAMPLE.find(y => y.key === k); by = '샘플 정답'
    }
    const had = DEX_FOUND.includes(k) || (r.status === 'new' && DEX_PIC[k])
    if (DEX_SAMPLE.some(y => y.key === k) && !DEX_FOUND.includes(k)) DEX_FOUND.push(k)
    DEX_PIC[k] = pic; dexKeep(); f.dnew = { key: k, wait: false, photo: pic }
    c.say(had ? `‘${x.name}’예요. 이미 도감에 있어서 사진을 새것으로 바꿔 두었어요.` : `새로 발견했어요! ‘${x.name}’. ${x.line} 도감 ${dexGot()}종째예요.`)
    c.api(`동식물 도감 ‘${x.name}’ (${by}${r.by ? ' · ' + r.by : ''}) → ${dexGot()}/${dexAll().length}`); c.emit()
  }
  return { FX, fxTabs, openFx, dexFill, fxLoad, fxRun, fxAct, fxGrid, fxKey, fxHeroVm, fxSend, fxSide, fxSaved, fxShare }
}

export const fxNow = () => (ENG.plan && ENG.plan.at ? new Date(ENG.plan.at) : null)
