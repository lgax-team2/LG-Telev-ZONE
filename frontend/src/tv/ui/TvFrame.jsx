import { useLayoutEffect, useRef, useState } from 'react'

// 1920×1080 TV 화면을 크롬 창에 검은 띠 없이 꽉 채움 (12/15 사용자: 가로·세로를 따로 늘려 딱 맞춤, 잘리는 곳 없음).
// 창 비율이 16:9 에서 멀면 글자·동그라미가 조금 납작/홀쭉해짐. 실제 TV(16:9)에서는 1:1.
// 가로·세로 배율이 달라 zoom 은 못 쓰고 transform scale(가로, 세로)
export default function TvFrame({ children }) {
  const [box, setBox] = useState({ sx: 1, sy: 1 })
  const ref = useRef(null)
  useLayoutEffect(() => {
    const fit = () => setBox({ sx: innerWidth / 1920, sy: innerHeight / 1080 })
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  return (
    <div className="relative h-screen w-screen overflow-hidden">
      <div id="tv" ref={ref} className="absolute left-0 top-0 h-[1080px] w-[1920px] origin-top-left overflow-hidden bg-tv" style={{ transform: `scale(${box.sx}, ${box.sy})` }}>
        {children}
      </div>
    </div>
  )
}
