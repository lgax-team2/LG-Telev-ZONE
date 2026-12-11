import { describe, expect, it, vi } from 'vitest'
import { createTv, TOAST_MS } from './tv.js'
import { KEYMAP } from '../remote/remote.js'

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
