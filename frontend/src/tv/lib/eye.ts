// 화면 보고 답하기 (옛 확인 화면 EYE 옮김, 12/14 사용자: "저 장소 어디야" "저 동물 뭐야")
// 브라우저는 유튜브 iframe(다른 출처)을 못 찍어서 화면 공유로 찍음. 기본 켬(?eye=off 면 끔).
// 12/14 사용자: 계속 켜 두되 보는 사람에게 '공유 중' 띠가 안 보이게 → '이 탭' 공유(띠를 못 숨김) 대신 '전체 화면' 공유를 먼저 권함.
// 전체 화면 공유는 크롬이 아래에 작은 알림 창을 띄우는데 '숨기기'로 치울 수 있음 (탭 공유 띠엔 숨기기가 없음)
// 서버에 붙은 화면이면 열자마자 한 번 시도 → 안 되면 첫 키·클릭에 한 번 더. 거절하면 다시 안 물음.
// 영상만 나올 때 1초마다 한 장 그려 두고(보내지 않음), 질문이 오면 그 한 장만 서버(…/features/look)로. 탭 공유가 없으면 서버가 유튜브 장면으로 봄
const EYE = { stream: null, video: null, cv: null, at: 0, busy: false, no: false }

async function eyeOn(why, log) {
  if (EYE.stream || EYE.busy || EYE.no || !(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) return
  EYE.busy = true
  try {
    const options = { video: { frameRate: 2, displaySurface: 'monitor' }, audio: false, monitorTypeSurfaces: 'include', selfBrowserSurface: 'include', surfaceSwitching: 'exclude' } as DisplayMediaStreamOptions & { monitorTypeSurfaces: string; selfBrowserSurface: string; surfaceSwitching: string }
    EYE.stream = await navigator.mediaDevices.getDisplayMedia(options)
    const v = EYE.video = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = EYE.stream; await v.play()
    EYE.stream.getVideoTracks()[0].onended = () => { EYE.stream = null; EYE.at = 0; EYE.no = true; log('화면 보기 꺼짐 (탭 공유 끝)') }
    log(`화면 보기 켬(${why}): 질문할 때만 지금 장면 한 장을 서버로 보냄 (저장 안 함)`)
  } catch (e) {
    EYE.stream = null; if (e.name === 'NotAllowedError' && why === '키') EYE.no = true
    if (why === '키') log(`화면 보기 안 켬 (${e.name}) → 유튜브 영상 장면 그림으로 답함`)
  }
  EYE.busy = false
}

// videoOnly() = 지금 메뉴·말하기 창 없이 영상만 보이는지
export function installEye({ on, videoOnly, log, busy = () => false }) {   // busy() = 오프닝 중 (12/17 사용자: 공유 묻는 창이 오프닝을 가림 → 오프닝 끝난 뒤 물음)
  if (!on || new URLSearchParams(location.search).get('eye') === 'off') return
  const go = () => { if (busy()) return; removeEventListener('keydown', go, true); removeEventListener('pointerdown', go, true); eyeOn('키', log) }
  addEventListener('keydown', go, true); addEventListener('pointerdown', go, true)
  const start = () => (busy() ? setTimeout(start, 300) : eyeOn('시작', log)); setTimeout(start, 0)
  setInterval(() => { if (videoOnly()) grab() }, 1000)
}
function grab() {
  const v = EYE.video; if (!EYE.stream || !v || !v.videoWidth) return false
  const c = EYE.cv || (EYE.cv = document.createElement('canvas')); c.width = 960; c.height = Math.round(v.videoHeight * 960 / v.videoWidth)
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); EYE.at = Date.now(); return true
}
// 질문한 순간의 장면: 1초마다 그려 둔 것이 2초 넘게 묵었으면(메뉴가 떠 있었거나 영상 상태를 못 받음) 지금 한 장을 새로 그림 (12/15: 공유를 켜도 유튜브 썸네일로 답하던 것)
export const eyeShot = () => {
  if (EYE.stream && !(EYE.at && Date.now() - EYE.at < 2000)) grab()
  return EYE.cv && EYE.at && Date.now() - EYE.at < 20000 ? EYE.cv.toDataURL('image/jpeg', 0.8) : ''
}
