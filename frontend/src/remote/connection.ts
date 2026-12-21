// 중계 서버와 연결하고 리모컨 버튼을 remote.press 로, 말한 글자를 voice.text 로 보낸다. TV 의 대답은 voice.reply 로 받는다.
// 12/10: TV 가 'LG 버디로 내 폰에 보내기'로 보낸 글(buddy.note)을 받아 보여 주고 받았다고 알린다(buddy.ack).
//        폰에서 고른 사진은 buddy.photo 로 TV 의 '우리 집 동물 앨범'에 보낸다. (실제 LG 버디 연동 자리, 시연은 이 중계로)
// 서버 주소 고르는 순서:
//   ① 주소창 ?server=  (전체 주소 ?server=ws://192.168.0.10:8000/api/zones/relay, 또는 "호스트:포트" 만 → 그 백엔드 중계)
//      백엔드 /voice/phone 은 ①로 그 서버 중계를 채워 줌 (TV /voice/tv 와 같은 서버·같은 방)
//   ② 빌드 환경변수 VITE_RELAY_URL (있으면)
//   ③ 둘 다 없으면 배포 백엔드 중계 wss://d3gg6c84ek76tu.cloudfront.net/api/zones/relay (TV 화면 기본값과 같은 곳). ?room= 으로 방
// (12/14: 따로 있던 중계 서버 remote-controller/server/relay.mjs(8787)는 없앰. 백엔드 중계 backend/app/zone/relay.py 하나)
// 메시지 모양은 LG-Tune contracts/ws.py 의 RemotePress·UiReady 와 같게 맞춰 둠.

export type RemoteButton =
  | 'ok' | 'cancel' | 'back' | 'home' | 'ai' | 'input'
  | 'up' | 'down' | 'left' | 'right'
  | 'ch_up' | 'ch_down' | 'vol_up' | 'vol_down'

export type Status = 'connecting' | 'open' | 'closed'

/** 접속할 중계 서버 주소 (위 ①→②→③ 순서). 우리 백엔드 중계(/api/zones/relay)면 ?room= 으로 방을 고름 (TV 화면과 같은 방). */
export function serverUrl(): string {
  const url = pickUrl()
  const room = new URLSearchParams(location.search).get('room')
  if (!url.includes('/api/zones/relay')) return url
  const u = new URL(url)
  u.searchParams.set('room', (room || u.searchParams.get('room') || 'demo').replace(/[^\w-]/g, '').slice(0, 32) || 'demo')
  u.searchParams.set('role', 'remote')
  return u.toString()
}

function pickUrl(): string {
  const fromQuery = new URLSearchParams(location.search).get('server')
  if (fromQuery) {
    if (/^wss?:\/\//.test(fromQuery)) return fromQuery
    // "호스트:포트" 만 주면 그 백엔드 중계로 채운다. https 페이지에서는 ws:// 가 막히므로 wss://
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${fromQuery}/api/zones/relay`
  }
  const fromEnv = import.meta.env.VITE_RELAY_URL
  if (fromEnv) return fromEnv
  return 'wss://d3gg6c84ek76tu.cloudfront.net/api/zones/relay'
}

// crypto.randomUUID 는 https·localhost 에서만 있다. 폰에서 http://노트북IP 로 열면 없어서 대신 만든다.
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`
}

function envelope(type: string, data: object): string {
  return JSON.stringify({ v: 1, type, ts: new Date().toISOString(), id: newId(), data })
}

/** TV 가 돌려주는 음성 대답 (voice.reply). status: do 실행 · confirm 되물음 · guide 안내 · retry 다시 · cancel 취소 */
export type VoiceReply = { heard: string; status: string; say: string }

/** TV 가 보낸 글 (buddy.note): 장보기 목록·나들이 계획·공연 일정 등 */
export type RecipeCard = { kind: 'recipe'; title: string; sub?: string; img?: string; ingredients: string[]; steps: string[]; tips?: string[] }
export type TripCard = { kind: 'trip'; title: string; note?: string; place?: string; abroad?: boolean; img?: string; days: { label: string; title?: string; stops: { time?: string; title: string; desc?: string }[] }[] }
export type TicketCard = { kind: 'ticket'; over?: string; title: string; when?: string; where?: string; rows: [string, string][]; open?: string; img?: string; map?: string; abroad?: boolean }
/** 12/16: 글 대신 보기 좋게 그릴 내용 (없으면 글만) */
export type NoteCard = RecipeCard | TripCard | TicketCard
export type BuddyNote = { id: string; title: string; text: string; from?: string; card?: NoteCard }

const strs = (a: unknown, n: number) => (Array.isArray(a) ? a.filter(x => typeof x === 'string').map(x => x.slice(0, 200)).slice(0, n) : [])
/** 중계로 온 card 를 믿지 않고 모양만 골라 담음 */
export function readCard(c: any): NoteCard | undefined {
  if (!c || typeof c !== 'object' || typeof c.title !== 'string') return undefined
  const img = typeof c.img === 'string' && /^https?:\/\//.test(c.img) ? c.img : undefined
  if (c.kind === 'recipe') return { kind: 'recipe', title: c.title.slice(0, 60), sub: typeof c.sub === 'string' ? c.sub.slice(0, 80) : undefined, img, ingredients: strs(c.ingredients, 20), steps: strs(c.steps, 12), tips: strs(c.tips, 5) }
  if (c.kind === 'trip' && Array.isArray(c.days)) return { kind: 'trip', title: c.title.slice(0, 80), note: typeof c.note === 'string' ? c.note.slice(0, 200) : undefined, place: typeof c.place === 'string' ? c.place.slice(0, 40) : undefined, abroad: c.abroad === true, img,
    days: c.days.slice(0, 4).map((d: any) => ({ label: String(d?.label ?? '').slice(0, 20), title: typeof d?.title === 'string' ? d.title.slice(0, 80) : undefined,
      stops: (Array.isArray(d?.stops) ? d.stops : []).slice(0, 8).filter((x: any) => typeof x?.title === 'string').map((x: any) => ({ time: typeof x.time === 'string' ? x.time.slice(0, 12) : undefined, title: x.title.slice(0, 60), desc: typeof x.desc === 'string' ? x.desc.slice(0, 200) : undefined })) })) }
  const s = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined)
  if (c.kind === 'ticket') return { kind: 'ticket', title: c.title.slice(0, 60), over: s(c.over, 40), when: s(c.when, 40), where: s(c.where, 60), open: s(c.open, 80), map: s(c.map, 60), abroad: c.abroad === true, img,
    rows: (Array.isArray(c.rows) ? c.rows : []).slice(0, 5).filter((r: any) => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string').map((r: string[]) => [r[0].slice(0, 12), r[1].slice(0, 120)] as [string, string]) }
  return undefined
}

/** 끊기면 2초 뒤 다시 붙는 연결. press(button) 으로 버튼을, voice(text) 로 말한 글자를 보낸다. */
export function connect(
  onStatus: (s: Status) => void,
  onReply: (r: VoiceReply) => void = () => {},
  onNote: (n: BuddyNote) => void = () => {},
  onShot: (s: { id: string; title: string }) => void = () => {},
) {
  let ws: WebSocket | null = null
  let stopped = false
  let retry: ReturnType<typeof setTimeout> | undefined
  const waiting = new Map<string, (ok: boolean) => void>()   // 사진 id → TV 가 받았다는 답을 기다리는 곳

  const open = () => {
    onStatus('connecting')
    try {
      ws = new WebSocket(serverUrl())
    } catch (err) {
      console.error('[remote] 중계 서버 접속 실패', err)
      onStatus('closed')
      if (!stopped) retry = setTimeout(open, 2000)
      return
    }
    ws.onopen = () => {
      onStatus('open')
      ws?.send(envelope('ui.ready', { screen: 'remote' }))
    }
    ws.onclose = () => {
      onStatus('closed')
      if (!stopped) retry = setTimeout(open, 2000)
    }
    // TV 가 보낸 voice.reply 만 씀 (clock.tick 등은 리모컨에서는 안 씀)
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data)
        if (m?.type === 'voice.reply' && m.data) onReply(m.data as VoiceReply)
        if (m?.type === 'buddy.shot' && m.data) onShot({ id: String(m.data.id ?? ''), title: String(m.data.title ?? '사진을 찍어 주세요').slice(0, 40) })
        if (m?.type === 'buddy.photo.ack') { const w = waiting.get(String(m.data?.id)); if (w) { waiting.delete(String(m.data.id)); w(m.data.ok !== false) } }
        if (m?.type === 'buddy.note' && m.data && typeof m.data.text === 'string') {
          const n: BuddyNote = {
            id: String(m.data.id ?? m.id ?? Date.now()),
            title: String(m.data.title ?? 'TV에서 보낸 글').slice(0, 60),
            text: m.data.text.slice(0, 3000),
            from: m.data.from,
            card: readCard(m.data.card),
          }
          onNote(n)
          ws?.send(envelope('buddy.ack', { id: n.id })) // TV 화면에 "내 폰에 도착했어요"
        }
      } catch {
        // JSON 이 아니면 무시
      }
    }
  }
  open()

  return {
    press(button: RemoteButton): boolean {
      if (ws?.readyState !== WebSocket.OPEN) return false
      ws.send(envelope('remote.press', { button }))
      return true
    },
    /** 말한 글자 → TV. TV 가 음성 API 에 묻고 실행하고 대답을 소리로 읽는다. alts = 받아쓰기의 다른 후보 */
    voice(text: string, alts: string[] = []): boolean {
      if (ws?.readyState !== WebSocket.OPEN) return false
      ws.send(envelope('voice.text', { text, alts }))
      return true
    },
    /** 말하는 중 들린 데까지(중간 결과) → TV 아래 자막 바. done = 손 뗌(자막 바는 대답이 올 때까지 남음) */
    hearing(text: string, done = false): boolean {
      if (ws?.readyState !== WebSocket.OPEN) return false
      ws.send(envelope('voice.partial', { text, done }))
      return true
    },
    /** 줄인 사진(data URL) → TV 의 '우리 집 동물 앨범' */
    photo(src: string, note = ''): Promise<'got' | 'late' | 'closed'> {
      if (ws?.readyState !== WebSocket.OPEN) return Promise.resolve('closed')
      const id = newId()
      ws.send(JSON.stringify({ v: 1, type: 'buddy.photo', ts: new Date().toISOString(), id, data: { src, note, from: '가족' } }))
      // TV 가 받았다는 답(buddy.photo.ack)을 6초 기다림. 없으면 TV 가 안 듣는 중(방이 다름 등)
      return new Promise((res) => {
        const t = setTimeout(() => { waiting.delete(id); res('late') }, 6000)
        waiting.set(id, (ok) => { clearTimeout(t); res(ok ? 'got' : 'late') })
      })
    },
    close() {
      stopped = true
      clearTimeout(retry)
      ws?.close()
    },
  }
}
