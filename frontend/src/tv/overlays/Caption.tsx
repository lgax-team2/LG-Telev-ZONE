// 말로 물었을 때 '내가 한 말 + 대답' 자막 (8초, 옛 flows.js cap). 지우는 건 state/tv.js
export default function Caption({ cap, left = false }: { cap: { heard: string; say: string }; left?: boolean }) {
  return (
    <div className={`absolute top-12 z-50 whitespace-normal rounded-3xl bg-[rgba(11,17,32,.86)] px-9 py-5 text-center text-white ${left ? 'left-20 w-[calc(100%-1020px)]' : 'left-1/2 w-[1500px] max-w-[calc(100%-160px)] -translate-x-1/2'}`}>
      {cap.heard && <div className="text-[28px] text-dim">“{cap.heard}”</div>}
      {cap.say && <div className="mt-2 text-[34px] font-semibold leading-[1.35]">{cap.say}</div>}
    </div>
  )
}
