import type { components } from '../../shared/api/rest'
import { squash } from './selectors.ts'
import { enc,jfetch } from './server.ts'

type VoiceResponse = components['schemas']['VoiceResponse']
export type VoiceResult = Pick<VoiceResponse, 'heard' | 'status' | 'actions' | 'say'> & Partial<VoiceResponse>
interface ConversationTurn { q: string; a: string; subject: string; kind: string }
interface VoiceContext {
  screen: string
  program: string
  zone_ref: string | null
  at: string | null
}
interface VoiceSessionOptions {
  seniorId: string | null
  fetchJson: typeof jfetch
  context(): VoiceContext
  candidates(): string[]
}

// 음성 요청의 되물음·최근 대화를 TV 인스턴스마다 보관한다.
// 화면 이동이나 채널 조작은 응답을 받은 TV 컨트롤러가 처리한다.
export function createVoiceSession({ seniorId, fetchJson, context, candidates }: VoiceSessionOptions) {
  let pending: components['schemas']['VoiceAction'] | null = null
  const recent: ConversationTurn[] = []

  function remember(question: string, answer: string, subject = '', kind = '') {
    if (!question) return
    recent.push({
      q: String(question).slice(0, 120),
      a: String(answer).slice(0, 200),
      subject: String(subject || '').slice(0, 40),
      kind: kind || '',
    })
    recent.splice(0, Math.max(0, recent.length - 3))
  }

  async function request(text: string, alternatives: string[] = []): Promise<VoiceResult> {
    let response: VoiceResult
    if (!seniorId) {
      const match = candidates().find(candidate => squash(candidate) === squash(text))
      response = {
        heard: text, status: match ? 'do' : 'guide', actions: [], match: match || null,
        say: match ? '' : '이 화면은 서버 없이 열려서 목록에 있는 문장만 알아들어요.',
      }
    } else {
      const ask = (heard: string): Promise<VoiceResult> => fetchJson(`/api/zones/${enc(seniorId)}/voice`, {
        method: 'POST',
        body: { text: heard, pending, ...context(), candidates: candidates(), recent: recent.slice(-3) },
      })
      try {
        response = await ask(text)
        if (['guide', 'retry'].includes(response.status)) {
          for (const alternative of alternatives.filter(value => value && value !== text).slice(0, 2)) {
            const retry = await ask(alternative)
            if (['do', 'confirm'].includes(retry.status)) { response = retry; break }
          }
        }
      } catch {
        response = { heard: text, status: 'retry', actions: [], say: '지금은 대답을 가져오지 못했어요. 잠시 뒤에 다시 말씀해 주세요.' }
      }
    }
    pending = response.status === 'confirm' ? response.actions[0] : null
    if (response.status === 'answer') {
      const previous = recent.at(-1)
      remember(text, response.say || '', previous?.subject, previous?.kind)
    }
    return response
  }

  function replaceAnswer(question: string, answer: string) {
    const previous = recent.at(-1)
    if (previous?.q === String(question).slice(0, 120)) previous.a = answer.slice(0, 200)
  }

  return { request, remember, replaceAnswer, beforeLast: () => recent.slice(0, -1).slice(-3) }
}
