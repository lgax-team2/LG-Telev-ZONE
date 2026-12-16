import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { installRemote } from './remote/remote.ts'
import { createTv } from './state/tv.ts'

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

  it('진행자 Shift+T와 TVRemote.tasteDemo로 취향 카드를 열고, 처음 설정 중에는 열지 않는다', () => {
    const { tv } = setup()
    const showTaste = () => fireEvent.keyDown(window, { key: 'T', code: 'KeyT', shiftKey: true })
    act(showTaste)
    expect(tv.state().screen).toBe('s00')
    act(() => window.TVRemote.press('home'))
    act(showTaste)
    expect(tv.state()).toMatchObject({ screen: 's07', focus: 'deeper', fromZone: true })
    expect(tv.view()).toMatchObject({ auto: true, cd: 30 })
    expect(screen.getByText('다음 편성을 어떻게 바꿔볼까요?')).toBeTruthy()
    act(() => window.TVRemote.press('home'))
    act(() => window.TVRemote.tasteDemo())
    expect(tv.state().screen).toBe('s07')
    act(() => window.TVRemote.press('home'))
  })

  it('크롬 ← 버튼 = 리모컨 뒤로 (더 갈 데가 없으면 크롬처럼 이전 페이지로)', () => {
    setup()
    const back = window.history.back
    let left = 0; window.history.back = () => { left++ }
    try {
      act(() => { window.TVRemote.press('ok') })
      expect(window.TVRemote.state().screen).toBe('s01')
      act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { tvBase: true } })) })
      expect(window.TVRemote.state().screen).toBe('s00')
      expect(left).toBe(0)
      act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: { tvBase: true } })) })   // 첫 화면에서 또 ← = 사이트 밖으로
      expect(left).toBe(1)
    } finally { window.history.back = back }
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

  it('ZONE 기능(fx): My Point에서 열고 뒤로 돌아오기 (추억 = 서버 없으면 옛 기능 화면 안내로)', async () => {
    setup()
    act(() => { window.TVRemote.press('home') })
    act(() => { window.TVRemote.say('추억 ZONE 열어줘') })
    act(() => { window.TVRemote.goto('s10') })
    act(() => { window.TVRemote.press('down') })
    act(() => { window.TVRemote.press('ok') })
    await waitFor(() => expect(window.TVRemote.state().screen).toBe('fx'))
    expect(window.TVRemote.state().ported).toBe(true)
    expect(await screen.findByText(/서버 없이 연 화면이라 기능 결과를 못 불러와요/)).toBeTruthy()
    act(() => { window.TVRemote.press('back') })
    expect(window.TVRemote.state().screen).toBe('s10')
  })

  it('폰으로 말하는 동안 My Point 판이 먼저 열리고 질문 칸에 들리는 대로 (12/15 팀원)', async () => {
    setup()
    act(() => { window.TVRemote.fromOutside({ type: 'voice.partial', data: { text: '저 장소' } }) })
    expect(screen.getByText('듣고 있어요…')).toBeTruthy(); expect(screen.getByText('저 장소')).toBeTruthy()
    act(() => { window.TVRemote.fromOutside({ type: 'voice.partial', data: { text: '저 장소 어디야', done: true } }) })
    expect(screen.getByText(/어디인지 찾아보고|화면 속 장소를 살펴보는|지도에서 찾아보고/)).toBeTruthy(); expect(screen.getByText('저 장소 어디야')).toBeTruthy()
    expect(screen.getByText('My Point')).toBeTruthy()
  })

  it('11 → 12 → 13: 결제 없이 넘어가고 방송으로', () => {
    setup()
    act(() => { window.TVRemote.press('home') }); act(() => { window.TVRemote.goto('s11') })
    expect(screen.getByText('여행 일정 만들기')).toBeTruthy()
    act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().screen).toBe('s12')
    act(() => { window.TVRemote.press('right') }); act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().screen).toBe('s13')
    expect(screen.getByRole('status').textContent).toBe('시연: 결제 없이 넘어가요.')
    act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().focus).toBe('thinq')   // 피그마 07.3 SVG: 방송으로 돌아가기 · ThinQ에 저장하기 가로 (처음 포커스 = 저장)
    act(() => { window.TVRemote.press('ok') })
    expect(screen.getByRole('status').textContent).toBe('모바일 저장함에 저장했어요.')
    act(() => { window.TVRemote.press('left') }); act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().screen).toBe('s03')
  })

  it('04 홈: 편성표 보기 → 오늘 하루표 전체(05), ZONE 칸 제목 = ZONE 이름 (12/16 사용자)', () => {
    setup()
    act(() => { window.TVRemote.press('home') })
    expect(screen.getByText('나의 ZONE')).toBeTruthy()
    expect(screen.getByText('편성표 보기')).toBeTruthy()
    act(() => { window.TVRemote.press('right') }); act(() => { window.TVRemote.press('ok') })
    expect(window.TVRemote.state().screen).toBe('s05')
  })

  it('04 홈: ZONE 칸 제목 = 레트로 이름, 장르 꼬리표 아님 (12/16 사용자)', () => {
    const { container } = setup()
    act(() => { window.TVRemote.press('home') })
    expect(container.textContent).toContain('금강산도 식후경')
    expect(container.textContent).not.toContain('음식 ZONE')
  })

  it('음량·채널 옆 단추: 알림이 뜨고 번호로 바로 틂', () => {
    const { container } = setup()
    act(() => { window.TVRemote.goto('s03') })
    const v = window.TVRemote.state().volume
    act(() => { expect(window.TVRemote.press('volUp')).toBe(true) })
    expect(window.TVRemote.state().volume).toBe(v + 1)
    expect(screen.getByText('음량')).toBeTruthy()
    act(() => { expect(window.TVRemote.channel(7)).toBe(true) })
    expect(window.TVRemote.state().channel).toBe(7)
    expect(screen.getByText('CH 7')).toBeTruthy()
    expect(container.textContent).toContain('불후의 명곡')
    act(() => { window.TVRemote.fromOutside({ tvChannel: 11 }) })
    expect(window.TVRemote.state().channel).toBe(11)
  })

  it('서랍 삭제 버튼: 한 번은 확인 안내, 두 번째 클릭만 삭제 (카드 재생과 분리)', () => {
    const { tv, container } = setup()
    act(() => { tv.key('Home'); tv.say('나의 ZONE 보여줘') })
    const first = tv.state().focus
    const del = first.replace('zf:z', 'zf:d')
    act(() => { fireEvent.click(container.querySelector(`[data-id="${del}"]`)) })
    expect(screen.getByText('확인을 한 번 더 누르면 빼요')).toBeTruthy()
    expect(tv.panel.vm().zones.some(z => z.id === first)).toBe(true)
    expect(tv.state().screen).toBe('s04')
    act(() => { fireEvent.click(container.querySelector(`[data-id="${del}"]`)) })
    expect(tv.panel.vm().zones.some(z => z.id === first)).toBe(false)
    expect(tv.view().panel.kind).toBe('drawer')
  })

  it('말 한 마디 (서버 없이): 예시 문장이면 그대로, 아니면 안내', async () => {
    const { tv } = setup()
    await act(async () => { await window.TVRemote.voice('아무 말이나') })
    expect(tv.view().cap).toEqual({ heard: '아무 말이나', say: expect.stringContaining('목록에 있는 문장만') })
    expect(screen.getByText(/목록에 있는 문장만/)).toBeTruthy()
  })
})
