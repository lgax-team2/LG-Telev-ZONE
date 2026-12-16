// 12/16 오프닝: 레트로 TV 켜짐(흰 점 → 가로줄 → 화면 펼침) → 테레비:ZONE 빛줄기 한 번·별 반짝 → 이지 TV 홈.
// 약 4초. 아무 버튼·말·클릭 = 바로 건너뜀. 윈도우 '애니메이션 효과' 꺼진 PC(시연 PC 포함)에서도 보이게 움직임 줄이기 설정은 따르지 않음 (짧고 깜빡임 없음).
// 시안(st.op): 1 = 키 비주얼 사진 · 2 = 안방 브라운관 · 3 = 방송 시작 화면 · 4 = 채널 다이얼. 고르는 법 = 주소 #op2 / ?op=2, 진행자 Shift+O = 다음 시안으로 다시 보기
import { useEffect,useState } from 'react'
import { pic } from '../data/pics.ts'
import { useTv } from '../lib/context.ts'

export const OPENING_MS = 4300
export const OPENING_KINDS = 4

function Star({ x, y, size, delay }: { x: number | string; y: number | string; size: number; delay: number }) {
  return (
    <svg className="op-star" viewBox="-50 -50 100 100" width={size} height={size}
      style={{ left: typeof x === 'number' ? `${x}%` : x, top: typeof y === 'number' ? `${y}%` : y, animationDelay: `${delay}s` }}>
      <path d="M0-50C3-12 12-3 50 0 12 3 3 12 0 50-3 12-12 3-50 0-12-3-3-12 0-50Z" fill="#fff" />
    </svg>
  )
}

// 글자 로고 (시안 2~4). 사진 속 로고처럼 노랑·굵게·살짝 기울임
function Logo({ size = 150 }: { size?: number }) {
  return (
    <div className="op-logo" style={{ fontSize: size }}>
      테레비<span className="op-colon">:</span>ZONE
      <Star x="96%" y="8%" size={size * 0.7} delay={1.2} />
      <Star x="2%" y="92%" size={size * 0.5} delay={1.65} />
    </div>
  )
}

// 켜지는 화면 (점 → 줄 → 펼침 + 빛줄기 + 주사선). 시안마다 안에 든 그림만 다름
function Tube({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`op-tube ${className}`}>
      <div className="op-screen">
        {children}
        <div className="op-sweep" />
        <div className="op-scan" />
      </div>
      <div className="op-dot" />
    </div>
  )
}

function Photo() {
  return (
    <Tube className="op-full">
      <div className="op-art">
        <img alt="테레비:ZONE" src={pic('opening')} />
        <Star x={83.2} y={29.4} size={120} delay={1.2} />
        <Star x={17.7} y={80.4} size={96} delay={1.65} />
      </div>
    </Tube>
  )
}

const KNOB_TICKS = Array.from({ length: 12 }, (_, i) => i * 30)

function Knob({ size }: { size: number }) {
  return (
    <div className="op-knob" style={{ width: size, height: size }}>
      {KNOB_TICKS.map(a => <i key={a} style={{ transform: `rotate(${a}deg) translateY(${-size / 2 + 8}px)` }} />)}
      <b />
    </div>
  )
}

// 2 안방 브라운관: 벽지·나무 TV 장 속 볼록한 화면이 켜짐
function Room() {
  return (
    <div className="op-room">
      <div className="op-stage">
        <div className="op-ears"><i /><i /></div>
        <div className="op-cab">
          <Tube className="op-crt">
            <div className="op-crt-in">
              <Logo size={128} />
              <div className="op-sub">취향을 편성하는 나만의 방송국</div>
            </div>
          </Tube>
          <div className="op-side">
            <Knob size={150} />
            <Knob size={110} />
            <div className="op-grille" />
            <div className="op-plate">테레비</div>
          </div>
        </div>
        <div className="op-legs"><i /><i /></div>
      </div>
    </div>
  )
}

const BARS = ['#bfbfbf', '#bfbf00', '#00bfbf', '#00bf00', '#bf00bf', '#bf0000', '#0000bf']
const DAYS = '일월화수목금토'

// 3 방송 시작: 조정 화면(색 막대) 위에 오늘 날짜·시각과 로고
function Bars() {
  const [d] = useState(() => new Date())
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0')
  const when = `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]}) ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${m}`
  return (
    <Tube className="op-full">
      <div className="op-bars">
        {BARS.map(c => <i key={c} style={{ background: c }} />)}
        <div className="op-bars-low">{BARS.slice().reverse().map(c => <i key={c} style={{ background: c }} />)}</div>
        <div className="op-stage">
          <div className="op-card">
            <div className="op-onair">● 방송 시작</div>
            <Logo size={140} />
            <div className="op-sub">오늘의 편성을 시작합니다 · {when}</div>
          </div>
        </div>
      </div>
    </Tube>
  )
}

const DIAL = ['2', '4', '5', '6', '7', '9', '11', '13', 'Z']

// 4 채널 다이얼: 다이얼이 딸깍딸깍 돌다 'Z'(ZONE)에 멈춤
function Dial() {
  return (
    <Tube className="op-full">
      <div className="op-night">
        <div className="op-stage">
          <div className="op-dial">
            {DIAL.map((n, i) => (
              <span key={n} className={n === 'Z' ? 'op-z' : ''} style={{ transform: `rotate(${i * 40}deg) translateY(-230px) rotate(${-i * 40}deg)` }}>{n}</span>
            ))}
            <div className="op-dial-knob"><b /></div>
          </div>
          <div className="op-dial-text">
            <Logo size={136} />
            <div className="op-sub">채널을 돌리지 않아도, 좋아하는 방송이 나와요</div>
          </div>
        </div>
      </div>
    </Tube>
  )
}

const KINDS = [Photo, Room, Bars, Dial]

export default function Opening({ kind = 1 }: { kind?: number }) {
  const { tv } = useTv()
  useEffect(() => {
    const t = setTimeout(() => tv.opening(false), OPENING_MS)
    return () => clearTimeout(t)
  }, [tv, kind])
  const View = KINDS[kind - 1] || Photo
  return (
    <div key={kind} className="op-root" onClick={() => tv.opening(false)} role="presentation">
      <View />
      <div className="op-skip">아무 버튼이나 누르면 바로 시작해요</div>
    </div>
  )
}
