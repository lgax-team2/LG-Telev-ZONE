import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTv, homeOrder } from './tv.ts'
import { nextItems, schedRows, tasteTarget } from './selectors.ts'
import { ENG, OFF, engItems, offPlan, recut, resetEng } from './eng.ts'
import { DAY, LIST, ZONES } from '../data/demo.ts'
import { KEYMAP } from '../remote/remote.ts'

const press = (tv, ...bs) => bs.forEach(b => tv.key(KEYMAP[b] || b))
const at = (h, m = 0) => `2026-12-01T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`
const item = (title, h, ch, extra = {}) => ({ program_id: `P-${title}`, title, series_key: 'sk-' + title, channel_id: ch.id, channel_number: ch.n, start: at(h), end: at(h + 1),
  kind: 'pick', genres: ['요리'], themes: ['food'], changed: false, source: 'live', video: null, ...extra })
const KBS1 = { id: 'KBS1', n: 9 }, MBC = { id: 'MBC', n: 11 }, LG = { id: 'LG채널', n: null }
const PLAN = {
  date: '2026-12-01', at: at(10), now_index: 1, themes: ['travel', 'food'], suggest: null, history: [],
  day: [item('아침 체조', 9, KBS1), item('[재] 한국인의 밥상', 10, KBS1), item('동네 한 바퀴', 11, MBC, { themes: ['travel'], genres: ['교양'] }), item('LG 집밥', 12, LG, { kind: 'lg' })],
  zones: [{ key: 'food', items: [item('[재] 한국인의 밥상', 10, KBS1), item('LG 집밥', 12, LG, { kind: 'lg' })], deeper: null, wider: null }],
  mixes: [],
  channels: [{ number: 9, channel_id: 'KBS1', name: 'KBS1', now: item('[재] 한국인의 밥상', 10, KBS1), next: item('동네 한 바퀴', 11, KBS1) },
    { number: 11, channel_id: 'MBC', name: 'MBC', now: item('동네 한 바퀴', 10, MBC), next: null }],
}
const flush = () => new Promise(r => setTimeout(r, 0))
function setup() {
  const calls = []
  const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => { calls.push([u, o && o.body]); if (u.includes('/tv/plan')) return structuredClone(PLAN); if (u.includes('/tv/setup')) return { genres: [] }; throw new Error('없음') } })
  return { tv, calls }
}
// 12/16 받은 편성을 지금 시각으로 다시 자름(eng.recut) → 시험 시각을 편성 시각(10:00 KST)에 고정
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-01T10:00:00+09:00')) })
afterEach(() => { resetEng(); vi.useRealTimers() })

describe('하루표 엔진 (POST …/tv/plan)', () => {
  it('처음 설정을 마치면 고른 취향으로 편성을 받아 하루표·홈·ZONE 을 바꿈', async () => {
    const { tv, calls } = setup()
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')   // 요리 고르고 01-2 → 건너뛰기
    expect(tv.state()).toMatchObject({ screen: 's04', toast: '고르신 취향으로 오늘 편성을 만들고 있어요.' })   // 12/17: 편성이 올 때까지 홈에서 기다림 (예시 방송을 틀었다가 바꾸지 않음)
    expect(tv.view().fresh).toBe(true)
    await flush(); await flush()
    const plan = calls.find(([u]) => u.includes('/tv/plan'))
    expect(plan[1]).toMatchObject({ genres: ['요리·음식'], series: [], show: [] })
    expect(tv.state()).toMatchObject({ screen: 's03', program: '한국인의 밥상', toast: null })
    expect(DAY[0]).toEqual(['10:00', '한국인의 밥상'])
    expect(LIST.map(x => x[1])).toEqual(['한국인의 밥상', '동네 한 바퀴', 'LG 집밥'])
    expect(ENG.hero.title).toBe('한국인의 밥상')
    const food = ZONES.findIndex(z => z.key === 'food')
    expect(ZONES[food].items[0]).toEqual(['한국인의 밥상', '지금 방송 · 10:00', false])
    expect(ZONES[food].items[1][1]).toBe('LG 채널 · 12:00')
    expect(homeOrder(tv.view())[0]).toBe(ZONES.findIndex(z => z.key === 'travel'))
  })

  it('먼저 lite 로 빨리 받고, 서버가 마저 짠 취향 더하기·넓히기를 이어 받아 채움', async () => {
    const calls = []
    const deeper = { why: '더 넣었어요', items: [item('최고의 요리비결', 15, KBS1)], pick: null }
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => {
      calls.push([u, o && o.body]); if (u.includes('/tv/setup')) return { genres: [] }
      const p = structuredClone(PLAN); if (o.body.lite) return { ...p, lite: true }
      p.zones[0].deeper = deeper; return p } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    for (let i = 0; i < 6; i++) await flush()
    const plans = calls.filter(([u]) => u.includes('/tv/plan'))
    expect(plans.map(([, b]) => !!b.lite)).toEqual([true, false])
    expect(ZONES[ZONES.findIndex(z => z.key === 'food')].eng.deeper.why).toBe('더 넣었어요')
  })

  it('채널 ▲▼ = 셋톱 번호순, 없는 번호는 가까운 채널 안내', async () => {
    const { tv } = setup()
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    await flush(); await flush()
    tv.side('chUp')
    expect(tv.state()).toMatchObject({ program: '동네 한 바퀴' })
    expect(tv.view().engOsd).toMatchObject({ n: 11, name: 'MBC', title: '동네 한 바퀴' })
    expect(tv.channel(9)).toBe(true)
    expect(tv.state()).toMatchObject({ program: '한국인의 밥상' })
    expect(ENG.ch).toBe(9)
    expect(tv.channel(8)).toBe(true)
    expect(tv.state().toast).toContain('8번은 지금 쓰시는 셋톱에 없는 채널이에요. 가까운 9번 KBS1를')
  })

  it('"다음 방송 틀어줘" = 하루표 다음 칸 · 다시 시작하면 예시 편성으로', async () => {
    const { tv } = setup()
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    await flush(); await flush()
    tv.say('다음 방송 틀어줘')
    expect(tv.state().program).toBe('동네 한 바퀴')
    tv.reset()
    expect(ENG.plan).toBe(null)
    expect(DAY[0]).toEqual(['10:00', '걸어서 세계속으로'])
  })
})

describe('ZONE 카드 = 방송 중 띠와 같은 순서 (12/15)', () => {
  afterEach(() => { ENG.plan = null })
  it('지금 시각 칸부터 차례로, LG 채널 칸을 앞으로 당기지 않음', () => {
    ENG.plan = { at: at(11, 30) }
    const xs = [item('가', 9, KBS1), item('나', 10, KBS1), item('다', 11, KBS1), item('라', 12, MBC), item('마', 13, MBC), item('LG 트로트', 14, LG, { kind: 'lg' })]
    expect(engItems(xs).map(x => x[0])).toEqual(['다', '라', '마'])
  })
  it('끝 무렵이면 마지막 세 칸', () => {
    ENG.plan = { at: at(12, 30) }
    const xs = [item('가', 9, KBS1), item('나', 10, KBS1), item('다', 11, KBS1), item('라', 12, MBC)]
    expect(engItems(xs).map(x => x[0])).toEqual(['나', '다', '라'])
  })
})

describe('"트로트 그만 나오게 해" = 그 갈래 통째로 빼기 (12/15)', () => {
  afterEach(() => { OFF.length = 0 })
  it('제목·장르에 그 낱말(별칭 포함)이 있는 칸을 하루표·ZONE 에서 뺌', () => {
    OFF.push('트로트')
    const p = { ...PLAN, day: [item('가요무대', 9, KBS1), item('[재] 한국인의 밥상', 10, KBS1), item('트롯 신동', 11, MBC)], now_index: 1 }
    const q = offPlan(p)
    expect(q.day.map(x => x.title)).toEqual(['[재] 한국인의 밥상'])
    expect(q.now_index).toBe(0)
    expect(q.zones[0].items).toHaveLength(2)
  })
})

describe('직접 시청 보호·제안 = 서버 watch API 연결 (12/15)', () => {
  it('채널을 직접 돌리면 알리고, 서버 제안을 띠로 → 확인 = 그 칸 틀기, 답도 보냄', async () => {
    const calls = []
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => {
      calls.push([u, o && o.body]); if (u.includes('/tv/plan')) return structuredClone(PLAN); if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/watch/event')) return o.body.kind === 'channel' ? { mode: 'manual', auto_ok: false, suggest: { id: 'sg1', kind: 'after_manual', text: "볼 거 찾으세요? 지금 '동네 한 바퀴' 하고 있어요. 틀어 드릴까요?", slot: { title: '동네 한 바퀴' } } } : {}
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    await flush(); await flush()
    tv.side('chDown'); await flush(); await flush()
    expect(calls.find(([u, b]) => u.includes('/watch/event') && b.kind === 'channel')[1]).toMatchObject({ channel_number: expect.any(Number) })
    expect(tv.view().wsug).toMatchObject({ id: 'sg1', title: '동네 한 바퀴' })
    press(tv, 'ok')
    expect(tv.state().program).toBe('동네 한 바퀴'); expect(tv.view().wsug).toBe(null)
    await flush()
    expect(calls.filter(([u]) => u.includes('/watch/event')).map(([, b]) => b.kind)).toEqual(['channel', 'suggest_shown', 'answer'])
  })
})

describe('채널 1분 5번 넘김 = 취향 더하기·넓히기 카드 (12/15 사용자)', () => {
  it('서버가 browsing 을 줘도 이 화면에서 5번 넘기기 전엔 안 뜨고, 5번째에 07 카드 (12/22 사용자)', async () => {
    const calls = []
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => {
      calls.push([u, o && o.body]); if (u.includes('/tv/plan')) return structuredClone(PLAN); if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/watch/event')) return o.body.kind === 'channel' ? { mode: 'manual', auto_ok: false, suggest: { id: 'b1', kind: 'browsing', text: '볼 거 찾으세요?', slot: null } } : {}
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    await flush(); await flush()
    for (let i = 0; i < 4; i++) { tv.side('chDown'); await flush(); await flush(); expect(tv.state().screen).toBe('s03'); expect(tv.view().wsug).toBeFalsy() }
    tv.side('chDown'); await flush(); await flush()
    expect(tv.state().screen).toBe('s07'); expect(tv.view().wsug).toBeFalsy()
    expect(calls.filter(([u]) => u.includes('/watch/event')).map(([, b]) => b.kind)).toEqual(Array(5).fill('channel'))
  })
})

describe('채널 넘김 취향 카드는 하루 한 번 (12/21 사용자)', () => {
  it('카드를 한 번 띄운 뒤엔 다시 5번 넘겨도 카드·한 줄 제안 모두 안 뜸 (서버 제안·화면 셈 둘 다)', async () => {
    let n = 0
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => {
      if (u.includes('/tv/plan')) return structuredClone(PLAN); if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/watch/event')) return o.body.kind === 'channel' ? { mode: 'manual', auto_ok: false, suggest: { id: `b${++n}`, kind: 'browsing', text: '볼 거 찾으세요?', slot: null } } : {}
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    await flush(); await flush()
    for (let i = 0; i < 5; i++) { tv.side('chDown'); await flush(); await flush() }
    expect(tv.state().screen).toBe('s07')
    expect(tasteTarget(tv.view(), 'wider')).not.toBe(tasteTarget(tv.view(), 'deeper'))   // 12/21 사용자: 두 칸에 같은 방송 X
    tv.side('back'); await flush()
    if (tv.state().screen !== 's03') press(tv, 'back')
    expect(tv.state().screen).toBe('s03')
    const seen = []
    for (let i = 0; i < 6; i++) { tv.side('chDown'); await flush(); await flush(); seen.push(tv.state().screen, !!tv.view().wsug) }
    expect(seen).not.toContain('s07'); expect(seen).not.toContain(true)
  })
})

describe('미리 짜 둔 편성 = 지금 시각으로 (12/16)', () => {
  it('받은 편성 at 이 지났으면 지금 칸·at 을 지금 한국 시각으로', () => {
    vi.setSystemTime(new Date('2026-12-01T10:42:00+09:00'))
    const p = { date: '2026-12-01', at: at(10), now_index: 0, day: [{ end: at(10, 20) }, { end: at(11) }] }
    expect(recut(p)).toMatchObject({ at: at(10, 42), now_index: 1 })
    expect(recut({ ...p, at: at(10, 50) })).toMatchObject({ now_index: 0 })   // 더 늦은 편성은 그대로
  })

  // 12/16 사용자: 취향 반영이 엔진에만 있고 화면에 안 보이면 반영 안 된 것 → 오늘의 편성표에 새 칸이 보여야 함
  it('"이런 거 더 보여줘" = 취향 더하기 → 보던 방송 그대로 아래 띠에 새 방송 표시, 오늘의 편성표에도 같은 시각 칸에 끼움, 되돌리기', async () => {
    const deeper = { why: '더 넣었어요', items: [item('[재] 한국인의 밥상', 10, KBS1), item('최고의 요리비결', 11, KBS1, { changed: true }), item('LG 집밥', 12, LG, { kind: 'lg' })], pick: null }
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u) => {
      if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/tv/plan')) { const p = structuredClone(PLAN); p.zones[0].deeper = deeper; return p }
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok'); await flush(); await flush()
    expect(schedRows(tv.view()).map(r => r[1])).toEqual(['한국인의 밥상', '동네 한 바퀴', 'LG 집밥'])
    tv.say('이런 거 더 보여줘')
    expect(tv.state()).toMatchObject({ screen: 's03', program: '한국인의 밥상', grid: [['noop']] })   // 12/17: 띠에 되돌리기·ZONE 기능 단추 없음
    expect(nextItems(tv.view())[0]).toEqual(['최고의 요리비결', '11:00', true, '동네 한 바퀴'])
    expect(tv.state().toast || '').not.toContain('반영')   // 12/17 사용자: 오른쪽 위 반영 말풍선 없음
    expect(schedRows(tv.view())).toEqual([
      ['10:00', '한국인의 밥상', false, '', '10:00 – 11:00'],
      ['11:00', '최고의 요리비결', true, '동네 한 바퀴', '11:00 – 12:00'],
      ['12:00', 'LG 집밥', false, '', '12:00 – 13:00']])
    press(tv, 'down'); expect(tv.state().focusIndex).toBe(-1)   // 없는 단추를 고르지 않음
    press(tv, 'ok'); expect(tv.state()).toMatchObject({ screen: 's03', infoShown: false })   // 단추가 없으니 확인 = 띠만 닫힘
    tv.say('전체 편성표 보여줘'); tv.click('undo5')   // 되돌리기는 편성표에서
    expect(schedRows(tv.view()).map(r => r[2])).toEqual([false, false, false])
  })
})

describe('"저게 뭐야" = 재생 타이밍과 상관없이 같은 길 (12/17)', () => {
  it('편성 칸의 영상이 아직 안 나와도 그 영상 제목으로 화면 질문(look)을 함', async () => {
    const looks = []
    const yt = item('지리산 남사마을에 정착했다', 10, { id: '유튜브', n: null }, { source: 'youtube', kind: 'youtube', embed_url: 'https://www.youtube.com/embed/abcdEFGhij1?rel=0', themes: ['travel'] })
    const plan = { ...structuredClone(PLAN), day: [item('아침 체조', 9, KBS1), yt, item('동네 한 바퀴', 11, MBC)] }
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u, o) => {
      if (u.includes('/tv/plan')) return structuredClone(plan)
      if (u.includes('/tv/setup')) return { genres: [] }
      if (u.endsWith('/features/who')) return { senior_id: 's1' }
      if (u.endsWith('/voice')) return { heard: '저기 어디야', status: 'do', actions: [{ intent: 'where', topic: 'ask' }], say: '' }
      if (u.endsWith('/features/look')) { looks.push(o.body); return { status: 'found', kind: 'place', seen_from: 'meta', names: ['지리산'], say: '지리산이에요.', episode: { status: 'found', places: [{ name: '지리산' }], dishes: [] } } }
      throw new Error(u)
    } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok')
    for (let i = 0; i < 6; i++) await flush()
    expect(tv.state().program).toContain('지리산')
    tv.setYtHook(() => ({ playing: false, cur: null }))   // 영상이 아직 뜨는 중
    await tv.voice('저기 어디야')
    await vi.waitFor(() => expect(tv.view().mp.ep).toBeTruthy())
    expect(looks.length).toBeGreaterThan(0)
    expect(looks[0]).toMatchObject({ q: '저기 어디야', video_id: 'abcdEFGhij1', video_title: expect.stringContaining('남사마을') })
    expect(tv.view().mp.ep.places[0].name).toBe('지리산')
  })
})

describe('취향 반영 뒤 편성표 시간 겹침·빈 시간 없음 (12/17 회사 PC 실측)', () => {
  it('새 칸이 원래 칸 일부만 가리면 원래 칸은 남은 시각부터 이어서 (겹침·빈칸 X)', async () => {
    const deeper = { why: '더 넣었어요', items: [item('최고의 요리비결', 11, KBS1, { changed: true, end: at(11, 30) })], pick: null }
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u) => {
      if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/tv/plan')) { const p = structuredClone(PLAN); p.zones[0].deeper = deeper; return p }
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok'); await flush(); await flush()
    tv.say('이런 거 더 보여줘')
    const rows = schedRows(tv.view())
    expect(rows.map(r => [r[1], r[4]])).toEqual([
      ['한국인의 밥상', '10:00 – 11:00'], ['최고의 요리비결', '11:00 – 11:30'], ['동네 한 바퀴', '11:30 – 12:00'], ['LG 집밥', '12:00 – 13:00']])
  })
  it('새 칸끼리 겹쳐도 시간 순·겹침 없이', async () => {
    const deeper = { why: '더', items: [
      item('최고의 요리비결', 11, KBS1, { changed: true, start: at(11, 10), end: at(12, 10) }),
      item('알토란', 11, MBC, { changed: true, start: at(11, 0), end: at(11, 40) })], pick: null }
    const tv = createTv({ zapi: 'demo1', fetchJson: async (u) => {
      if (u.includes('/tv/setup')) return { genres: [] }
      if (u.includes('/tv/plan')) { const p = structuredClone(PLAN); p.zones[0].deeper = deeper; return p }
      throw new Error('없음') } })
    press(tv, 'ok', 'ok', 'up', 'ok', 'up', 'ok'); await flush(); await flush()
    tv.say('이런 거 더 보여줘')
    const rows = schedRows(tv.view()).map(r => r[4])
    const ms = t => +t.slice(0, 2) * 60 + +t.slice(3, 5)
    rows.forEach((r, i) => { if (i) expect(ms(r.slice(0, 5))).toBeGreaterThanOrEqual(ms(rows[i - 1].slice(8))) })
  })
})
