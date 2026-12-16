// 07.1 저장한 정보 목록 (화면·홈 띠·리모컨 칸이 같이 씀)
// 순서 = 지금 My Point 에서 본 것 → 서버에 저장한 곳(최근 것 먼저) → 비면 피그마 예시. 주제 칩은 목록에 있는 주제만
import { PG } from '../data/demo.ts';

export const SV_DEF = [
  { name: '포지타노', show: '걸어서 세계속으로', q: '포지타노는 어디에 있나요?', prog: '걸어서 세계 속으로', tag: '여행', when: '', ex: true, img: 'cinque',
    head: '이탈리아 포지타노 편', ask: '저 마을은 어디예요?', ans: '포지타노는 이탈리아 아말피 해안에 위치한 마을이에요. 절벽을 따라 이어지는 알록달록한 집들과 아름다운 해변 풍경으로 유명해요.',
    plan: ['이 정보로 여행 계획도 만들 수 있어요', 'AI가 여행 일정과 이동 경로, 방문지 추천, 준비물까지 나에게 맞게 정리해 드려요.'],
    place: { name: '포지타노', region: '이탈리아', kind: '마을', note: '', sources: [], sights: [] } },   // 예시 칸도 저장 없이 바로 계획 (12/15 사용자)
  { name: '된장찌개', show: '한국인의 밥상', q: '방송에 나온 요리는?', prog: '한국인의 밥상', tag: '요리', when: '', ex: true, img: 'food2',
    head: '한국인의 밥상', ask: '저 음식은 뭐예요?', ans: '방송에 나온 된장찌개예요. 집된장과 제철 채소로 끓여 구수한 맛이 나요.',
    plan: ['이 정보로 요리 준비도 할 수 있어요', 'AI가 재료와 만드는 순서를 식구 수에 맞게 정리해 드려요.'],
    dish: { name: '된장찌개', sources: [] } },
]
// 12/16: 예시 칸은 '예시'로 표시(저장한 척 X). 무료 저장 개수, 넘으면 ZONE+ 구독 안내
export const SV_FREE = 3
// 주제 칩 순서 (있는 것만 보임)
export const SV_TAGS = ['여행', '요리', '동물', '배움']

const batchim = w => { const c = String(w || '').charCodeAt(String(w || '').length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0 }
export const eunNeun = w => (batchim(w) ? '은' : '는')
export const euroRo = w => { const b = batchim(w); return b && b !== 8 ? '으로' : '로' }   // ㄹ 받침 = '로'
const imgOf = s => (!s ? 'coast' : s.startsWith('sample:') ? s.slice(7) : s)

// 서버 SavedPlace → 목록 칸
function placeItem(p) {
  return { name: p.name, q: `${p.name}${eunNeun(p.name)} 어디에 있나요?`, prog: p.program_title || '방송에서 찾은 곳', tag: '여행', when: '', img: imgOf(p.image),
    head: [p.region, p.name].filter(Boolean).join(' '), ask: '저기는 어디예요?',
    ans: p.lead || p.note || `${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`.trim(),
    plan: SV_DEF[0].plan, place: p }
}

// 지금 My Point 에서 본 것 (mpPlace·mpHead 는 tv.js 가 넘김 → 고리 import 막음)
function nowItem(st, mpPlace, mpHead) {
  const e = st.mp && st.mp.ep, p = mpPlace(st)
  if (!e || (!p && !st.saved)) return null
  const d = SV_DEF[0]
  return { ...d, show: st.prog, name: p ? p.name : e.title || st.prog, when: '오늘', ex: false, q: p ? `${p.name}${eunNeun(p.name)} 어디에 있나요?` : (st.mp.q || d.q),
    prog: e.title || st.prog, img: (PG[st.prog] || {}).img || d.img, head: mpHead(e) || e.title || st.prog, ask: st.mp.q || d.ask,
    ans: p ? [p.note, `${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`].filter(Boolean).join(' ') : String(e.say || d.ans),
    place: p || null }
}

export function svAll(st, mpPlace = () => null, mpHead = () => '') {
  const now = nowItem(st, mpPlace, mpHead), real = (st.svPlaces || []).map(placeItem)
  const list = [...(now ? [now] : []), ...real.filter(r => !now || r.name !== now.name)]
  if (!list.length) return SV_DEF
  return list.some(x => x.tag === '요리') ? list : [...list, SV_DEF[1]]   // 요리 예시는 시연용으로 늘 한 칸
}

// 12/15 사용자: 기본 = 저장한 것 2개(최근 것) 그대로. 위 토글 = ZONE 기능 주제 (여행·요리 = 저장한 것만, 나머지 = 그 기능 바로 열기 칸)
// fx = 기능 화면 키 (state/fx.js FX). tag 가 있으면 그 주제로 저장한 칸만 보여 줌
export const SV_TOPICS = [
  { key: '전체', name: '저장한 정보 전체' },
  { key: '여행', name: '여행 · 방송 속 그곳', tag: '여행' },
  { key: '요리', name: '요리 · 우리 집 레시피', tag: '요리' },
  { key: '동물', name: '동물 · 우리 집 동물 앨범', fx: 'animal', img: 'dog', q: '오늘 나온 동물을 모아 볼까요?', ans: '오늘 방송에 나온 동물들을 사진첩처럼 모아 보여 드려요. 마음에 드는 장면은 가족에게 보낼 수 있어요.' },
  { key: '취미', name: '배움 · 따라 하는 취미 가이드', fx: 'culture', img: 'folk', q: '오늘 10분만 따라 해 볼까요?', ans: '즐겨 보시는 배움 방송으로 처음 시작하는 순서와 준비물을 쉽게 정리해 드려요.' },
  { key: '공연', name: '추억 · 최애 가수 공연 소식', fx: 'memory', img: 'singing', q: '좋아하는 가수 공연이 있을까요?', ans: '즐겨 보시는 가수의 다가오는 공연 일정을 모아 보여 드려요.' },
  { key: '문화', name: '배움 · 문화 탐방 수첩', fx: 'note', img: 'alley', q: '방송 속 유적·전시를 모아 볼까요?', ans: '방송에 나온 유적과 전시를 수첩처럼 정리해 드려요. 가 보고 싶은 곳은 담아 둘 수 있어요.' },
]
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
  const list = (st.svOld ? [...hit].reverse() : hit).slice(0, 2)   // 화면 칸 = 2 (아래는 저장 한도 칸)
  const at = /^i\d$/.test(String(focus || '')) ? +focus.slice(1) : st.svi || 0
  return { all, tags: topics.map(t => t.key), tag: topic.key, name: topic.name, list, cur: list[at] || list[0] }
}

// 홈 띠 한 줄: 최근 저장한 것 하나 + 그걸로 할 수 있는 일 (매번 바뀜)
export function svBand(st, mpPlace, mpHead) {
  // 12/15 사용자: 기본 = 예시 포지타노 (방금 본 게 있으면 그것)
  const it = nowItem(st, mpPlace, mpHead) || SV_DEF[0], nm = it.name, when = it.ex ? '방송에서 본' : it.when ? `${it.when} 저장한` : '저장한'
  if (it.tag === '요리') return `${when} ‘${nm}’, 식구 수에 맞게 레시피 정리해 볼까요?`
  return `${when} ‘${nm}’${euroRo(nm)} 여행 계획 짜 볼까요?`
}

// 홈 '나의 저장 정보' 띠 (12/15 사용자 시안): 개수 + 실제 저장한 것으로 만든 한 줄 ('포지타노 위치와 방송 속 요리 정보를 다시 확인해보세요.')
export function svSummary(st, mpPlace, mpHead) {
  const all = svAll(st, mpPlace, mpHead), place = all.find(x => x.tag === '여행'), dish = all.find(x => x.tag === '요리')
  const count = all.filter(x => !x.ex).length
  if (!count) return { count, line: '방송에서 본 곳·음식을 저장해 두면 여기서 다시 볼 수 있어요.' }
  const line = place && dish ? `${place.name} 위치와 방송 속 요리 정보를 다시 확인해보세요.`
    : place ? `${place.name} 위치와 방송 속 여행 정보를 다시 확인해보세요.`
    : dish ? `방송 속 ${dish.name} 요리 정보를 다시 확인해보세요.`
    : `${all[0].name} 정보를 다시 확인해보세요.`
  return { count, line }
}

// 저장함 아래 칸 글: 남은 무료 개수 (구독 중이면 제한 없음)
export function svQuota(st, mpPlace, mpHead) {
  if (st.pass && st.pass.sub) return ['구독 중이라 개수 제한 없이 저장해요.', '방송에서 본 것을 마음껏 모아 두세요.']
  const n = svAll(st, mpPlace, mpHead).filter(x => !x.ex).length, left = Math.max(0, SV_FREE - n)
  return [left ? `무료로 ${left}개 더 저장할 수 있어요.` : `무료 저장 ${SV_FREE}개를 다 썼어요.`, 'ZONE+ 구독하면 개수 제한이 없어요.']
}
