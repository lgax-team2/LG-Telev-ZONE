import type { components } from '../../shared/api/rest'
import type { createInitialState } from './initial-state.ts'
import type { createTv } from './tv.ts'

export type TvController = ReturnType<typeof createTv>
export type TvSnapshot = ReturnType<typeof createInitialState>
export type RemoteSnapshot = ReturnType<TvController['state']>
export type VoiceReply = Pick<components['schemas']['VoiceResponse'], 'heard' | 'say' | 'status'>
export type TimerId = ReturnType<typeof setTimeout>
export type ProgramSlot = components['schemas']['ZoneItem'] & {
  series_key?: string
  genres?: string[]
  themes?: string[]
  changed?: boolean
}

// 화면에 맞게 가공한 카드. 서버 계약은 shared/api의 생성 타입을 그대로 둔다.
export interface ZoneCard {
  name: string
  tile: string
  img: string
  hero: string
  theme: string
  personal: string
  key: string
  line: string
  items: [title: string, when: string, changed?: string | boolean][]
  sample?: number
  hidden?: boolean
  gone?: boolean
  made?: boolean
  heard?: string
  what?: string
  count?: number
  eng?: { items: ProgramSlot[]; key?: string; ref?: string; deeper?: { items: ProgramSlot[] }; wider?: { items: ProgramSlot[] } }
  madeEng?: { items: ProgramSlot[]; key?: string; ref?: string }
}

export interface SpeechOutput {
  out(text: string): boolean | void
  drop(): void
  set(on: boolean): boolean
  on(): boolean
  listening?(now: boolean): void   // 12/16 폰으로 말하는 동안 방송 소리 줄이기
}

export interface FeatureControls {
  why?: string
  note?: string
  share?: string
  shareLabel?: string
  shareTitle?: string
  shareHead?: string   // 보내기 창 제목 (없으면 LG 버디로 내 폰에 보내기)
  pick?: (() => void)[]
  sendOpts?: { id: string; label: string; title: string; text: string }[]
  sendPick?: number
  lg?: [label: string, target: {
    kind: string
    appliance?: string | string[]
    send?: { title: string; label: string; text: string }
    place?: components['schemas']['FeaturePlace']
    pic?: { src: string; ex: boolean }
  }]
  args?: { dish: string; pid: string; ctx: { e: components['schemas']['FeatureEpisode']; title: string; note: string } }
}

// 객체 생성 뒤 공통 보내기 버튼을 추가해도 각 기능의 결과 타입을 보존한다.
export function withFeatureControls<T extends object>(view: T): T & FeatureControls {
  return view
}
