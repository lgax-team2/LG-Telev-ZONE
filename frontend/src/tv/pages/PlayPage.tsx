import { useSyncExternalStore } from 'react'
import { FB } from '../components/layout.tsx'
import { FE,Img,PRow } from '../components/media.tsx'
import { ZN } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { platOf,spanOf } from '../lib/program.ts'
import { YT_WAIT,ytStore } from '../lib/yt.ts'
import { engProg } from '../state/eng.ts'
import { CHANGE } from '../data/demo.ts'
import { bandChanged } from '../state/selectors.ts'
import { fxLabel,nextItems,pgOf } from '../state/tv.ts'

// 03 개인 전체 편성 자동 재생 (피그마 02): 방송 그림(또는 대체 영상) + 아래 유리판(지금 방송 + 다음 방송 3칸)
const progOf = n => engProg(n) || [60, 24]   // [총 분, 남은 분] (엔진 하루표 시각, 없으면 시연 값)

const Dot = ({ m }: any) => <i className="inline-block rounded-full bg-[#D9D9D9] align-middle" style={{ width: 6, height: 6, margin: m }} />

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
          <b className="font-semibold">총 {tot}분</b><Dot m="0 16px 0 14px" />종료까지 <b className="font-semibold">{left}분</b>
        </div>
      </div>
      {nextItems(st).map(([n, t, ch, was]) => {
        const p = pgOf(n)
        return (
          <div key={n} className="relative flex h-[303px] min-w-0 flex-1 flex-col rounded-[32px] bg-[#3D3D3D]/[.92] px-9 pt-7" style={{ background: ch ? 'rgba(255,255,255,.96)' : undefined }}>
            <PRow name={platOf(n)} time={spanOf(n, t)} tc={ch ? '#111' : '#fff'} />
            <Img w="100%" h={125} r={16} k={p.img} style={{ marginTop: 16 }} />
            <div className="mt-[13px]"><FE wd="100%" px={30} w={700} color={ch ? '#111' : '#fff'}>{n}</FE></div>
            <div className="mt-[7px]"><FE wd="100%" px={20} color={ch ? '#444' : '#C6C6C6'}>{ch && was ? `원래: ${was}` : p.sub}</FE></div>
            {ch && <div className="absolute right-7 top-[22px] flex h-10 items-center rounded-full bg-[#A50034] px-4 text-[22px] font-bold text-white">새로 추가</div>}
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
      {st.info && (
        <>
          <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(8,9,11,0) 30%,rgba(8,9,11,.88))' }} />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[800px] opacity-70" style={{ background: 'linear-gradient(90deg,#08090B,rgba(8,9,11,.96) 36%,rgba(8,9,11,.43) 68%,rgba(8,9,11,.04))' }} />
          <PlayPanel st={st} />
          {/* 12/16 사용자: 취향 반영으로 바뀌면 이 띠에서 확 알게 — 위 알림 줄 + 되돌리기. 12/16 2차 점검: 오른쪽 단추 = 이 방송 ZONE 기능 (리모컨만으로) */}
          <div className="absolute bottom-[514px] left-16 right-20 flex items-center justify-between gap-4">
            {bandChanged(st) > 0 ? (
              <div className="rounded-full bg-white px-8 py-3 text-[30px] font-semibold text-[#111]">
                ✓ {(CHANGE[st.change] || CHANGE.deeper).label} 반영 · {st.change === 'wider' ? '새로운 분야' : '비슷한'} 방송 {bandChanged(st)}개가 편성에 들어왔어요
              </div>
            ) : <div />}
            <div className="flex gap-4">
              {bandChanged(st) > 0 && <FB id="undo3" w={200} h={64} px={28}>↺ 되돌리기</FB>}
              <FB id="mp3" w={fxLabel(st) ? 380 : 330} h={64} kind="pri" px={28}>{fxLabel(st) || '이 방송 더 알아보기'} ›</FB>
            </div>
          </div>
        </>
      )}
    </>
  )
}
