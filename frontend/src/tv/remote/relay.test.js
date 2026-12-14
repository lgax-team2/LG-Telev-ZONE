import { afterEach, describe, expect, it, vi } from 'vitest'
import { installRemote } from './remote.js'
import { installRelay, relayList } from './relay.js'
import { createTv } from '../state/tv.js'

class FakeWs {
  static all = []
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWs.all.push(this) }
  send(m) { this.sent.push(JSON.parse(m)) }
  close() {}
  up() { this.readyState = 1; this.onopen() }
  got(m) { this.onmessage({ data: JSON.stringify(m) }) }
}

let offs = []
afterEach(() => { offs.forEach(f => f()); offs = []; FakeWs.all = [] })

describe('폰 리모컨 중계', () => {
  it('주소: 기본은 두 중계, ?zrelay=off 면 팀 중계만, 백엔드가 내준 화면이면 같은 주소', () => {
    expect(relayList({ search: '', pathname: '/', protocol: 'https:', host: 'x' }).list.map(r => r.url))
      .toEqual(['wss://d3gg6c84ek76tu.cloudfront.net/relay', 'wss://d3gg6c84ek76tu.cloudfront.net/api/zones/relay?room=demo&role=tv'])
    expect(relayList({ search: '?zrelay=off', pathname: '/', protocol: 'https:', host: 'x' }).list).toHaveLength(1)
    expect(relayList({ search: '?room=booth-2', pathname: '/api/zones/tv/', protocol: 'http:', host: 'h:8000' }).list[1].url)
      .toBe('ws://h:8000/api/zones/relay?room=booth-2&role=tv')
  })

  it('버튼 · 방 사람 수 · 말 대답을 주고받음', () => {
    vi.stubGlobal('WebSocket', FakeWs)
    const tv = createTv()
    offs.push(installRemote(tv))
    offs.push(installRelay(tv, window.TVRemote))
    vi.unstubAllGlobals()
    expect(document.querySelector('.zfrelay').textContent).toContain('리모컨 중계')
    const [, room] = FakeWs.all
    room.up()
    expect(room.sent[0].type).toBe('ui.ready')
    room.got({ type: 'relay.peers', data: { remote: 2 } })
    expect(document.querySelector('.zfrelay').textContent).toContain('폰 2대')
    room.got({ type: 'remote.press', data: { button: 'ok' } })
    expect(tv.state().screen).toBe('s01')
    tv.goto('s03')
    const v = tv.state().volume
    room.got({ type: 'remote.press', data: { button: 'vol_down' } })
    expect(tv.state().volume).toBe(v - 1)
    room.got({ tvChannel: 9 })
    expect(tv.state().channel).toBe(9)
  })
})
