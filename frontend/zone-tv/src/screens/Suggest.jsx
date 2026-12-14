import { NEWZONE, PG } from '../data/demo.js'
import { useTv } from '../tv/context.js'
import { FB, FigHead, FT } from '../tv/figma.jsx'
import { FE, Img, genreOf } from '../tv/parts.jsx'
import { FH1 } from './Schedule.jsx'

// 09 AI 추천 ZONE 만들기 (피그마 06)
export default function Suggest() {
  useTv()
  const nz = NEWZONE, ln = String(nz.line || ''), ci = ln.indexOf(', '), L1 = ci > 0 ? ln.slice(0, ci + 1) : ln, L2 = ci > 0 ? ln.slice(ci + 2) : ''
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <FigHead />
      <FH1 a="이런 ZONE은 어떠세요?" b="최근 시청한 방송을 바탕으로 취향이 이어지는 방송국을 제안했어요." />
      <FB id="later" x={1454.5} y={134.5} w={182} h={54}>나중에</FB>
      <FB id="add" x={1657} y={134} w={183} h={55} kind="pri">내 ZONE에 추가</FB>
      <div className="absolute left-[80.75px] top-[290.75px] h-[710.5px] w-[850.5px] rounded-[23.25px] bg-[#313131] shadow-[inset_0_0_0_1.5px_#818181]" />
      <FE x={174} base={409} wd={700} px={nz.name.length > 15 ? 40 : 48} w={700}>{nz.name}</FE>
      <FE x={174} base={463} wd={700} px={28} color="#C7CBD3">{L1}</FE>
      {L2 && <FE x={174} base={505} wd={700} px={28} color="#C7CBD3">{L2}</FE>}
      <Img x={174.5} y={556.5} w={666} h={375} r={0} k={nz.img} />
      <FT x={989} base={341} px={36} w={600}>이런 방송이 들어 있어요</FT>
      {(nz.items || []).slice(0, 3).map(([n], i) => {
        const y = 383.5 + i * 208, bits = [genreOf(n, PG), '약 60분'].filter(Boolean)
        return (
          <div key={n}>
            <div className="absolute h-[188px] w-[851px] rounded-3xl bg-[#454545]" style={{ left: 989, top: y }} />
            <FE x={1041} base={y + 76.5} wd={520} px={32} w={600}>{n}</FE>
            <div className="absolute left-[1041px] whitespace-nowrap text-[28px] leading-[1.19] text-white" style={{ top: +(y + 132.5 - 28 * 0.95).toFixed(1) }}>
              {bits.map((b, j) => <span key={j}>{j > 0 && <i className="inline-block h-1.5 w-1.5 rounded-full bg-[#D9D9D9] align-middle" style={{ margin: '0 16px 0 17px' }} />}{b}</span>)}
            </div>
            <Img x={1600} y={y + 28} w={188} h={132} k={(PG[n] || { img: nz.img }).img} r={16} />
          </div>
        )
      })}
    </>
  )
}
