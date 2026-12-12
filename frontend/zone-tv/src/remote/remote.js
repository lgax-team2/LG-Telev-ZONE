// 리모컨 입력은 한 곳 (옛 확인 화면 README 1절과 같은 약속): 키보드 · 폰 리모컨 · 다른 창이 모두 TVRemote.press 를 탐.
//   TVRemote.press("up"|"down"|"left"|"right"|"ok"|"back"|"home") → 모르는 값이면 false
//   TVRemote.state() · TVRemote.subscribe(fn) (돌려받은 함수를 부르면 해제)
//   window.postMessage({tvRemote: "ok"}) · new BroadcastChannel("tv-remote").postMessage({tvRemote: "down"})
//   TVRemote.voice("동물농장") · {type:"voice.text",data:{text}} = 폰에서 말한 글자 (지금은 01-2 찾기만)
//   TVRemote.press("end") = 지금 방송을 끝까지 본 셈
//   TVRemote.say("저게 뭐야?") = 음성 예시 문장 (없는 문장이면 false)
// 아직 옮기지 않은 것: channel · mic · 음량/채널

export const KEYMAP = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'Escape', home: 'Home' }
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Home']

// 키보드 이벤트 → 리모컨 키 (없으면 null). webOS 리모컨 '뒤로' = keyCode 461, PC 는 Esc·Backspace, H = 홈
export function keyOf(e) {
  if (e.keyCode === 461 || e.key === 'Backspace') return 'Escape'
  if (e.key === 'h' || e.key === 'H') return 'Home'
  return KEYS.includes(e.key) && e.key !== 'Home' ? e.key : null
}

export function installRemote(tv, win = window) {
  const remote = {
    press(b) {
      if (b === 'end') { tv.endShow(); return true }   // 방송 끝까지 보기 (옛 화면 '방송 끝까지 보기' 단추)
      const k = KEYMAP[b] || b
      if (!KEYS.includes(k)) return false
      return tv.key(k)
    },
    voice: text => tv.voice(text),
    say: (text, reply) => tv.say(text, reply),   // 음성 예시 문장 그대로 (옛 VOICE 목록)
    state: () => tv.state(),
    goto: s => tv.goto(s),   // 확인용: 화면 바로 열기 (옛 화면 비교 도구 · 서버 없이 못 가는 11~13·광고)
    subscribe(fn) { const off = tv.subscribe(fn); fn(tv.state()); return off },
  }
  const onKey = e => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return
    const k = keyOf(e)
    if (!k) return
    e.preventDefault(); tv.key(k)
  }
  const onMessage = m => {
    if (!m || typeof m !== 'object') return
    if (m.type === 'voice.text' && m.data) return void tv.voice(m.data.text)
    if (m.tvRemote) remote.press(m.tvRemote)
  }
  const onPost = e => onMessage(e.data)
  const bc = 'BroadcastChannel' in win ? new win.BroadcastChannel('tv-remote') : null
  if (bc) bc.onmessage = onPost
  win.addEventListener('keydown', onKey)
  win.addEventListener('message', onPost)
  win.TVRemote = remote
  return () => { win.removeEventListener('keydown', onKey); win.removeEventListener('message', onPost); if (bc) bc.close(); if (win.TVRemote === remote) delete win.TVRemote }
}
