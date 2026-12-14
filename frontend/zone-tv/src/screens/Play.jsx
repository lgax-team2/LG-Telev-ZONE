import { useSyncExternalStore } from 'react'
import { engProg } from '../state/eng.js'
import { ZN } from '../data/demo.js'
import { FE, Img, PRow, platOf, spanOf } from '../tv/parts.jsx'
import { changed, nextItems, pgOf } from '../state/tv.js'
import { useTv } from '../tv/context.js'
import { FB } from '../tv/figma.jsx'
import { YT_WAIT, ytStore } from '../tv/yt.js'

// 03 개인 전체 편성 자동 재생 (피그마 02): 방송 그림(또는 대체 영상) + 아래 유리판(지금 방송 + 다음 방송 3칸)
const progOf = n => engProg(n) || [60, 24]   // [총 분, 남은 분] (엔진 하루표 시각, 없으면 시연 값)

const Bar = ({ x, y, w, h, r, bg }) => <div className="absolute" style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: bg }} />
const Dot = ({ m }) => <i className="inline-block rounded-full bg-[#D9D9D9] align-middle" style={{ width: 6, height: 6, margin: m }} />

export function PlayPanel({ st }) {
  const pg = pgOf(st.prog), [tot, left] = progOf(st.prog), sp = spanOf(st.prog).replace(/ – /, '–')
  return (
    <>
      <div className="absolute left-[64px] top-[591px] h-[425px] w-[1792px] rounded-[56px] backdrop-blur-[24px]" style={{ background: 'linear-gradient(180deg,rgba(34,36,40,.194),rgba(19,21,24,.198))', boxShadow: 'inset 0 0 0 1.7px #505258' }} />
      <FE x={146} base={724} wd={420} px={50} w={700}>{st.prog}</FE>
      <FE x={146} base={774} wd={420} px={27} color="#C6C6C6">{pg.sub || (st.demo ? ZN[st.demo] : '')}</FE>
      <PRow x={146} y={801.5} name={platOf(st.prog)} time={sp} px={18} h={39} tpx={22} />
      <Bar x={146} y={864.5} w={397} h={21} r={10.5} bg="#404040" />
      <Bar x={146} y={864.5} w={Math.round((397 * (tot - left)) / tot)} h={21} r={10.5} bg="#AFAFAF" />
      <div className="absolute left-[146px] whitespace-nowrap text-[22px] leading-[1.19] text-white" style={{ top: 930 - 22 * 0.95 }}>
        <b className="font-semibold">총 {tot}분</b><Dot m="0 16px 0 14px" />종료까지 <b className="font-semibold">{left}분</b>
      </div>
      {nextItems(st).map(([n, t, ch], i) => {
        const x = 602 + i * 398, p = pgOf(n)
        return (
          <div key={n}>
            <div className="absolute h-[303px] w-[376px] rounded-[32px] bg-[#3D3D3D] opacity-[.92]" style={{ left: x, top: 653, boxShadow: ch ? 'inset 0 0 0 2px #fff' : undefined }} />
            <PRow x={x + 36} y={681} name={platOf(n)} time={spanOf(n, t)} />
            <Img x={x + 36} y={725} w={304} h={125} r={16} k={p.img} />
            <FE x={x + 36} base={892} wd={304} px={30} w={700}>{n}</FE>
            <FE x={x + 36} base={925} wd={304} px={20} color="#C6C6C6">{p.sub}</FE>
            {ch && <div className="absolute flex h-8 items-center rounded-2xl bg-white px-3.5 text-[18px] text-[#2F2F2F]" style={{ left: x + 276, top: 679 }}>바뀜</div>}
          </div>
        )
      })}
    </>
  )
}

// 방송 바탕: 대체 영상이 돌면 비워 둠(아래 #yt 가 비침), 영상을 기다리는 동안 검정, 못 틀면 방송 그림 (03 · 10 같이 씀)
export function PlayBg({ video, k }) {
  const y = useSyncExternalStore(ytStore.subscribe, ytStore.get)
  const dv = y.dead ? null : video
  // 12/10 사용자: 채널을 바꿀 때 그림이 먼저 뜨지 않게, 영상이 나올 때까지 검은 화면. 그림은 영상을 못 틀 때만
  const live = dv && y.playing && y.cur === dv.id
  // 기다린 지 YT_WAIT 가 지나면 yt.js 가 다시 알려 줌 → 그때 그림으로
  // eslint-disable-next-line react/purity
  const wait = dv && !live && (y.cur !== dv.id || Date.now() - y.t0 < YT_WAIT)
  return live ? null : wait ? <div className="absolute inset-0 bg-black" /> : <Img x={0} y={0} w={1920} h={1080} r={0} k={k} />
}

export default function Play({ video }) {
  const { st } = useTv()
  return (
    <>
      <PlayBg video={video} k={pgOf(st.prog).img} />
      {st.info && (
        <>
          <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(8,9,11,0) 30%,rgba(8,9,11,.88))' }} />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[800px] opacity-70" style={{ background: 'linear-gradient(90deg,#08090B,rgba(8,9,11,.96) 36%,rgba(8,9,11,.43) 68%,rgba(8,9,11,.04))' }} />
          <PlayPanel st={st} />
          {changed(st) && <FB id="undo3" x={1640} y={511} w={200} h={55}>↺ 되돌리기</FB>}
        </>
      )}
    </>
  )
}
