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
    // 12/16: 판이 16:9 가 아닐 때(맥북 16:10 = 위아래, 넓은 창 = 양옆) 영상 안 검은 띠가 안 생기게 16:9 영상을 판에 꽉 차게 키우고 가운데 맞춤 (가장자리 조금 잘림)
    <div id="yt" ref={box} className="absolute inset-0 overflow-hidden bg-black [container-type:size]" style={{ display: video ? 'block' : 'none' }}>
      <div ref={host} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 [&_iframe]:pointer-events-none [&_iframe]:h-full [&_iframe]:w-full" style={{ width: 'max(100cqw, 177.78cqh)', height: 'max(100cqh, 56.25cqw)' }} />
    </div>
  )
}
