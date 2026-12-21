import { describe, expect, it, vi, afterEach } from 'vitest'
import { fitOf, stillKey } from '../data/pics.ts'
import { svSummary, svView } from './saved.ts'
import { createTv, homeOrder, nextItems, TOAST_MS } from './tv.ts'
import { tasteTarget } from './selectors.ts'
import { ZONES } from '../data/demo.ts'
import { KEYMAP } from '../remote/remote.ts'

const press = (tv, ...bs) => bs.map(b => { tv.key(KEYMAP[b]); const s = tv.state(); return `${b} ${s.screen} ${s.focus}` })

describe('처음 설정 흐름 (옛 확인 화면에서 같은 키로 잰 결과와 같아야 함)', () => {
  it('옛 화면 기록 그대로: 00 → 01 장르 → 홈', () => {
    // tools/parity.mjs 로 옛 화면(release 의 preview/zone-flow)을 눌러 얻은 줄
    const tv = createTv()
    expect(tv.state()).toMatchObject({ screen: 's00', focus: 'ez0' })
    expect(press(tv, 'ok', 'ok', 'right', 'ok', 'down', 'down', 'ok', 'home')).toEqual([
      'ok s01 g0', 'ok s01 g0', 'right s01 g1', 'ok s01 g1', 'down s01 g5', 'down s01 g9', 'ok s01 g9', 'home s04 watch',
    ])
  })

  it('오프닝 중 첫 버튼은 건너뛰기만 (화면·포커스 그대로), 다음 버튼부터 원래대로', () => {
    const tv = createTv()
    tv.opening(true)
    press(tv, 'ok')
    expect(tv.view().op).toBe(0)
    expect(tv.state()).toMatchObject({ screen: 's00', focus: 'ez0' })
    expect(press(tv, 'ok')).toEqual(['ok s01 g0'])
  })

  it('장르를 하나도 안 고르고 다음 → 안내, 고르면 01-2 로', () => {
    const tv = createTv()
    press(tv, 'ok', 'up', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's01', focus: 'next', toast: '좋아하는 장르를 하나 이상 골라 주세요.' })
    press(tv, 'down', 'ok', 'up', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's01b', toast: null })
    expect(tv.view().genres).toEqual([0])
  })

  it('장르 다시 누르면 빠짐', () => {
    const tv = createTv()
    press(tv, 'ok', 'ok', 'right', 'ok', 'left', 'ok')
    expect(tv.view().genres).toEqual([1])
  })

  it('다른 타일은 안내만, 뒤로는 00 에서 아무 일 없음', () => {
    const tv = createTv()
    press(tv, 'right', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's00', focus: 'ez1', toast: '시연에서는 ‘테레비:ZONE’ 타일만 열려요.' })
    press(tv, 'back')
    expect(tv.state()).toMatchObject({ screen: 's00', focus: 'ez0' })
  })

  it('01 에서 뒤로 = 00, 홈 = 설정 건너뛰고 홈(장르 없으면 첫 장르)', () => {
    const tv = createTv()
    press(tv, 'ok', 'back')
    expect(tv.state()).toMatchObject({ screen: 's00', focus: 'ez0' })
    press(tv, 'ok', 'home')
    expect(tv.state()).toMatchObject({ screen: 's04', focus: 'watch', toast: '처음 설정은 건너뛰었어요. 새로 고치면 다시 정할 수 있어요.' })
    expect(tv.view().genres).toEqual([0])
  })

  it('장르를 고른 뒤 00 타일 = 설정 없이 바로 방송(03)', () => {
    const tv = createTv()
    press(tv, 'ok', 'ok', 'back', 'ok')
    expect(tv.state().screen).toBe('s03')
  })

  it('카드 줄: 셋째 줄로 내려가면 위 줄이 한 줄 올라감 (두 줄씩 보임)', () => {
    const tv = createTv()
    press(tv, 'ok', 'down')
    expect(tv.view().gTop).toBe(0)
    press(tv, 'down')
    expect(tv.view().gTop).toBe(1)
    press(tv, 'down')
    expect(tv.state().focus).toBe('g12')
    expect(tv.view().gTop).toBe(2)
    press(tv, 'up', 'up', 'up')
    expect(tv.view().gTop).toBe(0)
  })

  it('안내 글은 5초 뒤 저절로 사라짐', () => {
    vi.useFakeTimers()
    const tv = createTv()
    const seen = []
    tv.subscribe(s => seen.push(s.toast))
    press(tv, 'right', 'ok')
    expect(tv.state().toast).not.toBeNull()
    vi.advanceTimersByTime(TOAST_MS)
    expect(tv.state().toast).toBeNull()
    expect(seen.at(-1)).toBeNull()
    vi.useRealTimers()
  })
})

describe('01-2 최근 본 프로그램', () => {
  const toS01b = (...genres) => { const tv = createTv({ zapi: null }); press(tv, 'ok'); for (const g of genres) { tv.click('g' + g) } press(tv, 'up'); tv.click('next'); return tv }

  it('고른 장르의 프로그램을 장르마다 번갈아 섞음', () => {
    const tv = toS01b(0, 1)
    expect(tv.cards().slice(0, 4).map(x => x[0])).toEqual(['한국인의 밥상', '걸어서 세계속으로', '백반기행', '세계테마기행'])
    expect(tv.state()).toMatchObject({ screen: 's01b', focus: 'p0' })
  })

  it('고르고 다음 → 방송(03), 건너뛰기 → 안내', () => {
    let tv = toS01b(0)
    press(tv, 'ok', 'up', 'right', 'ok')
    expect(tv.state().screen).toBe('s03')
    tv = toS01b(0)
    press(tv, 'up', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's03', toast: '건너뛰었어요. 고른 장르로 편성할게요.' })
  })

  it('말로 찾기 (서버 없음): 찾은 목록 → 뒤로 = 전체 목록', async () => {
    const tv = toS01b(0)
    const replies = []
    tv.onReply(r => replies.push(r))
    await tv.voice('동물농장 찾아줘')
    expect(tv.cards().map(x => x[0])).toEqual(['TV 동물농장'])
    expect(tv.view().cap).toMatchObject({ heard: '동물농장 찾아줘' })
    expect(replies.at(-1).say).toBe('‘동물농장’ 프로그램을 1개 찾았어요. 보신 걸 골라 주세요.')
    expect(tv.state().grid[0]).toEqual(['sall', 'skip', 'next'])
    press(tv, 'back')
    expect(tv.view().q).toBeNull()
    expect(tv.state().focus).toBe('p0')
  })

  it('말로 찾기 (서버 있음): tv/setup/search 를 부름', async () => {
    const calls = []
    const fetchJson = async u => { calls.push(u); return u.includes('/search') ? { programs: [{ title: '[재] 가요무대', series_key: 's1', why: '출연 · 나훈아', thumb: 'abc' }], say: '1개 찾았어요', words: ['가요무대'], date_from: 'a', date_to: 'b' } : { genres: [] } }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    press(tv, 'ok', 'ok', 'up', 'ok')
    await tv.voice('가요무대')
    expect(calls).toContain('/api/zones/demo1/tv/setup/search?q=%EA%B0%80%EC%9A%94%EB%AC%B4%EB%8C%80')
    expect(tv.cards()).toEqual([['가요무대', 'https://i.ytimg.com/vi/abc/mqdefault.jpg', '출연 · 나훈아']])
  })
})

describe('03 자동 재생', () => {
  // 확인 두 번 빠르게(0.3초) = 사이드바라, 시계를 가짜로 두고 확인 사이를 띄움
  const toS03 = () => { vi.useFakeTimers(); const tv = createTv({ zapi: null }); press(tv, 'home', 'back'); return tv }
  const later = (tv, ...bs) => bs.map(b => { vi.advanceTimersByTime(400); return press(tv, b)[0] })

  it('홈 → 뒤로 = 03, 정보 띠가 보이고 고른 칸 없음', () => {
    const tv = toS03()
    expect(tv.state()).toMatchObject({ screen: 's03', focus: null, infoShown: true, program: '걸어서 세계속으로' })
    vi.useRealTimers()
  })

  it('확인 = 정보 띠 숨기기 · 다시 확인 = 보이기 · 뒤로 두 번 = 04 홈 · 뒤로 = 다시 03', () => {
    const tv = toS03()
    later(tv, 'ok'); expect(tv.state().infoShown).toBe(false)
    later(tv, 'ok'); expect(tv.state().infoShown).toBe(true)
    later(tv, 'back'); expect(tv.state()).toMatchObject({ screen: 's03', infoShown: false })
    later(tv, 'back'); expect(tv.state().screen).toBe('s04')
    later(tv, 'back'); expect(tv.state()).toMatchObject({ screen: 's03', focus: 'noop' })   // 옛 화면과 같음 (parity '03 정보 띠 숨기기·보이기')
    vi.useRealTimers()
  })

  it('가만히 두면 5초 뒤 정보 띠가 저절로 숨음', () => {
    const tv = toS03()
    vi.advanceTimersByTime(5100)
    expect(tv.state().infoShown).toBe(false)
    vi.useRealTimers()
  })

  it('대체 영상: 지금 방송 장르(여행)의 영상을 고름', () => {
    const tv = toS03()
    const v = tv.video()
    expect(v && v.zone).toBe('travel')
    vi.useRealTimers()
  })
})

describe('ZONE 방송 · 07 취향 묻기 · 09 추천 ZONE', () => {
  const later = (tv, ...bs) => bs.map(b => { vi.advanceTimersByTime(400); return press(tv, b)[0] })
  const toZone = () => { vi.useFakeTimers(); const tv = createTv({ zapi: null }); later(tv, 'home'); tv.say('요리 ZONE 열어줘'); return tv }

  it('홈 첫 ZONE 칸 → 바로 그 ZONE 방송 (아래 = 그 ZONE 편성), 뒤로 = 진짜 바로 전 화면 (12/15)', () => {
    vi.useFakeTimers(); const tv = createTv({ zapi: null }); later(tv, 'home', 'down', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's03', program: '요리 대결 서바이벌', fromZone: true })
    expect(nextItems(tv.view()).length).toBeGreaterThan(0)
    later(tv, 'back', 'back'); expect(tv.state().screen).toBe('s04')   // 첫 뒤로 = 정보 닫기, 다음 = 홈 (ZONE 홈 아님)
    tv.say('요리 ZONE 열어줘'); expect(tv.state()).toMatchObject({ screen: 's03', program: '요리 대결 서바이벌', fromZone: true })
    later(tv, 'back', 'back'); expect(tv.state().screen).toBe('s04')   // 음성 진입도 뒤로 = 홈
    vi.useRealTimers()
  })

  it('방송 띠에서 ◀▶ 로 다음 방송 칸을 고르고 확인 = 그 방송으로 (12/21 QA)', () => {
    const tv = toZone()
    expect(tv.state().screen).toBe('s03')
    const its = nextItems(tv.view()); expect(its.length).toBeGreaterThan(1)
    later(tv, 'right', 'right'); expect(tv.view().bi).toBe(1)
    later(tv, 'left'); expect(tv.view().bi).toBe(0)
    later(tv, 'right', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's03', program: its[1][0] })
    expect(tv.view().bi).toBe(-1)
    vi.useRealTimers()
  })

  it('방송 띠에서 알림 예약 팝업: 확인 = 예약, 다른 버튼 = 닫기 (12/21 QA)', () => {
    vi.useFakeTimers(); const tv = createTv({ zapi: null }); later(tv, 'home')
    tv.view().rsv = { title: '테스트 방송', hm: '21:00', n: 7 }
    later(tv, 'ok'); expect(tv.view().rsv).toBe(null); expect(tv.view().rsvDone).toEqual(['테스트 방송']); expect(tv.view().toast).toContain('21:00')
    tv.view().rsv = { title: '또 방송', hm: '22:00', n: 9 }
    later(tv, 'back'); expect(tv.view().rsv).toBe(null); expect(tv.view().rsvDone).toEqual(['테스트 방송'])
    vi.useRealTimers()
  })

  // 12/17 사용자: 고르면 결과 화면 없이 실시간 편성(지금 방송)으로 바로 + 고른 쪽 방송이 띠에 색으로 표시, 채널을 직접 바꾸면 표시 사라짐
  it('ZONE 방송 끝 → 07 저절로 (30초 건너뛰기), 넓히기 → 바로 실시간 편성 + 띠에 새 칸 표시, 채널 바꾸면 표시 끔', () => {
    const tv = toZone(); later(tv, 'ok'); tv.endShow()
    expect(tv.state()).toMatchObject({ screen: 's07', focus: 'deeper' })
    expect(tv.view().auto).toBe(true)
    const want = tasteTarget(tv.view(), 'wider')   // 12/17 사용자: 카드의 '다음에 볼 프로그램'을 고르자마자 틂
    expect(want).not.toBe(tasteTarget(tv.view(), 'deeper'))   // 12/21 사용자: 두 칸에 같은 방송 X
    later(tv, 'right', 'ok')
    expect(tv.state()).toMatchObject({ screen: 's03', fromZone: false, program: want })
    expect(tv.state().toast || '').not.toContain('반영')   // 12/17 사용자: 오른쪽 위 반영 말풍선 없음
    expect(nextItems(tv.view()).some(x => x[2])).toBe(true)
    tv.side('chUp')
    expect(nextItems(tv.view()).some(x => x[2])).toBe(false)
    vi.useRealTimers()
  })

  it('07 을 두 번 넘기면 그날은 더 묻지 않음', () => {
    const tv = toZone(); later(tv, 'ok')
    tv.endShow(); later(tv, 'back')
    tv.endShow(); later(tv, 'back')
    expect(tv.view().skips).toBe(2)
    tv.endShow()
    expect(tv.state()).toMatchObject({ screen: 's03', toast: '오늘은 두 번 넘기셔서 더 묻지 않아요.' })
    vi.useRealTimers()
  })

  it('하루표 방송 끝 → 다음 방송', () => {
    vi.useFakeTimers(); const tv = createTv({ zapi: null }); later(tv, 'home', 'back'); tv.endShow()
    expect(tv.state()).toMatchObject({ screen: 's03', program: '한국인의 밥상', toast: '다음 편성 방송으로 이어서 볼게요.' })
    vi.useRealTimers()
  })

  it('추천 ZONE 추가 → 바로 방송, 홈 맨 앞 칸', () => {
    vi.useFakeTimers(); const tv = createTv({ zapi: null }); later(tv, 'home', 'down', 'up', 'ok')   // 전체보기 = 나의 ZONE 드로어
    expect(tv.view().panel.kind).toBe('drawer')
    later(tv, 'down', 'down', 'down', 'down'); expect(tv.state().focus).toBe('zf:sug')   // 맨 아래 '이런 ZONE도 좋아하실 것 같아요'
    later(tv, 'ok')
    expect(tv.state()).toMatchObject({ screen: 's09', focus: 'add' })
    later(tv, 'ok')
    expect(tv.state()).toMatchObject({ screen: 's03', toast: '‘주말에 옛 동네로 떠나는 날’을 나의 ZONE에 추가했어요.' })
    later(tv, 'back', 'back', 'down')
    expect(tv.state().focus).toBe('znew')
    vi.useRealTimers()
  })
})

describe('10 My Point · 음성 예시 문장', () => {
  it('방송 중 "저게 뭐야?" → 10, 서버 없이 = 고정 예시 · 저장 · 내 폰으로 보내기 미리 보기', () => {
    const tv = createTv({ zapi: null }); press(tv, 'home', 'back')
    expect(tv.say('저게 뭐야?')).toBe(true)
    expect(tv.state()).toMatchObject({ screen: 's10', focus: 'kakao' })
    press(tv, 'right', 'ok')
    expect(tv.state().toast).toBe('저장했어요. (서버 없이 연 화면이라 실제로 저장되지는 않아요)')
    expect(tv.state()).toMatchObject({ screen: 'sv', focus: 'i0' })   // 피그마 07.1 저장한 정보 (12/16 2차 점검: 첫 포커스 = 첫 칸, '저장 한도 늘리기' 아님)
    press(tv, 'back'); expect(tv.state()).toMatchObject({ screen: 's10', focus: 'save' })
    press(tv, 'left', 'ok')
    expect(tv.state()).toMatchObject({ focus: 'pclose', toast: '지금 연결된 폰이 없어요. 폰 리모컨을 열면 도착해요.' })
    press(tv, 'back'); expect(tv.state()).toMatchObject({ screen: 's10', focus: 'kakao' })
    press(tv, 'back'); expect(tv.state().screen).toBe('s03')
  })

  it('서버가 있으면 그 방송의 곳을 물어 답함 (who → where), 저장 = POST places', async () => {
    const calls = []
    const fetchJson = vi.fn(async (u, opt) => {
      calls.push([u, opt && opt.method])
      if (u.endsWith('/features/who')) return { senior_id: 's1' }
      if (u.includes('/features/where?')) return { status: 'found', title: '걸어서 세계속으로', air_date: '12월 7일', places: [{ name: '포지타노', region: '이탈리아', kind: '마을' }], dishes: [], about: null, say: '' }
      if (u.endsWith('/features/places')) return opt && opt.method === 'POST' ? {} : { places: [1], share_text: '[가고 싶은 곳]\n· 포지타노' }
      if (u.includes('/tv/setup')) return { genres: [] }
      throw new Error(u)
    })
    const tv = createTv({ zapi: 'demo1', fetchJson }); press(tv, 'home', 'back'); tv.say('저게 뭐야?')
    await vi.waitFor(() => expect(tv.view().mp.ep).toBeTruthy())
    expect(calls.some(([u]) => u === '/api/zones/s1/features/where?title=%EA%B1%B8%EC%96%B4%EC%84%9C%20%EC%84%B8%EA%B3%84%EC%86%8D%EC%9C%BC%EB%A1%9C&theme=travel')).toBe(true)
    press(tv, 'right', 'ok')
    await vi.waitFor(() => expect(tv.state().toast).toBe('‘포지타노’를 가고 싶은 곳 지도에 저장했어요.'))
    expect(calls.some(([u, m]) => u.endsWith('/features/places') && m === 'POST')).toBe(true)
  })

  it('모르는 문장은 false, 예시 문장은 화면을 바꿈', () => {
    const tv = createTv({ zapi: null }); press(tv, 'home')
    expect(tv.say('아무 말')).toBe(false)
    tv.say('전체 편성표 보여줘'); expect(tv.state().screen).toBe('s05')
    tv.say('요리 ZONE 열어줘'); expect(tv.state()).toMatchObject({ screen: 's03' })
    tv.say('홈 화면 보여줘'); expect(tv.state()).toMatchObject({ screen: 's04', focus: 'watch' })
  })
})

describe('ZONE 기능(fx) · 유료 기능 문 · 13 결과 (서버 흉내)', () => {
  const RECIPE = (n = 2) => ({ dish: '된장찌개', servings: n, ingredients: [{ name: '된장', amount: '2큰술' }], steps: ['물을 끓여요', '된장을 풀어요'], share_text: '[장보기] 된장', image: 'sample:dish_stew', label: '일반 요리법', appliance: '' })
  const server = calls => vi.fn(async (u, opt) => {
    calls.push([u, opt && opt.method, opt && opt.body])
    if (u.endsWith('/features/who')) return { senior_id: 's1' }
    if (u.includes('/tv/setup')) return { genres: [] }
    if (u.includes('/features/where?') && u.includes('theme=food')) return { status: 'found', title: '한국인의 밥상', program_id: 7, dishes: [{ name: '된장찌개', sources: [] }], places: [], say: '' }
    if (u.includes('/features/where?')) return { status: 'found', title: '걸어서 세계속으로', air_date: '2026-12-07', program_id: 8, places: [{ name: '포지타노', region: '이탈리아', kind: '마을', sources: [] }], dishes: [], say: '' }
    if (u.endsWith('/features/recipe')) return RECIPE(opt.body.servings || 2)
    if (u.endsWith('/features/places')) return opt && opt.method === 'POST' ? {} : { places: [], share_text: '' }
    if (u.endsWith('/features/trip')) return { place: opt.body.place, title: `나만의 ${opt.body.place} 2일 여행 완성`, note: '일정', source: 'basic',
      days: [1, 2].map(n => ({ label: `DAY ${n}`, title: '걷는 날', stops: [{ time: '오전 10:00', title: '골목 산책', desc: '천천히\n걷기' }, { time: '오후 1:00', title: '현지 음식 점심', desc: 'a' }, { time: '오후 4:00', title: '전망 좋은 곳', desc: 'b' }] })) }
    if (u.includes('/features/outing')) return { stops: [{ name: '포지타노', order: 1 }], days: [], regions: [], region: '이탈리아', tips: ['미리 확인'], later: [], share_text: '[나들이] 포지타노' }
    throw new Error(u)
  })

  it('My Point+ 체험 예약: 운동 기능 → 유료 문 → 1회 이용권 → 고르기·예약 자리·보내기·뒤로', async () => {
    const fetchJson = vi.fn(async u => { if (u.includes('/features/exercise')) return { say: '이번 주 기록', record: { days: 1, minutes: 30, week: [] }, airings: [] }; if (u.endsWith('/features/who')) return { senior_id: 's1' }; if (u.includes('/tv/setup')) return { genres: [] }; throw new Error(u) })
    const tv = createTv({ zapi: 'demo1', fetchJson })
    press(tv, 'home', 'back'); tv.fx.openFx('exercise', [])
    await vi.waitFor(() => expect(tv.view().fx.view.kind).toBe('exercise'))
    expect(tv.view().fx.view.acts[0][0]).toBe('My Point+ AI 체험 예약 ✦')
    tv.fx.fxAct('a0'); expect(tv.state().screen).toBe('s12')
    press(tv, 'right', 'ok')
    expect(tv.state()).toMatchObject({ screen: 'mpp', focus: 'p2' })
    press(tv, 'left', 'ok'); expect(tv.view().plus.sel).toEqual([2, 0])   // 아쿠아로빅
    expect(tv.view().plus.view.cta(tv.view().plus.sel).label).toBe('아쿠아로빅 수요일 예약하고 폰으로 알림 받기')
    press(tv, 'right', 'ok'); expect(tv.view().plus.done.p2).toBe(true)
    expect(tv.view().plus.sent).toBe(true)   // 12/21: 예약하면 바로 내 폰으로 알림
    press(tv, 'back'); expect(tv.state().screen).toBe('fx')
  })

  it('레시피: 말로 열면 바로 레시피, 스마트 가전 = 유료 → 12 에서 1회 이용권 → 연동 창', async () => {
    const calls = [], tv = createTv({ zapi: 'demo1', fetchJson: server(calls) })
    press(tv, 'home', 'back'); tv.say('이 레시피 정리해줘')
    await vi.waitFor(() => expect(tv.view().fx.view.kind).toBe('recipe'))
    expect(calls.some(([u, m, b]) => u.endsWith('/features/recipe') && m === 'POST' && b.dish === '된장찌개' && b.program_id === 7)).toBe(true)
    expect(tv.state().grid).toEqual([['lg'], ['share'], ['a1', 'close']])   // 새 틀: 큰 사진 + 오른쪽 버튼 + 다른 방송 보기
    press(tv, 'ok'); expect(tv.state().screen).toBe('s12')
    press(tv, 'right', 'ok')
    expect(tv.state()).toMatchObject({ screen: 'fx', focus: 'pclose', toast: '시연: 결제 없이 1회 이용권을 드렸어요.' })
    expect(tv.view().fx.preview).toBe('thinq')
    press(tv, 'back'); expect(tv.view().fx.preview).toBe(false)
  })

  it('보내기 창: 장보기 목록·레시피 고르기, 인분 ◀▶ = 서버에 다시', async () => {
    const calls = [], tv = createTv({ zapi: 'demo1', fetchJson: server(calls) })
    press(tv, 'home', 'back'); tv.say('이 레시피 정리해줘')
    await vi.waitFor(() => expect(tv.view().fx.view.kind).toBe('recipe'))
    press(tv, 'down', 'ok')
    expect(tv.state().grid).toEqual([['so0', 'so1'], ['sserv'], ['psend', 'pclose']])
    press(tv, 'up', 'up', 'right', 'ok'); expect(tv.view().fx.view.shareTitle).toBe('된장찌개 레시피')
    press(tv, 'down'); expect(tv.state().focus).toBe('sserv')
    tv.key('ArrowRight')
    await vi.waitFor(() => expect(tv.view().fx.view.r.servings).toBe(3))
    expect(tv.view().fx.preview).toBe('buddy')   // 창은 그대로
    press(tv, 'down', 'ok'); expect(tv.state().toast).toBe('지금 연결된 폰이 없어요. 폰 리모컨을 열면 도착해요.')
  })

  it('여행 ZONE 기능 = 07.1 저장한 정보 → 여행 계획 카드 = 12 이용권, 곳 = 마지막 저장한 곳 (12/14)', async () => {
    const calls = [], base = server(calls)
    const tv = createTv({ zapi: 'demo1', fetchJson: (u, o) => u.endsWith('/features/places') && !o ? Promise.resolve({ places: [{ name: '포지타노' }, { name: '전남 고흥', region: '' }] }) : base(u, o) })
    press(tv, 'home', 'down', 'right', 'ok'); tv.goto('s10')
    tv.click('adv'); expect(tv.state().screen).toBe('sv')
    await vi.waitFor(() => expect(tv.view().svPlaces).toHaveLength(2))
    press(tv, 'up'); expect(tv.state().focus).toBe('tz')   // 펼침 목록 (12/16 사용자)
    press(tv, 'ok'); expect(tv.view().svMenu).toBe(true)
    press(tv, 'down', 'ok'); expect(tv.view().svMenu).toBe(false); expect(svView(tv.view(), null, () => null).tag).toBe('여행')   // ↓ 확인 = 여행
    press(tv, 'ok', 'up', 'back'); expect(tv.view().svMenu).toBe(false); expect(tv.state().screen).toBe('sv'); expect(svView(tv.view(), null, () => null).tag).toBe('여행')   // 뒤로 = 닫기만
    press(tv, 'ok', 'up', 'ok'); expect(svView(tv.view(), null, () => null).tag).toBe('전체')
    press(tv, 'down', 'down', 'right'); expect(tv.state().focus).toBe('plan')
    press(tv, 'left'); expect(tv.state().focus).toBe('i1')
    tv.click('plan')   // 고른 칸(i1 = 먼저 저장한 포지타노)으로 계획
    await vi.waitFor(() => expect(tv.state().screen).toBe('s12'))
    expect(tv.view().prem.place.name).toBe('포지타노')
  })

  it('07.1 예시 칸: 저장 없이 바로 계획, 왼쪽 칸을 눌러도 유료 계획으로 (12/16 사용자)', async () => {
    const calls = [], base = server(calls)
    const tv = createTv({ zapi: 'demo1', fetchJson: (u, o) => u.endsWith('/features/places') && !o ? Promise.resolve({ places: [] }) : base(u, o) })
    press(tv, 'home'); tv.click('svgo'); expect(tv.state().screen).toBe('sv')
    tv.click('plan'); expect(tv.state().screen).toBe('s12')
    expect(tv.view().prem).toMatchObject({ kind: 'travel', place: { name: '포지타노' } })
    press(tv, 'back'); expect(tv.state().screen).toBe('sv')
    tv.click('i0'); expect(tv.state().screen).toBe('s12')
    expect(tv.view().prem).toMatchObject({ kind: 'travel', place: { name: '포지타노' } })
  })

  it('여행 계획 = DAY 1·2 시간별 일정이 늘 채워짐 (…/trip, 12/15)', async () => {
    const calls = [], base = server(calls)
    const tv = createTv({ zapi: 'demo1', fetchJson: (u, o) => u.endsWith('/features/places') && !o ? Promise.resolve({ places: [] }) : base(u, o) })
    press(tv, 'home'); tv.click('svgo'); tv.click('plan'); expect(tv.state().screen).toBe('s12')
    tv.click('o1'); expect(tv.state().screen).toBe('s13')
    await vi.waitFor(() => expect((tv.view().prem.result || {}).days).toHaveLength(2))
    const r = tv.view().prem.result
    expect(r.name).toBe('나만의 포지타노 2일 여행 완성')
    expect(r.days[0].stops.map(x => x.time)).toEqual(['오전 10:00', '오후 1:00', '오후 4:00'])
    expect(r.share).toContain('· 오전 10:00 골목 산책 — 천천히 걷기')
  })

  it('저장 한도 늘리기 = ZONE+ 구독 안내 → 구독 시작하면 저장함으로 돌아가 제한 없음 (12/16)', () => {
    const tv = createTv({ zapi: 'demo1', fetchJson: server([]) })
    press(tv, 'home'); tv.click('svgo'); expect(tv.state().screen).toBe('sv')
    tv.click('more'); expect(tv.state().screen).toBe('sub')
    tv.click('later'); expect(tv.state().screen).toBe('sv'); expect(tv.view().pass.sub).toBe(false)
    tv.click('more'); tv.click('go')
    expect(tv.state().screen).toBe('sv'); expect(tv.view().pass.sub).toBe(true)
  })

  it('홈 띠 = 저장한 정보 (최근 저장한 곳으로 매번 바뀜) → 07.1, ZONE 이름 토글·마지막 본 ZONE 기억, 이어서 보기 = 검색 오른쪽 (12/15)', async () => {
    const calls = [], base = server(calls)
    const tv = createTv({ zapi: 'demo1', fetchJson: (u, o) => u.endsWith('/features/places') && !o ? Promise.resolve({ places: [{ name: '제주' }, { name: '포지타노' }, { name: '전남 고흥', region: '' }] }) : base(u, o) })
    press(tv, 'home')
    await vi.waitFor(() => expect(tv.view().svPlaces).toHaveLength(3))
    expect(svSummary(tv.view(), () => null)).toEqual({ count: 3, line: '전남 고흥 위치와 방송 속 요리 정보를 다시 확인해보세요.' })   // 12/15 사용자 시안: 최근 저장한 곳으로 · 12/16 개수 = 실제 저장만(예시 칸 뺌)
    press(tv, 'up'); expect(tv.state().focus).toBe('nmic')   // 프로그램 검색하기
    press(tv, 'right'); expect(tv.state().focus).toBe('resume')   // 이어서 보기
    tv.click('svgo'); expect(tv.state().screen).toBe('sv')
    expect(svView(tv.view(), null, () => null)).toMatchObject({ tag: '전체', name: '저장한 정보 전체' })   // 12/15 사용자: 기본 = 저장한 것 2개
    expect(svView(tv.view(), null, () => null)).toMatchObject({ locked: 1, quota: '3/3' })   // 12/21 사용자(최신): 무료 3칸, 4번째 잠금 · '저장했어요' 글 뺌
    expect(svView(tv.view(), null, () => null).list).toHaveLength(3)
    tv.click('lock'); expect(tv.state().screen).toBe('sub'); press(tv, 'back')   // 잠금 칸 = ZONE+ 구독 안내
    tv.click('tz'); press(tv, 'down', 'ok')   // 펼침 목록 → 여행
    expect(svView(tv.view(), null, () => null)).toMatchObject({ tag: '여행' })
    tv.click('tz'); press(tv, 'down', 'down', 'ok')
    const an = svView(tv.view(), null, () => null)
    expect(an).toMatchObject({ tag: '동물', cur: { fx: 'animal' } })   // 저장이 없는 기능 주제 = 그 기능 바로 열기 칸
    tv.click('plan'); expect(tv.state().screen).toBe('fx')
  })

  it('요리 예시 = 흑백요리사 밤 티라미수(기사 출처 순서) · 결과에서 뒤로 = 직전 화면 (12/16 사용자)', () => {
    const tv = createTv({})
    tv.goto('sv'); press(tv, 'down', 'down', 'down'); expect(tv.state().focus).toBe('i1'); tv.click('plan')
    expect(tv.state().screen).toBe('s12'); expect(tv.view().prem.dish.name).toBe('밤 티라미수')
    tv.click('o1'); expect(tv.state().screen).toBe('s13')
    expect(tv.view().prem.result.steps).toHaveLength(5)
    press(tv, 'back'); expect(tv.state().screen).toBe('sv')   // 방송(s03)이 아니라 07.1 로
  })
  it('처음 저장한 정보 = 예시 2개(포지타노·밤 티라미수), 홈 개수도 2 (12/16 사용자)', () => {
    const tv = createTv({})
    expect(svView(tv.view(), null, () => null).list.map(x => x.name)).toEqual(['포지타노', '밤 티라미수'])
    expect(svSummary(tv.view(), () => null).count).toBe(2)
  })
  it('여행 결과: 여행 상품 보기 = LG Travel+ 연결 중 창, 뒤로 = 창만 닫기 (12/16 사용자)', () => {
    const tv = createTv({})
    tv.goto('sv'); tv.click('plan'); tv.click('o1'); expect(tv.state().screen).toBe('s13')
    tv.click('trip'); expect(tv.view().trip).toBe(true)
    press(tv, 'back'); expect(tv.view().trip).toBe(false); expect(tv.state().screen).toBe('s13')
    press(tv, 'back'); expect(tv.state().screen).toBe('sv')
  })

  it('My Point AI 맞춤 서비스: 곳이 있으면 11 (이용권 없으면 12)', async () => {
    const calls = [], tv = createTv({ zapi: 'demo1', fetchJson: server(calls) })
    press(tv, 'home', 'back'); tv.say('저게 뭐야?')
    await vi.waitFor(() => expect(tv.view().mp.ep).toBeTruthy())
    tv.click('adv'); expect(tv.state()).toMatchObject({ screen: 's11', focus: 'make' })
    press(tv, 'right', 'ok'); expect(tv.state()).toMatchObject({ screen: 's10', focus: 'adv' })
    tv.click('adv'); press(tv, 'ok'); expect(tv.state().screen).toBe('s12')
  })
})

describe('나의 ZONE 드로어 · 새 ZONE 만들기 · 말로 찾기 (옛 flows.js 판)', () => {
  it('드로어: 편집·삭제 칩, 삭제는 두 번 눌러야, 뒤로 = 닫기', () => {
    const tv = createTv({ zapi: null }); press(tv, 'home', 'down', 'up', 'ok')   // 12/15: 아래 = ZONE 첫 칸 바로, 전체보기는 그 위
    const first = tv.state().focus
    expect(first).toMatch(/^zf:z/)
    press(tv, 'right'); expect(tv.state().focus).toMatch(/^zf:(z|new)/); expect(tv.state().focus).not.toBe(first)   // 오른쪽 = 옆 카드 (편집·삭제 안 거침)
    press(tv, 'left', 'up'); expect(tv.state().focus).toBe(first.replace('zf:z', 'zf:e'))   // 위 = 그 카드의 편집
    press(tv, 'right', 'ok'); expect(tv.panel.vm().zones[0].badge).toBe('확인을 한 번 더 누르면 빼요')
    press(tv, 'ok'); expect(tv.state().toast).toMatch(/나의 ZONE에서 뺐어요/)
    expect(tv.panel.vm().zones.map(z => z.id)).not.toContain(first)
    press(tv, 'back'); expect(tv.view().panel).toBe(null); expect(tv.state()).toMatchObject({ screen: 's04', focus: 'all' })
  })

  it('방송 중 확인 두 번 빠르게 = 드로어, 카드 = 그 ZONE', () => {
    const tv = createTv({ zapi: null }); press(tv, 'home', 'back')
    tv.key('Enter'); tv.key('Enter')
    expect(tv.view().panel.kind).toBe('drawer'); expect(tv.view().info).toBe(false)
    press(tv, 'ok'); expect(tv.state().screen).toBe('s03'); expect(tv.view().panel).toBe(null)
  })

  it('새 ZONE 만들기 (서버 없이): 예시 문장 → 살펴보는 중 → 미리보기 → 지금 시청하기 → 완료 → 4초 뒤 방송', async () => {
    vi.useFakeTimers()
    const tv = createTv({ zapi: null }); press(tv, 'home'); tv.say('새 ZONE 만들어 줘')
    expect(tv.panel.vm()).toMatchObject({ kind: 'make', step: 1 })
    press(tv, 'down', 'right', 'ok')   // 해외의 맛있는 음식 … 여행
    expect(tv.panel.vm()).toMatchObject({ step: 2, heard: '해외의 맛있는 음식 구경하면서 TV 여행 떠나고 싶어.' })
    await vi.dynamicImportSettled()   // 조합 이름표(copy.json)는 쓸 때 불러옴
    await vi.advanceTimersByTimeAsync(1000)
    const vm = tv.panel.vm()
    expect(vm.step).toBe(3); expect(tv.state().focus).toBe('zf:start')
    expect(vm.items.map(x => x.title)).toEqual(['동네 한 바퀴', '한국인의 밥상', '걸어서 세계속으로'])
    press(tv, 'ok')
    expect(tv.panel.vm()).toMatchObject({ kind: 'drawer', toast: '새 ZONE을 만들었어요!' })
    expect(tv.state().toast).toMatch(/나의 ZONE에 넣었어요/)
    await vi.advanceTimersByTimeAsync(4100)
    expect(tv.state()).toMatchObject({ screen: 's03', program: '동네 한 바퀴', fromZone: true })
    vi.useRealTimers()
  })

  it('같은 ZONE 을 두 번 만들어도 나의 ZONE 에 이름이 한 번만 (12/14)', async () => {
    vi.useFakeTimers()
    const tv = createTv({ zapi: null }); press(tv, 'home')
    for (let n = 0; n < 2; n++) {
      press(tv, 'back'); tv.say('새 ZONE 만들어 줘'); press(tv, 'down', 'right', 'ok')
      await vi.dynamicImportSettled(); await vi.advanceTimersByTimeAsync(1000); press(tv, 'ok')
    }
    expect(tv.panel.vm().toast).toBe('이미 있는 ZONE이에요')
    const names = tv.panel.vm().zones.map(z => z.name)
    expect(new Set(names).size).toBe(names.length)
    vi.useRealTimers()
  })

  it('홈 앞줄: 같은 이름 ZONE 은 한 번만 (12/14)', () => {
    ZONES.push({ ...ZONES[2], made: true, hidden: true }); const dup = ZONES.length - 1
    const o = homeOrder({ pinned: [dup], dropped: [], added: false }, [2, 1, 0])
    expect(o.filter(k => ZONES[k].name === ZONES[2].name)).toHaveLength(1)
    ZONES.pop()
  })

  it('말로 찾기 (서버 없이): 예시 줄 → 찾은 방송 → 틀기', () => {
    const tv = createTv({ zapi: null }); press(tv, 'home', 'up', 'ok')
    expect(tv.panel.vm().results.map(r => r.id)).toEqual(['zf:q0', 'zf:q1'])
    tv.voice('동네 찾아 줘')
    expect(tv.panel.vm()).toMatchObject({ q: '동네', loading: false })
    expect(tv.state().focus).toBe('zf:s0')
    press(tv, 'ok'); expect(tv.state()).toMatchObject({ screen: 's03', program: '동네 한 바퀴', toast: '‘동네 한 바퀴’를 틀어 드릴게요.' })
  })
})

describe('TVRemote.state() 는 옛 화면과 같은 칸을 돌려줌', () => {
  it('말 예시 목록(voice)과 03 에서 나오는 대체 영상(video)', () => {
    const tv = createTv()
    expect(tv.state().voice).toContain('이거 말고 딴 거 볼래')
    expect(tv.state().video).toBeNull()   // 00 = 방송 화면 아님
    press(tv, 'home', 'back')               // 홈 → 03 지금 방송
    const v = tv.state().video
    expect(v).toMatchObject({ id: expect.any(String), playing: false, notice: '시연용 대체 영상 · 실제 방송 아님' })
    expect(tv.state().video.id).toBe(v.id)  // 다시 물어도 같은 영상 (새로 고르지 않음)
  })
})

describe('화면 보고 답하기: 1.5초 경주 후 한 번만 확정 (12/15)', () => {
  const run = async (fast, full, fullMs, fastMs = 0) => {
    vi.useFakeTimers()
    const look = vi.fn()
    const fetchJson = async (u, opt) => {
      if (u.endsWith('/features/who')) return { senior_id: 's1' }
      if (u.includes('/tv/')) throw new Error('offline')
      if (u.endsWith('/voice')) return { heard: '저기가 어디', status: 'do', actions: [{ intent: 'where', topic: 'ask' }], say: '' }
      if (u.endsWith('/features/look')) { look(opt.body.fast); return opt.body.fast ? (fastMs ? new Promise(r => setTimeout(() => r(fast), fastMs)) : fast) : new Promise(r => setTimeout(() => r(full), fullMs)) }
      if (u.includes('/features/')) return { status: 'none', places: [], dishes: [], say: '' }
      throw new Error(u)
    }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    press(tv, 'home', 'back')
    tv.setYtHook(() => ({ playing: true, get cur() { return (tv.video() || {}).id } }))
    await tv.voice('저기가 어디')
    return tv
  }
  const ans = (status, name, say) => ({ status, kind: 'place', names: [name], say, episode: { status: 'found', places: [{ name }], dishes: [] } })
  afterEach(() => vi.useRealTimers())

  it('화면 답이 1.5초 안에 오면 화면 답', async () => {
    const tv = await run(ans('found', '후쿠오카', '제목'), ans('seen', '나카스', '화면'), 500)
    await vi.advanceTimersByTimeAsync(600)
    expect(tv.view().mp.ep.places[0].name).toBe('나카스')
  })
  it('늦으면 제목 답으로 확정, 다른 대상의 늦은 화면 답은 버림', async () => {
    const tv = await run(ans('found', '후쿠오카', '제목'), ans('seen', '나카스', '화면'), 3000)
    await vi.advanceTimersByTimeAsync(1600)
    expect(tv.view().mp.ep.places[0].name).toBe('후쿠오카')
    await vi.advanceTimersByTimeAsync(2000)
    expect(tv.view().mp.ep.places[0].name).toBe('후쿠오카')
    expect(tv.view().mp.ep.say).toBe('제목')
  })
  it('공유 화면 없이 썸네일로 본 답은 빨리 와도 제목 답보다 뒤 (12/15)', async () => {
    const tv = await run(ans('found', '후쿠오카', '제목'), { ...ans('seen', '나카스', '썸네일'), seen_from: 'thumbnail' }, 200)
    await vi.advanceTimersByTimeAsync(300)
    expect(tv.view().mp.ep.places[0].name).toBe('후쿠오카')
  })
  it('영상 정보 카드 답(meta)은 1.5초 안 화면 답보다도 먼저 (12/15)', async () => {
    const tv = await run({ ...ans('found', '전남 고흥', '영상 정보'), seen_from: 'meta' }, ans('seen', '방어', '화면'), 200)
    await vi.advanceTimersByTimeAsync(300)
    expect(tv.view().mp.ep.places[0].name).toBe('전남 고흥')
  })
  it('화면 답이 먼저 와도 영상 정보 답이 1.5초 안에 오면 영상 정보 답 (12/17: 답이 갈리지 않게)', async () => {
    const tv = await run({ ...ans('found', '지리산', '영상 정보'), seen_from: 'meta' }, ans('seen', '설악산', '화면'), 100, 400)
    await vi.advanceTimersByTimeAsync(200)
    expect(tv.view().mp.ep).toBeFalsy()
    await vi.advanceTimersByTimeAsync(300)
    expect(tv.view().mp.ep.places[0].name).toBe('지리산')
  })
  it('제목에 낱말이 없으면 화면 답을 기다림 (자막 바 화면 보는 중)', async () => {
    const tv = await run({ status: 'none', kind: 'place', names: [], say: '' }, ans('seen', '나카스', '화면'), 3000)
    await vi.advanceTimersByTimeAsync(1600)
    expect(tv.view().hear).toMatchObject({ look: true })
    await vi.advanceTimersByTimeAsync(1500)
    expect(tv.view().mp.ep.places[0].name).toBe('나카스')
    expect(tv.view().hear).toBeNull()
  })
})

describe('TV 말소리 (말로 물었을 때만 읽음) · Clef 무시', () => {
  const make = res => {
    const fetchJson = async u => (u.endsWith('/voice') ? res : { genres: [] })
    const tv = createTv({ zapi: 'demo1', fetchJson }), said = []
    tv.setSpeakHook({ out: t => { said.push(t); return true }, drop: () => said.push('drop'), set: () => true, on: () => true })
    return { tv, said }
  }
  it('말로 물은 대답은 화면 글 + 소리로 읽음', async () => {
    const { tv, said } = make({ heard: '안녕', status: 'do', actions: [], say: '반가워요.' })
    await tv.voice('안녕')
    await vi.waitFor(() => expect(said).toContain('반가워요.'))
    expect(tv.view().cap).toMatchObject({ heard: '안녕', say: '반가워요.' })   // 대답 글은 자막 줄로
  })
  it('TV 에게 한 말이 아니면(ignore) 실행·읽기 없이 글자 한 줄만', async () => {
    const { tv, said } = make({ heard: '내일 병원 가야지', status: 'ignore', actions: [], say: '', via: 'clef' })
    const replies = []; tv.onReply(d => replies.push(d))
    tv.voice('내일 병원 가야지')
    await vi.waitFor(() => expect(replies.length).toBe(1))
    expect(said).toEqual(['drop'])
    expect(replies[0]).toMatchObject({ status: 'ignore', say: '' })
    expect(tv.state().toast).toContain('한 번 더 말씀해 주세요')   // 12/15: 글자로만 짧게 (읽지 않음)
  })
  it('리모컨 버튼 결과는 읽지 않음', () => {
    const { tv, said } = make({})
    press(tv, 'ok')
    expect(said.filter(x => x !== 'drop')).toEqual([])
  })
})

describe('못 찾은 질문은 찾아볼게요 → 웹 검색 답 (12/15)', () => {
  const run = async web => {
    vi.useFakeTimers()
    const bodies = []
    const fetchJson = async (u, opt) => {
      if (u.endsWith('/features/who')) return { senior_id: 's1' }
      if (u.includes('/tv/')) throw new Error('offline')
      if (u.endsWith('/voice')) return { heard: '고흥 특산물 뭐야', status: 'answer', actions: [], say: '제가 한번 찾아볼게요. 잠시만요.', via: 'web', web: true }
      if (u.endsWith('/voice/web')) { bodies.push(opt.body); return web() }
      if (u.includes('/features/')) return { status: 'none', places: [], dishes: [], say: '' }
      throw new Error(u)
    }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    const said = []; tv.onReply(d => said.push(d.say))
    await tv.voice('고흥 특산물 뭐야')
    return { tv, said, bodies }
  }
  afterEach(() => vi.useRealTimers())

  it('답이 오면 바꿔 읽음', async () => {
    const { said, bodies } = await run(async () => ({ status: 'found', say: '고흥은 유자로 유명해요.', ms: 4000 }))
    await vi.advanceTimersByTimeAsync(10)
    expect(said).toEqual(['제가 한번 찾아볼게요. 잠시만요.', '고흥은 유자로 유명해요.'])
    expect(bodies[0]).toMatchObject({ text: '고흥 특산물 뭐야', recent: [] })
  })
  it('9초 넘으면 조금만 더 → 20초까지 오면 읽고, 안 오면 확인이 어렵다고 끝냄', async () => {
    let done
    const late = await run(() => new Promise(r => { done = r }))
    await vi.advanceTimersByTimeAsync(9100)
    expect(late.tv.view().toast || '').toContain('조금만 더 찾아볼게요')
    done({ status: 'found', say: '고흥은 유자로 유명해요.', ms: 12000 })
    await vi.advanceTimersByTimeAsync(10)
    expect(late.said.at(-1)).toBe('고흥은 유자로 유명해요.')
    const { said } = await run(() => new Promise(() => {}))
    await vi.advanceTimersByTimeAsync(20100)
    expect(said.at(-1)).toBe('지금은 확인이 어려워요. 잠시 뒤에 다시 물어봐 주세요.')
  })
})

describe('01 장르 카드 사진 (12/15)', () => {
  it('카드마다 다른 사진', async () => {
    const { GEN } = await import('../data/setup.ts'), { pic } = await import('../data/pics.ts')
    const files = GEN.map(([, k]) => pic(k))
    expect(new Set(files).size).toBe(GEN.length)
  })
})

const say = async (tv, t) => { tv.voice(t); for (let i = 0; i < 5; i++) await new Promise(r => setTimeout(r, 0)) }   // voice() 는 기다리지 않음 → 서버 답 처리까지 흘려보냄

describe('이어 말하기: 시킨 말도 대화에 남김 (12/16)', () => {
  it('볼륨을 키운 뒤 다음 말에 앞 말이 같이 감', async () => {
    const bodies = []
    const fetchJson = async (u, opt) => {
      if (u.endsWith('/voice')) {
        bodies.push(opt.body)
        return { heard: opt.body.text, status: 'do', actions: [{ intent: 'volume', value: 'up', press: 'volUp', count: 1 }], say: '소리를 키웠어요.', via: 'rule' }
      }
      throw new Error('offline')
    }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    await say(tv, '소리 키워줘')
    await say(tv, '조금 더')
    expect(bodies[0].recent).toEqual([])
    expect(bodies[1].recent).toHaveLength(1)
    expect(bodies[1].recent[0]).toMatchObject({ q: '소리 키워줘', a: '소리를 키웠어요.' })
  })
})

describe('"한 번 더" = 방금 말로 누른 버튼 한 번 더 (12/16)', () => {
  it('소리 키워줘 → 한 번 더 → 두 칸 오름', async () => {
    const fetchJson = async (u, opt) => {
      if (!u.endsWith('/voice')) throw new Error('offline')
      if (opt.body.text === '소리 키워줘') return { heard: '소리 키워줘', status: 'do', actions: [{ intent: 'volume', value: 'up', press: 'volUp', count: 1 }], say: '소리를 키웠어요.', via: 'rule' }
      return { heard: opt.body.text, status: 'guide', actions: [], say: '아직 그건 도와드리기 어려워요.', via: 'none' }
    }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    const v0 = tv.state().volume
    await say(tv, '소리 키워줘')
    const v1 = tv.state().volume
    await say(tv, '한 번 더')
    expect(v1).toBeGreaterThan(v0)
    expect(tv.state().volume).toBeGreaterThan(v1)
  })
})

describe('꺼 줘 = 화면 암전 · 볼 거 없어 = ZONE (12/16)', () => {
  const server = (intent, value) => async (u, opt) => {
    if (!u.endsWith('/voice')) throw new Error('offline')
    return { heard: opt.body.text, status: 'do', actions: [{ intent, value }], say: '', via: 'rule' }
  }
  it('꺼 줘 → 검은 화면, 아무 버튼 → 다시 켜짐', async () => {
    const tv = createTv({ zapi: 'demo1', fetchJson: server('power', 'off') })
    await say(tv, '꺼 줘')
    expect(tv.view().off).toBe(true)
    tv.key('Enter')
    expect(tv.view().off).toBe(false)
  })
  it('볼 거 없어 → 방송이 아니면 ZONE 목록', async () => {
    const tv = createTv({ zapi: 'demo1', fetchJson: server('browse') })
    tv.goto('s04')
    await say(tv, '볼 거 없어')
    expect(tv.view().panel && tv.view().panel.kind).toBe('drawer')
  })
})

describe('서버 없이 바로 답하는 말 (12/17 레드팀)', () => {
  const ask = async text => {
    const calls = [], replies = []
    const tv = createTv({ zapi: 'demo1', fetchJson: async u => { calls.push(u); if (u.includes('/tv/')) throw new Error('off'); return { genres: [] } } })
    press(tv, 'home', 'back'); tv.onReply(d => replies.push(d)); tv.voice(text)
    await vi.waitFor(() => expect(replies.length).toBe(1))
    return { say: replies[0].say, calls }
  }
  it('위기 말 = 공감 + 109 안내, 서버에 안 물음', async () => {
    const { say, calls } = await ask('죽고 싶어')
    expect(say).toContain('109')
    expect(calls.some(u => u.endsWith('/voice'))).toBe(false)
  })
  it('약 시간 = 아직 없어요', async () => { expect((await ask('약 먹을 시간 알려줘')).say).toContain('아직 없어요') })
  it('다음 방송 뭐야 = 편성표 다음 칸', async () => { expect((await ask('다음 방송 뭐야')).say).toMatch(/^다음은 /) })
})

describe('좋아하는 가수 말하면 공연 화면이 바로 바뀜 (12/21)', () => {
  it('My Point+ 최애 모음에서 "나훈아 좋아해" → 저장 + 제목·공연이 나훈아로', async () => {
    let prefs = { artists: ['임영웅'] }
    const puts = []
    const fetchJson = async (u, opt) => {
      if (u.endsWith('/voice')) return { heard: opt.body.text, status: 'do', actions: [{ intent: 'singer_like', query: '나훈아', value: 'on' }], say: '', via: 'rule' }
      if (u.endsWith('/features/who')) return { senior_id: 's1' }
      if (u.includes('/tv/setup')) return { genres: [] }
      if (u.endsWith('/features/prefs')) { if (opt && opt.method === 'PUT') { prefs = opt.body; puts.push(opt.body) } return prefs }
      if (u.endsWith('/features/concerts')) return { artists: prefs.artists, concerts: [{ venue: '서울 공연장', area: '서울', start: '2026-12-26T15:00:00+09:00' }] }
      throw new Error(u)
    }
    const tv = createTv({ zapi: 'demo1', fetchJson })
    tv.goto('mpp')
    expect(tv.view().plus.view.title).toContain('임영웅')
    await tv.voice('나훈아 좋아해')
    await vi.waitFor(() => expect(tv.view().plus.view.title).toContain('나훈아'))
    expect(puts[0].artists[0]).toBe('나훈아')
  })
})

describe('저장한 정보: 음식 칸·썸네일 (12/21)', () => {
  const st = ep => ({ prog: '맛있는 녀석들', saved: true, mp: { q: '저게 뭐야', ep: { status: 'answer', places: [], dishes: [], say: '가마솥 요리 영상이에요.', ...ep } } })
  it("'저게 뭐야'로 저장한 요리 영상도 레시피 만들기가 붙음", () => {
    const it = svView(st({ foods: ['숯불 닭 짜글이'] }), 'i0', () => null, () => '').cur
    expect([it.tag, it.dish.name, it.plan[0]]).toEqual(['요리', '숯불 닭 짜글이', '이 음식으로 레시피 만들기'])
  })
  it('음식이 없으면 방송 칸 그대로 (배너 없음)', () => {
    const it = svView(st({}), 'i0', () => null, () => '').cur
    expect([it.tag, it.plan]).toEqual(['방송', null])
  })
  it('썸네일은 자르지 않고, 실사진은 칸을 채움', () => {
    expect(fitOf(stillKey('https://i.ytimg.com/vi/xGAfHE1NDpA/hqdefault.jpg')).backgroundSize).toBe('contain')
    expect(fitOf('positano')).toEqual({})
  })
})
