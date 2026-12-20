// TV 말소리 (옛 화면 speakOut · browserSpeak · setSpeech, 대답 읽어 주기 한 곳)
// 말로 물었을 때만 말로 대답 (언제 읽을지는 state/tv.js 가 정함 = 말한 뒤 5초 안의 화면 대답). 새 대답이 오면 하던 말을 끊음.
// 말하는 동안 방송 소리를 줄였다가 끝나면 되돌림.
// 12/14: 서버(/voice/speak)가 저장한 내 목소리(VoiceStudio) WAV 를 주면 그걸 틀고, 204·늦음(7초)·오류면 브라우저 목소리로.
//   새 대답·리모컨 버튼·무시한 말이 오면 기다리던 WAV 는 버림(drop). ?tts=browser 면 늘 브라우저 목소리.
//   서버가 꺼져 있다고(x-tts: off) 하면 이 탭에선 더 묻지 않음. ?speech=off 또는 저장한 '끔'이면 소리 없이 글자만
// 12/14: 브라우저 목소리는 남자 목소리 먼저(Edge: InJoon), 없으면 낮게 깔아 읽음 (내 목소리 WAV 와 갑자기 다르게 튀지 않게)
const MALE_KO = /injoon|hyunsu|bongjin|gookmin|male|남/i
const enc = encodeURIComponent

// zapi = 서버 시니어 id (없으면 브라우저 목소리만), duck = 방송 소리 줄이기, restore = 되돌리기
export function makeSpeech({ zapi, duck, restore, win = window }) {
  const q = new URLSearchParams(win.location.search), synth = 'speechSynthesis' in win ? win.speechSynthesis : null
  let on = q.get('speech') !== 'off' && win.localStorage.getItem('tvSpeech') !== 'off'
  let koVoice = null, koPitch = 1, koRate = 0.9, seq = 0, audio = null, studioOn = !!zapi && q.get('tts') !== 'browser'
  // 12/15: 부스 PC 의 내 목소리 WAV 서버(backend/scripts/voice_local.py). ?voice=local 로 켜면 이 브라우저가 기억, ?voice=off 로 끔
  const vq = q.get('voice'); if (vq === 'local' || vq === 'off') try { win.localStorage.setItem('tvVoiceLocal', vq === 'local' ? '1' : '') } catch { /* 기억 못 해도 이번엔 씀 */ }
  const local = (vq === 'local' || (vq !== 'off' && win.localStorage.getItem('tvVoiceLocal') === '1')) ? 'http://127.0.0.1:3901/speak' : ''
  // 12/16: 목소리 맞추기 화면(/api/zones/{id}/voice/tune)에서 고른 목소리·높낮이·빠르기를 이 브라우저가 기억 (내 목소리 WAV 와 비슷하게)
  const saved = (k: string) => { try { return win.localStorage.getItem(k) || '' } catch { return '' } }
  const pickVoice = () => {
    const vs = synth.getVoices().filter(v => /^ko/i.test(v.lang))
    const mine = saved('tvVoiceName') && vs.find(v => v.name === saved('tvVoiceName'))
    const male = vs.find(v => MALE_KO.test(v.name) && /natural|online/i.test(v.name)) || vs.find(v => MALE_KO.test(v.name))
    koVoice = mine || male || vs.find(v => /google|natural|online|yuna|heami|sunhi/i.test(v.name)) || vs[0] || null;
    [koPitch, koRate] = mine || male ? [0.9, 1.0] : [0.55, 0.95]
    const p = parseFloat(saved('tvVoicePitch')), r = parseFloat(saved('tvVoiceRate'))
    if (p > 0) koPitch = p
    if (r > 0) koRate = r
  }
  if (synth) { pickVoice(); synth.addEventListener('voiceschanged', pickVoice) }

  let fillerAt = 0
  const FILLER = '말씀하신 내용을 화면에 띄워 드렸어요. 천천히 읽어 보세요.'
  function browserSpeak(plain) {
    if (!synth || !koVoice) { restore(); return false }
    synth.cancel()
    const u = new win.SpeechSynthesisUtterance(plain); u.voice = koVoice; u.lang = koVoice.lang; u.rate = koRate; u.pitch = koPitch
    u.onstart = duck; u.onend = u.onerror = e => { if (!['interrupted', 'canceled'].includes(e && e.error)) restore() }   // 새 말에 끊긴 거면 새 말이 끝날 때 되돌림
    synth.speak(u); return true
  }
  function out(text) {
    const my = ++seq
    if (synth) synth.cancel()
    if (audio) { audio.pause(); audio = null }
    const plain = String(text || '').replace(/\s*\([^)]*\)/g, '').replace(/[‘’“”"]/g, '').trim()   // 괄호 속 시연 안내는 읽지 않음
    if (!on || !plain) { restore(); return false }
    if (!studioOn && !local) return browserSpeak(plain)
    const ctl = new AbortController(), t0 = performance.now(), cut = setTimeout(() => ctl.abort(), 7000)
    const ask = (url, text = plain) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }), signal: ctl.signal })
    const studio = (text = plain) => !studioOn ? Promise.resolve(null) : ask(`/api/zones/${enc(zapi)}/voice/speak`, text)
      .then(r => { if (r.headers.get('x-tts') === 'off') studioOn = false; return r.status === 200 ? r.blob() : null }).catch(() => null)
    const mine = local ? ask(local).then(r => (r.status === 200 ? r.blob() : null)).catch(() => null) : Promise.resolve(null)   // 내 목소리 WAV 먼저 (없으면 원래 길)
    // 12/16 사용자: 기계음 X → 녹음 안 된 답은 글은 화면에 두고 소리는 내 목소리 한마디(FILLER). 그것도 없을 때만 브라우저 목소리
    // 12/20 사용자: "말씀하신 내용을 화면에 띄워 드렸어요" 가 두 번 나옴 (찾아볼게요 → 최종 답이 둘 다 녹음 없음) → 한마디는 30초에 한 번만
    let filler = false
    mine.then(b => b || studio()).then(b => b || (studioOn && plain !== FILLER && Date.now() - fillerAt > 30000 ? (filler = true, studio(FILLER)) : null))
      .then(b => {
        clearTimeout(cut)
        if (my !== seq || !on) return   // 그사이 새 대답·버튼·소리 끔 → 이 소리는 안 틂
        if (filler && b) fillerAt = Date.now()
        // 12/16 사용자 "다 내 목소리": 서버 목소리가 켜져 있으면 기계음으로 바꾸지 않음 (못 받으면 글만 화면에)
        if (!b) { console.info('[tts] 내 목소리 못 받음 → 글만'); restore(); return }
        const a = new win.Audio(URL.createObjectURL(b)); audio = a
        a.onplaying = () => { duck(); console.info(`[tts] studio ${Math.round(performance.now() - t0)}ms`) }
        a.onended = a.onerror = () => { URL.revokeObjectURL(a.src); if (audio === a) { audio = null; restore() } }
        a.play().catch(() => {   // 크롬: TV 탭을 한 번도 안 눌렀으면 소리 막힘 → 다음 클릭·키에 이어서 틂 (기계음 X)
          console.info('[tts] 소리 막힘 → TV 화면을 한 번 클릭하면 나와요')
          const go = () => { if (audio === a) a.play().catch(() => {}) }
          win.addEventListener('pointerdown', go, { once: true }); win.addEventListener('keydown', go, { once: true })
        })
      })
    return true
  }
  const drop = () => { seq++ }   // 아직 안 온 WAV 만 버림 (나오던 말은 그대로, 브라우저 목소리와 같게)
  function set(v) {
    on = !!v; win.localStorage.setItem('tvSpeech', on ? 'on' : 'off')
    if (!on) { drop(); if (audio) { audio.pause(); audio = null } if (synth) synth.cancel(); restore() }
    return on
  }
  // 12/16 잡음 대처: 폰 버튼을 누르고 말하는 동안 방송 소리를 줄임 (가장 큰 잡음 = TV 자기 소리). 손 떼면 되돌림 (대답을 읽으면 그때 다시 줄임)
  function listening(now: boolean) {
    if (now) duck()
    else if (!audio && !(synth && synth.speaking)) restore()
  }
  return { out, drop, set, on: () => on, listening }
}
