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

// 12/16 '써 볼수록 바뀌는 하루표' (진행자 Shift+F): 날짜가 1일째 → 4일째 → 8일째로 넘어가며 오늘 편성 칸이 바뀌는 판.
// 바뀐 칸은 '새로' + 왼쪽 색 띠, 자주 본 방송은 ♥ 표시(색만으로 뜻을 전하지 않음). 오른쪽 = 그날까지 자주 본 방송 순위·처음 날과 달라진 칸 수
function FastForward({ ff }) {
  const v = ffView(ff)
  return <div className="absolute inset-0 z-[6] flex flex-col bg-[#0b0d12] px-[96px] pb-[56px] pt-[60px]">
    <div className="flex items-center gap-5">
      {v.steps.map((t, i) => <div key={t} className="flex items-center gap-5">
        <div className={`rounded-full px-7 py-2 text-[30px] font-bold ${i === v.idx ? 'bg-white text-[#0b0d12]' : i < v.idx ? 'bg-[#3a4152] text-white' : 'border-2 border-[#3a4152] text-[#8a93a6]'}`}>{t}</div>
        {i < v.steps.length - 1 && <div className={`h-[4px] w-[90px] ${i < v.idx ? 'bg-white' : 'bg-[#3a4152]'}`} />}
      </div>)}
      <T px={28} cls="d" className="ml-auto">시연용 · 가상 시청 기록 (저장 안 함)</T>
    </div>
    <div key={v.idx} className="mt-10 flex min-h-0 flex-1 gap-16" style={{ animation: 'ff-in .45s ease-out' }}>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline gap-6"><T px={64} cls="b">{v.date}</T><T px={40} cls="m">{v.dayNo} 오늘 편성</T></div>
        <T px={30} cls="d" className="mt-3">{v.seen}</T>
        <div className="mt-8 flex flex-col gap-4">
          {v.rows.map((r, i) => <div key={i} className={`flex h-[84px] items-center gap-8 rounded-2xl px-8 ${r.nu ? 'bg-[#22324a] shadow-[inset_8px_0_0_#7cc4ff]' : 'bg-[#1a1d25]'}`} style={r.nu ? { animation: `ff-in .5s ease-out ${0.15 * i}s both` } : undefined}>
            <T px={30} cls="d" className="w-[110px] shrink-0">{r.hm}</T>
            <T px={36} cls={r.nu ? 'b' : ''} className="min-w-0 flex-1 truncate">{r.n}</T>
            {r.mine && <span className="shrink-0 text-[30px] text-[#ff8fa3]">♥ 자주 보신 방송</span>}
            {r.nu && <span className="shrink-0 rounded-full bg-toast px-6 py-1 text-[28px] font-semibold text-[#1f4f8f]">새로</span>}
          </div>)}
        </div>
      </div>
      <div className="flex w-[560px] shrink-0 flex-col gap-5 rounded-3xl bg-[#1a1d25] p-12">
        <T px={32} cls="b">자주 보신 방송</T>
        {v.rank.length ? v.rank.map((r, i) => <div key={r.n} className="flex flex-col" style={{ animation: `ff-in .5s ease-out ${0.1 * i}s both` }}>
          <div className="flex items-center gap-5">
            <T px={30} cls="d" className="w-8 shrink-0">{i + 1}</T>
            <T px={32} className="min-w-0 flex-1 truncate">{r.n}</T>
            <T px={28} cls="m" className="shrink-0">{`${r.times}번 봄`}</T>
          </div>
          <span className={`pl-[52px] text-[28px] ${r.on ? 'text-[#ff8fa3]' : 'text-[#8a8f99]'}`}>{r.on ? `♥ 오늘 ${r.hm} 편성에 넣음` : '오늘 편성엔 안 들어갔어요'}</span>
        </div>) : <T px={30} cls="d">아직 없어요. 보실수록 여기에 쌓여요</T>}
        <div className="mt-auto flex flex-col gap-2">
          <T px={30} cls="d">처음 날과 달라진 칸</T>
          <div className="flex items-baseline gap-4"><span className="text-[96px] font-bold leading-none text-white">{v.changed}</span><T px={40} cls="m">{`/ ${v.of}칸`}</T></div>
        </div>
      </div>
    </div>
    <T px={28} cls="m" className="mt-8">{`확인: ${v.steps[v.total - 1]} 편성으로 보기 · ◀▶ 날짜 넘기기${v.hold ? '' : ' (자동으로 넘어가는 중)'}`}</T>
  </div>
}

export function EngBand({ st }) {
  return <>{st.engOsd && st.s === 's03' && <ChannelBand o={st.engOsd} />}{st.ff && <FastForward ff={st.ff} />}</>
}
export function EngWait({ st }) {
  // 12/18 사용자: 고른 직후 홈이 먼저 보였다가 이 화면이 끼어들던 것 → 고르자마자(홈에서 기다리는 동안도) 이 화면, 편성이 오면 바로 방송
  if (!(st.fresh && ENG.waiting && (st.s === 's03' || st.waitPlay))) return null
  // 12/21 QA: '…' 빼고 로딩 막대 (편성은 보통 몇 초~15초 → 18초 동안 90%까지 차고, 편성이 오면 이 화면이 바로 사라짐)
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-12 bg-[#0B1120] text-white">
      <div className="text-[44px] font-semibold">고르신 취향으로 오늘 편성을 만들고 있어요.</div>
      <div className="h-[14px] w-[720px] overflow-hidden rounded-full bg-[#2A3245]" role="progressbar" aria-label="편성 만드는 중">
        <div className="eng-load h-full rounded-full bg-white" />
      </div>
    </div>
  )
}
