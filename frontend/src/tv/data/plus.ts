// My Point+ (ZONE 안 유료 추가 기능) 결과 화면의 시연 내용.
// 12/16 사용자: 실제 제휴가 아니라 "이런 걸 주면 산다"는 느낌을 보여 주는 시연. 없는 정보(좌석 시야·값·굿즈·빈자리)는
// 공개 안내(KSPO DOME 좌석 안내 글, 구청 파크골프·체육센터 강좌 공지 등)를 보고 비슷하게 지어 넣음 → 화면 밖(lastApi note)에만 '시연 샘플' 표시.
// 12/16 사용자: "내 생활을 정해 주는 계획표는 안 끌림" → 계획 대신 **직접 골라 예매·예약**하는 화면 (음악 = 예매 + 굿즈, 운동 = 체험 예약)
// 틀 = 피그마 07.3 여행 플래너 (왼쪽 카드 2장 = 고르는 칸 3개씩, 오른쪽 = 고른 것 설명 + 제휴사 랜딩 버튼)

export type PlusKind = 'music' | 'activity'
export interface PlusOpt { tag: string; title: string; desc: string }
export interface PlusRow { label: string; title: string; opts: PlusOpt[] }
// 오른쪽 아래 버튼 p0·p1 (알림 = 이지 TV 생활 알리미 자리 등)
export interface PlusAct { id: string; label: string; done: string; say: string }
export interface PlusView {
  kind: PlusKind; head: string; title: string; sub: string; why?: string; bg: string; rows: PlusRow[]
  side(sel: number[]): { pic: string; title: string; text: string }
  cta(sel: number[]): { label: string; done: string; say: string }   // 제휴사 랜딩 자리 (여행 = LG Travel+ 처럼)
  acts: PlusAct[]
  shareTitle: string; share(sel: number[]): string; note: string
  // 12/16: 폰에 글 대신 '티켓' 카드로 (공연·체험). img = 사진 열쇠 (보낼 때 주소로 바꿈)
  card?(sel: number[]): { kind: 'ticket'; over: string; title: string; when: string; where: string; rows: [string, string][]; open?: string; img: string; map?: string }
}
// 서버가 준 공연 일정 (ConcertItem 의 일부)
interface Con { title?: string; venue?: string; area?: string; start?: string }

const WD = '일월화수목금토'
const day = (s: string) => { const d = new Date(s); return isNaN(+d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})` }
const one = (s: string) => s.replace(/\n/g, ' · ')
const cut = (s: string, n = 9) => (s.length > n ? s.slice(0, n) : s)

// 서버 공연이 없을 때 쓰는 시연 일정 (다가오는 토요일부터 2주 간격)
function sampleCons(now: Date): Con[] {
  const sat = new Date(now); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(19, 0, 0, 0)
  const at = (w: number) => { const d = new Date(sat); d.setDate(d.getDate() + w * 7); return d.toISOString() }
  return [{ venue: 'KSPO DOME', area: '서울', start: at(1) }, { venue: '엑스코', area: '대구', start: at(3) }, { venue: '벡스코', area: '부산', start: at(5) }]
}
const SEATS = [
  { tag: '추천', title: '1층 통로석', desc: '무대 정면\n165,000원', view: '무대가 정면이라 표정까지 보여요.\n통로 쪽이라 드나들기 편해요.' },
  { tag: '알뜰', title: '2층 정면', desc: '전광판 잘 보임\n132,000원', view: '무대는 멀어도 전광판이 크게 보여요.\n엘리베이터로 올라갈 수 있어요.' },
  { tag: '가까이', title: '플로어석', desc: '무대 바로 앞\n176,000원', view: '가장 가까운 자리예요.\n앞사람이 서면 가릴 수 있어요.' },
]

export function musicPlan(artist: string, cons: Con[] = [], now = new Date()): PlusView {
  const a = artist || '좋아하는 가수'
  // 12/16 사용자 '일정 보여 주는 게 좋다': 서버 일정이 1~2개뿐이면 다른 지역 시연 일정으로 3칸 채움 (고르는 맛)
  const list = [...cons, ...sampleCons(now).filter(x => !cons.some(c => c.area === x.area))].slice(0, 3)
  const open = new Date(now); open.setDate(open.getDate() + 2); open.setHours(20, 0, 0, 0)
  const venue = (c: Con) => String(c.venue || c.area || '공연장').replace(/\s*\(.*\)$/, '')
  const pick = (sel: number[]) => ({ c: list[Math.min(sel[0] || 0, list.length - 1)], s: SEATS[sel[1] || 0] })
  return {
    kind: 'music', head: 'My Point+ · AI 최애 모음', bg: 'concert', title: `${a} 공연, 좋은 자리로 예매까지`,
    sub: '가까운 공연과 편한 자리를 고르면 예매처로 바로 이어 드려요. 공식 굿즈도 미리 챙겨요.',
    rows: [
      { label: '공연 고르기', title: '다가오는\n공연', opts: list.map((c, i) => ({ tag: day(c.start || '') || `${i + 1}번째`, title: cut(venue(c)), desc: `${c.area || ''}${c.area ? ' · ' : ''}${['지하철 40분', 'KTX 2시간', '1박 여행'][i]}\n${['남은 자리 많음', '남은 자리 적음', '남은 자리 넉넉'][i]}` })) },
      { label: '자리 고르기', title: '편한 자리\n추천', opts: SEATS.map(({ tag, title, desc }) => ({ tag, title, desc })) },
    ],
    side: sel => { const { s } = pick(sel); return { pic: 'concert2', title: `${s.title}에서 보이는 무대`, text: s.view } },
    cta: sel => { const { c, s } = pick(sel); return { label: `${cut(venue(c))} ${s.title} 예매하기`, done: '예매처로 넘겼어요 (시연)', say: `${day(c.start || '')} ${venue(c)} ${s.title} 1매를 제휴 예매처에 담아 두었어요. 결제만 하시면 돼요. (시연)` } },
    acts: [
      { id: 'p0', label: '예매 오픈 알림 (이지 TV 알리미)', done: `알림 켰어요 · ${open.getMonth() + 1}/${open.getDate()} 저녁 8시`, say: '예매가 열리기 10분 전에 TV와 내 폰으로 알려 드릴게요. (시연)' },
      { id: 'p1', label: '공식 굿즈 미리 사기 · 응원봉', done: '굿즈 장바구니에 담았어요', say: `${a} 공식 응원봉과 포토북을 장바구니에 담았어요. 공연 날 현장에서 받으세요. (시연)` },
    ],
    shareTitle: `${a} 공연 예매`,
    share: sel => { const { c, s } = pick(sel); return [`[My Point+ · ${a} 공연]`, `· ${day(c.start || '')} ${venue(c)}`, `· 자리: ${s.title} — ${one(s.desc)}`, `· 시야: ${one(s.view)}`, `· 예매 오픈 ${open.getMonth() + 1}/${open.getDate()} 저녁 8시`, '같이 갈 수 있으면 답장해 주세요 :)'].join('\n') },
    card: sel => { const { c, s } = pick(sel); return { kind: 'ticket', over: `${a} 공연`, title: `${a} 콘서트`, when: `${day(c.start || '')} 저녁 7시`, where: `${venue(c)}${c.area ? ' · ' + c.area : ''}`,
      rows: [['자리', s.title], ['값', s.desc.split('\n')[1] || ''], ['이 자리에선', one(s.view)]], open: `예매 오픈 ${open.getMonth() + 1}/${open.getDate()} 저녁 8시 · 10분 전에 알려 드려요`, img: 'concert', map: venue(c) } },
    note: `My Point+ AI 최애 모음 · 공연 ${cons.length ? '서버 일정(concerts)' : '시연 샘플 일정'} · 좌석 값·시야·남은 자리·굿즈 = 공개 안내를 참고한 시연 샘플 (예매처·굿즈 제휴 X)`,
  }
}

// 12/16 사용자: AI 티 나는 그림 X → 체험마다 실제 사진 (위키미디어, SOURCES.md)
const ACTS = [
  { tag: '무료', title: '파크골프 교실', desc: '한강 · 장비 대여\n남은 자리 4', fit: '무릎 · 허리 부담이 적고\n잔디 걸으며 하루 3천 보.', where: '공공서비스예약', pic: 'parkgolf' },
  { tag: '시니어 할인', title: '스크린골프', desc: '동네 · 1:1 레슨\n첫 회 1만 원', fit: '날씨 상관없이 실내에서.\n처음이어도 1:1로 알려 줘요.', where: '제휴 골프장', pic: 'golfsim' },
  { tag: '1일 체험', title: '아쿠아로빅', desc: '구민체육센터\n남은 자리 2', fit: '물속이라 관절에 무리 없어요.\n수영 못 해도 괜찮아요.', where: '공공서비스예약', pic: 'aqua' },
]
const TIMES = [
  { tag: '수요일', title: '오전 10:00', desc: '덜 붐벼요\n가장 추천' },
  { tag: '목요일', title: '오후 2:00', desc: '친구와 같이\n2자리 남음' },
  { tag: '토요일', title: '오전 9:00', desc: '가족과 함께\n주말 체험' },
]
// 12/16 사용자: 체험 순서 = 오늘 본 방송 따라. 골프 방송 → 골프 둘 먼저, 건강·체조 방송 → 아쿠아로빅 먼저. 맞는 방송이 없으면 기본 순서
const GOLF = /골프|KLPGA|LPGA|PGA/i
const HEALTH = /건강|체조|운동|요가|생로병사|명의|걷기|에어로빅|수영|관절|허리|스트레칭/
export function activityOrder(watched: string[] = []) {
  const ts = watched.map(t => String(t || '').trim()).filter(Boolean)
  const golf = ts.find(t => GOLF.test(t)), health = ts.find(t => HEALTH.test(t))
  if (golf) return { acts: [ACTS[0], ACTS[1], ACTS[2]].sort((a, b) => (GOLF.test(b.title) ? 1 : 0) - (GOLF.test(a.title) ? 1 : 0)), why: `오늘 보신 ‘${golf}’에 맞춰 골프 체험부터 골랐어요.` }
  if (health) return { acts: [ACTS[2], ACTS[0], ACTS[1]], why: `오늘 보신 ‘${health}’에 맞춰 관절에 편한 물속 운동부터 골랐어요.` }
  return { acts: ACTS, why: undefined }
}
export function activityPlan(watched: string[] = []): PlusView {
  const { acts, why } = activityOrder(watched)
  const pick = (sel: number[]) => ({ x: acts[sel[0] || 0], t: TIMES[sel[1] || 0] })
  return {
    kind: 'activity', head: 'My Point+ · AI 체험 예약', bg: 'golfsim', title: '이번 주, 가까운 데서 몸 좀 써 볼까요?',
    sub: why || '빈자리 있는 체험을 고르고, 편한 시간에 바로 예약해 드려요.', why,
    rows: [
      { label: '체험 고르기', title: '빈자리 있는\n체험', opts: acts.map(({ tag, title, desc }) => ({ tag, title, desc })) },
      { label: '시간 고르기', title: '편한\n시간', opts: TIMES },
    ],
    side: sel => { const { x } = pick(sel); return { pic: x.pic, title: `${x.title}, 이런 분께 좋아요`, text: x.fit } },
    cta: sel => { const { x, t } = pick(sel); return { label: `${x.title} ${t.tag} 예약하기`, done: `${x.where}로 넘겼어요 (시연)`, say: `${t.tag} ${t.title} ${x.title} 자리를 ${x.where}에 잡아 두었어요. 내 폰에서 확인만 하시면 돼요. (시연)` } },
    acts: [
      { id: 'p0', label: '하루 전 알림 (이지 TV 알리미)', done: '알림 켰어요 · 하루 전 저녁', say: '체험 하루 전 저녁에 TV와 내 폰으로 알려 드릴게요. (시연)' },
      { id: 'p1', label: '같이 갈 친구에게 보내기', done: '친구에게 보냈어요', say: '고른 체험과 시간을 친구에게 보냈어요. (시연)' },
    ],
    shareTitle: '이번 주 체험 예약',
    share: sel => { const { x, t } = pick(sel); return ['[My Point+ · 체험 예약]', `· ${x.title} (${x.tag}) — ${one(x.desc)}`, `· ${t.tag} ${t.title}`, `· ${one(x.fit)}`, `· 예약: ${x.where}`].join('\n') },
    card: sel => { const { x, t } = pick(sel); return { kind: 'ticket', over: '이번 주 체험 예약', title: x.title, when: `${t.tag} ${t.title}`, where: x.desc.split('\n')[0],
      rows: [['혜택', x.tag], ['이런 분께', one(x.fit)], ['예약', x.where]], open: '하루 전 저녁에 알려 드려요', img: x.pic, map: `${x.title} ${x.desc.split('\n')[0].split(' · ')[0]}` } },
    note: 'My Point+ AI 체험 예약 · 파크골프 교실·스크린골프 할인·아쿠아로빅 빈자리·시간 = 구청 공지 형식을 참고한 시연 샘플 (실제 예약 연동 X)',
  }
}
