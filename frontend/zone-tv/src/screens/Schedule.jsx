import { LIST, PG } from '../data/demo.js'
import { pgOf } from '../state/tv.js'
import { ENG } from '../state/eng.js'
import { useTv } from '../tv/context.js'
import { FB, FigHead, FT, Pill, useFocusable } from '../tv/figma.jsx'
import { FE, Img, PRow, genreOf, platOf, spanOf } from '../tv/parts.jsx'

// 피그마에 없는 화면 머리: 피그마 바탕(#08090B) + 머리줄 + 오른쪽 작은 이름 (옛 head)
export function Head({ right }) {
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <FigHead />
      {right && <div className="absolute right-20 whitespace-nowrap text-[23px] font-medium leading-[1.19] text-[#C7CBD3]" style={{ top: +(79 - 23 * 0.95).toFixed(1) }}>{right}</div>}
    </>
  )
}
// 큰 제목 + 설명 (피그마 05·06·07.1: 53px / 28px, 02.x: 40px bold / 24px)
export function FH1({ a, b, big = true }) {
  return big
    ? <><FT x={80} base={184} px={53} w={600}>{a}</FT><FT x={80} base={235} px={28} color="#C7CBD3">{b}</FT></>
    : <><FT x={80} base={190} px={40} w={700}>{a}</FT><FT x={80} base={233} px={24} color="#C7CBD3">{b}</FT></>
}
// 고를 수 있는 칸: 포커스 = 안쪽 흰 1.5px 테두리 (옛 FBOX + RING)
export function FBox({ id, x, y, w, h, r, bg, children }) {
  const { on, props } = useFocusable(id)
  return (
    <div {...(id ? props : {})} className={`absolute overflow-hidden ${id ? 'cursor-pointer' : ''}`} style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: bg }}>
      {children}
      {on && <i className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1.5px_#fff]" />}
    </div>
  )
}
const SmallDot = () => <i className="mx-3 inline-block h-[5px] w-[5px] rounded-full bg-[#D9D9D9] align-middle" />

// 05 전체 편성표 상세 (피그마 06 틀로 초안): 지금 방송 + 이어서 볼 방송 4개
export default function Schedule() {
  useTv()
  const n0 = LIST[0][1], pg = pgOf(n0)
  return (
    <>
      <Head right={ENG.plan ? ENG.today : '오늘 · 12월 8일'} />
      <FH1 a="오늘의 편성표" b="지금 보고 있는 방송과 이어서 볼 방송을 확인하세요." />
      <FB id="watch" x={1657} y={134} w={183} h={55} kind="pri"><svg width="11" height="14" viewBox="1698 361 11 14"><path d="M1698 361V375L1709 368L1698 361Z" fill="#2F2F2F" /></svg>지금 시청하기</FB>
      <div className="absolute left-[80.75px] top-[290.75px] h-[710.5px] w-[850.5px] rounded-[23.25px] bg-[#313131] shadow-[inset_0_0_0_1.5px_#818181]" />
      <Pill x={174} y={330} w={104}>지금 방송</Pill>
      <FE x={174} base={440} wd={700} px={48} w={700}>{n0}</FE>
      <FE x={174} base={489} wd={700} px={28} color="#C7CBD3">{pg.sub || ''}</FE>
      <PRow x={174} y={510} name={platOf(n0)} time={spanOf(n0, LIST[0][0])} px={14} h={32} tpx={23} />
      <Img x={174.5} y={566.5} w={666} h={375} r={0} k={pg.img} />
      <FT x={989} base={341} px={36} w={600}>이어서 볼 방송</FT>
      {LIST.slice(1, 5).map(([t, n], j) => {
        const y = 383.5 + j * 156, p = pgOf(n), bits = [spanOf(n, t), genreOf(n, PG)].filter(Boolean)
        return (
          <div key={n}>
            <FBox id={'l' + (j + 1)} x={989} y={y} w={851} h={140} r={24} bg="#454545" />
            <Img x={1021} y={y + 18} w={156} h={104} r={14} k={p.img} />
            <FE x={1209} base={y + 62} wd={600} px={32} w={600}>{n}</FE>
            <div className="absolute left-[1209px] whitespace-nowrap text-[24px] leading-[1.19] text-[#C7CBD3]" style={{ top: +(y + 106 - 24 * 0.95).toFixed(1) }}>
              {bits.map((b, i) => <span key={i}>{i > 0 && <SmallDot />}{b}</span>)}
            </div>
          </div>
        )
      })}
    </>
  )
}
