// 화면 오른쪽 위 안내 한 줄 (옛 .toast). 5초 뒤 지우는 건 state/tv.js
// left = 오른쪽에 판이 열려 있을 때 왼쪽으로 · under = 판 아래에 깔리는 같은 글 (읽는 프로그램에는 안 보임)
export default function Toast({ text, left = false, under = false }: { text: string; left?: boolean; under?: boolean }) {
  return (
    <div {...(under ? { 'aria-hidden': true } : { role: 'status' })} className={`absolute ${left ? 'left-[72px]' : 'right-[72px]'} top-[150px] max-w-[760px] whitespace-normal rounded-2xl bg-toast px-7 py-5 text-[28px] font-semibold text-[#111]`}>
      {text}
    </div>
  )
}
