import { useLayoutEffect, useRef, useState } from 'react'

// 1920×1080 TV 화면을 창에 꽉 차게(16:9 유지) 줄임. 남는 곳은 검정.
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
  return (
    <div className="relative mx-auto overflow-hidden" style={{ width: box.w, height: box.h, marginTop: box.top }}>
      <div id="tv" ref={ref} className="absolute left-0 top-0 h-[1080px] w-[1920px] origin-top-left overflow-hidden bg-tv" style={scale}>
        {children}
      </div>
    </div>
  )
}
