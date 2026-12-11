// 화면 오른쪽 위 안내 한 줄 (옛 .toast). 5초 뒤 지우는 건 state/tv.js
export default function Toast({ text }) {
  return (
    <div role="status" className="absolute right-[72px] top-[150px] max-w-[760px] whitespace-normal rounded-2xl bg-toast px-7 py-5 text-[28px] font-semibold text-[#111]">
      {text}
    </div>
  )
}
