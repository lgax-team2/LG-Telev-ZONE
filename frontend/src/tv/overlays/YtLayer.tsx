import { useEffect,useRef,useSyncExternalStore } from 'react'
import { useTv } from '../lib/context.ts'
import { sync,ytStore } from '../lib/yt.ts'

// TV 맨 아래 층의 유튜브 자리 (#yt). 03·10 화면에서 대체 영상이 있으면 보임. 영상이 돌면 위 화면은 그림 대신 비워 둠
export default function YtLayer({ video }) {
  const { st } = useTv()
  const box = useRef(null), host = useRef(null)
  useSyncExternalStore(ytStore.subscribe, ytStore.get)
  useEffect(() => { sync(video, host.current) }, [video, st])
  return (
    <div id="yt" ref={box} className="absolute inset-0 bg-black" style={{ display: video ? 'block' : 'none' }}>
      <div ref={host} className="h-full w-full [&_iframe]:h-full [&_iframe]:w-full" />
    </div>
  )
}
