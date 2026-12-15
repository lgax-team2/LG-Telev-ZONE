import { CHANGE, PG } from '../data/demo.js'
import { pgOf } from '../state/tv.js'
import { useTv } from '../ui/context.js'
import { Dotted, FB, FigHead, FT, useFocusable } from '../ui/figma.jsx'
import { FE, Img, PLATC, genreOf, platOf } from '../ui/parts.jsx'
import { PlayPanel } from './Play.jsx'
import { FH1 } from './Schedule.jsx'

export function PTag({ x, y, name, px = 12, h = 28 }) {
  return <div className="absolute flex items-center whitespace-nowrap text-white" style={{ left: x, top: y, height: h, padding: `0 ${Math.round(h * 0.43)}px`, borderRadius: h / 2, background: PLATC[name] || 'rgba(255,255,255,.2)', fontSize: px, fontWeight: px >= 14 ? 500 : 400 }}>{name}</div>
}

const blurb = pg => (pg.about && pg.about.length <= 11 ? pg.about : (pg.kw || []).slice(0, 3).join(' · ')) || pg.sub || ''

function Choice({ id, x, a, b, st }) {
  const it = CHANGE[id].items.find(v => v[1] === '새롭게 추가') || CHANGE[id].items[0], n = it[0], pg = pgOf(n)
  const { on: foc, props } = useFocusable(id), on = foc || st.s07p === id
  return (
    <>
      <div {...props} className="absolute top-[335px] h-[601px] w-[851px] cursor-pointer rounded-[23.5px]" style={{ left: x, background: on ? '#282828' : '#313131', boxShadow: `inset 0 0 0 ${on ? '2px #fff' : '1.5px #505258'}` }} />
      <FT x={x + 64} base={440} px={48} w={700}>{a}</FT>
      <FT x={x + 64} base={489} px={28} color="#C7CBD3">{b}</FT>
      <div className="absolute h-px w-[724px] bg-[#B0B0B0]" style={{ left: x + 64, top: 542 }} />
      <FT x={x + 64} base={606} px={24} color="#C7CBD3" w={500}>다음에 볼 프로그램</FT>
      <Img x={x + 64} y={632} w={443} h={237} r={16} k={pg.img} />
      <PTag x={x + 547} y={666} name={platOf(n)} px={14} h={32} />
      {/* 12/15 팀원: 고르는 화면이라 시간 대신 한 줄 소개 (영상 정보 카드). 칸을 넘으면 낱말 2~3개 */}
      <FE x={x + 547} base={735} wd={250} px={23} w={500}>{blurb(pg)}</FE>
      <FE x={x + 547} base={791} wd={240} px={34.5} w={700}>{n}</FE>
      <div className="absolute whitespace-nowrap text-[23px] font-medium leading-[1.19] text-[#C6C6C6]" style={{ left: x + 547, top: 829 - 23 * 0.95 }}><Dotted text={[genreOf(n, PG), '약 60분'].filter(Boolean).join(' · ')} /></div>
    </>
  )
}

function SkipBtn({ cd }) {
  const { on, props } = useFocusable('skip7'), p = Math.round(((30 - cd) / 30) * 260)
  return (
    <div {...props} className={`absolute left-[1580px] top-[134px] flex h-[55px] w-[260px] cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-white text-[18px] font-semibold text-[#2F2F2F] ${on ? 'tv-focus' : ''}`}>
      {cd}초 후 자동으로 다음 방송
      <i className="absolute inset-x-0 bottom-0 h-2 bg-[#CECECE]" />
      <i className="absolute bottom-0 left-0 h-2 bg-[#7A7A7A]" style={{ width: p }} />
    </div>
  )
}
function P7() {
  const { props } = useFocusable('p7')
  return <div {...props} className="absolute inset-0" />
}

// 07 취향 확인 (피그마 05, 고른 뒤 잠깐 05.1: 아래 유리판에 바뀐 편성)
export default function Ask() {
  const { st } = useTv()
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <FigHead />
      <FH1 a="다음 편성을 어떻게 바꿔볼까요?" b="취향에 맞게 이어서 볼 수 있어요. 아무것도 선택하지 않으면 지금 편성대로 재생해요." />
      <Choice id="deeper" x={80} a="취향 더하기" b="좋아하는 방송과 비슷한 프로그램을 추천해요." st={st} />
      <Choice id="wider" x={989} a="취향 넓히기" b="익숙한 방송에서 새로운 분야로 이어드려요." st={st} />
      <FB id="keep" x={1361.5} y={134.5} w={198} h={54}>기존 편성으로 보기</FB>
      {st.auto && <SkipBtn cd={st.cd} />}
      {st.s07p && (
        <>
          {/* 12/14: 무엇을 왜 바꿨는지 한 줄 + 아래 띠에 바뀐 칸·원래 방송 */}
          <div className="absolute inset-0 bg-[#08090B]" />
          <FigHead />
          <FH1 a={`‘${CHANGE[st.s07p].label}’로 다음 편성을 바꿨어요`} b={CHANGE[st.s07p].why || ''} />
          <FT x={80} base={330} px={28} color="#C7CBD3">‘바뀜’ 칸에 원래 방송을 같이 적었어요. 확인을 누르면 바로 이어서 봐요.</FT>
          <P7 />
          <div className="absolute left-0 top-[-16px] h-[1080px] w-[1920px]"><PlayPanel st={st} /></div>
        </>
      )}
    </>
  )
}
