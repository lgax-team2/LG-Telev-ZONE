// 음량 · 채널 알림 (옛 osdHtml). 채널 알림은 시청 화면(03)에서만
import { SHADE_TOP,T } from '../components/kit.tsx'

const BG = 'rgba(20,22,27,.92)'

export default function Osd({ st }) {
  const o = st.osd
  if (!o || (o.kind === 'ch' && st.s !== 's03')) return null
  if (o.kind === 'vol') return (
    // 12/15 반응형: 오른쪽 끝에 붙음
    <div className="absolute right-20 top-[300px] flex h-[480px] w-[200px] flex-col items-center rounded-3xl pt-[30px] text-white" style={{ background: BG }}>
      <div className="text-[30px] font-semibold leading-[1.19]">음량</div>
      <div className="relative mt-6 h-[300px] w-12 overflow-hidden rounded-3xl bg-[#3a3f49]">
        <div className="absolute bottom-0 left-0 w-12 bg-[#f4f5f7]" style={{ height: st.vol * 3, transition: 'height .2s ease-out' }} />
      </div>
      <div className="mt-3 text-[44px] font-bold leading-[1.19]">{st.vol}</div>
    </div>
  )
  return (
    <>
      <div className={SHADE_TOP} />
      <div className="glass absolute left-[72px] top-[140px] flex max-w-[70%] flex-col gap-3 px-8 py-5">
        <div className="flex items-center gap-10">
          <T px={56} cls="b">CH {o.n}</T>
          <div className="flex min-w-0 flex-col gap-1">
            <T px={30} cls="gsub">{o.station || ''}</T>
            <T px={34} cls="b" className="truncate">{o.title}</T>
          </div>
        </div>
        <T px={28} cls="gsub">{o.note || '직접 돌린 채널이에요'}</T>
      </div>
    </>
  )
}
