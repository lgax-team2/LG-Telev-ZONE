// 리모컨 입력은 한 곳 (옛 확인 화면 README 1절과 같은 약속): 키보드 · 폰 리모컨 · 다른 창이 모두 TVRemote.press 를 탐.
//   TVRemote.press("up"|"down"|"left"|"right"|"ok"|"back"|"home") → 모르는 값이면 false
//   TVRemote.state() · TVRemote.subscribe(fn) (돌려받은 함수를 부르면 해제)
//   window.postMessage({tvRemote: "ok"}) · new BroadcastChannel("tv-remote").postMessage({tvRemote: "down"})
//   TVRemote.voice("동물농장") · {type:"voice.text",data:{text}} = 폰에서 말한 글자 (지금은 01-2 찾기만)
//   TVRemote.press("end") = 지금 방송을 끝까지 본 셈
//   TVRemote.say("저게 뭐야?") = 음성 예시 문장 (없는 문장이면 false)
//   TVRemote.press("volUp"|"volDown"|"chUp"|"chDown") = 음량·채널 (옆 단추) · TVRemote.channel(7) = 번호로 바로
//   {tvChannel: 7} · {tvSay: "…", speak} · {tvVoice: 응답} · {speak}/{tvSpeak} = 옛 화면과 같은 모양 (다른 창 · 중계)

export const KEYMAP = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', ok: 'Enter', back: 'Escape', home: 'Home' }
const SIDE = ['volUp', 'volDown', 'chUp', 'chDown']
const KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Home']

// 키보드 이벤트 → 리모컨 키 (없으면 null). webOS 리모컨 '뒤로' = keyCode 461, PC 는 Esc·Backspace, H = 홈
export function keyOf(e) {
  if (e.keyCode === 461 || e.key === 'Backspace') return 'Escape'
  if (e.key === 'h' || e.key === 'H') return 'Home'
  return KEYS.includes(e.key) && e.key !== 'Home' ? e.key : null
}

export function installRemote(tv, win = window) {
  const remote = {
    fromOutside: onMessage,
    press(b) {
      if (b === 'end') { tv.endShow(); return true }   // 방송 끝까지 보기 (옛 화면 '방송 끝까지 보기' 단추)
      if (b === 'mic') return true   // 옛 화면의 말하기 예시 판 (이 화면엔 없음, 말은 voice 로)
      if (SIDE.includes(b)) { tv.side(b); return true }
      const k = KEYMAP[b] || b
      if (!KEYS.includes(k)) return false
      return tv.key(k)
    },
    voice: (text, alts) => tv.voice(text, alts),
    channel: n => tv.channel(n),
    say: (text, reply) => tv.say(text, reply),
    speech: on => tv.speech(on),   // TV 말소리 켜기·끄기 (없으면 지금 상태)   // 음성 예시 문장 그대로 (옛 VOICE 목록)
    state: () => tv.state(),
    goto: s => tv.goto(s),
    fastForward: () => tv.fastForward(), fastForwardUndo: () => tv.fastForwardUndo(), tasteDemo: () => tv.tasteDemo(),   // 확인용: 화면 바로 열기 (옛 화면 비교 도구 · 서버 없이 못 가는 11~13·광고)
    subscribe(fn) { const off = tv.subscribe(fn); fn(tv.state()); return off },
  }
  const onKey = e => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return
    // 진행자용 시연 빨리 감기: Shift+F = 3일 뒤로 · Shift+R = 되돌리기 (리모컨·TV 화면엔 단추 없음)
    // Shift+T = 취향 더하기·넓히기 카드 바로 띄우기 (원래는 ZONE 방송을 1시간↑ 90%↑ 보고 끝나야 뜸 → 시연은 설명용, 12/15 사용자)
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && ['KeyF', 'KeyR', 'KeyT'].includes(e.code)) { e.preventDefault(); if (e.code === 'KeyF') tv.fastForward(); else if (e.code === 'KeyT') tv.tasteDemo(); else tv.fastForwardUndo(); return }
    const k = keyOf(e)
    if (!k) return
    e.preventDefault(); tv.key(k)
  }
  const bc = 'BroadcastChannel' in win ? new win.BroadcastChannel('tv-remote') : null
  // 다른 창 · 중계에서 온 것 (옛 fromOutside). id 가 오면 {tvHeard: id} 로 받았다고 알림
  function onMessage(m) {
    if (!m || typeof m !== 'object') return
    if (m.type === 'voice.partial' && m.data) return void tv.hearing(String(m.data.text || ''), !!m.data.done)   // 폰에서 말하는 중 → TV 아래 자막 바
    if (m.type === 'voice.text' && m.data) { tv.hearing(String(m.data.text || ''), true); return void tv.voice(m.data.text, m.data.alts || []) }
    const reply = (m.tvVoice && m.tvVoice.say) || m.speak || m.tvSpeak || ''
    if (m.tvRemote) remote.press(m.tvRemote)
    if (m.tvChannel) remote.channel(m.tvChannel)
    if (m.tvSay) tv.say(m.tvSay, reply)
    else if (m.tvVoice) tv.fromVoice(m.tvVoice, reply)
    else if (reply) tv.speak(reply)
    if (reply && m.id && bc) bc.postMessage({ tvHeard: m.id })
  }
  remote.fromOutside = onMessage
  const onPost = e => onMessage(e.data)
  if (bc) bc.onmessage = onPost
  // 12/15 사용자: 크롬 ← 버튼 = 리모컨 '뒤로'. 방문 기록에 한 칸을 걸어 두고, ← 를 누르면 TV 안에서 한 칸 뒤로 → 다시 걸어 둠.
  //   TV 안에서 더 갈 데가 없으면(뒤로를 눌러도 그대로) 원래 크롬처럼 이전 페이지로 나감
  //   12/15: 주소창에 #/… 를 치면 크롬이 popstate 를 보내도 '뒤로'가 아님 → 표시 없는 칸(state 없음)이면 그 칸에 표시만 걸고 넘김 (화면은 state/route.js)
  const hist = win.history, mark = { tvBack: true }
  const onPop = e => {
    const st0 = e && e.state
    if (!(st0 && (st0.tvBack || st0.tvBase))) { hist.replaceState(mark, ''); return }
    const a = tv.state(), was = `${a.screen}/${a.focus}`
    tv.key('Escape')
    const b = tv.state()
    if (`${b.screen}/${b.focus}` !== was) hist.pushState(mark, '')
    else hist.back()
  }
  if (hist && hist.pushState) {
    if (!(hist.state && hist.state.tvBack)) { hist.replaceState({ tvBase: true }, ''); hist.pushState(mark, '') }   // 맨 아래 칸 = 'TV 안 뒤로' 표시
    win.addEventListener('popstate', onPop)
  }
  win.addEventListener('keydown', onKey)
  win.addEventListener('message', onPost)
  win.TVRemote = remote
  return () => { win.removeEventListener('keydown', onKey); win.removeEventListener('message', onPost); win.removeEventListener('popstate', onPop); if (bc) bc.close(); if (win.TVRemote === remote) delete win.TVRemote }
}
