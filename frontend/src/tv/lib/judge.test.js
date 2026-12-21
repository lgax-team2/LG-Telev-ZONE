import { describe,expect,it } from 'vitest'
import { chipOf,hm,lgStat,pairRows,pickedThemes,tasteMin,tasteShare } from './judge.ts'

const it_ = (s, e, title, themes = [], extra = {}) => ({ start: `2026-12-11T${s}:00`, end: `2026-12-11T${e}:00`, title, series_key: title, themes, ...extra })
const mine = [it_('15:00', '16:00', '뉴스', ['news']), it_('16:00', '17:00', '한국인의 밥상', ['food']), it_('17:00', '17:30', '유럽 작은 마을', ['travel'], { source: 'lgch' }), it_('17:30', '18:00', 'KFN 국방뉴스', ['news'])]
const base = [it_('15:00', '16:30', '뉴스', ['news']), it_('16:30', '17:30', '생방송 투데이'), it_('17:30', '18:00', 'KFN 국방뉴스', ['news'])]

describe('Shift+J 비교', () => {
  it('같은 시각 칸끼리 짝짓고 바뀐 칸을 셈', () => {
    const r = pairRows(mine, base, '2026-12-11T16:15:00')
    expect(r.map(x => [x.at, x.base && x.base.title, x.same])).toEqual([['16:00', '뉴스', false], ['17:00', '생방송 투데이', false], ['17:30', 'KFN 국방뉴스', true]])
    expect(r[0].now).toBe(true); expect(r[0].pct).toBe(25)
  })
  it('취향 없이 편성을 못 받아도 내 칸은 나옴', () => {
    expect(pairRows(mine, null, '2026-12-11T16:15:00').map(x => x.base)).toEqual([null, null, null])
  })
  it('하루 끝난 뒤에도 빈 표가 아님', () => {
    expect(pairRows(mine, base, '2026-12-11T23:00:00', 2).map(x => x.at)).toEqual(['17:00', '17:30'])
    expect(pairRows([], base, '2026-12-11T16:00:00')).toEqual([])
  })
  it('고른 주제 비중은 지금부터 분 수로', () => {
    const w = pickedThemes(['요리·음식', '여행·기행'])
    expect(tasteShare(mine, '2026-12-11T16:00:00', w)).toBe(75)
    expect(tasteShare(base, '2026-12-11T16:00:00', w)).toBe(0)
    expect(tasteShare([], '2026-12-11T16:00:00', w)).toBe(0)
  })
  it('LG Channels 칸·분', () => {
    expect(lgStat(mine)).toEqual({ n: 1, min: 30 })
    expect(lgStat([])).toEqual({ n: 0, min: 0 })
  })
  it('칩은 고른 장르 이름, 아니면 주제', () => {
    expect(chipOf({ title: '가요무대', start: '', end: '', themes: ['memory'] }, ['트로트·가요'])).toBe('트로트·가요')
    expect(chipOf({ title: '뉴스', start: '', end: '', themes: ['news'] }, ['트로트·가요'])).toBe('')
    expect(chipOf({ title: '야인시대 다시보기 18', start: '', end: '', themes: ['memory'] }, ['트로트·가요'])).toBe('')
    expect(chipOf(null, [])).toBe('')
  })
  it('고른 취향 방송 시간은 분으로', () => {
    expect(tasteMin(mine, '2026-12-11T16:00:00', pickedThemes(['요리·음식', '여행·기행']))).toEqual({ min: 90, all: 120 })
    expect(hm(90)).toBe('1시간 30분'); expect(hm(45)).toBe('45분'); expect(hm(120)).toBe('2시간')
  })
})
