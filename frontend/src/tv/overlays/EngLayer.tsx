// 하루표 채널 안내 · 진행자용 빨리 감기 · 처음 편성을 기다리는 화면.
import { SHADE_TOP,T } from '../components/kit.tsx'
import { ENG,ffView } from '../state/eng.ts'

function ChannelBand({ o }) {
  return <>
    <div className={SHADE_TOP} />
    <div className="absolute inset-x-[72px] top-14 flex items-start justify-between gap-10">
      <div className="glass flex min-w-0 max-w-[70%] flex-col gap-2 px-8 py-4">
        <T px={72} cls="b">{o.head || (o.n ? `CH ${o.n}` : o.name)}</T>
        <T px={34} cls="b" className="truncate">{o.title}</T>
        <T px={28} cls="gsub" className="truncate">{`${o.time}${o.next ? ' · 다음 ' + o.next : ''}`}</T>
      </div>
      <div className="glass flex h-[110px] min-w-[240px] items-center justify-center px-9 text-[48px] font-bold text-white">{o.lg ? '무료 · 광고' : o.name}</div>
    </div>
  </>
}

function FastForward({ ff }) {
  const v = ffView(ff)
  const col = (head, rows) => <div className="flex min-w-0 flex-1 flex-col gap-6 rounded-3xl bg-[#262a33] p-9">
    <T px={34} cls="b">{head}</T>
    {rows.map((r, i) => <div key={i} className="flex items-center gap-8">
      <T px={28} cls="d">{r.hm}</T>
      <T px={32} cls={r.nu ? 'b' : ''} className="min-w-0 truncate">{r.n}</T>
      {r.nu && <span className="ml-auto shrink-0 rounded-full bg-toast px-6 py-1 text-[28px] text-[#1f4f8f]">새로</span>}
    </div>)}
  </div>
  return <div className="absolute inset-0 z-[6] flex flex-col gap-6 bg-[#0b0d12] px-[72px] py-[70px]">
    <T px={30} cls="m">{`시연용 빨리 감기 · ${v.days}일 뒤`}</T>
    <T px={46} cls="b">{`${v.days}일 동안 보신 걸 반영해 오늘 편성이 이렇게 바뀌었어요`}</T>
    <T px={28} cls="d">{`자주 보신 방송: ${v.fav}`}</T>
    <div className="mt-2 flex min-h-0 flex-1 gap-14">{col(v.beforeHead, v.before)}{col(`${v.days}일 보신 뒤`, v.after)}</div>
    <T px={30} cls="d">{`나의 ZONE 순서  전: ${v.zBefore}`}</T>
    <T px={30} cls="b">{`나의 ZONE 순서  뒤: ${v.zAfter}`}</T>
    <T px={30} cls="m" className="mt-10">확인: 바뀐 편성으로 보기 · 뒤로: 닫기 (진행자: Shift+R 되돌리기)</T>
  </div>
}

export function EngBand({ st }) {
  return <>{st.engOsd && st.s === 's03' && <ChannelBand o={st.engOsd} />}{st.ff && <FastForward ff={st.ff} />}</>
}
export function EngWait({ st }) {
  if (!(st.fresh && ENG.waiting && st.s === 's03')) return null
  return <div className="absolute inset-0 flex items-center justify-center bg-[#0B1120] text-[44px] font-semibold text-white">고르신 취향으로 오늘 편성을 만들고 있어요…</div>
}
