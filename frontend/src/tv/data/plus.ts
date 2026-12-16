// My Point+ (ZONE 안 유료 추가 기능) 결과 화면의 시연 내용.
// 12/16 사용자: 실제 제휴·연동이 아니라 "이런 걸 주면 산다"는 느낌을 보여 주는 시연. 없는 정보(좌석 시야·체육시설·강좌)는
// 공개 자료(KSPO DOME 좌석 안내 글, 구청 파크골프·체육센터 강좌 공지 등)를 보고 비슷하게 지어 넣음 → 화면 밖(lastApi note)에만 '시연 샘플' 표시.
// 디자인 틀 = 피그마 07.3 여행 플래너 (왼쪽 DAY 카드 2장 · 오른쪽 사진 + 다음 행동 버튼 · 위 돌아가기·보내기)

export type PlusKind = 'music' | 'activity'
export interface PlusStop { time: string; title: string; desc: string }
export interface PlusDay { label: string; title: string; stops: PlusStop[] }
// 오른쪽 판 첫 버튼(p2) = 그 ZONE 제휴사 랜딩 자리 (여행 = LG Travel+, 요리 = ThinQ 처럼). 알림 = 이지 TV 생활 알리미(실존 기능) 자리
export interface PlusAct { id: string; label: string; done: string; say: string }
export interface PlusView {
  head: string; title: string; sub: string; bg: string
  days: PlusDay[]
  side: { pic: string; title: string; text: string; acts: PlusAct[] }
  shareTitle: string; share: string; note: string
}
// 서버가 준 공연 일정 (ConcertItem 의 일부)
interface Con { title?: string; venue?: string; area?: string; start?: string }

const WD = '일월화수목금토'
const day = (s: string) => { const d = new Date(s); return isNaN(+d) ? '' : `${d.getMonth() + 1}월 ${d.getDate()}일 (${WD[d.getDay()]})` }
// 공연장 이름 → 가는 길 한 줄 (공개 교통 안내 기준, 대략)
const ROUTE: [RegExp, string][] = [
  [/KSPO|올림픽|핸드볼|체조/, '5호선 올림픽공원\n엘리베이터 출구'], [/세종/, '5호선 광화문역\n세종문화회관 연결'], [/예술의전당/, '3호선 남부터미널\n셔틀버스 5분'],
  [/벡스코|BEXCO/, '2호선 센텀시티역\n바로 연결'], [/엑스코|EXCO/, '3호선 엑스코선\n택시 15분'], [/킨텍스|KINTEX/, '3호선 대화역\n셔틀버스 10분'],
]
const routeOf = (v = '') => (ROUTE.find(([re]) => re.test(v)) || [null, '가는 길 안내\n내 폰으로 보내요'])[1]

// 서버 공연이 없을 때 쓰는 시연 일정 (다가오는 토요일부터 2주 간격)
function sampleCons(now: Date): Con[] {
  const sat = new Date(now); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(19, 0, 0, 0)
  const at = (w: number) => { const d = new Date(sat); d.setDate(d.getDate() + w * 7); return d.toISOString() }
  return [{ venue: 'KSPO DOME', area: '서울', start: at(1) }, { venue: '엑스코', area: '대구', start: at(3) }, { venue: '벡스코', area: '부산', start: at(5) }]
}

export function musicPlan(artist: string, cons: Con[] = [], now = new Date()): PlusView {
  const a = artist || '좋아하는 가수', list = (cons.length ? cons : sampleCons(now)).slice(0, 3)
  const first = list[0], open = new Date(now); open.setDate(open.getDate() + 2); open.setHours(20, 0, 0, 0)
  const venue = (c: Con) => String(c.venue || c.area || '공연장').replace(/\s*\(.*\)$/, '')
  const short = (s: string) => (s.length > 9 ? s.slice(0, 9) : s)
  const days: PlusDay[] = [
    { label: '공연 비교', title: '어느 공연이\n좋을까요?', stops: list.map((c, i) => ({ time: day(c.start || '') || `${i + 1}번째 공연`, title: short(venue(c)),
      desc: [`${c.area ? c.area + ' · ' : ''}${['지하철 40분', 'KTX 2시간', '1박 여행 겸'][i]}`, i === 0 ? `예매 ${open.getMonth() + 1}/${open.getDate()} 8시` : ['', '남은 자리 적음', '남은 자리 넉넉'][i]].join('\n') })) },
    { label: '공연 날', title: `${first.area || '공연'} 공연\n하루 동선`, stops: [
      { time: '오후 3:30', title: '집에서 출발', desc: routeOf(venue(first)) },
      { time: '오후 5:00', title: '이른 저녁 · 굿즈', desc: '붐비기 전 식사\n굿즈 현장 수령' },
      { time: '오후 6:30', title: '입장 · 자리 찾기', desc: '1층 통로 쪽 자리\n계단 적은 자리' },
    ] },
  ]
  const share = [`[My Point+ · ${a} 최애 모음]`, '■ 공연 비교', ...days[0].stops.map(s => `· ${s.time} ${s.title} — ${s.desc.replace(/\n/g, ' · ')}`),
    `■ ${venue(first)} 공연 날 동선`, ...days[1].stops.map(s => `· ${s.time} ${s.title} — ${s.desc.replace(/\n/g, ' · ')}`),
    '■ 좌석 시야 참고: 1층 무대 정면 구역은 표정까지 보이고, 2층은 무대가 멀지만 전광판이 잘 보여요. 무릎이 불편하면 1층 통로 쪽.',
    '같이 갈 날을 골라 답장해 주세요 :)'].join('\n')
  return {
    head: 'My Point+ · AI 최애 모음', bg: 'mic74', title: `${a} 공연, 준비까지 한 번에`,
    sub: '공연 일정 비교 · 예매 오픈 알림 · 좌석 시야 · 가는 길 · 같이 갈 사람 일정까지 정리했어요.', days,
    side: { pic: 'mic62', title: '좌석 시야 참고', text: '2층은 멀어도 전광판이 잘 보여요.\n무릎이 불편하면 1층 통로 쪽!',
      acts: [
        { id: 'p2', label: `${a} 공연 예매처에서 좌석 보기`, done: '예매처 연결 자리 (시연)', say: '여기는 제휴 티켓 예매처로 넘어가는 자리예요. 좌석 배치도와 남은 자리를 바로 보여 드려요. (시연)' },
        { id: 'p0', label: '예매 오픈 알림 (이지 TV 알리미)', done: `알림 켰어요 · ${open.getMonth() + 1}/${open.getDate()} 저녁 8시`, say: `예매가 열리기 10분 전에 TV와 내 폰으로 알려 드릴게요. (시연)` },
        { id: 'p1', label: '같이 갈 사람 일정 묻기', done: '가족에게 보냈어요', say: '공연 날짜 세 개를 가족 단톡방에 보냈어요. 답이 오면 알려 드릴게요. (시연)' },
      ] },
    shareTitle: `${a} 공연 준비`, share,
    note: `My Point+ AI 최애 모음 · 공연 ${cons.length ? '서버 일정(concerts)' : '시연 샘플 일정'} · 좌석 시야·가는 길·예매 오픈 시각 = 공개 안내를 참고한 시연 샘플 (예매처 제휴 X)`,
  }
}

export function activityPlan(): PlusView {
  const days: PlusDay[] = [
    { label: 'DAY 1', title: '스크린골프\n첫 체험', stops: [
      { time: '오전 10:00', title: '동네 스크린골프', desc: '평일 오전 할인\n9홀만 가볍게' },
      { time: '오전 11:30', title: '스트레칭 · 쉬기', desc: '허리 · 어깨 10분\n물 자주 마시기' },
      { time: '오후 12:30', title: '함께 점심', desc: '같이 친 친구들과\n근처 국숫집' },
    ] },
    { label: 'DAY 2', title: '체육시설\n강좌 신청', stops: [
      { time: '오전 9:00', title: '체육센터 접수', desc: '아쿠아로빅 강좌\n선착순 온라인' },
      { time: '오후 2:00', title: '한강 파크골프장', desc: '무료 체험 교실\n장비 빌려줘요' },
      { time: '오후 4:00', title: '이번 주 기록', desc: '걸음 · 운동 시간\n내 폰으로 정리' },
    ] },
  ]
  const share = ['[My Point+ · AI 활동 플래너] 이번 주 몸 쓰는 계획', ...days.flatMap(d => [`■ ${d.label} ${d.title.replace(/\n/g, ' ')}`, ...d.stops.map(s => `· ${s.time} ${s.title} — ${s.desc.replace(/\n/g, ' · ')}`)]),
    '■ 신청 일정: 구민체육센터 다음 달 강좌 접수 = 매달 22일 오전 9시 (선착순)'].join('\n')
  return {
    head: 'My Point+ · AI 활동 플래너', bg: 'sports', title: '이번 주, 몸 쓰는 하루 계획 완성',
    sub: '가까운 스크린골프 · 공공 체육시설 강좌 · 신청 일정 · 체험 계획까지 무리 없게 짰어요.', days,
    side: { pic: 'jog', title: '강좌 신청, 놓치지 마세요', text: '다음 달 강좌 접수는 22일 9시,\n선착순이라 알림을 켜 두세요.',
      acts: [
        { id: 'p2', label: '서울시 공공서비스예약에서 신청하기', done: '신청 화면 연결 자리 (시연)', say: '여기는 공공서비스예약 신청 화면으로 넘어가는 자리예요. 폰으로 이어서 신청할 수 있게 보내 드려요. (시연)' },
        { id: 'p0', label: '신청 오픈 알림 (이지 TV 알리미)', done: '알림 켰어요 · 22일 오전 9시', say: '접수가 열리기 30분 전에 TV와 내 폰으로 알려 드릴게요. (시연)' },
        { id: 'p1', label: '함께 갈 친구에게 보내기', done: '친구에게 보냈어요', say: '이번 주 계획을 친구에게 보냈어요. (시연)' },
      ] },
    shareTitle: '이번 주 활동 계획', share,
    note: 'My Point+ AI 활동 플래너 · 스크린골프 할인·체육센터 강좌·접수일·파크골프 체험 = 구청 공지 형식을 참고한 시연 샘플 (실제 예약 연동 X)',
  }
}
