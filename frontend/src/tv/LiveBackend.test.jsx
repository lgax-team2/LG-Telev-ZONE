// 별도 로컬 서버에서만 실행: TV_INTEGRATION_URL=http://127.0.0.1:8016 pnpm test
// 서버는 PROFILE=test + 전용 DB로 실행한다. HTTP/WS는 실제 연결, 외부 AI·음성 인식은 fake 어댑터다.
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import App from './App.tsx'
import { installRelay } from './remote/relay.ts'
import { installRemote } from './remote/remote.ts'
import { ENG, resetEng } from './state/eng.ts'
import { openPath } from './state/route.ts'
import { createTv } from './state/tv.ts'

const base = process.env.TV_INTEGRATION_URL
const timers = new Set()
const requests = new Set()
const disposers = []
const sockets = []
const settled = (assertion) => waitFor(assertion, { timeout: 30000, interval: 50 })

function setup() {
  const calls = []
  const fetchJson = (path, options = {}) => {
    const task = fetch(new URL(path, base), {
      signal: AbortSignal.timeout(15000),
      ...options,
      headers: { 'content-type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }).then(async response => {
      calls.push({ path, method: options.method || 'GET', status: response.status })
      if (!response.ok) throw new Error(`${path}: ${response.status}`)
      return response.status === 204 ? null : response.json()
    })
    requests.add(task)
    task.then(() => requests.delete(task), () => requests.delete(task))
    return task
  }
  const tv = createTv({
    zapi: 'demo1', fetchJson,
    setTimer(callback, delay) {
      const timer = setTimeout(() => { timers.delete(timer); callback() }, delay)
      timers.add(timer)
      return timer
    },
    clearTimer(timer) { clearTimeout(timer); timers.delete(timer) },
  })
  disposers.push(installRemote(tv))
  const view = render(<App tv={tv} />)
  return { tv, calls, view, fetchJson }
}

afterEach(async () => {
  disposers.splice(0).forEach(dispose => dispose())
  sockets.splice(0).forEach(socket => socket.close())
  timers.forEach(clearTimeout)
  timers.clear()
  await act(async () => {
    while (requests.size) await Promise.allSettled([...requests])
  })
  timers.forEach(clearTimeout)
  timers.clear()
  cleanup()
  resetEng()
})

describe.skipIf(!base)('실제 로컬 백엔드와 React TV 연동', () => {
  beforeAll(async () => {
    // 빈 DB의 스키마·샘플 생성은 병렬 요청 전에 한 번 끝낸다.
    // 현재 백엔드의 요청별 DB 초기화에는 동시 생성 보호가 없다.
    const response = await fetch(new URL('/api/zones/demo1/tv/setup', base), { signal: AbortSignal.timeout(10000) })
    expect(response.status).toBe(200)
  }, 15000)

  it('리모컨으로 처음 설정 → 서버 편성·ZONE 재생 → 하루표 주소', async () => {
    const { tv, calls, view } = setup()
    act(() => ['ok', 'ok', 'up', 'ok', 'up', 'ok'].forEach(key => window.TVRemote.press(key)))
    await settled(() => {
      expect(ENG.plan?.day.length).toBeGreaterThan(0)
      expect(tv.state().screen).toBe('s03')
      expect(ENG.waiting).toBe(false)
    })
    expect(calls.some(call => call.path.includes('/tv/plan') && call.status === 200)).toBe(true)
    expect(ENG.item[tv.state().program]).toBeTruthy()
    act(() => window.TVRemote.press('home'))
    act(() => tv.click('sched'))
    expect(tv.state().screen).toBe('s04')
    expect(tv.state().focus).toMatch(/^z/)
    act(() => window.TVRemote.press('ok'))
    expect(tv.state().screen).toBe('s03')
    expect(tv.state().fromZone).toBe(true)
    act(() => expect(openPath(tv, 'schedule')).toBe(true))
    expect(tv.state().screen).toBe('s05')
    expect(view.container.textContent).toContain('오늘의 편성표')
    act(() => window.TVRemote.press('back'))
    expect(tv.state().screen).toBe('s04')
  }, 60000)

  it('기능 조회 → 레시피 인분 변경과 장소 저장·조회·삭제', async () => {
    const { tv, calls, view, fetchJson } = setup()
    act(() => tv.fx.openFx('food', ['한국인의 밥상']))
    await settled(() => expect(tv.view().fx?.view?.kind).toBe('recipe'))
    const recipe = tv.view().fx.view.r
    expect(recipe.steps.length).toBeGreaterThan(0)
    expect(view.container.textContent).toContain(recipe.dish)
    const count = recipe.servings
    act(() => tv.fx.fxKey('ArrowRight', 'serv'))
    await settled(() => expect(tv.view().fx.view.r.servings).toBeGreaterThan(count))
    expect(calls.filter(call => call.path.endsWith('/recipe') && call.status === 200).length).toBeGreaterThanOrEqual(2)

    const who = await fetchJson('/api/zones/demo1/features/who')
    const prefix = `/api/zones/${who.senior_id}/features`
    const saved = await fetchJson(`${prefix}/places`, { method: 'POST', body: { name: '여수 오동도', program_id: 'EBS1-20261201-1100' } })
    try {
      const list = await fetchJson(`${prefix}/places`)
      expect(list.places.some(place => place.id === saved.id)).toBe(true)
      expect(list.share_text).toContain('여수 오동도')
    } finally {
      await fetchJson(`${prefix}/places/${saved.id}`, { method: 'DELETE' })
    }
    const list = await fetchJson(`${prefix}/places`)
    expect(list.places.some(place => place.id === saved.id)).toBe(false)
  }, 60000)

  it('실제 WebSocket 버튼·음성 명령 → TV 변화·폰 응답, 음성 업로드와 TTS 대체 경로', async () => {
    const { tv, calls } = setup()
    const room = `cleanup-${Date.now()}`
    const endpoint = new URL('/api/zones/relay', base)
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:'
    const search = new URLSearchParams({ room, zrelay: endpoint.href }).toString()
    disposers.push(installRelay(tv, window.TVRemote, {
      document, location: { search: `?${search}`, pathname: '/', protocol: 'http:', host: '' },
      WebSocket, setTimeout, clearTimeout,
    }))
    const phone = new WebSocket(`${endpoint}?room=${room}&role=remote`)
    sockets.push(phone)
    const messages = []
    phone.on('message', data => messages.push(JSON.parse(data.toString())))
    await settled(() => expect(messages.some(message => message.type === 'relay.peers' && message.data.tv === 1)).toBe(true))
    act(() => tv.goto('s03'))
    const volume = tv.state().volume
    await act(async () => phone.send(JSON.stringify({ type: 'remote.press', data: { button: 'vol_up' } })))
    await settled(() => expect(tv.state().volume).toBe(volume + 1))
    await act(async () => phone.send(JSON.stringify({ type: 'voice.text', data: { text: '홈 화면 보여줘' } })))
    await settled(() => {
      expect(tv.state().screen).toBe('s04')
      expect(messages.some(message => message.type === 'voice.reply' && message.data.status === 'do')).toBe(true)
    })
    expect(calls.some(call => call.path.endsWith('/voice') && call.status === 200)).toBe(true)

    const audio = await fetch(new URL('/api/zones/demo1/voice/audio', base), {
      method: 'POST', headers: { 'content-type': 'audio/webm' }, body: new TextEncoder().encode('홈 화면 보여줘'),
    })
    expect(audio.status).toBe(200)
    expect((await audio.json()).status).toBe('do')
    const speech = await fetch(new URL('/api/zones/demo1/voice/speak', base), {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: '홈 화면이에요.' }),
    })
    expect(speech.status).toBe(204)
    expect(speech.headers.get('x-tts')).toBe('off')
  }, 60000)
})
