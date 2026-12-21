// 하루표 엔진 연결 (옛 확인 화면 index.html 의 ENG · eng* 와 flows.js 의 planVideos · spreadPics · surf · nextProgram · planTick 을 옮긴 것).
// 서버가 있으면(?senior= 또는 /api/zones/{id}/voice/tv) POST …/tv/plan 한 번으로 하루표 · ZONE 편성 · 채널표를 받아
// 화면 표(PG · DAY · LIST · ZONES · CHANGE · NEWZONE · THEME_OF)를 그 편성으로 바꿈. 서버가 없으면 아무것도 안 함 (예시 편성 그대로).
// 화면 표는 모듈 하나를 같이 씀 (옛 화면과 같음) → 테스트·다시 시작은 resetEng() 로 처음 값으로 되돌림
import { CHANGE,COPY,DAY,LIST,NEWZONE,PART_IMG,PART_ITEMS,PG,THEME_OF,ZN,ZONES } from '../data/demo.ts'
import { hasPic,setPic } from '../data/pics.ts'
import { GEN,HOME_DEF } from '../data/setup.ts'
import { enc,engShort,tidyTitle } from './server.ts'
import { delVideo,setVeto,setVideo } from './video.ts'

// 12/18: Tracker(KPI) 숫자가 부스(방)마다 따로 쌓이게 시청 기록의 가구 id 에만 방 이름을 붙임 (demo1@부스). 기본 방(demo)은 그대로
const ROOM = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('room') || '' : '').replace(/[^\w-]/g, '').slice(0, 32)
const wid = (z: string) => (z && ROOM && ROOM !== 'demo' ? `${z}@${ROOM}` : z)

// 엔진 결과엔 사진이 없어서 주제·장르별 그림을 붙임
export const ENG_IMG = { food: ['gimjang', 'doenjang', 'baekban', 'bibimbap'], travel: ['coast', 'seaside', 'seorak', 'seorak2', 'yeosu', 'hanok_st', 'amalfi'], memory: ['concert', 'vinyl_r', 'orchestra', 'radio'],
  culture: ['palace', 'oldseoul', 'hanok_st', 'hwaseong', 'radio', 'seoul'], drama: ['palace', 'hwaseong', 'hanok_st'], variety: ['concert', 'market', 'alley'],
  // 12/16 사용자 '맞는 썸네일': 다큐는 고양이 대신 실제 풍경 사진, 트로트는 AI 마이크 대신 실제 공연 사진
  docu: ['seorak', 'seorak2', 'mountain2', 'lighthouse', 'jeju', 'yeosu'], animal: ['animal_farm', 'animal_dog', 'animal_cat', 'animal_wild', 'animal_bird', 'animal_sea'], love: ['love_walk', 'love_bouquet', 'love_teatable'],
  news: ['seoul'], sports: ['baseball', 'sports'], exercise: ['jog', 'seorak2'] }
// 제목 낱말 → 그 장면 그림 (주제 묶음보다 먼저). 그림 키가 없으면 건너뜀
const ENG_KW: [RegExp, string][] = [[/바둑|장기/, 'baduk'], [/야구|KBO|프로야구/, 'baseball'], [/축구|K리그|월드컵|풋볼/, 'sports'], [/뉴스|news|시사|브리핑/i, 'seoul'],
  [/트로트|가요|노래|콘서트|가수|음악|명곡/, 'concert'], [/추억|그 시절|옛날|레코드|LP/, 'vinyl_r'], [/옛 서울|그때 그|서울의 옛|60년대|70년대/, 'oldseoul'], [/클래식|오케스트라|교향|열린음악회/, 'orchestra'], [/피아노/, 'hobby_music'], [/사극|역사|조선|왕조|궁궐|고궁/, 'palace'],
  [/밥상|백반|찌개|한식|맛|요리|식당|먹/, 'baekban'], [/김치|김장/, 'gimjang'], [/비빔밥|전주/, 'bibimbap'], [/등산|산행|명산|산이 좋다|영상앨범 산|트레킹|국립공원/, 'seorak'],
  [/휴먼|러빙|공감다큐|사노라면|인간극장|이웃/, 'market_old'], [/시장|장터/, 'market'], [/사이언스|과학|기술|우주/, 'seoul'],
  [/바다|섬|어촌|항구|여수|포구/, 'seaside'], [/유럽|이탈리아|지중해|스위스|프랑스|그리스/, 'amalfi'], [/한옥|골목|마을|고향/, 'hanok_st'], [/정원|텃밭|농사|귀농|원예/, 'hobby_garden'], [/서예|붓/, 'hobby_calligraphy'],
  [/뜨개|공예|만들기/, 'hobby_craft'], [/고양이|냥/, 'animal_cat'], [/강아지|개는|반려견|댕댕/, 'animal_dog'], [/철새|두루미|새들|조류/, 'animal_bird'],
  [/바다 생물|고래|돌고래|수족관/, 'animal_sea'], [/동물농장|농장|목장/, 'animal_farm'], [/동물의 왕국|사자|야생|사파리|초원/, 'lion'], [/걷기|체조|운동|건강/, 'jog']]
const ENG_GENRE = { 요리: 'food', 트로트: 'memory', 가요: 'memory', 드라마: 'drama', 사극: 'drama', 영화: 'drama', 예능: 'variety', 뉴스: 'news', 시사: 'news',
  스포츠: 'sports', 다큐: 'docu', 교양: 'culture', 취미: 'culture', 건강: 'culture' }

const clone = x => JSON.parse(JSON.stringify(x))
// 처음 값 (resetEng 이 되돌림)
const ZERO = { PG: clone(PG), THEME_OF: clone(THEME_OF), DAY: clone(DAY), LIST: clone(LIST), CHANGE: clone(CHANGE), NEWZONE: clone(NEWZONE),
  ZONES: ZONES.map(z => ({ items: clone(z.items), sample: z.sample })) }
const freshEng = () => ({ item: {}, plan: null, day: null, now: 0, order: null, hero: null, series: {}, chOf: {}, sk: {}, station: {}, waiting: false, ch: null, chProg: null,
  raw: null, today: '', seen: [], watching: null, ffBase: null, ffDays: 0, osdProg: null, watchMode: 'plan', sugSeen: new Set(), hops: [] as number[], browseAt: 0 })
export const ENG = freshEng()
// 지금 화면 상태 (createTv 가 그릴 때마다 넣음) → 그림 조각(spanOf 등)이 ZONE 편성 시각을 앎
export const engCtx = { st: null }
const VID = { has: new Set(), none: new Set(), up: new Set(), at: 0, full: {}, ch: {}, asked: new Set() }
const refill = (o, z) => { Object.keys(o).forEach(k => { delete o[k] }); Object.assign(o, clone(z)) }
export function resetEng() {
  Object.keys(ENG).forEach(k => { delete ENG[k] }); Object.assign(ENG, freshEng())
  refill(PG, ZERO.PG); refill(THEME_OF, ZERO.THEME_OF); refill(CHANGE, ZERO.CHANGE); refill(NEWZONE, ZERO.NEWZONE)
  DAY.splice(0, DAY.length, ...clone(ZERO.DAY)); LIST.splice(0, LIST.length, ...clone(ZERO.LIST))
  ZERO.ZONES.forEach((z, i) => { const Z = ZONES[i]; if (!Z) return; Z.items = clone(z.items); Z.eng = null; if (z.sample) Z.sample = z.sample; else delete Z.sample })
  Object.values(VID).forEach(v => { if (v instanceof Set) v.clear() }); VID.at = 0; VID.full = {}; VID.ch = {}
}
// 영상이 없는 칸(VID.none)은 대체 영상을 고르지 않고 그림으로 (옛 dvNext 감싸기)
setVeto(title => !!(title && ENG.plan && VID.none.has(title)))

const ENG_CHANGE0 = clone(CHANGE)
export const engHash = t => [...String(t)].reduce((a, context) => (a * 31 + context.charCodeAt(0)) >>> 0, 7)
export const engKey = x => (x.themes || [])[0] || (x.genres || []).map(g => ENG_GENRE[g]).find(Boolean) || 'culture'
// 그 프로그램 공식 유튜브 썸네일 → 그림 'yt_ID'. 처음엔 mqdefault(늘 있음, 16:9), 1280 짜리가 있으면 바꿔 끼움 (없는 영상은 120px 회색이라 너비로 거름)
let picHook = () => {}
export const onPic = fn => { picHook = fn }
export function ytPic(id) {
  const k = 'yt_' + id; if (hasPic(k)) return k
  setPic(k, `https://i.ytimg.com/vi/${enc(id)}/mqdefault.jpg`)
  if (typeof Image !== 'undefined') { const im = new Image(); im.onload = () => { if (im.naturalWidth > 320) { setPic(k, im.src); picHook() } }; im.src = `https://i.ytimg.com/vi/${enc(id)}/maxresdefault.jpg` }
  return k
}
export const engImg = x => {
  const kw = ENG_KW.find(([re, k]) => hasPic(k) && re.test(x.title || '')); if (kw) return kw[1]
  const l = (ENG_IMG[engKey(x)] || ENG_IMG.culture).filter(hasPic); return l.length ? l[engHash(x.title) % l.length] : 'hanok_st'
}
export const engHm = t => String(t).slice(11, 16)
export const engLgName = x => /VOD/.test(x.channel_id || '') ? 'LG VOD' : 'LG 채널'
// ZONE 칸 출처: live 실시간 · lgch LG채널 · youtube 유튜브 · ad 광고
export const engSrc = x => x.source === 'lgch' || (x.source || 'live') === 'live' && x.kind === 'lg' ? 'lg' : x.source === 'youtube' ? 'yt' : x.source === 'ad' ? 'ad' : 'live'
export const engSrcName = x => ({ lg: engLgName(x), yt: '유튜브', ad: '광고' })[engSrc(x)] || ''
const engVid = u => { const m = /embed\/([\w-]{11})(?:.*[?&]start=(\d+))?/.exec(u || ''); return m ? { id: m[1], start: +(m[2] || 0) } : null }
// 엔진 방송 한 칸 → PG(그림·아래 줄) · THEME_OF(대체 영상 장르). 돌려주는 것 = 화면 안 이름(짧은 제목)
export function engLearn(x) {
  const n = engShort(x.title), old = PG[n]
  const src = engSrc(x), where = src === 'lg' ? engLgName(x) : src === 'yt' ? `유튜브 · ${x.channel_id}` : src === 'ad' ? `광고 · ${x.channel_id}`
    : [x.channel_number ? x.channel_number + '번' : '', ENG.station[x.channel_id] || x.channel_id].filter(Boolean).join(' ')
  const v = engVid(x.embed_url)   // 유튜브·광고 칸은 그 영상을 그대로 틂
  if (v) Object.keys(ZN).forEach(k => setVideo(n, k, { ...v, title: x.title, channel: x.channel_id, zone: k, checked: 1 }))
  // 그림은 그 방송 것: 유튜브·광고 칸은 제 영상, 방송·LG 칸은 그 칸에 짝 지은 영상(같은 프로그램·LG 샘플 짝·찾은 공식 영상)일 때 썸네일
  // (12/16: LG '유럽 작은 마을' 칸이 제목의 '마을' 낱말 그림(한옥)으로 나와 영상과 어긋났음)
  const yid = v ? v.id : x.video && ['program', 'stand_in', 'search'].includes(x.video.how) ? x.video.id : ''
  PG[n] = { img: yid ? ytPic(yid) : old && (old.yt || !old.eng) ? old.img : engImg(x), yt: !!yid || !!(old && old.yt), sub: [where, (x.genres || [])[0]].filter(Boolean).join(' · '), eng: 1,
    about: x.summary || (old && old.about) || '', kw: (x.keywords && x.keywords.length ? x.keywords : old && old.kw) || [] }   // 12/15 영상 정보 카드 한 줄 소개·낱말
  if (!ENG.item[n] || (src !== 'live' && engSrc(ENG.item[n]) === 'live')) ENG.item[n] = x   // 하루표 칸 먼저
  THEME_OF[n] = engKey(x); if (x.channel_number) ENG.chOf[n] = x.channel_number; if (x.series_key) ENG.sk[n] = x.series_key
  return n
}
export const engAt = () => (ENG.plan && ENG.plan.at ? ENG.plan.at : '')
export const engWhen = (x, i) => `${engSrcName(x) || (i ? '이어서' : x.start <= engAt() ? '지금 방송' : '다음 방송')} · ${engHm(x.start)}`
// ZONE 카드 3칸 = 광고는 빼고, 방송 중 아래 띠(engBand)와 같은 편성·같은 순서로 지금 시각 칸부터
// (12/15 사용자: ZONE 화면 '이 ZONE의 편성'이 틀었을 때 띠와 달랐음 — 예전엔 맨 앞 칸부터 + LG 채널 칸을 세 번째로 당김)
const engFrom = xs => { const now = xs.findIndex(x => String(x.end) > engAt()); return Math.min(Math.max(0, now), Math.max(0, xs.length - 3)) }
export const engItems = all => {
  const xs = all.filter(x => engSrc(x) !== 'ad'), from = engFrom(xs)
  return xs.slice(from, from + 3).map((x, i) => [engShort(x.title), engWhen(x, i), !!x.changed])
}
// 12/21 사용자: 다음 방송은 늘 3칸 → 띠가 모자라면 채울 후보 (지금 ZONE 엔진 편성 전체 → 하루표, 지금 시각 뒤 칸만) [이름, 시각]
export function engMore(st) {
  if (!ENG.plan) return []
  const z = st && st.fromZone && st.zone !== 'new' && ZONES[st.zi] && ZONES[st.zi].eng, c = z && st.applied[st.zi]
  const rows = [...(z ? [...(c && z[c] ? z[c].items : []), ...z.items] : []), ...(ENG.day || [])].filter(x => x && engSrc(x) !== 'ad' && String(x.end) > engAt())
  rows.sort((a, b) => String(a.start).localeCompare(String(b.start)))
  return rows.map(x => [engShort(x.title), engHm(x.start)])
}
// 칸 이름 → 출처 (live·lg·yt) — 다음 3칸을 실시간·LG 채널·유튜브로 섞을 때
export const engSrcOf = (n, st = engCtx.st) => { const x = engItemOf(n, st) || ENG.item[n]; return x ? engSrc(x) : '' }
// 방송 시각 'HH:MM – HH:MM' (ZONE 에서 보는 중이면 그 ZONE 편성 칸 시각 먼저). 모르면 ''
// 12/16 2차 점검: 같은 방송 끝 시각이 띠·진행 막대·My Point 에서 셋으로 갈리던 것 → 셋 다 이 한 칸(지금 보는 편성의 칸)을 봄
export function engItemOf(n, st = engCtx.st) {
  if (!ENG.plan) return null
  // 취향 더하기·넓히기 뒤엔 다시 짠 편성 시각 먼저
  const z = st && st.fromZone && ZONES[st.zi] && ZONES[st.zi].eng, c = z && st.zone !== 'new' && st.applied[st.zi]
  const pool = z ? [...(c && z[c] ? z[c].items : []), ...z.items] : [], zx = pool.find(y => y.source !== 'ad' && engShort(y.title) === n)
  return zx || (ENG.day || []).find(y => engShort(y.title) === n) || null
}
export function engSpan(n, st) {
  const x = engItemOf(n, st); return x ? `${engHm(x.start)} – ${engHm(x.end)}` : ''
}
// 끝 시각을 말로 ('오후 8시' · '오후 7시 30분'). 편성 칸이 없으면 ''
export function engEndSay(n, st = engCtx.st) {
  const x = engItemOf(n, st), hm = x && engHm(x.end); if (!hm) return ''
  const h = +hm.slice(0, 2), m = +hm.slice(3, 5), h12 = h % 12 || 12
  return `${h < 12 ? '오전' : '오후'} ${h12}시${m ? ` ${m}분` : ''}`
}
// 실시간 방송 칸인데 그 방송 영상이 아니라 비슷한 영상을 대신 트는 중인지 (서버 video.how = 'like')
export const engLike = n => VID.up.has(n)
// 03 정보 띠 진행 막대 [총 분, 남은 분]
export function engProg(n) {
  const x = engItemOf(n) || ENG.item[n], at0 = engAt(), live = !CLOCK_FIXED && ENG.plan && ENG.plan.date ? `${ENG.plan.date}T${kst().hm}:00` : '', at = live > at0 ? live : at0   // 12/16: 남은 분이 멈추지 않게 지금 시각
  if (x && at && x.start && x.end) { const s = Date.parse(x.start), e = Date.parse(x.end), now = Date.parse(at), tot = Math.max(1, Math.round((e - s) / 6e4)); return [tot, Math.min(tot, Math.max(0, Math.round((e - now) / 6e4)))] }
  return null
}
// 오프닝 정보 띠(DAY 4칸) = 지금 보는 방송부터 하루표 4칸
export function engWindow(n) {
  if (!ENG.day) return; const d = ENG.day.map(x => engShort(x.title))
  let i = d.findIndex((t, k) => t === n && k >= ENG.now); if (i < 0) i = d.indexOf(n); if (i < 0) return
  DAY.splice(0, DAY.length, ...ENG.day.slice(i, i + 4).map(x => [engHm(x.start), engShort(x.title)]))
}
// ZONE 에서 틀면 아래 편성 띠도 그 ZONE 편성: 지금 방송 다음 칸 4개 (광고 칸 빼고). 엔진 편성이 없으면 null
// 12/14: 취향 더하기·넓히기 뒤엔 엔진이 다시 짠 그 ZONE 편성 전체에서 이어 씀. 바뀐 칸엔 같은 시각의 원래 방송 이름을 4번째 값으로
export function engBand(st) {
  const e = st.fromZone && st.zone !== 'new' && ZONES[st.zi] && ZONES[st.zi].eng; if (!e) return null
  const ch = st.applied[st.zi], t = ch && e[ch]
  if (ch && !(t && t.items && t.items.length)) return null
  const orig = e.items.filter(x => x.source !== 'ad'), xs = t ? t.items.filter(x => x.source !== 'ad') : orig
  const names = xs.map(x => engShort(x.title)), i = names.indexOf(st.prog)
  const at = engAt(), from = i >= 0 ? i : Math.max(0, xs.findIndex(x => String(x.end) > at))
  const wasOf = x => {
    if (!t || !x.changed) return ''
    const o = orig.find(y => String(y.start) < String(x.end) && String(y.end) > String(x.start)), n = o && engShort(o.title)
    return n && n !== engShort(x.title) ? n : ''
  }
  // 12/21 사용자: 다음 칸이 2개만 보임 → 지금 방송·같은 이름이 빠져도 3칸 남게 넉넉히 넘김 (자르는 건 nextItems)
  return xs.slice(from, from + 24).map((x, k) => [names[from + k], engWhen(x, k), !!x.changed, wasOf(x)])
}
// 지금 ZONE 의 취향 더하기·넓히기 = 엔진이 그 ZONE 에 세부 주제를 더해 다시 짠 편성 (07·08·오프닝 '바뀜')
export function engSync(st) {
  if (!ENG.plan) return
  const z = ZONES[st.zi], e = z && z.eng
  for (const d of ['deeper', 'wider']) {
    const t = e && e[d]
    CHANGE[d] = !e ? clone(ENG_CHANGE0[d]) : t
      ? { label: ENG_CHANGE0[d].label, why: t.why, items: t.items.slice(0, 3).map((x, i) => [engShort(x.title), x.changed ? '새롭게 추가' : '그대로 유지', engWhen(x, i)]),
        // 반영한 뒤 ZONE 편성 전체 (07·08 화면은 3칸만, 방송 아래 띠·편성은 다 씀 — 12/14 사용자: 넓히기 뒤 2칸만 보임)
        all: ((xs) => xs.slice(engFrom(xs)))(t.items.filter(x => x.source !== 'ad')).map((x, i) => [engShort(x.title), x.changed ? '새롭게 추가' : '그대로 유지', engWhen(x, i)]) }
      : { label: ENG_CHANGE0[d].label, why: '오늘은 더 넣을 방송이 없어 지금 편성 그대로예요.', items: z.items.map(([n, w]) => [n, '그대로 유지', w]) }
  }
  const m = ENG.plan.mixes.find(x => x.key === NEWZONE.key)
  if (m && m.items.length) { NEWZONE.items = engItems(m.items); NEWZONE.count = m.items.length }
  // 07 카드: 서버가 고른 pick 을 '다음에 볼 프로그램'으로 (유튜브는 이유를 말할 수 없어 뒤로) · 두 카드가 같은 방송이면 넓히기는 다른 칸을 앞으로
  const I = ENG.item
  for (const d of ['deeper', 'wider']) {
    const t = e && e[d], c = CHANGE[d]; if (!c) continue
    if (t && t.pick) { const n = engShort(t.pick.title); c.items = [[n, '새롭게 추가', engWhen(t.pick, 0)], ...c.items.filter(x => x[0] !== n).map(x => [x[0], '그대로 유지', x[2]])].slice(0, 3) }
    else if (e) { c.items = c.items.map(x => [x[0], '그대로 유지', x[2]]).sort((a, b) => Number((I[a[0]] || {}).source === 'youtube') - Number((I[b[0]] || {}).source === 'youtube')); if (t) c.why = '오늘은 이 취향으로 더 넣을 방송이 없어 지금 편성 그대로예요.' }
    if (c.all && c.items[0]) c.all = [c.items[0], ...c.all.filter(x => x[0] !== c.items[0][0])]   // 07 에서 고른 다음 방송이 맨 앞
  }
  const dp = CHANGE.deeper && CHANGE.deeper.items[0], wd = CHANGE.wider && CHANGE.wider.items
  if (dp && wd && wd[0] && wd[0][0] === dp[0]) { const k = wd.findIndex(x => x[0] !== dp[0]); if (k > 0) wd.unshift(...wd.splice(k, 1)) }
}
// 09 추천 조합 = 고른 장르로 엔진이 고른 조합 (이름·소개는 copy.json, 큰 파일이라 그때 불러옴)
const NEWZONE0 = clone(NEWZONE)
export function setNew(key, C) {
  const order = Object.keys(C.themes), parts = key.split('+').sort((a, b) => order.indexOf(a) - order.indexOf(b)), row = C.mixes[key]
  if (key === 'memory+travel') { Object.assign(NEWZONE, clone(NEWZONE0)); return }
  const items = parts.flatMap(k => (PART_ITEMS[k] || []).slice(0, 1)).concat((PART_ITEMS[parts[0]] || []).slice(1)).slice(0, 3)
    .map(([t], i) => [t, ['다음 방송 · 11:00', '이어서 · 12:00', '이어서 · 13:00'][i]])
  const short = parts.map(k => C.themes[k].short)
  Object.assign(NEWZONE, { name: row.name, line: row.intro, key, img: PART_IMG[parts[0]], hero: PART_IMG[parts[1]], tile: short.join(' + '), what: short.join(' + '),
    theme: short.join(' · '), personal: '자주 보고 오래 머무신 ' + short.join('·') + ' 방송', items })
}
// 서버가 정한 영상을 재생 목록에 (같은 이름은 먼저 나온 칸 것). 영상이 없는 칸은 대체 영상 대신 그림
function planVideos(p) {
  const kinds = Object.keys(ZN); VID.has.clear(); VID.none.clear(); VID.up.clear(); VID.at = Date.now()
  const each = x => {
    if (!x) return; const n = engShort(x.title)
    if (x.video && !VID.has.has(n)) {
      VID.has.add(n); if (x.video.how === 'like') { VID.up.add(n); VID.full[n] = tidyTitle(x.title); if (x.channel_id) VID.ch[n] = String(x.channel_id).slice(0, 40) }
      kinds.forEach(k => setVideo(n, k, { id: x.video.id, start: x.video.start || 0, title: x.video.title, channel: x.video.channel, program: '', zone: k, checked: 1, how: x.video.how }))
    } else if (!x.video && !x.embed_url) { VID.none.add(n); VID.full[n] = tidyTitle(x.title); if (x.channel_id) VID.ch[n] = String(x.channel_id).slice(0, 40) }
  }
  planRows(p).forEach(each)
  VID.none.forEach(n => { if (VID.has.has(n)) VID.none.delete(n); else kinds.forEach(k => delVideo(n, k)) })
}
// 12/21: 07 카드 '다음에 볼 프로그램'(deeper·wider 의 pick)도 그림을 배워 둠 — 빠지면 PG 에 없어 공용 바닷가 그림이 나옴
const picksOf = z => [z.deeper && z.deeper.pick, z.wider && z.wider.pick].filter(Boolean)
const planRows = p => [...p.day, ...p.zones.flatMap(z => [...z.items, ...(z.deeper ? z.deeper.items : []), ...(z.wider ? z.wider.items : []), ...picksOf(z)]),
  ...p.mixes.flatMap(m => m.items), ...p.channels.flatMap(c => [c.now, c.next])]
// 띠에 같은 장르 공용 그림이 연달아 나오지 않게 (바로 앞 3칸과 겹치면 같은 장르의 다른 그림)
function spreadPics(p) {
  [p.day, ...p.zones.map(z => z.items.filter(x => x.source !== 'ad'))].forEach(xs => {
    const last = []
    xs.forEach(x => {
      const n = engShort(x.title), g = PG[n]; if (!g) return
      const pool = (ENG_IMG[engKey(x)] || ENG_IMG.culture).filter(hasPic)
      if (!g.yt && pool.includes(g.img) && last.includes(g.img)) { const free = pool.filter(k => !last.includes(k)); if (free.length) g.img = free[engHash(x.title) % free.length] }
      if (last[last.length - 1] !== g.img) last.push(g.img); if (last.length > 3) last.shift()
    })
  })
}
// 한국 시각 (?clock=HH:MM 이면 그 시각)
const CLOCK_Q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('clock') : null
export const CLOCK_FIXED = /^\d{2}:\d{2}$/.test(CLOCK_Q || '')
export function kst(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now).map(x => [x.type, x.value]))
  return { hm: CLOCK_FIXED ? CLOCK_Q : `${p.hour === '24' ? '00' : p.hour}:${p.minute}`, month: +p.month, day: +p.day }
}
// 받은 편성을 화면 표에 (옛 engApply + flows.js 감싸기: planVideos · spreadPics · 만든 ZONE 편성 다시)
// 12/16: 서버가 미리 짜 둔 편성(켤 때 계산·10분 기억·대신 편성)은 그때 시각(at) 기준이라 '지금 방송'이 이미 끝난 칸에 멈춰 있었음
// (점검: 10:42 에 10:00–10:20 칸·종료까지 6분). 받은 편성의 지금 칸·at 을 이 TV 의 지금 한국 시각으로 다시 자름. ?clock= 고정이면 그대로
export function recut(p) {
  if (!p || CLOCK_FIXED || !p.date || !Array.isArray(p.day)) return p
  const now = `${p.date}T${kst().hm}`
  if (!p.at || String(p.at).slice(0, 16) >= now) return p
  const i = p.day.findIndex(x => String(x.end).slice(0, 16) > now)
  return { ...p, at: `${now}:00`, now_index: i >= 0 ? i : p.now_index }
}
export function engApply(p, st) {
  p = recut(p)
  ENG.plan = p; ENG.item = {}; ENG.station = Object.fromEntries(p.channels.map(c => [c.channel_id, c.name]))
  planRows(p).filter(Boolean).forEach(engLearn)
  ENG.day = p.day; ENG.now = p.now_index ?? 0
  const now = p.day[ENG.now] || p.day[0]
  if (now) engWindow(engShort(now.title))
  LIST.splice(0, LIST.length, ...p.day.slice(ENG.now, ENG.now + 5).map(x => [engHm(x.start), engShort(x.title)]))
  ZONES.forEach(z => { const e = p.zones.find(y => y.key === z.key); if (e && e.items.length) { z.items = engItems(e.items); z.eng = e; delete z.sample } else z.eng = null })
  const order = p.themes.map(k => ZONES.findIndex(z => z.key === k)).filter(i => i >= 0)
  ENG.order = [...order, ...HOME_DEF.filter(i => !order.includes(i))]
  const picked = st.genres.map(i => GEN[i][0]).join(', ')
  ENG.hero = now && { title: engShort(now.title), img: PG[engShort(now.title)].img, api: `${engHm(now.start)} ${engShort(now.title)} (팀 엔진 하루표)`,
    line: `${PG[engShort(now.title)].sub} · ${picked ? `고르신 ‘${picked}’ 취향으로 짠 오늘 편성이에요` : '오늘 편성이에요'}` }
  engSync(st)
  try { planVideos(p) } catch (e) { console.error('plan videos', e) }
  try { spreadPics(p) } catch (e) { console.error('pics', e) }
  ZONES.forEach(z => { if (z.made && z.madeEng) { z.madeEng.items.forEach(engLearn); z.eng = z.madeEng; z.items = engItems(z.madeEng.items) } })
  // 12/17 사용자: 편성표 위 날짜 = 실제 오늘 말고 편성 날짜(시연 12/11). Shift+F 적용 뒤엔 그 날짜에 지난 날 수를 더함
  const d = kst(), pd = new Date(`${String(p.date).slice(0, 10)}T12:00:00`); if (ENG.ffBase) pd.setDate(pd.getDate() + ENG.ffDays)
  ENG.today = isNaN(+pd) ? `오늘 · ${d.month}월 ${d.day}일 · 지금 ${d.hm}` : `오늘 · ${pd.getMonth() + 1}월 ${pd.getDate()}일 · 지금 ${d.hm}`
  const swapped = p.day.filter(x => x.swapped).length
  if (swapped) console.info(`[tv/plan] 하루표 ${p.day.length}칸 중 ${swapped}칸은 맞는 영상이 없어 같은 주제 유튜브 영상 칸으로 바꿈 (편성표 원본 ${p.date})`)
}
// 지금 보는 칸: 채널 ▲▼·번호로 튼 방송이면 그 채널의 지금 방송, 아니면 하루표·ZONE 에서 배운 칸
export const mpItem = t => { const c = ENG.chProg === t && ENG.plan ? ENG.plan.channels.find(c => c.number === ENG.ch && c.now) : null; return c ? c.now : ENG.item[t] }

// ── 엔진 부르기 · 채널표 · 빨리 감기 (createTv 안에서) ──
// c = {st, zapi, fetchJson, setTimer, clearTimer, emit, say, api, play, setup, home}
export const TODAY_OFF: string[] = []
export const OFF = (() => { try { return JSON.parse(localStorage.getItem('tz_off') || '[]') } catch { return [] } })()
const OFF_ALIAS = { 트로트: ['트로트', '트롯', '가요무대', '노래자랑', '가요톱', '불후의 명곡', '쇼! 음악중심'], 뉴스: ['뉴스', '시사'], 홈쇼핑: ['홈쇼핑', '쇼핑'], 가요: ['가요', '트로트', '노래자랑'] }
const offHit = x => OFF.some(w => (OFF_ALIAS[w] || [w]).some(a => String(x.title || '').includes(a) || (x.genres || []).some(g => String(g).includes(a))))
export const offPlan = p => !OFF.length ? p : { ...p,
  day: p.day.filter(x => !offHit(x)), now_index: p.day.slice(0, p.now_index ?? 0).filter(x => !offHit(x)).length,
  zones: p.zones.map(z => ({ ...z, items: z.items.filter(x => !offHit(x)), deeper: z.deeper && { ...z.deeper, items: z.deeper.items.filter(x => !offHit(x)) }, wider: z.wider && { ...z.wider, items: z.wider.items.filter(x => !offHit(x)) } })) }
export function makeEngine(c) {
  const st = () => c.st()
  const cache = {}
  let tok = 0, wasSetup = true, last = 's00', osdT = 0, pre = { k: '', t: 0 }, copy = null
  const clockQ = () => (CLOCK_FIXED ? CLOCK_Q : null)
  function req() {
    const s = st(), d = new Date(), q = clockQ()
    return { genres: (s.genres.length ? s.genres : [0]).map(i => GEN[i][0]), series: s.picked.map(t => ENG.series[t]).filter(Boolean),
      show: [...new Set([...s.pinned, ...(s.called || [])])].map(i => ZONES[i].key),   // 말로 올리거나 부른 숨김 ZONE 도 편성에 넣어 달라고
      clock: q || `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
  }
  // 같은 취향이면 한 번만 부름. 12/14 사용자(기다림 최소): 먼저 lite(취향 더하기·넓히기 뺀 편성)로 빨리 받고,
  // 서버가 뒤에서 마저 짠 답(full)을 이어서 받음 → whole(k) 가 그 답
  const fullOf = {}
  function fetchPlan(r) {
    const k = JSON.stringify([r.genres, r.series, r.show]), url = `/api/zones/${enc(c.zapi)}/tv/plan`
    if (!cache[k]) {
      cache[k] = c.fetchJson(url, { method: 'POST', body: { ...r, lite: true } }).catch(e => { delete cache[k]; throw e })
      fullOf[k] = cache[k].then(p => (p.lite ? c.fetchJson(url, { method: 'POST', body: r }) : p)).catch(() => null)
    }
    return cache[k]
  }
  // 12/18 사용자: 진행자 Shift+J 비교 = '취향 없이(장르·프로그램 안 고름)' 같은 엔진·같은 날짜·같은 시각 편성. 정한 값 X, 매번 서버 엔진 답
  // 느리거나 실패하면 12초에 끊고 한 번 더, 그래도 안 되면 null (화면이 '못 받았어요' 안내). 대신 편성(stand_in)이면 0.7초 뒤 다시 (8초까지)
  const baseCache = {}
  function baseline() {
    if (!c.zapi || !ENG.plan) return Promise.resolve(null)
    const date = String(ENG.plan.date || '').slice(0, 10), clock = String(ENG.plan.at || '').slice(11, 16) || req().clock
    const k = date || clock, url = `/api/zones/${enc(c.zapi)}/tv/plan`
    const body = { genres: [], series: [], show: [], clock, ...(date ? { date } : {}), lite: true }
    const once = () => Promise.race([c.fetchJson(url, { method: 'POST', body }), new Promise((_, no) => c.setTimer(() => no(new Error('timeout')), 12000))])
    const real = (t0 = Date.now()) => once().then(p => (p && p.stand_in && Date.now() - t0 < 8000 ? new Promise(r => c.setTimer(r, 700)).then(() => real(t0)) : p))
    if (!baseCache[k]) baseCache[k] = real().catch(() => real()).then(p => (p && Array.isArray(p.day) ? p : null)).catch(() => null).then(p => { if (!p) delete baseCache[k]; return p })
    return baseCache[k]
  }
  const whole = r => fullOf[JSON.stringify([r.genres, r.series, r.show])] || Promise.resolve(null)
  function suggest(p) {   // 09 추천 조합
    if (st().added || !p.suggest) return
    const C = copy || import('../../../../backend/app/zone/copy.json?raw').then(m => JSON.parse(m.default))
    copy = C
    C.then(J => { if (!st().added && J.mixes[p.suggest]) { setNew(p.suggest, J); c.emit() } }).catch(() => {})
  }
  // 12/18: Shift+J 비교판이 바로 뜨게 진짜 편성이 오면 '취향 없이' 편성도 뒤에서 미리 받아 둠 (첫 호출 15초 걸리던 것)
  function apply(p) { ENG.raw = p; engApply(offPlan(p), st()); suggest(p); ffWarm(p); if (!p.stand_in && !c.setup()) c.setTimer(() => baseline(), 1500) }
  // 진행자 Shift+F 를 눌렀을 때 바로 뜨게: 처음 설정 편성이 오면 4일째·8일째 편성을 뒤에서 미리 짜 둠 (서버가 기억, 저장 없음)
  const FF_STEPS = [0, 3, 7], FF_MS = 3200   // 1일째·4일째·8일째, 날짜 하나에 3.2초
  let ffWarmed = ''
  function ffWarm(p) {
    if (!c.zapi || p.lite || p.stand_in || ENG.ffBase || c.setup()) return
    const k = JSON.stringify(req()); if (k === ffWarmed) return; ffWarmed = k
    c.setTimer(() => { if (!ENG.ffBase) FF_STEPS.slice(1).forEach(d => c.fetchJson(`/api/zones/${enc(c.zapi)}/tv/plan`, { method: 'POST', body: { ...req(), lite: false, days_after: d, watched: [] } }).catch(() => {})) }, 8000)
  }
  // 12/15: "트로트 그만 나오게 해" = 그 갈래 방송을 하루표·ZONE 편성에서 통째로 뺌 (이 TV 에 기억, 받은 편성을 다시 거름)
  function off(word, save = true) {   // save=false: "이 방송 빼줘" = 오늘만 (기억 안 함)
    if (!word || OFF.includes(word)) return
    OFF.push(word); if (save) try { localStorage.setItem('tz_off', JSON.stringify(OFF.filter(w => !TODAY_OFF.includes(w)))) } catch { /* 기억 못 해도 이번 화면은 뺌 */ }
    if (!save) TODAY_OFF.push(word)
    if (ENG.raw) { engApply(offPlan(ENG.raw), st()); c.emit() }
  }
  // 12/16: 받은 편성을 이 TV 에 남겨 둠 → 서버가 잠깐 안 될 때(504·재배포) 예시 편성 대신 마지막으로 받은 편성을 지금 시각으로 잘라 바로 보여 줌
  const LAST = 'tz_plan_last'
  const keep = (r, p) => { try { localStorage.setItem(LAST, JSON.stringify({ k: JSON.stringify([r.genres, r.series]), p })) } catch { /* 너무 크거나 못 쓰면 안 남김 */ } }
  const kept = r => { try { const v = JSON.parse(localStorage.getItem(LAST) || 'null'); return v && v.k === JSON.stringify([r.genres, r.series]) && v.p && v.p.date ? v.p : null } catch { return null } }
  // 12/17 사용자: 처음 설정 직후 예시 방송을 먼저 틀었다가 5초쯤 뒤 진짜 편성의 지금 칸으로 저절로 바뀌던 것 → 편성이 올 때까지 홈에서 기다렸다가 그때 지금 칸을 틂
  function flushWait() { const s = st(); if (!s.waitPlay) return; s.waitPlay = false; if (s.s === 's04') c.play(ENG.hero ? ENG.hero.title : '걸어서 세계속으로') }
  function start(fromSetup, tries = 0) {
    if (!c.zapi) return
    const r = req(), my = ++tok, s0 = st(), autoProg = s0.s === 's03' ? s0.prog : null, t0 = Date.now()
    ENG.waiting = true
    if (fromSetup) { s0.fresh = true; ENG.seen = []; ENG.watching = null; ENG.ffBase = null; ENG.ffDays = 0; s0.ff = null }
    if (fromSetup) { c.say('고르신 취향으로 오늘 편성을 만들고 있어요.'); c.api(`POST /api/zones/${c.zapi}/tv/plan  ${JSON.stringify(r)} → 팀 엔진 하루표 만드는 중…`) }
    // 12/17 레드팀: 대신 편성(stand_in)을 먼저 보여 주고 몇 초 뒤 고른 대로 짠 편성으로 바꾸면 '지금 방송'이 눈앞에서 바뀜(요청 9번↑)
    // → 대신 편성은 보여 주지 않고 고른 대로 짠 편성(lite, 보통 2~3초)을 기다림. 12초 넘게 안 오면 그때만 대신 편성
    const firstReal = (p, t0w = Date.now()) => !p.stand_in ? Promise.resolve(p) : new Promise(res => {
      const url = `/api/zones/${enc(c.zapi)}/tv/plan`
      const again = () => c.setTimer(() => { if (my !== tok) return res(p); c.fetchJson(url, { method: 'POST', body: { ...r, lite: true } }).then(g => (g && !g.stand_in ? res(g) : Date.now() - t0w > 8000 ? res(p) : again()), () => (Date.now() - t0w > 8000 ? res(p) : again())) }, 700)   // 12/18: 1.5초 → 0.7초마다 (고른 대로 짠 답이 오자마자)
      again()
    })
    fetchPlan(r).then(p0 => firstReal(p0)).then((p: any) => {
      if (my !== tok) return; ENG.waiting = false; const s = st(); s.fresh = false; apply(p); if (!p.stand_in) keep(r, p)
      if (fromSetup && autoProg && s.s === 's03' && s.prog === autoProg && ENG.hero) { s.prog = ENG.hero.title; s.fromZone = false; s.info = true }
      flushWait()
      if (fromSetup) {
        if (/편성을 만들고/.test(s.toast)) s.toast = ''
        c.api(`POST /api/zones/${c.zapi}/tv/plan  {genres:[${r.genres.join(', ')}], series:[${r.series.join(', ') || '건너뜀'}], clock:${r.clock}} → 팀 엔진 하루표 ${p.day.length}칸 · ZONE ${p.zones.length}개 · 채널 ${p.channels.length}개 (${((Date.now() - t0) / 1000).toFixed(1)}초, 저장 없음)`)
      }
      c.emit()
      // 취향 더하기·넓히기가 오면 채움. stand_in(서버가 막 켜져 장르 하나짜리 대신 편성) 이면 고른 대로 짠 편성으로 바꿔 끼움 — 그대로 보고 있으면 지금 방송도
      // 12/15: 대신 편성이면 1초마다 lite 를 다시 받아 고른 대로 짠 편성(서버가 2초쯤에 기억)으로 먼저 바꿈 — full(11초) 을 기다리지 않음
      if (p.stand_in) {
        const url = `/api/zones/${enc(c.zapi)}/tv/plan`, swap = (f, n) => {
          if (my !== tok || ENG.raw !== p) return
          if (!f || f.stand_in) { if (n < 15) c.setTimer(() => c.fetchJson(url, { method: 'POST', body: { ...r, lite: true } }).then(g => swap(g, n + 1), () => swap(null, n + 1)), 1000); return }
          const s1 = st(), was = ENG.hero && ENG.hero.title; apply(f)
          if (s1.s === 's03' && !s1.fromZone && s1.prog === was && ENG.hero) { s1.prog = ENG.hero.title; s1.info = true }
          c.emit()
        }
        swap(null, 0)
      }
      if (p.lite) whole(r).then(f => {
        if (!f || f.lite || my !== tok) return
        const s1 = st(), was = ENG.hero && ENG.hero.title, stood = ENG.raw === p; apply(f)
        if (p.stand_in && stood && s1.s === 's03' && !s1.fromZone && s1.prog === was && ENG.hero) { s1.prog = ENG.hero.title; s1.info = true }
        c.emit()
      })
    }).catch(e => {
      if (my !== tok) return
      // 12/16: 한 번 실패로 바로 예시로 가지 않음 — 남겨 둔 편성이 있으면 그걸 먼저 보여 주고, 뒤에서 두 번까지 다시 받음
      const old = !ENG.plan && kept(r)
      if (old) { ENG.waiting = false; st().fresh = false; apply(old); flushWait(); if (/편성을 만들고/.test(st().toast)) st().toast = ''; c.api(`POST …/tv/plan 실패: ${e.message} → 이 TV 에 남겨 둔 편성(${old.date})을 지금 시각으로`); c.emit() }
      if (tries < 2) { c.setTimer(() => { if (my === tok) start(fromSetup && !old && !ENG.plan, tries + 1) }, 1500 * (tries + 1)); return }
      ENG.waiting = false; st().fresh = false; flushWait()
      if (fromSetup && !ENG.plan) { c.say('편성 서버에 연결하지 못해 예시 편성으로 보여 드려요.'); c.api(`POST …/tv/plan 실패: ${e.message} → 고정 예시`) }
      c.emit()
    })
  }
  // 채널 ▲▼ · 번호로 틀기 = 셋톱 채널표(번호순)와 그 시각 방송. 왼쪽 위 채널 번호, 오른쪽 위 방송사
  const channels = () => (ENG.plan ? ENG.plan.channels.filter(x => x.now) : [])
  let sugT = 0
  function showOsd(o) { const s = st(); s.engOsd = { ...o, until: Date.now() + 4000 }; c.clearTimer(osdT); osdT = c.setTimer(() => { st().engOsd = null; c.emit() }, 4100) }
  function tuneTo(ch, how) {
    const n = engShort(ch.now.title); c.play(n, false); st().info = true; ENG.ch = ch.number; ENG.chProg = n
    showOsd({ n: ch.number, name: ch.name, title: n, time: `${engHm(ch.now.start)} – ${engHm(ch.now.end)}`, next: ch.next ? engShort(ch.next.title) : '' })
    c.api(`${how} → ${ch.number}번 ${ch.name} ‘${n}’ (DB 채널표 · ${engHm(engAt())} 방송) · 직접 돌린 채널 → 그 시간대 자동 편성 멈춤 (실제 셋톱 전환은 연동 몫)`)
    watchEvent('channel', { channel_number: ch.number, program_id: ch.now.program_id || '' })
    // 12/17 녹화: 서버 답(2~16초)·5분 쉬기 때문에 6번 넘겨도 카드가 안 뜸 → 화면이 직접 셈 (1분 안에 5번 = 서버 BROWSE_HOPS 와 같은 규칙)
    const now = Date.now(); ENG.hops = (ENG.hops || []).filter(t => now - t <= 60000).concat(now)
    if (ENG.hops.length >= 5 && c.browseAsk && c.browseAsk()) { ENG.hops = []; ENG.browseAt = now }
  }
  // 12/15: 직접 시청 보호·제안 (서버 watch API) 을 화면에 연결. 직접 돌리면 알림 → 서버가 '보호 중'·제안(1분에 5번 넘김 = 취향 더하기·넓히기 카드 / 직접 튼 방송 끝 2분 전)을 돌려줌
  const wAt = () => `${(ENG.plan && ENG.plan.date) || ''}T${kst().hm}:00`
  function wState(r) {
    if (!r) return; ENG.watchMode = r.mode
    const g = r.suggest, s = st(); if (!g || ENG.sugSeen.has(g.id) || s.s !== 's03') return
    ENG.sugSeen.add(g.id)
    if (g.kind === 'browsing' && Date.now() - (ENG.browseAt || 0) < 120000) return   // 화면이 방금 띄움 → 늦게 온 서버 제안은 버림
    if (g.kind === 'browsing' && c.browseAsk && c.browseAsk()) { watchEvent('suggest_shown', { ref: g.id }, true); return }
    const title = g.slot ? engShort(g.slot.title) : ENG.hero ? ENG.hero.title : ''
    const text = g.slot || !title ? g.text : g.text.replace('오늘 편성표 방송', `‘${title}’`)
    s.wsug = { id: g.id, kind: g.kind, text, title, until: Date.now() + 15000 }
    c.clearTimer(sugT); sugT = c.setTimer(() => { if (st().wsug && st().wsug.id === g.id) { st().wsug = null; c.emit() } }, 15000)
    watchEvent('suggest_shown', { ref: g.id }, true); c.emit()
  }
  function watchEvent(kind, extra = {}, quiet = false) {
    if (!c.zapi || !ENG.plan) return
    c.fetchJson(`/api/zones/${enc(wid(c.zapi))}/watch/event`, { method: 'POST', body: { kind, at: wAt(), ...extra } }).then(r => { if (!quiet) wState(r) }).catch(() => {})
  }
  // 제안에 답: 확인 = 그 칸 틀기, 뒤로 = 그대로 (보던 방송 계속)
  function sugAnswer(yes) {
    const s = st(), g = s.wsug; if (!g) return false
    s.wsug = null; c.clearTimer(sugT); watchEvent('answer', { ref: g.id, value: yes ? 'yes' : 'no' }, true)
    if (yes && g.title) c.play(g.title, false); else c.say('알겠어요. 보시던 방송 그대로 둘게요.')
    c.emit(); return true
  }
  // 채널 ▲▼ (true = 엔진이 처리함)
  function surf(b) {
    const s = st(), chs = channels(); if (!/^ch/.test(b) || !chs.length || c.setup() || s.s === 'ad') return false
    const d = b === 'chUp' ? 1 : -1, n = chs.length, cur = ENG.chProg === s.prog ? ENG.ch : ENG.chOf[s.prog]
    let i = chs.findIndex(x => x.number === cur)
    i = i >= 0 ? (i + d + n) % n : d > 0 ? Math.max(0, chs.findIndex(x => x.number > (cur || 0))) : (chs.findLastIndex(x => x.number < (cur || 1e9)) + n) % n
    tuneTo(chs[i], `채널 ${d > 0 ? '▲' : '▼'} · 셋톱 번호순`); return true
  }
  // 번호로 바로 (true/false = 엔진이 답함, null = 원래 동작). 셋톱에 없는 번호는 지어내서 틀지 않고 가까운 채널을 알려 줌 (LG 채널 101~ 은 원래 동작)
  function tune(num, lgOwn) {
    const n = Number(num), chs = channels(); if (!chs.length || c.setup() || st().s === 'ad') return null
    const hit = chs.find(x => x.number === n); if (hit) { tuneTo(hit, '음성 번호'); return true }
    if (lgOwn) return null
    const idle = ENG.plan.channels.find(x => x.number === n)   // 채널은 있는데 이 시각 뒤로 방송이 없음 (서버 idle_channel 과 같은 말)
    if (idle) { c.say(`${n}번 ${idle.name} 채널은 지금 이후로 오늘 방송이 없어요. 다른 번호를 말씀해 주세요.`); c.api(`번호로 틀기 ${n} → 채널은 있으나 ${engHm(engAt())} 뒤 방송 없음`); return true }
    const near = chs.slice().sort((a, b) => Math.abs(a.number - n) - Math.abs(b.number - n) || a.number - b.number)[0]
    const eul = /[가-힣]$/.test(near.name) && (near.name.charCodeAt(near.name.length - 1) - 0xAC00) % 28 ? '을' : '를'
    c.say(`${n}번은 지금 쓰시는 셋톱에 없는 채널이에요. 가까운 ${near.number}번 ${near.name}${eul} 보시려면 “${near.number}번 틀어줘”라고 말씀해 주세요.`)
    c.api(`번호로 틀기 ${n} → 셋톱 채널표에 없음 (지어내서 틀지 않음) · 가까운 ${near.number}번 안내`); return true
  }
  // 편성표·ZONE 에서 방송이 바뀌어 틀릴 때도 채널 띠 (왼쪽 위 번호 · 오른쪽 위 방송사)
  function osdOnPlay() {
    const s = st(), cur = s.s === 's03' && !ENG.waiting && ENG.plan ? s.prog : null
    if (cur === ENG.osdProg) return; ENG.osdProg = cur
    const z = s.fromZone && ZONES[s.zi] && ZONES[s.zi].eng, same = y => engShort(y.title) === cur
    const x = cur && ((z && z.items.find(same)) || (ENG.day || []).find(same) || ENG.item[cur]); if (!x || (s.engOsd && s.engOsd.title === cur && Date.now() < s.engOsd.until)) return
    // 12/17 사용자(카드): 실제로는 유튜브 영상이 나오는 LG 채널 칸엔 '무료·광고' 표시를 안 붙임 (다른 플랫폼 영상 안엔 광고 X)
    const src = engSrc(x), lg = src === 'lg', yt = !!(x.video && x.video.id)
    showOsd({ n: x.channel_number, name: lg ? engLgName(x) : ENG.station[x.channel_id] || x.channel_id, title: cur, lg: lg && !yt, head: src === 'live' ? '' : engSrcName(x), time: `${engHm(x.start)} – ${engHm(x.end)}`, next: '' })
    if (src !== 'live') c.api(`ZONE ${engSrcName(x)} 칸 ‘${x.title}’ (${engHm(x.start)}–${engHm(x.end)}) — 팀 ZONE 자동 편성: ${x.reason || x.label}${lg && !yt ? ' · 무료·광고 방송 = 광고 수익 자리' : ''}`)
  }
  // 시연 중 '본 방송' = 8초 넘게 머문 방송 (채널을 휙휙 넘긴 건 안 셈)
  function seen() {
    const s = st(), cur = s.s === 's03' && !ENG.waiting ? s.prog : null, w = ENG.watching
    if (w && w.prog === cur) return
    if (w && Date.now() - w.t >= 8000 && !ENG.seen.includes(w.prog)) ENG.seen.push(w.prog)
    ENG.watching = cur ? { prog: cur, t: Date.now() } : null
  }
  // 영상이 없는 칸을 틀면 서버에 한 번 물어 그 프로그램 영상을 찾음 (GET …/tv/find). 못 찾으면 그대로 그림
  function findVideo() {
    const n = st().prog; if (!n || !c.zapi || !(VID.none.has(n) || VID.up.has(n)) || VID.asked.has(n)) return
    VID.asked.add(n)
    c.fetchJson(`/api/zones/${enc(c.zapi)}/tv/find?title=${enc(VID.full[n] || n)}&channel=${enc(VID.ch[n] || '')}`).then(d => {
      if (!d || !d.video) return
      const v = d.video; VID.none.delete(n); VID.up.delete(n); VID.has.add(n)
      Object.keys(ZN).forEach(k => setVideo(n, k, { id: v.id, start: v.start || 0, title: v.title, channel: v.channel, program: '', zone: k, checked: 1, how: v.how }))
      if (st().prog === n) c.emit()
    }).catch(() => {})
  }
  // 그릴 때마다 (옛 render 감싸기): 처음 설정을 막 끝냈으면 엔진 하루표로 · 2단계에 들어오면 미리 부르기 · 띠·카드를 지금 상태에 맞춤
  // 12/14 사용자: 처음 설정 뒤 편성 대기 최대 5초 → 장르·프로그램을 고르는 동안 미리 받아 둠 (같은 취향이면 fetchPlan 이 한 번만 부름)
  let preT = 0, preK = ''
  function prefetch() {
    const s = st(); if (!c.zapi || !['s01', 's01b'].includes(s.s) || !s.genres.length) return
    const r = req(), k = JSON.stringify([r.genres, r.series, r.show]); if (k === preK) return
    preK = k; c.clearTimer(preT); preT = c.setTimer(() => { fetchPlan(r).catch(() => {}) }, 400)
  }
  function beforeDraw() {
    const s = st(), setup = c.setup()
    prefetch()
    if (c.zapi) {
      if (wasSetup && !setup) start(last === 's01b' || last === 's02')   // 바로가기로 건너뛴 땐 방송을 안 바꿈
      else if (setup && s.s === 's01b' && last !== 's01b') fetchPlan(req()).catch(() => {})
      // 01-2 에서 고르는 대로(1.5초 멈추면) 그 취향 편성을 미리 부탁해 둠
      if (s.s === 's01b') { const k = JSON.stringify([s.genres, s.picked]); if (k !== pre.k) { pre.k = k; c.clearTimer(pre.t); pre.t = c.setTimer(() => { if (st().s === 's01b') fetchPlan(req()).catch(() => {}) }, 1500) } }
    }
    wasSetup = setup; last = s.s
    if (ENG.plan && !s.fromZone) engWindow(s.prog)
    engSync(s); seen(); osdOnPlay()
    if (s.s === 's03') findVideo()
  }
  // 지금 칸이 끝났거나 30분 지났으면 다시 받음 (20초마다 봄)
  function tick() {
    const s = st()
    if (ENG.plan && ENG.watchMode === 'manual' && c.zapi && s.s === 's03') c.fetchJson(`/api/zones/${enc(wid(c.zapi))}/watch/state?at=${enc(wAt())}`).then(wState).catch(() => {})   // 직접 튼 방송 끝 2분 전 '이어서' 제안
    if (!ENG.plan || ENG.waiting || CLOCK_FIXED || c.setup() || s.ff) return
    const cur = (ENG.day || [])[ENG.now], now = `${ENG.plan.date}T${kst().hm}:00`
    if ((cur && String(cur.end).slice(0, 19) <= now) || Date.now() - VID.at > 30 * 60e3) { Object.keys(cache).forEach(k => { delete cache[k] }); VID.at = Date.now(); start(false) }
  }
  // "다음 방송 틀어줘": 보던 편성표의 다음 칸 (ZONE 에서 보던 중이면 그 ZONE 엔진 편성, 아니면 하루표). false = 원래 동작
  function nextProgram() {
    const s = st(); if (c.setup()) return true
    if (s.fromZone) { const z = s.zone === 'new' ? null : ZONES[s.zi]; if (!z || !z.eng) return false; const all = z.eng.items.filter(x => x.source !== 'ad').map(x => engShort(x.title)); if (!all.length) return false; c.play(all[(all.indexOf(s.prog) + 1) % all.length], true); return true }
    if (!ENG.plan || !ENG.day || !ENG.day.length) return false
    const d = ENG.day.map(x => engShort(x.title)); let i = d.findIndex((t, k) => t === s.prog && k >= ENG.now); if (i < 0) i = d.indexOf(s.prog)
    c.play(d[i < 0 ? ENG.now : (i + 1) % d.length], false); return true
  }
  // ── 시연용 '써 볼수록 바뀌는 하루표' (진행자만: Shift+F = 1일째 → 4일째 → 8일째 넘김 · Shift+R = 되돌리기) ──
  // 12/16 사용자: 예전 Shift+F(3일 뒤 전/후 표)는 날짜도 안 바뀌고 한눈에 안 들어옴 → 날짜가 넘어가며 칸이 바뀌는 화면.
  // 같은 날 편성표에 3일·7일 치 가상 시청 기록을 넣어 팀 엔진을 다시 돌린 것 (저장 없음). 날짜는 '써 본 날수'를 보이려고 더함
  let ffT = 0
  function ffRun(v, i) {
    c.clearTimer(ffT); const s = st(); if (s.ff !== v) return
    v.idx = i; c.emit()
    if (i < v.steps.length - 1 && !v.hold) ffT = c.setTimer(() => ffRun(v, i + 1), FF_MS)
  }
  function fastForward() {
    const s = st()
    if (!c.zapi || !ENG.plan) { c.say('서버로 연 화면에서만 빨리 감을 수 있어요.'); c.emit(); return }
    if (c.setup()) { c.say('처음 설정을 마친 뒤에 빨리 감을 수 있어요.'); c.emit(); return }
    if (s.ff) { ffRun(s.ff, 0); return }   // 판이 떠 있으면 처음부터 다시 넘김
    const base = ENG.ffBase || ENG.plan, t0 = Date.now()
    const watched = [...new Set([...ENG.seen, ...(s.s === 's03' ? [s.prog] : [])].map(n => ENG.sk[n] || ENG.series[n]).filter(Boolean))].slice(-5)
    c.say('일주일 동안 보신 걸 넣어 보는 중이에요…'); c.emit()
    Promise.all(FF_STEPS.slice(1).map(d => c.fetchJson(`/api/zones/${enc(c.zapi)}/tv/plan`, { method: 'POST', body: { ...req(), lite: false, days_after: d, watched } }))).then(ps => {
      const s2 = st(), last = ps[ps.length - 1]
      ENG.ffBase ??= base; ENG.ffDays = FF_STEPS[FF_STEPS.length - 1]
      const v = { before: base, after: last, days: ENG.ffDays, steps: [base, ...ps].map((p, k) => ({ days: FF_STEPS[k], p })), idx: 0, hold: false }
      s2.ff = v
      if (/보는 중/.test(s2.toast)) s2.toast = ''
      c.api(`[시연용 써 볼수록] POST …/tv/plan {days_after: ${FF_STEPS.slice(1).join('·')}, watched: [${watched.join(', ') || '없음'}]} → 가상 시청 기록 ${last.history.length}개 (저장 없음) → 팀 엔진 다시 (${((Date.now() - t0) / 1000).toFixed(1)}초)`)
      ffRun(v, 0)
    }).catch(e => { c.say(`빨리 감지 못했어요. (${e.message})`); c.emit() })
  }
  function ffClose(go) {
    c.clearTimer(ffT); const s = st(), v = s.ff; s.ff = null; if (!v) return
    if (go) { apply(v.after); s.hist = []; if (ENG.hero) c.play(ENG.hero.title); c.say(`${v.days}일 동안 보신 걸 반영한 오늘 편성이에요.`) }
    c.emit()
  }
  function ffUndo() {
    c.clearTimer(ffT)
    if (!ENG.ffBase) return; const s = st(); s.ff = null; apply(ENG.ffBase); ENG.ffBase = null; ENG.ffDays = 0
    if (!c.setup() && ENG.hero) { s.hist = []; c.play(ENG.hero.title) }
    c.say('빨리 감기 전(처음 설정만 한 편성)으로 되돌렸어요.'); c.api('[시연용 빨리 감기] 되돌리기 → 처음 설정 편성'); c.emit()
  }
  // 확인 = 마지막 날 편성으로 보기 · ◀▶ = 날짜 하나씩 (자동 넘김 멈춤) · 뒤로·홈 = 닫기
  function ffKey(k) {
    const v = st().ff; if (!v) return
    if (k === 'Enter') ffClose(true)
    else if (k === 'Escape' || k === 'Home' || k === 'Back') ffClose(false)
    else if (k === 'ArrowRight' || k === 'ArrowLeft') { v.hold = true; ffRun(v, Math.max(0, Math.min(v.steps.length - 1, v.idx + (k === 'ArrowRight' ? 1 : -1)))) }
  }
  function reset() { tok++; Object.keys(cache).forEach(k => { delete cache[k] }); wasSetup = true; last = 's00'; c.clearTimer(osdT); c.clearTimer(pre.t); pre = { k: '', t: 0 } }
  const fromSetup = () => { last = 's02'; wasSetup = true }   // 처음 설정을 막 마친 것과 같은 길 (기억한 취향으로 이어 볼 때)
  // ③ 관심 활용 KPI (12/16): save = My Point 저장 · send = 폰으로 보내기 · plus_pick = My Point+ 이용 방식(value ad·once·sub)
  const track = (kind, value = '') => watchEvent(kind, value ? { value } : {}, true)
  return { off, sugAnswer, req, track, fetchPlan, baseline, start, fromSetup, surf, tune, beforeDraw, tick, nextProgram, fastForward, ffClose, ffUndo, ffKey, reset, learn: engLearn }
}
// '써 볼수록 바뀌는 하루표' 판 내용 (그림은 overlays/EngLayer.tsx)
const FF_ROWS = 6
const WEEK = '일월화수목금토'
export function ffView(v) {
  const step = v.steps[v.idx] || v.steps[0], first = v.steps[0].p, p = step.p
  const all = q => q.day.filter(x => x.source !== 'ad'), hs = q => new Set(q.history.map(h => h.series_key))
  const at = String(first.at || ''), row = q => q.day.filter(x => x.source !== 'ad' && (!at || String(x.end) > at)).slice(0, FF_ROWS)   // 세 날 모두 같은 시각부터
  const had = new Set(all(first).map(x => engShort(x.title)))
  // 오른쪽 판 = 그날까지 자주 보신 방송 순위 (가상 기록) + 오늘 편성에 들어왔으면 ✓ — 1일째엔 비어 있다가 날마다 쌓임
  const top: Record<string, { n: number; m: number; k: string }> = {}; p.history.forEach(h => { const t = top[h.title] ||= { n: 0, m: 0, k: h.series_key }; t.n++; t.m += h.minutes })
  // 12/21 사용자: 순위는 분으로 매기고 '번'을 보여 줘 순서가 틀려 보였음 → 본 횟수 순(같으면 분). 오늘 편성 어디에 들어갔는지 시각까지
  const slotOf = k => all(p).find(x => x.series_key === k)
  const rank = Object.entries(top).sort((x, y) => y[1].n - x[1].n || y[1].m - x[1].m).slice(0, 4).map(([t, x]) => { const it = slotOf(x.k); return { n: engShort(t), times: x.n, on: !!it, hm: it ? engHm(it.start) : '' } })
  const rows = row(p).map(it => { const n = engShort(it.title); return { hm: engHm(it.start), n, nu: step.days > 0 && !had.has(n), mine: hs(p).has(it.series_key) } })
  const changed = step.days ? all(p).filter(x => !had.has(engShort(x.title))).length : 0
  const d = new Date(`${String(first.date).slice(0, 10)}T12:00:00`); d.setDate(d.getDate() + step.days)
  return {
    idx: v.idx, total: v.steps.length, hold: v.hold,
    date: `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEK[d.getDay()]})`, dayNo: `${step.days + 1}일째`,
    steps: v.steps.map(x => `${x.days + 1}일째`),
    rows, rank, changed, of: all(p).length,
    seen: step.days ? `${step.days}일 동안 보신 걸 넣어 다시 짠 오늘 편성이에요` : '처음 설정만 한 날이에요',
  }
}
export { COPY }
