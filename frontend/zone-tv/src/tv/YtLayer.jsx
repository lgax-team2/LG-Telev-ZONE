import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useTv } from './context.js'
import { sync, ytStore } from './yt.js'

// TV 맨 아래 층의 유튜브 자리 (#yt). 03·10 화면에서 대체 영상이 있으면 보임. 영상이 돌면 위 화면은 그림 대신 비워 둠
export default function YtLayer({ video }) {
  const { st } = useTv()
  const box = useRef(null), host = useRef(null)
  useSyncExternalStore(ytStore.subscribe, ytStore.get)
  useEffect(() => { sync(video, host.current) }, [video, st])
  return (
    <div id="yt" ref={box} className="absolute left-0 top-0 h-[1080px] w-[1920px] bg-black" style={{ display: video ? 'block' : 'none' }}>
      <div ref={host} className="h-[1080px] w-[1920px]" />
    </div>
  )
}
