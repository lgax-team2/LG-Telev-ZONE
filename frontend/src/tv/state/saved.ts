// 07.1 저장한 정보 목록 (화면·홈 띠·리모컨 칸이 같이 씀)
// 순서 = 지금 My Point 에서 본 것 → 서버에 저장한 곳(최근 것 먼저) → 비면 피그마 예시. 주제 칩은 목록에 있는 주제만
import { PG,ZONES } from '../data/demo.ts';

export const SV_DEF = [
  { name: '포지타노', show: '걸어서 세계속으로', q: '저 마을은 어디예요?', prog: '걸어서 세계속으로', tag: '여행', when: '', ex: true, img: 'cinque',
    head: '이탈리아 포지타노 편', ask: '저 마을은 어디예요?', ans: '포지타노는 이탈리아 아말피 해안에 위치한 마을이에요. 절벽을 따라 이어지는 알록달록한 집들과 아름다운 해변 풍경으로 유명해요.',
    plan: ['My Point+ 여행 플래너로 계획 세우기', '가 볼 곳, 가는 길, 챙길 것까지 한 번에 정리해 드려요.'],
    place: { name: '포지타노', region: '이탈리아', kind: '마을', note: '', sources: [], sights: [] } },   // 예시 칸도 저장 없이 바로 계획 (12/15 사용자)
  // 12/16 사용자: 요리 예시 = 요리 프로그램에 실제로 나온 요리. 재료·순서는 기사에 나온 것만 (지어내지 않음)
  { name: '밤 티라미수', show: '흑백요리사', q: '방송에 나온 요리는?', prog: '흑백요리사 8화', tag: '요리', when: '', ex: true, img: 'tiramisu',
    head: '흑백요리사 · 나폴리 맛피아', ask: '저 디저트는 뭐예요?', ans: '나폴리 맛피아가 편의점 재료 미션에서 만든 ‘밤 티라미수’예요. 맛밤으로 만든 밤 크림이 들어가요.',
    plan: ['이 정보로 요리 준비도 할 수 있어요', 'AI가 재료와 만드는 순서를 짧게 정리해 드려요.'],
    // 재료·순서 근거: 엘르 코리아 2024.10.1 '흑백요리사 8화 밤 티라미수 만드는 법' (화면엔 출처 안 띄움, 12/16 사용자)
    dish: { name: '밤 티라미수', img: 'tiramisu', show: '흑백요리사', kind: '디저트', sources: [],
      recipe: { from: '흑백요리사에 나온 디저트',
        ingredients: ['맛밤', '우유', '크림치즈', '다이제(통밀 과자)', '토피넛 라떼', '크림빵', '요거트 그래놀라'],
        steps: ['맛밤을 우유에 살짝 끓여 갈아요', '밤 퓨레에 크림치즈를 섞어 식혀요', '다이제를 토피넛 라떼에 적셔 깔아요', '크림빵 크림 + 밤 크림을 올려요', '볶은 그래놀라를 얹으면 끝'] } } },
]
// 12/16: 예시 칸은 '예시'로 표시(저장한 척 X). 12/16 사용자: 무료 = 2칸, 그 아래는 잠금 (ZONE+ 구독하면 열림)
export const SV_FREE = 3   // 12/21 사용자(최신): 무료 3개, 4번째 칸부터 잠금
// 12/18 사용자: 저장 자체를 ZONE 상관없이 전체 2개까지 (ZONE마다 2개면 사실상 무제한). 구독하면 제한 없음
export const SV_FULL_SAY = '무료로는 2개까지 담을 수 있어요. 담은 것을 빼거나 ZONE+로 더 담아 보세요.'
export const svFull = (st, places: { name: string }[], name = '') => !(st.pass && st.pass.sub) && places.length >= SV_FREE && !places.some(p => p.name === name)

const batchim = w => { const c = String(w || '').charCodeAt(String(w || '').length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0 }
export const eunNeun = w => (batchim(w) ? '은' : '는')
export const euroRo = w => { const b = batchim(w); return b && b !== 8 ? '으로' : '로' }   // ㄹ 받침 = '로'
// 12/21 사용자: 영상 썸네일(자막 글자가 비치고 저화질)은 배너·카드 그림으로 안 씀 → 고화질 실사진. 맞는 사진이 없으면 글자 없는 기본 풍경
const isStill = s => /ytimg\.com|^yt_|\/vi\//.test(String(s || ''))
const PLACE_PIC: [RegExp, string][] = [[/포지타노|아말피/, 'amalfi'], [/친퀘테레|친케테레/, 'cinque']]
const placePic = (name, img) => { const k = (PLACE_PIC.find(([re]) => re.test(name)) || [])[1]; return k || (isStill(img) ? 'coast' : img) }
const imgOf = s => (!s ? 'coast' : s.startsWith('sample:') ? s.slice(7) : s)

// 서버 SavedPlace → 목록 칸
function placeItem(p) {
  return { name: p.name, q: `${p.name}${eunNeun(p.name)} 어디에 있나요?`, prog: p.program_title || '방송에서 찾은 곳', tag: '여행', when: '', img: placePic(p.name, imgOf(p.image)),
    head: [p.region, p.name].filter(Boolean).join(' '), ask: '저기는 어디예요?',
    ans: p.lead || p.note || `${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`.trim(),
    plan: SV_DEF[0].plan, place: p }
}

// 지금 My Point 에서 본 것 (mpPlace·mpHead 는 tv.js 가 넘김 → 고리 import 막음)
function nowItem(st, mpPlace, mpHead) {
  const e = st.mp && st.mp.ep, p = mpPlace(st), dh = !p && e && (e.dishes || [])[0]
  if (!e || (!p && !dh && !st.saved)) return null
  const d = SV_DEF[0]
  return { ...d, show: st.prog, name: p ? p.name : e.title || st.prog, when: '오늘', ex: false, q: p ? `${p.name}${eunNeun(p.name)} 어디에 있나요?` : (st.mp.q || d.q),
    prog: e.title || st.prog, img: p ? placePic(p.name, (PG[st.prog] || {}).img || d.img) : (isStill((PG[st.prog] || {}).img) ? d.img : (PG[st.prog] || {}).img) || d.img, head: mpHead(e) || e.title || st.prog, ask: st.mp.q || d.ask,
    ans: p ? [p.note, `${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`].filter(Boolean).join(' ') : String(e.say || d.ans),
    place: p || null,
    // 12/21 QA: 곳이 아닌 질문(출연자 누구야 등)까지 '여행'으로 저장되고 여행 플래너 배너 → 신안 계획이 뜨던 것.
    // 곳이 있을 때만 여행·계획 배너, 아니면 '방송' 칸으로 배너 없이
    // 12/21 사용자: 음식이 담긴 칸은 '요리' 칸 + 레시피 만들기 (일반 요리법 그대로 서버 recipe 로, 방송 레시피 지어내지 않음)
    ...(p ? {} : dh ? { tag: '요리', name: dh.name, dish: { name: dh.name, img: isStill((PG[st.prog] || {}).img) ? 'table' : (PG[st.prog] || {}).img || 'table', show: st.prog, kind: '', sources: [] },
      plan: ['이 음식으로 레시피 만들기', 'AI가 재료와 만드는 순서를 짧게 정리해 드려요.'] } : { tag: '방송', plan: null }) }
}

export function svAll(st, mpPlace = () => null, mpHead = () => '') {
  const now = nowItem(st, mpPlace, mpHead), real = (st.svPlaces || []).filter((p, i, a) => a.findIndex(q => q.name === p.name) === i).map(placeItem)   // 12/21: 같은 곳 두 줄이면 한 칸
  const list = [...(now ? [now] : []), ...real.filter(r => !now || r.name !== now.name)]
  if (!list.length) return SV_DEF
  return list.some(x => x.tag === '요리') ? list : [...list, SV_DEF[1]]   // 요리 예시는 시연용으로 늘 한 칸
}

// 12/15 사용자: 기본 = 저장한 것 2개(최근 것) 그대로. 위 토글 = ZONE 기능 주제 (여행·요리 = 저장한 것만, 나머지 = 그 기능 바로 열기 칸)
// fx = 기능 화면 키 (state/fx.js FX). tag 가 있으면 그 주제로 저장한 칸만 보여 줌
// 12/16 사용자: 배움 = 취미 가이드(사진 판)만. '문화 탐방 수첩'은 저장한 정보 목록에서 뺌 (빈 수첩 화면으로 가던 것)
export const SV_TOPICS = [
  { key: '전체', name: '저장한 정보 전체' },
  { key: '여행', name: '여행 · 방송 속 그곳', tag: '여행' },
  { key: '요리', name: '요리 · 우리 집 레시피', tag: '요리' },
  { key: '동물', name: '동물 · 앨범과 동식물 도감', fx: 'animal', img: 'dog', q: '이 꽃 이름이 뭐였더라?', ans: '가족이 보낸 사진은 앨범에 모이고, 도감에선 찍은 동물·꽃으로 빈칸을 하나씩 채워요.' },
  { key: '취미', name: '배움 · 가까운 체험 예약', fx: 'culture', img: 'folk', q: '이번 주, 가까운 데서 몸 좀 써 볼까요?', ans: '파크골프·스크린골프·아쿠아로빅처럼 빈자리 있는 체험을 고르고, 편한 시간에 바로 예약해 드려요.' },   // 12/16 사용자: 취미 가이드 대신 체험 예약
  { key: '인연', name: '사랑 · 인물 관계도', fx: 'love', img: 'love_walk', q: '누가 누구와 어떤 사이였죠?', ans: '옛 드라마 속 인물들이 서로 어떤 사이인지 한눈에 보여 드려요.' },
  { key: '공연', name: '추억 · 최애 가수 공연 소식', fx: 'memory', img: 'singing', q: '좋아하는 가수 공연이 있을까요?', ans: '즐겨 보시는 가수의 다가오는 공연 일정을 모아 보여 드려요.' },
]
// 12/16 사용자: 칩 대신 펼침 목록 (VS Code 메뉴처럼) = ZONE 이름 · 기능. zone = 그 기능이 있는 ZONE (demo.ts ZONES key)
const TOPIC_ZONE = { 여행: 'travel', 요리: 'food', 동물: 'animal', 취미: 'culture', 공연: 'memory', 인연: 'love' }
export function svMenu(tags) {
  return tags.map(k => {
    const t = SV_TOPICS.find(x => x.key === k) || SV_TOPICS[0], z = ZONES.find(x => x.key === TOPIC_ZONE[k])
    return { key: k, zone: z ? z.name.replace(/\s*ZONE$/, '') : '', label: t.key === '전체' ? '저장한 정보 전체' : t.name.split(' · ').pop(), sep: k === '전체' }   // 12/16 사용자: 목록을 줄로 나누지 않음
  })
}
const fxItem = t => ({ name: t.name, q: t.q, prog: '오늘 방송에서 바로', tag: t.key, when: '', img: t.img, head: t.name, ask: t.q, ans: t.ans,
  plan: [`${t.name.split(' · ').pop()} 바로 열기`, t.ans], fx: t.fx })
// 옛 이름 (다른 곳에서 부를 수 있게 남김)
export const svZoneName = k => (SV_TOPICS.find(t => t.key === k) || SV_TOPICS[0]).name
export const svRemember = () => {}

// 화면이 보는 값: 주제들, 지금 주제(기본 = 전체), 그 주제 목록(최신순/오래된순, 2칸), 오른쪽에 펼칠 칸
export function svView(st, focus, mpPlace, mpHead) {
  const all = svAll(st, mpPlace, mpHead)
  const topics = SV_TOPICS.filter(t => !t.tag || all.some(x => x.tag === t.tag))
  const topic = topics.find(t => t.key === st.svTag) || topics[0]
  const hit = topic.fx ? [fxItem(topic)] : all.filter(x => !topic.tag || x.tag === topic.tag)
  const sorted = st.svOld ? [...hit].reverse() : hit
  // 12/16 사용자: 무료 칸(SV_FREE)만 열림, 나머지는 아래 잠금 칸에 개수로 (구독하면 다 보임)
  const open = topic.fx || (st.pass && st.pass.sub) ? sorted : sorted.slice(0, SV_FREE), locked = sorted.length - open.length
  const at = /^i\d+$/.test(String(focus || '')) ? +focus.slice(1) : st.svi || 0
  return { all, tags: topics.map(t => t.key), tag: topic.key, name: topic.name, list: open, locked, cur: open[at] || open[0],
    quota: st.pass && st.pass.sub ? '' : `${Math.min(all.length, SV_FREE)}/${SV_FREE}` }   // 12/21 사용자: 숫자만('저장했어요' 글 뺌)
}

// 홈 띠 한 줄: 최근 저장한 것 하나 + 그걸로 할 수 있는 일 (매번 바뀜)
export function svBand(st, mpPlace, mpHead) {
  // 12/15 사용자: 기본 = 예시 포지타노 (방금 본 게 있으면 그것)
  const it = nowItem(st, mpPlace, mpHead) || SV_DEF[0], nm = it.name, when = it.ex ? '방송에서 본' : it.when ? `${it.when} 저장한` : '저장한'
  if (it.tag === '요리') return `${when} ‘${nm}’, 식구 수에 맞게 레시피 정리해 볼까요?`
  if (it.tag === '방송') return `${when} ‘${nm}’ 이야기, 다시 확인해 보세요.`
  return `${when} ‘${nm}’${euroRo(nm)} 여행 계획 짜 볼까요?`
}

// 홈 '나의 저장 정보' 띠 (12/15 사용자 시안): 개수 + 실제 저장한 것으로 만든 한 줄 ('포지타노 위치와 방송 속 요리 정보를 다시 확인해보세요.')
export function svSummary(st, mpPlace, mpHead) {
  const all = svAll(st, mpPlace, mpHead), place = all.find(x => x.tag === '여행'), dish = all.find(x => x.tag === '요리')
  const count = st.pass && st.pass.sub ? all.length : Math.min(all.length, SV_FREE)   // 12/17: 홈 개수 = 안에서 보이는 무료 칸 수 (잠긴 칸은 안 셈)
  const line = place && dish ? `${place.name} 위치와 방송 속 요리 정보를 다시 확인해보세요.`
    : place ? `${place.name} 위치와 방송 속 여행 정보를 다시 확인해보세요.`
    : dish ? `방송 속 ${dish.name} 요리 정보를 다시 확인해보세요.`
    : `${all[0].name} 정보를 다시 확인해보세요.`
  return { count, line }
}

// 저장함 아래 잠금 칸 글 (무료 칸 + 잠금, 구독하면 열림. 12/17 3칸)
export function svQuota(st, mpPlace, mpHead) {
  if (st.pass && st.pass.sub) return ['ZONE+ 구독 중이라 다 열려 있어요.', '방송에서 본 것을 마음껏 모아 두세요.']
  const v = svView(st, null, mpPlace, mpHead)
  if (v.locked) return [`잠긴 정보 ${v.locked}개가 더 있어요.`, 'ZONE+로 더 많이 볼 수 있어요.']
  return [`무료로 ${SV_FREE}개까지 볼 수 있어요.`, 'ZONE+로 더 많이 저장할 수 있어요.']
}
