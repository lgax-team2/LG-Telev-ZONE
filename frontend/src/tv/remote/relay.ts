// 폰 리모컨 중계 서버 연결 (옛 확인 화면의 relayConnect 와 같은 약속)
// 받는 것 {"type":"remote.press","data":{"button": ...}} → TVRemote.press, {"type":"voice.text","data":{text, alts}} → 말한 글자,
//         {tvRemote}·{tvSay}·{tvVoice}·{tvChannel} → remote.fromOutside (BroadcastChannel 과 같은 모양)
// 보내는 것 ui.ready · voice.reply {heard, status, say} · buddy.note (방이 있는 우리 중계로만)
// 중계 = 우리 백엔드 안 중계 /api/zones/relay?room=…&role=tv (버튼 + 말하기 + 보낸 글·사진). 백엔드가 이 화면을 내줬으면 같은 주소,
//        아니면 배포 백엔드(cloudfront). 방은 ?room= (기본 demo). ?zrelay=off 면 안 붙음, ?zrelay=ws://… 로 주소 바꿈
// (12/14: 팀원 리모컨 저장소의 따로 있던 중계(EC2 8787, cloudfront /relay, 버튼만)는 없앰. 백엔드 중계가 같은 일을 다 함)
// 끊기면 2초 뒤 다시 접속
export const RELAY_NAME = { vol_up: 'volUp', vol_down: 'volDown', ch_up: 'chUp', ch_down: 'chDown', ai: 'mic' }
const CF = 'wss://d3gg6c84ek76tu.cloudfront.net'

export function relayList(loc) {
  const q = new URLSearchParams(loc.search)
  const room = (q.get('room') || 'demo').replace(/[^\w-]/g, '').slice(0, 32) || 'demo'
  const home = /\/api\/zones\//.test(loc.pathname) ? `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}` : CF
  const list = [
    { name: '연결', url: q.get('zrelay') === 'off' ? '' : `${q.get('zrelay') || home + '/api/zones/relay'}?room=${room}&role=tv`, room: true },
  ].filter(r => r.url).map(r => ({ ...r, ok: false, ws: null, phones: r.room ? null : undefined }))
  return { room, list }
}

const msg = (type, data) => JSON.stringify({ v: 1, type, ts: new Date().toISOString(), id: Date.now().toString(16) + Math.random().toString(16).slice(2), data })

export function installRelay(tv, remote, win = window) {
  const { room, list } = relayList(win.location)
  const badge = win.document.createElement('div')
  badge.className = 'zfrelay'
  badge.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:4px 10px;border-radius:999px;font:13px/1.4 sans-serif;background:#000c;pointer-events:none;color:#ddd'
  win.document.body.appendChild(badge)
  const show = () => {
    badge.replaceChildren()   // 12/15 사용자: 앞의 '리모컨 중계:' 글자는 뺌
    list.forEach((r, i) => {
      if (i) badge.append(' · ')
      const s = win.document.createElement('span')
      s.style.color = r.ok ? '#7ddc7d' : '#ff8a8a'
      s.textContent = `${r.name} ${r.ok ? '●' : '○'}${r.ok && r.phones != null ? ` 폰 ${r.phones}대` : ''}`
      badge.append(s)
    })
    if (list.some(r => r.phones !== undefined)) badge.append(` · 방 ${room}`)
  }
  show()
  const open = r => r.ws && r.ws.readyState === 1
  tv.onReply(d => list.forEach(r => { if (open(r)) r.ws.send(msg('voice.reply', d)) }))
  tv.setBuddy((type, d) => list.filter(r => r.phones !== undefined && open(r)).reduce((n, r) => { r.ws.send(msg(type, d)); return n + (r.phones || 0) }, 0))
  let stopped = false
  const timers = new Set<number>()
  const later = r => { const t = win.setTimeout(() => { timers.delete(t); connect(r) }, 2000); timers.add(t) }
  function connect(r) {
    if (stopped) return
    let ws
    try { ws = r.ws = new win.WebSocket(r.url) } catch { later(r); return }
    ws.onopen = () => { r.ok = true; show(); ws.send(msg('ui.ready', { screen: 'tv' })) }
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data) } catch { return }
      if (!m || typeof m !== 'object') return
      if (m.type === 'relay.peers') { r.phones = m.data && m.data.remote; show(); tv.buddyRetry(r.phones); return }
      if (m.type === 'buddy.ack') { tv.buddyGot(m.data && m.data.id); return }   // 폰이 TV 가 보낸 글을 받음
      if (m.type === 'buddy.photo') { const ok = tv.albumAdd(m.data); if (open(r)) r.ws.send(msg('buddy.photo.ack', { id: m.id, ok: !!ok })); return }   // 폰이 보낸 사진 → 도감(열려 있으면)·앨범. 받았다고 폰에 알림
      if (['buddy.note', 'buddy.shot', 'buddy.photo.ack', 'ui.ready', 'voice.reply'].includes(m.type)) return       // 같은 방의 폰·다른 TV 가 보낸 것
      const b = m.type === 'remote.press' && m.data && m.data.button
      if (typeof b === 'string') remote.press(RELAY_NAME[b] || b)
      else remote.fromOutside(m)
    }
    ws.onclose = () => { r.ok = false; if (r.phones !== undefined) r.phones = null; show(); later(r) }   // 오류 뒤에도 onclose 가 오므로 재접속은 여기서만
  }
  list.forEach(connect)
  return () => { stopped = true; timers.forEach(t => win.clearTimeout(t)); list.forEach(r => { if (r.ws) { r.ws.onclose = null; r.ws.close() } }); badge.remove() }
}
