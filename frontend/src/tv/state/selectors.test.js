import { describe, expect, it } from 'vitest'
import { answerSentences } from './selectors.ts'
import { SCREEN_Q } from './tv.ts'

describe('My Point 답 순서 (12/17 사용자: 질문에 대한 직접 답이 무조건 먼저)', () => {
  it('방송 설명 문장은 뒤로, 나머지는 원래 순서', () => {
    expect(answerSentences('KBS1 ‘걸어서 세계속으로’ 프로그램이에요. 이탈리아 포지타노예요. 절벽 마을로 유명해요.'))
      .toEqual(['이탈리아 포지타노예요.', '절벽 마을로 유명해요.', 'KBS1 ‘걸어서 세계속으로’ 프로그램이에요.'])
    expect(answerSentences('지금 보시는 건 ‘동물농장’이에요. 저 동물은 수달이에요.')).toEqual(['저 동물은 수달이에요.', '지금 보시는 건 ‘동물농장’이에요.'])
  })
  it('방송 설명뿐이면 그대로', () => {
    expect(answerSentences('지금 보시는 건 ‘동물농장’이에요.')).toEqual(['지금 보시는 건 ‘동물농장’이에요.'])
  })
})

describe('화면 질문은 서버 말 알아듣기를 거치지 않음 (12/17)', () => {
  const q = t => SCREEN_Q.test(t.replace(/[\s.,!?~“”"‘’]/g, ''))
  it('저게 뭐야 · 저기 어디야 · 저 사람 누구야', () => {
    for (const t of ['저게 뭐야?', '저기 어디야', '저기가 어디야', '저 마을은 어디예요?', '저 사람 누구야']) expect(q(t)).toBe(true)
  })
  it('다른 말은 서버로', () => {
    for (const t of ['저기로 여행 가고 싶어', '요리 틀어줘', '저게 뭔지 알려줘']) expect(q(t)).toBe(false)
  })
})
