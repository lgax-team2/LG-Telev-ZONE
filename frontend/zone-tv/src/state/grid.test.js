import { describe, expect, it } from 'vitest'
import { focusId, moveFocus } from './grid.js'

const G = [['next'], ['g0', 'g1', 'g2', 'g3'], ['g4', 'g5']]

describe('moveFocus (옛 화면 move 와 같게)', () => {
  it('줄 끝에서 멈춤', () => {
    expect(moveFocus(G, 4, 'ArrowRight')).toBe(4)
    expect(moveFocus(G, 1, 'ArrowLeft')).toBe(1)
  })
  it('위·아래 줄로 가면 같은 칸 번호, 짧은 줄이면 마지막 칸', () => {
    expect(focusId(G, moveFocus(G, 4, 'ArrowDown'))).toBe('g5')   // g3 → 아래 줄은 2칸 → g5
    expect(focusId(G, moveFocus(G, 2, 'ArrowUp'))).toBe('next')
    expect(focusId(G, moveFocus(G, 6, 'ArrowUp'))).toBe('g1')
  })
  it('맨 위·맨 아래에서 더 못 감', () => {
    expect(moveFocus(G, 0, 'ArrowUp')).toBe(0)
    expect(moveFocus(G, 6, 'ArrowDown')).toBe(6)
  })
  it('순번이 칸 수를 넘으면 마지막 칸으로 (옛 화면은 여기서 오류)', () => {
    expect(moveFocus(G, 99, 'ArrowLeft')).toBe(5)
  })
})
