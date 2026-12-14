// 화면 보고 답하기 (옛 화면 EYE · eyeOn · eyeShot, 12/14). "저 장소 어디야" "저 동물 뭐야" 처럼 편성표에 없는 걸 물으면 화면을 보고 답함.
// 실제 TV 는 자기 출력 화면을 찍는 자리. 브라우저는 유튜브 iframe(다른 출처)을 못 찍어서 '이 탭 공유'로 찍음.
// 기본으로 켬(?eye=off 면 끔): 서버가 낸 TV 화면이면 열자마자 한 번 시도 → 안 되면 첫 키·클릭에 한 번 더. 거절하면 다시 안 물음.
// 부스 PC 는 크롬을 --auto-accept-this-tab-capture 로 실행하면 허락 창 없이 바로 켜짐.
// 영상만 나올 때 1초마다 한 장 그려 두고(보내지 않음), 질문이 오면 그 한 장(말하기 직전 장면)을 …/features/look 에 보냄.
// 탭 공유가 없으면 서버가 유튜브 영상 장면 그림으로 봄
const EYE = { stream: null, video: null, cv: null, at: 0, busy: false, no: false }

async function eyeOn(why, log) {
  if (EYE.stream || EYE.busy || EYE.no || !(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia)) return
  EYE.busy = true
  try {
    EYE.stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 2 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' })
    const v = EYE.video = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = EYE.stream; await v.play()
    EYE.stream.getVideoTracks()[0].onended = () => { EYE.stream = null; EYE.at = 0; EYE.no = true; log('화면 보기 꺼짐 (탭 공유 끝)') }
    log(`화면 보기 켬(${why}): 질문할 때만 지금 장면 한 장을 서버로 보냄 (저장 안 함)`)
  } catch (e) {
    EYE.stream = null; if (e.name === 'NotAllowedError' && why === '키') EYE.no = true   // 사람이 거절함 → 다시 안 물음
    if (why === '키') log(`화면 보기 안 켬 (${e.name}) → 유튜브 영상 장면 그림으로 답함`)
  }
  EYE.busy = false
}

// canSnap = 지금 영상만 보이는지 (시청 화면 + 대체 영상 재생 중), server = 서버가 낸 화면인지, log = 확인용 한 줄
export function installEye({ canSnap, server, log }) {
  if (new URLSearchParams(location.search).get('eye') === 'off') return
  const go = () => { removeEventListener('keydown', go, true); removeEventListener('pointerdown', go, true); eyeOn('키', log) }
  addEventListener('keydown', go, true); addEventListener('pointerdown', go, true)
  if (server) setTimeout(() => eyeOn('시작', log), 0)   // 허용 플래그·정책이 있으면 여기서 바로 켜짐 (없으면 조용히 실패 → 첫 키)
  setInterval(() => {
    const v = EYE.video; if (!EYE.stream || !v || !v.videoWidth || !canSnap()) return
    const c = EYE.cv || (EYE.cv = document.createElement('canvas')); c.width = 960; c.height = Math.round(v.videoHeight * 960 / v.videoWidth)
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); EYE.at = Date.now()
  }, 1000)
}
// 20초 안에 그려 둔 한 장 (jpeg data URL). 없으면 ''
export const eyeShot = () => (EYE.cv && EYE.at && Date.now() - EYE.at < 20000 ? EYE.cv.toDataURL('image/jpeg', 0.8) : '')
