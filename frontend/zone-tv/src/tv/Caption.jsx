// 말로 물었을 때 '내가 한 말 + 대답' 자막 (8초, 옛 flows.js cap). 지우는 건 state/tv.js
export default function Caption({ cap }) {
  return (
    <div className="absolute left-[210px] top-[48px] z-50 w-[1500px] whitespace-normal rounded-3xl bg-[rgba(11,17,32,.86)] px-9 py-5 text-center text-white">
      {cap.heard && <div className="text-[28px] text-dim">“{cap.heard}”</div>}
      {cap.say && <div className="mt-2 text-[34px] font-semibold leading-[1.35]">{cap.say}</div>}
    </div>
  )
}
