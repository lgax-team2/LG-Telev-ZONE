import { CHANGE } from '../data/demo.js'
import { pic } from '../data/pics.js'
import { ALBUM } from '../state/fx.js'
import { FX_NAME, pgOf, zmore, zoneOf } from '../state/tv.js'
import { useTv } from '../ui/context.js'
import { Dotted, FB, FigHead, FT, Pill, VBar } from '../ui/figma.jsx'
import { FE } from '../ui/parts.jsx'
import { zname } from './Home.jsx'
import { FBox } from './Schedule.jsx'

// 06 ZONE 화면 (피그마 03 홈 큰 화면 틀로 초안): ZONE 이름·소개·버튼 + 아래 이 ZONE 의 편성 3칸
export default function Zone() {
  const { st } = useTv()
  const z = zoneOf(st), ch = st.zone !== 'new' && st.applied[st.zi], isNew = st.zone === 'new', nm = zname(z)
  // 12/14: 가족이 보낸 동물 사진은 앨범에서 끝나지 않게 → 동물 ZONE 큰 화면 그림으로 (가장 최근 사진)
  const family = !isNew && z.key && z.key.split('+')[0] === 'animal' && ALBUM[0]
  return (
    <>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(150.6deg,#0B1120,#111827)' }} />
      <FigHead />
      <div className="absolute left-20 top-[133px] h-[397px] w-[1759px] overflow-hidden rounded-[40px] bg-black">
        <div className="absolute inset-y-0 left-[640px] right-0 bg-cover bg-center" style={{ backgroundImage: `url('${family ? String(family.src).replace(/'/g, '%27') : pic(z.hero || z.img)}')` }} />
        {family && <div className="absolute bottom-6 right-8 rounded-full bg-black/60 px-5 py-2 text-[24px] font-semibold text-white">{`우리 집 식구 · ${family.from}이 보낸 사진`}</div>}
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#000 0,#000 36%,rgba(0,0,0,.55) 52%,rgba(0,0,0,0) 72%)' }} />
      </div>
      <Pill x={160} y={175} w={isNew ? 128 : 104}>{isNew ? 'AI 추천 ZONE' : '나의 ZONE'}</Pill>
      <div className="absolute left-[160px] whitespace-nowrap text-[28px] font-medium leading-[1.19] text-white" style={{ top: +(262 - 28 * 0.95).toFixed(1) }}><Dotted text={z.theme} /></div>
      <FE x={160} base={331} wd={1000} px={nm.length > 16 ? 44 : 53} w={700}>{nm}</FE>
      <FE x={160} base={390} wd={1000} px={28} color="#BFBFBF">{z.line}</FE>
      <FB id="start" x={160} y={433} w={210} h={56} kind="pri"><svg width="11" height="14" viewBox="1698 361 11 14"><path d="M1698 361V375L1709 368L1698 361Z" fill="#2F2F2F" /></svg>ZONE 방송 시작</FB>
      <FB id="fork" x={394} y={433} w={236} h={56} kind="g">✦ 취향 더하기 · 넓히기</FB>
      {zmore(st) && <FB id="more" x={654} y={433} w={200} h={56} kind="g">{FX_NAME[z.key.split('+')[0]] || '이 ZONE 기능'}</FB>}
      <FT x={80} base={592} px={28} color="#D6DBE8" w={700}>이 ZONE의 편성</FT>
      <VBar x={282} y={575.5} />
      <FE x={299} base={592} wd={1300} px={28} color="#ABB0BC" w={500}>{ch ? `✦ ${CHANGE[ch].label}를 반영했어요` : `맞춤 기준: ${z.personal}`}</FE>
      {z.items.slice(0, 3).map(([n, when, chg], i) => (
        <FBox key={i} id={'c' + i} x={80 + i * 595} y={623} w={571} h={409} r={28} bg={`#2A2D34 url('${pic(pgOf(n).img)}') center/cover`}>
          <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(6,7,10,.12),rgba(8,10,13,.02) 40%,rgba(8,10,13,.82) 72%,rgba(8,10,13,.98))' }} />
          <div className="absolute left-9 w-[500px] overflow-hidden text-ellipsis whitespace-nowrap text-[32px] font-semibold leading-[1.19] text-white" style={{ top: 336 - 32 * 0.95 }}>{n}</div>
          <div className="absolute left-9 whitespace-nowrap text-[24px] leading-[1.19] text-[#DADADA]" style={{ top: 376 - 24 * 0.95 }}>{when}</div>
          {chg && <div className="absolute right-7 top-7 flex h-[37px] items-center rounded-[18.5px] bg-white px-4 text-[18px] font-semibold text-[#2F2F2F]">바뀜</div>}
        </FBox>
      ))}
    </>
  )
}
