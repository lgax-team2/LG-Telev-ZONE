import { ENG,engKey,engSrc } from '../state/eng.ts'

export const THEME_KO = { food: '음식', travel: '여행', memory: '추억', culture: '교양', drama: '드라마', variety: '예능', animal: '동물', love: '연애', sports: '스포츠', exercise: '운동', news: '뉴스' }
export const themeOf = (n: string) => { const x = ENG.item[n]; return x ? THEME_KO[engKey(x)] || '' : '' }
export const themeOfItem = x => (x ? THEME_KO[engKey(x)] || '' : '')

// 처음 설정 장르 → ZONE 주제 (서버 tvplan.SETUP_GENRES 두 번째 칸과 같음)
export const GENRE_THEMES: Record<string, string[]> = {
  '요리·음식': ['food'], '여행·기행': ['travel'], '트로트·가요': ['memory'], '옛 드라마·추억': ['memory', 'drama'], '동네·사람 이야기': ['travel'],
  '예능': ['variety'], '자연·풍경': ['animal', 'travel'], '전통·민속': ['culture', 'travel'], '스포츠': ['sports'], '운동·건강': ['exercise'],
  '동물·반려': ['animal'], '맛집·기행': ['food', 'travel'], '로맨스·인연': ['love'], '교양·취미': ['culture'],
}
export const pickedThemes = (labels: string[]) => new Set(labels.flatMap(l => GENRE_THEMES[l] || []))

type Item = { title: string, series_key?: string, start: string, end: string, themes?: string[], genres?: string[], source?: string, kind?: string, channel_id?: string, changed?: boolean }
const ms = (t: string) => { const v = Date.parse(String(t).slice(0, 19)); return isNaN(v) ? 0 : v }
const mins = (a: string, b: string) => Math.max(0, (ms(b) - ms(a)) / 60000)
const themeHit = (x: Item, want: Set<string>) => (x.themes || []).some(t => want.has(t)) || want.has(engKey(x))

// 12/21 사용자: '야인시대 다시보기'에 '트로트·가요' 칩이 붙음 → 같은 주제(추억)를 쓰는 장르는 제목 낱말·편성표 장르까지 맞을 때만 그 장르 칩
// (낱말·장르는 서버 tvplan.SETUP_GENRES 와 같게). 주제 하나가 곧 장르인 것(요리·여행 등)은 주제만 맞으면 됨
const STRICT: Record<string, { genres: string[], words: string[] }> = {
  '트로트·가요': { genres: ['트로트', '가요', '음악'], words: ['트로트', '트롯', '가요', '노래', '콘서트', '무대', '음악', '뮤직', '열린음악회', '불후', '가수'] },
  '옛 드라마·추억': { genres: ['드라마', '사극'], words: ['전원일기', '대장금', '허준', '추억', '명작', '사극', '다시보기', '드라마'] },
}
function matches(x: Item, label: string) {
  const ts = [engKey(x), ...(x.themes || [])]
  if (!(GENRE_THEMES[label] || []).some(t => ts.includes(t))) return false
  const s = STRICT[label]
  if (!s) return true
  const t = String(x.title || '').replace(/\s/g, '')
  return s.words.some(w => t.includes(w)) || (x.genres || []).some(g => s.genres.includes(g))
}
// labels 가 있으면 '고른 장르에 실제로 맞는 칸'만, 없으면 주제만 (옛 호출)
const hit = (x: Item, want: Set<string>, labels?: string[]) => (labels ? labels.some(l => matches(x, l)) : themeHit(x, want))

// 칩 이름: 고른 장르에 맞는 칸이면 그 장르 이름(트로트·가요 골랐으면 '추억' 대신 '트로트·가요'), 아니면 주제 이름
export function chipOf(x: Item | null, labels: string[]) {
  if (!x) return ''
  return labels.find(l => matches(x, l)) || ''
}

// 지금부터 끝까지 고른 주제 방송 분 수·전체 분 수
export function tasteMin(day: Item[], now: string, want: Set<string>, labels?: string[]) {
  let all = 0, mine = 0
  for (const x of day || []) {
    if (ms(x.end) <= ms(now)) continue
    const m = mins(ms(x.start) < ms(now) ? now : x.start, x.end); all += m; if (hit(x, want, labels)) mine += m
  }
  return { min: Math.round(mine), all: Math.round(all) }
}
export const hm = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`)

// 지금부터 끝까지 그 칸 분 수 중 고른 주제 비중(%). 칸이 없으면 0
export function tasteShare(day: Item[], now: string, want: Set<string>, labels?: string[]) {
  let all = 0, mine = 0
  for (const x of day || []) {
    if (ms(x.end) <= ms(now)) continue
    const m = mins(ms(x.start) < ms(now) ? now : x.start, x.end); all += m; if (hit(x, want, labels)) mine += m
  }
  return all ? Math.round((mine / all) * 100) : 0
}

// 오늘 편성 중 LG Channels(FAST) 칸 수·분 — 이 시청 시간이 광고 수익이 되는 자리
export function lgStat(day: Item[]) {
  const xs = (day || []).filter(x => engSrc(x) === 'lg')
  return { n: xs.length, min: Math.round(xs.reduce((a, x) => a + mins(x.start, x.end), 0)) }
}

// 같은 시각 칸끼리 나란히: 내 편성 칸마다 그 시작 시각에 '취향 없이' 편성이 튼 방송
export type Pair = { at: string, mine: Item, base: Item | null, same: boolean, now: boolean, pct: number }
export function pairRows(mine: Item[], base: Item[] | null, now: string, n = 6): Pair[] {
  const day = mine || []
  let i = day.findIndex(x => ms(x.end) > ms(now)); if (i < 0) i = Math.max(0, day.length - n)
  return day.slice(i, i + n).map(x => {
    const b = base ? base.find(y => ms(y.start) <= ms(x.start) && ms(y.end) > ms(x.start)) || base.find(y => ms(y.start) >= ms(x.start)) || null : null
    const on = ms(x.start) <= ms(now) && ms(now) < ms(x.end)
    return { at: String(x.start).slice(11, 16), mine: x, base: b, same: !!b && (b.series_key ? b.series_key === x.series_key : b.title === x.title),
      now: on, pct: on ? Math.round(((ms(now) - ms(x.start)) / Math.max(1, ms(x.end) - ms(x.start))) * 100) : 0 }
  })
}

// 타임라인 한 줄: [from, to) 안에 든 칸을 잘라 위치(0~1)·너비(0~1)로. 고른 취향 칸이면 hit=true
export type Seg = { x: number, w: number, title: string, hit: boolean, chip: string }
export function lane(day: Item[], from: string, to: string, want: Set<string>, labels: string[]): Seg[] {
  const a = ms(from), b = ms(to), span = Math.max(1, b - a)
  return (day || []).filter(x => ms(x.end) > a && ms(x.start) < b).map(x => {
    const s = Math.max(a, ms(x.start)), e = Math.min(b, ms(x.end))
    return { x: (s - a) / span, w: (e - s) / span, title: x.title, hit: hit(x, want, labels), chip: chipOf(x, labels) }
  })
}
