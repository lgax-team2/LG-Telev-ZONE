import { useLayoutEffect, useRef, useState } from 'react'

// 1920×1080 TV 화면을 창에 맞게(16:9 유지) 줄임. 남는 곳(맥북 16:10 위아래 등)은 화면 바탕색으로 이어 채움 (12/15 사용자: 어떤 비율이든 꽉 차 보이게)
// zoom 이 되는 브라우저는 zoom (최종 크기로 다시 그려 글자가 선명함, 옛 화면 12/11 결정), 아니면 transform
const ZOOM_OK = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('zoom', '0.5')

export default function TvFrame({ children }) {
  const [box, setBox] = useState({ w: 1920, h: 1080, s: 1, top: 0 })
  const ref = useRef(null)
  useLayoutEffect(() => {
    const fit = () => {
      const W = Math.floor(Math.min(innerWidth, (innerHeight * 16) / 9)), s = W / 1920, H = Math.floor(1080 * s)
      setBox({ w: W, h: H, s, top: Math.max(0, Math.floor((innerHeight - H) / 2)) })
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  const scale = ZOOM_OK ? { zoom: box.s } : { transform: `scale(${box.s})` }
  // 남는 띠(맥북 16:10 위아래 등) = 화면 가장자리를 거울처럼 비춰 이어 붙이고(크롬·사파리 box-reflect) 흐리게 덮음 → 꽉 차 보임. 화면은 안 늘리고 안 자름
  const tall = innerHeight > box.h + 1, wide = innerWidth > box.w + 1
  const left = Math.max(0, Math.floor((innerWidth - box.w) / 2)), haze = { backdropFilter: 'blur(18px) brightness(.75)', WebkitBackdropFilter: 'blur(18px) brightness(.75)' }
  const bars = tall ? [{ left: 0, top: 0, width: '100%', height: box.top }, { left: 0, top: box.top + box.h, width: '100%', bottom: 0 }]
    : wide ? [{ left: 0, top: 0, height: '100%', width: left }, { left: left + box.w, top: 0, height: '100%', right: 0 }] : []
  return (
    <div className="fixed inset-0 overflow-hidden bg-tv">
      <div className="relative mx-auto" style={{ width: box.w, height: box.h, marginTop: box.top, WebkitBoxReflect: tall ? 'above 0' : wide ? 'left 0' : undefined }}>
        <div className="relative overflow-hidden" style={{ width: box.w, height: box.h, WebkitBoxReflect: tall ? 'below 0' : wide ? 'right 0' : undefined }}>
          <div id="tv" ref={ref} className="absolute left-0 top-0 h-[1080px] w-[1920px] origin-top-left overflow-hidden bg-tv" style={scale}>
            {children}
          </div>
        </div>
      </div>
      {bars.map((b, i) => <div key={i} className="pointer-events-none absolute" style={{ ...b, ...haze }} />)}
    </div>
  )
}
