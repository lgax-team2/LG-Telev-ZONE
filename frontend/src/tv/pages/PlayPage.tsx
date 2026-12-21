import { useSyncExternalStore } from 'react'
import { FE,Img,PRow } from '../components/media.tsx'
import { ZN } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { platOf,spanOf } from '../lib/program.ts'
import { YT_WAIT,ytStore } from '../lib/yt.ts'
import { ENG,engProg } from '../state/eng.ts'
import { bandAll,pgOf } from '../state/tv.ts'

// 03 개인 전체 편성 자동 재생 (피그마 02): 방송 그림(또는 대체 영상) + 아래 유리판(지금 방송 + 다음 방송 3칸)
const progOf = n => engProg(n) || [60, 24]   // [총 분, 남은 분] (엔진 하루표 시각, 없으면 시연 값)


// 아래 유리판 (12/15 반응형: 화면 양쪽 64 여백까지 붙고, 다음 방송 칸은 남는 너비를 나눠 가짐. 높이 425 고정)
export function PlayPanel({ st }: any) {
  const pg = pgOf(st.prog), [tot, left] = progOf(st.prog), sp = spanOf(st.prog).replace(/ – /, '–')
  return (
    <div className="glass absolute left-16 right-16 bottom-16 flex h-[425px] rounded-[56px] gap-[22px] px-[82px] py-[62px]">
      <div className="flex w-[434px] shrink-0 flex-col pt-[23px]">
        <FE wd={420} px={50} w={700}>{st.prog}</FE>
        <div className="mt-3"><FE wd={420} px={27} color="#C6C6C6">{pg.sub || (st.demo ? ZN[st.demo] : '')}</FE></div>
        <div className="mt-[21px]"><PRow name={platOf(st.prog)} time={sp} px={18} h={39} tpx={22} /></div>
        <div className="relative mt-6 h-[21px] w-[397px] rounded-[10.5px] bg-[#404040]">
          <div className="absolute inset-y-0 left-0 rounded-[10.5px] bg-[#AFAFAF]" style={{ width: Math.round((397 * (tot - left)) / tot) }} />
        </div>
        <div className="mt-[23px] whitespace-nowrap text-[22px] leading-[1.19] text-white">
          <b className="font-semibold">{left}분</b> 남았어요
        </div>
      </div>
      {(() => { const its = bandAll(st), s0 = Math.max(0, Math.min(its.length - 3, (st.bi ?? -1) - 2)); return its.slice(s0, s0 + 3).map((it, j) => [...it, s0 + j]) })().map(([n, t, ch, was, i]) => {
        const p = pgOf(n), pick = st.bi === i
        return (
          // 12/17 사용자(피그마 05.1): 바뀐 칸은 색 그대로 두고 흰 테두리로만 표시
          <div key={n} className="relative flex h-[303px] min-w-0 flex-1 flex-col rounded-[32px] bg-[#3D3D3D]/[.92] px-9 pt-7" style={{ boxShadow: pick ? '0 0 0 6px #fff' : ch ? 'inset 0 0 0 3px #fff' : undefined, background: pick ? '#5A5A5A' : undefined }}>
            <PRow name={platOf(n)} time={spanOf(n, t)} />
            <Img w="100%" h={125} r={16} k={p.img} style={{ marginTop: 16 }} />
            <div className="mt-[13px]"><FE wd="100%" px={30} w={700}>{n}</FE></div>
            <div className="mt-[7px]"><FE wd="100%" px={20} color="#C6C6C6">{ch && was ? `원래: ${was}` : (ENG.item[n] && ENG.item[n].why) || p.sub}</FE></div>
          </div>
        )
      })}
    </div>
  )
}

// 방송 바탕: 대체 영상이 돌면 비워 둠(아래 #yt 가 비침), 영상을 기다리는 동안 검정, 못 틀면 방송 그림 (03 · 10 같이 씀)
export function PlayBg({ video, k }: any) {
  const y: any = useSyncExternalStore(ytStore.subscribe, ytStore.get)
  const dv = y.dead ? null : video
  // 12/10 사용자: 채널을 바꿀 때 그림이 먼저 뜨지 않게, 영상이 나올 때까지 검은 화면. 그림은 영상을 못 틀 때만
  const live = dv && y.playing && y.cur === dv.id
  // 기다린 지 YT_WAIT 가 지나면 yt.js 가 다시 알려 줌 → 그때 그림으로
  // eslint-disable-next-line react/purity
  const wait = dv && !live && (y.cur !== dv.id || Date.now() - y.t0 < YT_WAIT)
  return live ? null : wait ? <div className="absolute inset-0 bg-black" /> : <Img className="absolute inset-0" w="100%" h="100%" r={0} k={k} />
}

export default function Play({ video }: any) {
  const { st } = useTv()
  return (
    <>
      <PlayBg video={video} k={pgOf(st.prog).img} />
      {st.rsv && (
        <div className="glass absolute left-1/2 top-1/2 flex w-[1100px] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-8 rounded-[56px] px-[82px] py-[62px]">
          <FE wd={940} px={44} w={700}>{`‘${st.rsv.title}’은 ${st.rsv.hm}에 시작해요`}</FE>
          <FE wd={940} px={32} color="#C6C6C6">지금은 {st.rsv.n}번 채널에서 하는 방송을 보여 드려요. 시작할 때 알림 예약해 드릴까요?</FE>
          <div className="flex gap-6">
            <div className="rounded-[28px] bg-white px-12 py-5 text-[32px] font-bold text-black">확인 · 예약할게요</div>
            <div className="rounded-[28px] bg-[#3D3D3D] px-12 py-5 text-[32px] text-white">뒤로 · 괜찮아요</div>
          </div>
        </div>
      )}
      {st.info && (
        <>
          <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(8,9,11,0) 30%,rgba(8,9,11,.88))' }} />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[800px] opacity-70" style={{ background: 'linear-gradient(90deg,#08090B,rgba(8,9,11,.96) 36%,rgba(8,9,11,.43) 68%,rgba(8,9,11,.04))' }} />
          <PlayPanel st={st} />
          {/* 12/17 사용자: 방송 화면 띠 위 ZONE 기능 단추(최애 가수 공연·우리 집 레시피 등)는 모두 뺌. 기능은 My Point 에서 들어감 */}
        </>
      )}
    </>
  )
}
