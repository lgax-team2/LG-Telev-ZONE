// 12/16 오프닝: 레트로 TV 켜짐(흰 점 → 가로줄 → 화면 펼침) → 테레비:ZONE 그림에 빛줄기 한 번·별 반짝 → 이지 TV 홈.
// 약 4초. 아무 버튼·말·클릭 = 바로 건너뜀. 윈도우 '애니메이션 효과' 꺼진 PC(시연 PC 포함)에서도 보이게 움직임 줄이기 설정은 따르지 않음 (짧고 깜빡임 없음).
// 그림(public/img/opening.webp)은 로고가 박힌 한 장이라 글자만 따로 빛나게는 못 함 → 화면을 쓰는 빛줄기 + 그림 속 별 자리에 반짝임.
import { useEffect } from 'react'
import { pic } from '../data/pics.ts'
import { useTv } from '../lib/context.ts'

export const OPENING_MS = 4300

// 그림(1920×1080) 속 별 두 개 자리 (%)
const STARS: [number, number, number, number][] = [[83.2, 29.4, 120, 1.2], [17.7, 80.4, 96, 1.65]]

function Star({ x, y, size, delay }: { x: number; y: number; size: number; delay: number }) {
  return (
    <svg className="op-star" viewBox="-50 -50 100 100" width={size} height={size}
      style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${delay}s` }}>
      <path d="M0-50C3-12 12-3 50 0 12 3 3 12 0 50-3 12-12 3-50 0-12-3-3-12 0-50Z" fill="#fff" />
    </svg>
  )
}

export default function Opening() {
  const { tv } = useTv()
  useEffect(() => {
    const t = setTimeout(() => tv.opening(false), OPENING_MS)
    return () => clearTimeout(t)
  }, [tv])
  return (
    <div className="op-root" onClick={() => tv.opening(false)} role="presentation">
      <div className="op-screen">
        <div className="op-art">
          <img alt="테레비:ZONE" src={pic('opening')} />
          <div className="op-sweep" />
          {STARS.map(([x, y, s, d], i) => <Star key={i} x={x} y={y} size={s} delay={d} />)}
        </div>
        <div className="op-scan" />
      </div>
      <div className="op-dot" />
      <div className="op-skip">아무 버튼이나 누르면 바로 시작해요</div>
    </div>
  )
}
