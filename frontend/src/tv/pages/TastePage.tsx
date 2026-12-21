import { Dotted,FB,FT,Page,Title } from '../components/layout.tsx'
import { FE,FW,Img } from '../components/media.tsx'
import { CHANGE,PG } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { PLATC,genreOf,platOf } from '../lib/program.ts'
import { pgOf } from '../state/tv.ts'
import { durOf,tasteTarget } from '../state/selectors.ts'
import { PlayPanel } from './PlayPage.tsx'

export function PTag({ name, px = 12, h = 28 }: any) {
  return <div className={`relative shrink-0 flex w-fit items-center whitespace-nowrap text-white`} style={{ height: h, padding: `0 ${Math.round(h * 0.43)}px`, borderRadius: h / 2, background: PLATC[name] || 'rgba(255,255,255,.2)', fontSize: px, fontWeight: px >= 14 ? 500 : 400 }}>{name}</div>
}

// 12/17 사용자 피그마(05): 오른쪽 = 플랫폼 → 제목 → 장르 · 약 N분 → 줄 → 소개 2~3줄
const about = pg => pg.about || (pg.kw || []).slice(0, 3).join(' · ') || pg.sub || ''

function Choice({ id, a, b, st }: any) {
  const n = tasteTarget(st, id), pg = pgOf(n), min = durOf(n)
  const { on: foc, props } = useFocusable(id), on = foc || st.s07p === id
  return (
    <div {...props} className="flex min-w-0 flex-1 cursor-pointer flex-col rounded-[23.5px] px-16 pt-[59px]" style={{ background: on ? '#282828' : '#313131', boxShadow: `inset 0 0 0 ${on ? '2px #fff' : '1.5px #505258'}` }}>
      <FT px={48} w={700}>{a}</FT>
      <div className="mt-[11px]"><FT px={28} color="#C7CBD3">{b}</FT></div>
      <div className="mt-[20px] h-px bg-[#B0B0B0]" />
      <div className="mt-[41px]"><FT px={24} color="#C7CBD3" w={500}>다음에 볼 프로그램</FT></div>
      {!n ? <div className="mt-[20px]"><FW wd="100%" px={30} color="#C7CBD3" lines={3}>오늘 남은 방송에는 더 넣을 게 없어요. 고르시면 지금 편성 그대로 봐요.</FW></div> : (
      <div className="mt-[20px] flex gap-10">
        <Img w={443} h={237} r={16} k={pg.img} />
        <div className="flex min-w-0 flex-1 flex-col pt-[2px]">
          <PTag name={platOf(n)} px={14} h={32} />
          <div className="mt-[18px]"><FE wd="100%" px={34.5} w={700}>{n}</FE></div>
          <div className="mt-[9px] whitespace-nowrap text-[23px] font-medium leading-[1.19] text-[#C6C6C6]"><Dotted text={[genreOf(n, PG), min ? `약 ${min}분` : ''].filter(Boolean).join(' · ')} /></div>
          <div className="mt-[16px] h-px bg-[#5A5A5A]" />
          <div className="mt-[14px]"><FW wd="100%" px={22} color="#C6C6C6" lines={3}>{about(pg)}</FW></div>
        </div>
      </div>)}
    </div>
  )
}

function SkipBtn({ cd }: any) {
  const { on, props } = useFocusable('skip7'), p = Math.min(260, ((31 - cd) / 30) * 260)  // 12/20 다음 1초 몫까지 미리 목표로 두고 1초 동안 선형으로 차오름 (초침처럼 툭툭 끊기지 않게)
  return (
    <div {...props} className={`relative flex h-[55px] w-[260px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl bg-white text-[18px] font-semibold text-[#2F2F2F] ${on ? 'tv-focus' : ''}`}>
      {cd}초 후 자동으로 다음 방송
      <i className="absolute inset-x-0 bottom-0 h-2 bg-[#CECECE]" />
      <i className="absolute bottom-0 left-0 h-2 bg-[#7A7A7A]" style={{ width: p, transition: 'width 1s linear' }} />
    </div>
  )
}
function P7() {
  const { props } = useFocusable('p7')
  return <div {...props} className="absolute inset-0" />
}

// 07 취향 확인 (피그마 05, 고른 뒤 잠깐 05.1: 아래 유리판에 바뀐 편성). 12/15 반응형: 두 칸이 너비를 반씩
export default function Ask() {
  const { st } = useTv()
  return (
    <>
      <Page>
        <Title className="mt-[26px]" a="다음 편성을 어떻게 바꿔볼까요?" b="취향에 맞게 이어서 볼 수 있어요. 아무것도 선택하지 않으면 지금 편성대로 재생해요."
          right={<><FB id="keep" w={198} h={54}>기존 편성으로 보기</FB>{st.auto && <SkipBtn cd={st.cd} />}</>} />
        <div className="mt-[95px] flex h-[601px] shrink-0 gap-[58px]">
          <Choice id="deeper" a="취향 더하기" b="좋아하는 방송과 비슷한 프로그램을 추천해요." st={st} />
          <Choice id="wider" a="취향 넓히기" b="익숙한 방송에서 새로운 분야로 이어드려요." st={st} />
        </div>
      </Page>
      {st.s07p && (
        <Page bg="bg-[#08090B]">
          {/* 12/14: 무엇을 왜 바꿨는지 한 줄 + 아래 띠에 바뀐 칸·원래 방송 */}
          <Title className="mt-[26px]" a={`‘${CHANGE[st.s07p].label}’로 다음 편성을 바꿨어요`} b={CHANGE[st.s07p].why || ''} />
          <div className="mt-[54px]"><FT px={28} color="#C7CBD3">‘바뀜’ 칸에 원래 방송을 같이 적었어요. 확인을 누르면 바로 이어서 봐요.</FT></div>
          <P7 />
          <div className="absolute inset-0 -translate-y-4"><PlayPanel st={st} /></div>
        </Page>
      )}
    </>
  )
}
