// 폰 리모컨 화면 (디자인: 테레비:ZONE 리모컨 시안).
// 버튼을 누르면 중계 서버로 remote.press 를 보낸다. 방향키·음량·채널은 꾹 누르면 반복.
import { useEffect, useRef, useState } from 'react'
import { connect, type BuddyNote, type RemoteButton, type Status, type VoiceReply } from './connection'
import { cannotListen, listen } from './listen'
import { MicIcon, MinusIcon, PlusIcon, Triangle } from './icons'
import { NoteCard } from './NoteCard'

// 머리 로고·이름 (로고 원본 = public/logo_lg.svg)
// 로고는 빌드 안에 넣음(?inline) → 서버가 한 장으로 내주는 /voice/phone 에서도 보임
import LOGO_SRC from './logo_lg.svg?inline'
const BRAND_NAME = '테레비:ZONE' // 12/9 사용자: 서비스 이름은 '테레비'

const REPEAT_DELAY_MS = 400 // 꾹 누르면 이만큼 뒤부터
const REPEAT_EVERY_MS = 150 // 이 간격으로 반복
const REPEATABLE: RemoteButton[] = ['up', 'down', 'left', 'right', 'vol_up', 'vol_down', 'ch_up', 'ch_down']

// 여러 번 쓰는 버튼 모양
const QUAD = 'grid place-items-center bg-panel transition-colors duration-100 active:bg-chip-press [&>svg]:-rotate-45' // 돌린 칸 안에서 화살표는 똑바로
const PILL = 'h-14.5 min-w-19.5 rounded-full bg-chip px-5 text-[15px] font-semibold active:bg-chip-press'
const ROCKER = 'flex flex-col items-center gap-1 rounded-2xl bg-chip px-3.5 pt-5.5 pb-3.5'
const PAIR_BTN = 'grid h-13 w-16 place-items-center rounded-xl active:bg-chip-press'
const CONN_COLOR: Record<Status, string> = { connecting: 'bg-conn-wait', open: 'bg-conn-open', closed: 'bg-conn-closed' }

// 12/18 사용자: 폰 '저장소' = TV에서 받은 정보를 새로고침해도 남김 (12/16 '새로고침하면 비움' 대체). 방(?room=)마다 따로, 지우기는 저장소 안 '모두 지우기'
const STORE_KEY = `tz_store_${new URLSearchParams(location.search).get('room') || 'demo'}`
const loadNotes = (): BuddyNote[] => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return [] // 저장 자리를 못 쓰면 그냥 빈 목록
  }
}
const saveNotes = (n: BuddyNote[]) => {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(n)) } catch { /* 못 남겨도 화면은 그대로 */ }
}

// 사진을 긴 변 720px JPEG 로 줄임 (중계에 실어 보낼 크기, 100KB 안팎)
// createImageBitmap 을 못 쓰는 폰(옛 브라우저)이면 <img> 로 읽음
function bitmapViaImg(file: File): Promise<ImageBitmap> {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file), im = new Image()
    im.onload = () => { URL.revokeObjectURL(u); res(im as unknown as ImageBitmap) }
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('사진을 읽지 못했어요')) }
    im.src = u
  })
}

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file).catch(() => bitmapViaImg(file))
  const k = Math.min(1, 720 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  let q = 0.72
  let out = c.toDataURL('image/jpeg', q)
  while (out.length > 180_000 && q > 0.35) out = c.toDataURL('image/jpeg', (q -= 0.12))
  return out
}

// 12/22: 폰 페이지 안에서 바로 찍은 화면(video)을 줄여 data URL 로 (카메라 앱으로 나가지 않음 → 그 사이 페이지가 새로고침돼 사진이 사라지는 일 없음)
function shrinkVideo(v: HTMLVideoElement): string {
  const w = v.videoWidth, h = v.videoHeight
  if (!w || !h) throw new Error('no frame')
  const k = Math.min(1, 720 / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.round(w * k)
  c.height = Math.round(h * k)
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
  let q = 0.72
  let out = c.toDataURL('image/jpeg', q)
  while (out.length > 180_000 && q > 0.35) out = c.toDataURL('image/jpeg', (q -= 0.12))
  return out
}

// 글 속 주소는 누를 수 있게 (나들이 계획의 지도 주소)
function Lines({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} className="font-semibold text-white underline" href={part} target="_blank" rel="noreferrer">
            {part.includes('map.kakao.com') ? '지도 열기 ›' : part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  )
}

export default function App() {
  const [status, setStatus] = useState<Status>('connecting')
  const [talking, setTalking] = useState(false)
  const [heard, setHeard] = useState('') // 들은 말
  const [answer, setAnswer] = useState('') // TV 의 대답 (TV 가 소리로도 읽음)
  const [notes, setNotes] = useState<BuddyNote[]>(loadNotes) // TV 가 '내 폰으로 보내기'로 보낸 글 (새 글이 앞)
  const [showNotes, setShowNotes] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)   // 12/16 사용자: 받은 글 = 목록에서 골라 하나씩 (null = 목록)
  const [shot, setShot] = useState<{ id: string; title: string } | null>(null)   // TV 가 '사진을 찍어 주세요' 하고 부름 (도감)
  const file = useRef<HTMLInputElement | null>(null)
  const cam = useRef<HTMLInputElement | null>(null)   // 12/21 사용자: 누르면 카메라가 바로 (capture)
  const conn = useRef<ReturnType<typeof connect> | null>(null)
  const mic = useRef<{ stop(): void } | null>(null)
  // 받아쓰기를 못 쓰는 곳(폰에서 http 주소 등)이면 그 까닭을 버튼 안에 보여 줌
  const [noMic] = useState(cannotListen)
  const timers = useRef<{ delay?: ReturnType<typeof setTimeout>; every?: ReturnType<typeof setInterval> }>({})

  useEffect(() => {
    conn.current = connect(
      setStatus,
      (r: VoiceReply) => {
        setHeard(r.heard)
        setAnswer(r.say)
      },
      (n: BuddyNote) => {
        navigator.vibrate?.([30, 60, 30])
        setNotes((old) => {
          const next = [n, ...old.filter((x) => x.id !== n.id)].slice(0, 30)
          saveNotes(next)
          return next
        })
        setOpenId(n.id)   // 새 글은 바로 그 글을 펼침, ← 로 목록
        setShowNotes(true)
      },
      (r) => { navigator.vibrate?.([30, 60, 30]); setShot(r) },
      (id) => setShot((cur) => (cur && (!id || cur.id === id) ? null : cur)),   // TV 가 도감에서 나가면 카드도 닫힘
    )
    return () => conn.current?.close()
  }, [])

  // 12/21: 사진 요청 카드는 2분 지나면 저절로 닫힘 (TV 쪽 요청도 2분이면 끝)
  useEffect(() => {
    if (!shot) return
    const t = setTimeout(() => setShot(null), 120000)
    return () => clearTimeout(t)
  }, [shot])

  // 사진 고르기 → 줄여서 TV 의 '우리 집 동물 앨범'으로
  // 줄인 사진(data URL) → TV
  const sendSrc = async (src: string) => {
    setHeard('')
    setAnswer('사진을 보내는 중이에요…')
    setShot(null)
    const r = (await conn.current?.photo(src)) ?? 'closed'
    // 12/21: 끊겨 있어도 다시 붙는 대로 TV 가 받을 때까지 계속 보냄(최대 1분) → 실패는 1분 뒤에만
    setAnswer(r === 'got' ? 'TV가 사진을 받았어요.' : r === 'late' ? '1분 동안 보냈는데 TV가 받았다는 답이 없어요. TV 화면이 켜져 있고 주소의 방(room)이 같은지 확인해 주세요.' : '1분 동안 TV와 연결되지 않았어요. 인터넷을 확인하고 다시 찍어 주세요.')
  }
  const sendPhoto = async (f: File | undefined) => {
    camWait.current = 0
    if (!f) return
    setAnswer('사진을 받았어요. 보낼 준비 중이에요…')
    try {
      await sendSrc(await shrink(f))
    } catch {
      setAnswer('이 사진은 보낼 수 없어요. 다른 사진으로 해 보세요.')
    }
  }

  // 12/22 사용자 실제 폰: 카메라 앱으로 나갔다 오면 사진이 안 옴 → 폰 페이지 안에서 카메라를 띄워 찍음. 카메라를 못 쓰면(권한 거부 등) 예전처럼 카메라 앱
  const [camOn, setCamOn] = useState(false)
  const video = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const camStop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCamOn(false) }
  // 카메라 앱으로 나갔다 왔는데 사진이 안 들어오면(브라우저가 놓침) 그렇다고 알려 줌
  const camWait = useRef(0)
  const camApp = () => { camWait.current = Date.now(); setAnswer('카메라로 찍고 확인을 눌러 주세요.'); cam.current?.click() }
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible' || !camWait.current) return
      setTimeout(() => { if (camWait.current) { camWait.current = 0; setAnswer('사진이 안 들어왔어요. 다시 찍거나 앨범에서 골라 주세요.') } }, 4000)
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])
  const camStart = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { camApp(); return }
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      stream.current = st
      setCamOn(true)
    } catch {
      camApp()   // 권한 거부·카메라 없음 → 카메라 앱
    }
  }
  useEffect(() => {
    if (camOn && video.current && stream.current) { video.current.srcObject = stream.current; void video.current.play().catch(() => {}) }
  }, [camOn])
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), [])
  const snap = () => {
    const v = video.current
    try {
      const src = v ? shrinkVideo(v) : ''
      camStop()
      if (src) void sendSrc(src)
    } catch {
      setAnswer('화면이 아직 안 나왔어요. 잠깐 뒤 다시 눌러 주세요.')
    }
  }

  const send = (b: RemoteButton) => {
    if (conn.current?.press(b)) navigator.vibrate?.(12)
  }

  const stopRepeat = () => {
    clearTimeout(timers.current.delay)
    clearInterval(timers.current.every)
  }

  // 버튼 공통: 누르는 순간 한 번 보내고, 반복 버튼이면 꾹 누르는 동안 계속
  const press = (b: RemoteButton) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      send(b)
      if (REPEATABLE.includes(b)) {
        stopRepeat()
        timers.current.delay = setTimeout(() => {
          timers.current.every = setInterval(() => send(b), REPEAT_EVERY_MS)
        }, REPEAT_DELAY_MS)
      }
    },
    onPointerUp: stopRepeat,
    onPointerLeave: stopRepeat,
    onPointerCancel: stopRepeat,
  })

  // 말한 글자 → 중계 → TV. TV 가 음성 API 에 묻고, 실행하고, 대답을 소리로 읽고, voice.reply 로 돌려줌
  const sendVoice = (text: string, alts: string[] = []) => {
    setHeard(text)
    setAnswer(conn.current?.voice(text, alts) ? 'TV에 전하는 중…' : 'TV와 연결되지 않았어요.')
  }

  // 말하기: 누르고 있는 동안 듣고, 떼면 들은 말을 TV 로
  const stopTalk = () => {
    setTalking(false)
    mic.current?.stop()
    mic.current = null
  }
  // 12/10 사용자: 꾹 누르고 말하는데 혼자 풀림 → 손가락이 조금 움직여도 안 풀리게 이 버튼이 손가락을 붙잡음(pointer capture),
  // 버튼 밖으로 살짝 나가도 안 끊고(leave 무시), 화면 스크롤로 넘기지 않음(touch-none). 떼거나 취소될 때만 멈춤
  const talk = {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // 못 잡아도 동작은 같음
      }
      navigator.vibrate?.(20)
      if (noMic) {
        setAnswer(noMic)
        return
      }
      setTalking(true)
      setHeard('')
      setAnswer('')
      conn.current?.hearing('')
      mic.current = listen(
        sendVoice,
        (why) => {
          setTalking(false)
          setAnswer(why)
          conn.current?.hearing('', true)
        },
        (t) => {
          setHeard(t)
          conn.current?.hearing(t) // 12/14 사용자: 말하는 동안 TV 화면 아래 자막처럼 실시간으로
        },
        () => navigator.vibrate?.([30, 60, 30]), // 12/16: 마이크가 켜지면 '부르르' 두 번 = 이제 말하세요
      )
    },
    onPointerUp: stopTalk,
    onPointerCancel: stopTalk,
  }

  return (
    <main
      className="mx-auto flex h-dvh max-w-[430px] flex-col gap-[clamp(8px,2.4dvh,22px)] overflow-hidden px-5 pt-[calc(env(safe-area-inset-top)+clamp(8px,2dvh,16px))] pb-[calc(env(safe-area-inset-bottom)+clamp(10px,2.8dvh,24px))] [&>*]:shrink-0"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* 머리: 로고 + 이름 + 연결 점 */}
      <header className="flex items-center gap-1.5 border-b-[1.5px] border-line pb-3.5">
        <img className="h-5.5" src={LOGO_SRC} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
        <span className="text-[18px] font-bold tracking-[-0.3px]">{BRAND_NAME}</span>
        {/* 오른쪽 위 연결 점만 (12/15 사용자: 체크 아이콘·'연결됨' 글자 뺌. 점 색 = 연결 상태, 글자는 title·aria-label 로) */}
        <span className="ml-auto flex items-center" role="status" title={status === 'open' ? 'TV와 연결됨' : '연결 안 됨'} aria-label={status === 'open' ? 'TV와 연결됨' : '연결 안 됨'}>
          <span className={`size-1.5 rounded-full ${CONN_COLOR[status]}`} />
        </span>
      </header>

      {/* 12/21 사용자: '나만의 TV 리모컨' 글자 줄 뺌, 저장소 칩은 뒤로·홈 사이로(개수 숫자 없이 '저장소'만) */}
      <input
        ref={file}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void sendPhoto(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      <input
        ref={cam}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void sendPhoto(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {shot && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black px-6 text-center">
          <strong className="text-[28px] font-bold">TV가 사진을 부탁해요</strong>
          <span className="text-[22px] text-white/85">도감에 넣을 꽃이나 동물을 찍어 주세요.</span>
          <button className="h-[120px] w-full max-w-[320px] rounded-[20px] bg-accent text-[30px] font-bold active:bg-accent-press" onClick={() => void camStart()}>찍기</button>
          <button className="rounded-full bg-chip px-6 py-3 text-[18px] font-semibold" onClick={() => file.current?.click()}>앨범에서 고르기</button>
          <button className="text-[16px] text-white/60 underline" onClick={() => { conn.current?.shotDone(shot.id); setShot(null) }}>나중에</button>
        </div>
      )}
      {camOn && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black">
          <video ref={video} className="min-h-0 flex-1 object-cover" playsInline muted autoPlay />
          <div className="flex items-center justify-around gap-4 px-6 py-6">
            <button className="rounded-full bg-chip px-6 py-4 text-[20px] font-semibold" onClick={camStop}>취소</button>
            <button aria-label="찍기" className="size-[96px] rounded-full border-[6px] border-white bg-accent active:bg-accent-press" onClick={snap} />
            <span className="w-[88px]" />
          </div>
        </div>
      )}
      {/* 눌러서 말하기 */}
      <button
        className={`flex h-[clamp(132px,24dvh,190px)] touch-none flex-col items-center justify-center gap-1 rounded-[20px] px-4 transition-[background-color,scale] duration-[120ms] active:scale-[0.98] active:bg-accent-press ${
          talking ? 'scale-[0.98] bg-accent-press' : 'bg-accent'
        }`}
        {...talk}
      >
        <span className="scale-125"><MicIcon /></span>
        <strong className="mt-2 text-[21px] font-bold">{talking ? '듣고 있어요…' : '눌러서 말하기'}</strong>
        {/* 들은 말 · TV 대답 (TV 는 대답을 소리로도 읽음). 버튼 안에 둬서 화면 높이가 안 바뀜 */}
        <small className="line-clamp-2 text-center text-[15px] leading-snug text-sub" aria-live="polite">
          {heard || answer ? (
            <>
              {heard && `“${heard}” `}
              {answer && <b className="font-semibold text-white">{answer}</b>}
            </>
          ) : null /* 12/21 사용자: 예시 말 안내 문구 뺌 */}
        </small>
      </button>

      {/* 뒤로·홈 (피그마 최신 판: 방향키 위 양쪽) */}
      <section className="flex items-center justify-between">
        <button className={PILL} {...press('back')}>
          뒤로
        </button>
        {/* 12/21 사용자: 줄엔 '저장소' 하나만, 사진 '찍기'(카메라 바로)·'앨범'은 저장소 안에 */}
        <button
          className="rounded-full bg-chip px-4 py-2 text-[15px] font-semibold active:bg-chip-press"
          onClick={() => { setOpenId(null); setShowNotes(true) }}
        >
          저장소
        </button>
        <button className={PILL} {...press('home')}>
          홈
        </button>
      </section>

      {/* 방향키: 원 안에 45° 돌린 2×2 칸 → 위·오른쪽·왼쪽·아래 네 조각 */}
      {/* 남는 높이를 다 쓰고, 방향키 원은 그 칸의 가로·세로 중 작은 쪽에 맞춤 (어느 폰이든 스크롤 없이 한 화면) */}
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        <section className="relative size-dpad overflow-hidden rounded-full" aria-label="방향키">
          <div className="absolute inset-0 grid rotate-45 grid-cols-2 grid-rows-2 gap-2.5">
            <button className={QUAD} aria-label="위" {...press('up')}>
              <Triangle dir="up" />
            </button>
            <button className={QUAD} aria-label="오른쪽" {...press('right')}>
              <Triangle dir="right" />
            </button>
            <button className={QUAD} aria-label="왼쪽" {...press('left')}>
              <Triangle dir="left" />
            </button>
            <button className={QUAD} aria-label="아래" {...press('down')}>
              <Triangle dir="down" />
            </button>
          </div>
          <button
            className="absolute top-1/2 left-1/2 size-ok -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent text-[19px] font-bold shadow-[0_0_0_12px_var(--color-bg)] transition-colors duration-100 active:bg-accent-press"
            {...press('ok')}
          >
            확인
          </button>
        </section>
      </div>

      {/* 음량·채널 */}
      <section className="mt-1.5 grid grid-cols-2 gap-3.5">
        <div className={ROCKER}>
          <span className="text-[15px] font-semibold">음량</span>
          <div className="flex w-full justify-around">
            <button className={PAIR_BTN} aria-label="음량 올리기" {...press('vol_up')}>
              <PlusIcon />
            </button>
            <button className={PAIR_BTN} aria-label="음량 내리기" {...press('vol_down')}>
              <MinusIcon />
            </button>
          </div>
        </div>
        <div className={ROCKER}>
          <span className="text-[15px] font-semibold">채널</span>
          <div className="flex w-full justify-around">
            <button className={PAIR_BTN} aria-label="채널 올리기" {...press('ch_up')}>
              <Triangle dir="up" size={28} />
            </button>
            <button className={PAIR_BTN} aria-label="채널 내리기" {...press('ch_down')}>
              <Triangle dir="down" size={28} />
            </button>
          </div>
        </div>
      </section>
      {/* TV 가 'LG 버디로 내 폰에 보내기'로 보낸 글 (장보기 목록·나들이 계획·공연 일정). 새 글이 오면 저절로 열림 */}
      {showNotes && (
        <div className="fixed inset-0 z-10 flex flex-col bg-bg px-5 pt-[calc(env(safe-area-inset-top)+16px)] pb-[calc(env(safe-area-inset-bottom)+16px)]">
          {(() => {
            const cur = notes.find((x) => x.id === openId)
            if (cur) return (
              <>
                <div className="flex items-center gap-2 border-b-[1.5px] border-line pb-3.5">
                  <button className="-ml-1 rounded-full px-2 py-1 text-[16px] font-semibold text-sub active:bg-chip" onClick={() => setOpenId(null)}>← 저장소</button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto py-3">
                  <article className="overflow-hidden rounded-2xl bg-panel p-4">
                    {cur.card ? <NoteCard id={cur.id} card={cur.card} /> : (
                      <>
                        <h2 className="mb-1.5 text-[17px] font-bold">{cur.title}</h2>
                        <p className="text-[16px] leading-relaxed break-words whitespace-pre-line"><Lines text={cur.text} /></p>
                      </>
                    )}
                  </article>
                </div>
              </>
            )
            return (
              <>
                <div className="flex items-center gap-2 border-b-[1.5px] border-line pb-3.5">
                  <strong className="text-[18px] font-bold">저장소</strong>
                  <button className="ml-auto rounded-full bg-chip px-3 py-1.5 text-[13px] font-semibold active:bg-chip-press" onClick={() => cam.current?.click()}>찍기</button>
                  <button className="rounded-full bg-chip px-3 py-1.5 text-[13px] font-semibold active:bg-chip-press" onClick={() => file.current?.click()}>앨범</button>
                  {notes.length > 0 && <button className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-sub active:bg-chip" onClick={() => { setNotes([]); saveNotes([]) }}>모두 지우기</button>}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto py-3">
                  <div className="mb-2 text-[14px] text-sub">TV에서 보낸 정보 {notes.length}개</div>
                  {notes.length === 0 && <p className="py-6 text-center text-[15px] text-sub">TV에서 ‘내 폰으로 보내기’를 누르면 여기에 모여요.</p>}
                  {notes.map((n, i) => {
                    const c = n.card, img = c && 'img' in c ? c.img : undefined
                    const kind = !c ? '글' : c.kind === 'recipe' ? '레시피' : c.kind === 'trip' ? '여행 계획' : '예매·예약'
                    return (
                      <button key={n.id} className="mb-2.5 flex w-full items-center gap-3 rounded-2xl bg-chip p-3 text-left active:bg-chip-press" onClick={() => setOpenId(n.id)}>
                        <div className="h-14 w-14 shrink-0 rounded-xl bg-panel bg-cover bg-center" style={img ? { backgroundImage: `url('${img.replace(/'/g, '%27')}')` } : undefined} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-sub">{kind}{i === 0 ? ' · 새 글' : ''}</div>
                          <div className="truncate text-[16px] font-bold">{c ? c.title : n.title}</div>
                        </div>
                        <span className="text-[20px] text-sub">›</span>
                      </button>
                    )
                  })}
                </div>
              </>
            )
          })()}
          <button className="h-14 rounded-full bg-accent text-[17px] font-bold active:bg-accent-press" onClick={() => setShowNotes(false)}>
            닫기
          </button>
        </div>
      )}
    </main>
  )
}
