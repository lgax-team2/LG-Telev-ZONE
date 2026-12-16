import type { ReactNode } from "react"
import { useLayoutEffect,useState } from 'react'

// TV 판 = 크롬 창 전체 (12/15 사용자: 늘려서 찌그러뜨리지 말고 반응형).
// 배율은 하나(창에 1920×1080 이 다 들어가는 크기)라 글자·동그라미 모양 그대로. 판 크기는 창 비율대로 1920×1080 보다 넓거나 높아짐.
// children = 판 전체를 쓰는 화면과 겹침 요소
// zoom 이 되는 브라우저는 zoom (최종 크기로 다시 그려 글자가 선명함), 아니면 transform
const ZOOM_OK = typeof CSS !== 'undefined' && CSS.supports && CSS.supports('zoom', '0.5')
const measure = () => {
  const w = typeof innerWidth === 'number' && innerWidth > 0 ? innerWidth : 1920, h = typeof innerHeight === 'number' && innerHeight > 0 ? innerHeight : 1080
  const s = Math.min(w / 1920, h / 1080)
  return { s, W: Math.max(1920, Math.round(w / s)), H: Math.max(1080, Math.round(h / s)) }
}

export default function TvFrame({ dark = false, children }: { dark?: boolean; children?: ReactNode }) {
  const [box, setBox] = useState(measure)
  useLayoutEffect(() => {
    const fit = () => setBox(measure())
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  const { s, W, H } = box
  const scale = ZOOM_OK ? { zoom: s } : { transform: `scale(${s})` }
  return (
    <div className="fixed inset-0 overflow-hidden">
      <div id="tv" className={`absolute left-0 top-0 origin-top-left overflow-hidden ${dark ? 'bg-black' : 'bg-tv'}`} style={{ width: W, height: H, ...scale }}>
        {children}
      </div>
    </div>
  )
}
