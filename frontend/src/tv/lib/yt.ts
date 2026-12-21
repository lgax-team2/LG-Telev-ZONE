// 유튜브 재생기 하나를 계속 씀 (옛 화면 yt · ytLoad · ytSync · ytFail). 화면을 다시 그려도 영상이 안 끊기게 TV 맨 아래 층에 둠.
// 상태는 React 밖 작은 저장소 → 화면(Play)이 useSyncExternalStore 로 읽음
import { markBad } from '../state/video.ts'

export const YT_WAIT = 8000   // 영상이 이만큼 안 나오면 검은 화면 대신 그림으로 (인터넷이 느리거나 막힌 경우)
const yt = { api: false, player: null, ready: false, cur: null, playing: false, paused: false, dead: '', skips: 0, t0: 0, cc: false }
let snap = { cur: yt.cur, playing: yt.playing, paused: yt.paused, dead: yt.dead, t0: yt.t0 }
const subs = new Set<() => void>()
const emit = () => { snap = { cur: yt.cur, playing: yt.playing, paused: yt.paused, dead: yt.dead, t0: yt.t0 }; subs.forEach(f => f()) }
export const ytStore = { subscribe: f => (subs.add(f), () => subs.delete(f)), get: () => snap }

let hooks = { onEnd: () => {}, say: (_text: string) => {}, vol: () => 30 }
export function ytHooks(h) { hooks = { ...hooks, ...h } }

function load(el) {
  if (yt.api) return; yt.api = true
  window.onYouTubeIframeAPIReady = () => {
    yt.player = new window.YT.Player(el, {
      width: 1920, height: 1080, ...(want && want.id ? { videoId: want.id } : {}),   // 12/17 레드팀: 처음부터 영상 ID 를 넣어 빈 주소(embed/?…)로 시작하지 않게
      playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, iv_load_policy: 3, disablekb: 1, fs: 0, cc_load_policy: 0 },
      events: {
        onReady: () => { yt.ready = true; sync(want) },
        onStateChange: e => {
          if (e.data === 1) captions()
          if (e.data === 1 && !yt.playing) { yt.playing = true; yt.skips = 0; emit() }
          if (e.data === 0) hooks.onEnd()   // 영상이 끝나면 '방송 끝까지 보기'와 같은 길
        },
        onError: e => fail(e.data),
      },
    })
  }
  const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'
  sc.onerror = () => { yt.dead = '유튜브에 연결하지 못했어요 (인터넷 확인). 그림으로 대신 보여 드려요.'; emit() }
  document.head.appendChild(sc)
}
function fail(code) {
  const id = yt.cur; yt.playing = false; yt.cur = null
  if (code === 153 || ++yt.skips > 4) {   // 153 = 주소(Referer) 문제라 어떤 영상이든 안 됨
    yt.dead = code === 153 ? '유튜브가 이 주소에서는 재생을 막아요 (오류 153). http://localhost 로 열어 주세요.' : `영상이 연달아 안 나와요 (오류 ${code}).`
  } else if (markBad(id, code)) hooks.say(`이 영상은 퍼가기가 막혀 있어(오류 ${code}) 같은 장르의 다른 영상으로 바꿨어요.`)
  emit()
}
function captions() {   // 기본 자막 끔 (12/10 사용자: 유튜브 자막이 계속 떠 있음). "자막 켜줘" 면 다시 올림
  if (!yt.ready) return
  try { if (yt.cc) { yt.player.loadModule('captions'); yt.player.setOption('captions', 'track', { languageCode: 'ko' }) } else { yt.player.unloadModule('captions'); yt.player.unloadModule('cc') } } catch { /* 자막 모듈 없음 */ }
}
// 말하는 동안 방송 소리 줄이기 (v = 0~100). 끝나면 ytVolume(false) 로 되돌림
export function ytDuck(v) {
  if (!yt.ready) return
  try { yt.player.setVolume(v) } catch { /* 재생기 아직 없음 */ }
}
export function setCaption(on) { yt.cc = on; captions() }
export function ytVolume(unmute) {   // 영상 소리 = 화면 음량(0~100). 음량 버튼을 누르면 자동 재생 때 꺼 둔 소리도 켬
  if (!yt.ready) return
  try { if (unmute) yt.player.unMute(); yt.player.setVolume(hooks.vol()) } catch { /* 재생기 아직 없음 */ }
}

let want = null, el = null, timer = null
// v = 지금 틀 영상 (없으면 멈춤)
export function sync(v, mount = el) {
  want = v; el = mount
  // 12/16 사용자: ZONE 기능에서 뒤로 오면 화면이 까맣게 멈춤 → 멈출 때 playing 도 내려서(그동안은 그림) 다시 돌 때 onStateChange 가 올림
  if (!v) { if (yt.ready && yt.cur) { try { yt.player.pauseVideo() } catch { /* 없음 */ } if (yt.playing) { yt.playing = false; emit() } } return }
  if (!yt.api) return el && load(el)
  if (!yt.ready) return
  if (yt.cur !== v.id) {
    yt.cur = v.id; yt.playing = false; yt.paused = false; yt.t0 = Date.now(); ytVolume(false); yt.player.loadVideoById({ videoId: v.id, startSeconds: v.start || 0 }); emit()
    setTimeout(() => { if (yt.cur === v.id && !yt.playing) emit() }, YT_WAIT + 100)
    clearTimeout(timer)   // 소리 있는 자동 재생이 막힌 브라우저면 소리를 끄고 시작
    timer = setTimeout(() => { if (yt.cur === v.id && !yt.playing) try { yt.player.mute(); yt.player.playVideo() } catch { /* 없음 */ } }, 2500)
  } else if (!yt.playing) {   // 같은 영상으로 돌아옴 = 이어서 재생 (멈춤·준비·버퍼 어떤 상태든). 2.5초 안에 안 돌면 소리 끄고 다시
    yt.paused = false; try { yt.player.playVideo() } catch { /* 없음 */ }
    clearTimeout(timer); const id = v.id
    timer = setTimeout(() => { if (yt.cur === id && !yt.playing) try { yt.player.mute(); yt.player.playVideo() } catch { /* 없음 */ } }, 2500)
  }
}
// 12/17: 대체 영상이 편성 칸보다 짧아 먼저 끝나면 다음 방송으로 넘기지 않고 처음부터 다시 틂
export function ytReplay() { try { yt.player.seekTo(0, true); yt.player.playVideo(); return true } catch { return false } }
export const ytDead = () => !!yt.dead
export function ytPos() { try { return { t: yt.player.getCurrentTime(), dur: yt.player.getDuration() } } catch { return { t: null, dur: null } } }
// 12/21 전수 점검: 말로 "잠깐 멈춰"·"다시 틀어 줘"·"되감기"·"빨리 감기"·"처음부터" (전엔 멈춘 척 대답만). 못 하면 false
export function ytCtl(cmd: string) {
  if (!yt.ready || !yt.cur || !yt.player) return false
  try {
    const p = yt.player, t = p.getCurrentTime() || 0
    if (cmd === 'pause') { p.pauseVideo(); yt.paused = true }
    else if (cmd === 'play') { p.playVideo(); yt.paused = false }
    else if (cmd === 'back') { p.seekTo(Math.max(0, t - 15), true); p.playVideo(); yt.paused = false }
    else if (cmd === 'fwd') { p.seekTo(t + 30, true); p.playVideo(); yt.paused = false }
    else if (cmd === 'start') { p.seekTo(0, true); p.playVideo(); yt.paused = false }
    else return false
    emit(); return true
  } catch { return false }
}
