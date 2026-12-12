import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.jsx'
import { installRemote } from './remote/remote.js'
import { createTv } from './state/tv.js'

let off = () => {}
afterEach(() => { off(); cleanup() })

function setup() {
  const tv = createTv()
  off = installRemote(tv)
  const r = render(<App tv={tv} />)
  return { tv, ...r }
}
const focused = c => [...c.querySelectorAll('.tv-focus')].map(e => e.dataset.id)

describe('TV 화면 (React)', () => {
  it('00 이지 TV 홈: 타일 10개, 첫 타일에 포커스', () => {
    const { container } = setup()
    expect(screen.getByText('테레비:ZONE')).toBeTruthy()
    expect(container.querySelectorAll('[data-id^=ez], [data-id^=ey]')).toHaveLength(10)
    expect(focused(container)).toEqual(['ez0'])
  })

  it('window.TVRemote 로 누르면 화면이 바뀜 (폰 리모컨 약속)', () => {
    const { container } = setup()
    act(() => { expect(window.TVRemote.press('ok')).toBe(true) })
    expect(screen.getByText('관심 있는 방송 주제를 골라주세요.')).toBeTruthy()
    expect(focused(container)).toEqual(['g0'])
    expect(window.TVRemote.press('nope')).toBe(false)
  })

  it('키보드: 방향키·Enter, webOS 뒤로(keyCode 461)', () => {
    const { container } = setup()
    act(() => { fireEvent.keyDown(window, { key: 'Enter' }) })
    act(() => { fireEvent.keyDown(window, { key: 'ArrowRight' }) })
    expect(focused(container)).toEqual(['g1'])
    act(() => { fireEvent.keyDown(window, { key: 'Unidentified', keyCode: 461 }) })
    expect(window.TVRemote.state().screen).toBe('s00')
  })

  it('다른 창에서 postMessage({tvRemote}) 로도 누름', async () => {
    setup()
    await act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data: { tvRemote: 'ok' } }))
    })
    expect(window.TVRemote.state().screen).toBe('s01')
  })

  it('장르 카드를 고르면 체크 표시, 다음 버튼이 살아남', () => {
    const { container } = setup()
    act(() => { window.TVRemote.press('ok') })
    const next = container.querySelector('[data-id=next]')
    expect(next.className).toContain('opacity-40')
    act(() => { window.TVRemote.press('ok') })
    expect(container.querySelector('[data-id=next]').className).not.toContain('opacity-40')
    expect(container.querySelector('[data-id=g0]').style.boxShadow).toContain('1.5px')
  })

  it('마우스로 칸을 눌러도 같음, 안내 글이 보임', () => {
    const { container } = setup()
    act(() => { fireEvent.click(container.querySelector('[data-id=ez2]')) })
    expect(screen.getByRole('status').textContent).toBe('시연에서는 ‘테레비:ZONE’ 타일만 열려요.')
    expect(focused(container)).toEqual(['ez2'])
  })

  it('아직 안 옮긴 화면은 안내 + 뒤로 됨', () => {
    setup()
    act(() => { window.TVRemote.press('home') })
    for (const b of ['down', 'down', 'right', 'ok', 'right', 'right', 'ok']) act(() => { window.TVRemote.press(b) })   // 홈 → 여행 ZONE(06) → 기능(fx, 아직)
    expect(window.TVRemote.state().screen).toBe('fx')
    expect(screen.getByText(/아직 React 로 옮기지 않았어요/)).toBeTruthy()
    expect(window.TVRemote.state().ported).toBe(false)
    act(() => { window.TVRemote.press('back') })
    expect(window.TVRemote.state().screen).toBe('s06')
  })

  it('04 홈: 나의 ZONE 칸과 편성표 보기 → 05', () => {
    setup()
    act(() => { window.TVRemote.press('home') })
    expect(screen.getByText('나의 ZONE')).toBeTruthy()
    expect(screen.getByText('편성표 보기')).toBeTruthy()
    act(() => { window.TVRemote.press('right') }); act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().screen).toBe('s05')
    expect(screen.getByText('오늘의 편성표')).toBeTruthy()
  })
})
