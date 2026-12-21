import { describe, expect, it } from 'vitest'
import { activityPlan, musicPlan } from './plus.ts'

// 12/16 사용자: 체험 순서 = 오늘 본 방송 따라 (골프 방송 → 골프 먼저, 건강·체조 → 아쿠아로빅 먼저)
const first = v => v.rows[0].opts[0].title
describe('AI 체험 예약 순서 = 본 방송', () => {
  it('본 방송이 없으면 기본 순서, 이유 줄 없음', () => {
    const v = activityPlan([])
    expect(first(v)).toBe('파크골프 교실')
    expect(v.why).toBeUndefined()
  })
  it('골프 방송을 봤으면 골프 둘이 앞, 이유에 그 방송 이름', () => {
    const v = activityPlan(['KLPGA 투어 하이라이트'])
    expect(v.rows[0].opts.slice(0, 2).map(o => o.title).sort()).toEqual(['스크린골프', '파크골프 교실'])
    expect(v.why).toContain('KLPGA 투어 하이라이트')
  })
  it('건강·체조 방송을 봤으면 아쿠아로빅이 먼저', () => {
    const v = activityPlan(['생로병사의 비밀'])
    expect(first(v)).toBe('아쿠아로빅')
    expect(v.why).toContain('생로병사의 비밀')
  })
  it('고른 칸·예약 버튼은 바뀐 순서 기준', () => {
    const v = activityPlan(['아침마당 건강 체조'])
    expect(v.cta([0, 0]).label).toContain('아쿠아로빅')
    expect(v.side([0, 0]).pic).toBe('aqua')
  })
})

describe('musicPlan 공연 칸 (12/16)', () => {
  it('서버 일정이 1개뿐이면 다른 지역 시연 일정으로 3칸을 채우고, 서버 일정이 맨 앞', () => {
    const v = musicPlan('임영웅', [{ venue: '서울 공연장', area: '서울', start: '2026-12-26T15:00:00+09:00' }], new Date('2026-12-16T12:00:00+09:00'))
    const opts = v.rows[0].opts
    expect(opts.length).toBe(3)
    expect(opts[0].title).toBe('서울 공연장')
    expect(opts.filter(o => /서울/.test(o.desc)).length).toBe(1)
  })
})

describe('최애 모음 예매 버튼 하나 (12/21)', () => {
  it('예매하고 폰으로 받기 = 바로 폰 전송, 따로 알림·굿즈 버튼 없음, 카드에 알림·굿즈 한 줄', () => {
    const v = musicPlan('나훈아', [], new Date('2026-12-16T12:00:00+09:00'))
    expect(v.acts).toEqual([])
    const c = v.cta([0, 0]); expect(c.sendNow).toBe(true); expect(c.label).toContain('폰으로 받기')
    const labels = v.card([0, 0]).rows.map(r => r[0]); expect(labels).toEqual(expect.arrayContaining(['알림', '굿즈']))
  })
})
