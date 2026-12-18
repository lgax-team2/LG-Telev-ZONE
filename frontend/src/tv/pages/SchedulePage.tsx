import { FBox } from '../components/kit.tsx'
import { FB,FT,Page,Pill,Title } from '../components/layout.tsx'
import { FE,Img,PRow } from '../components/media.tsx'
import { PG } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { genreOf,platOf,spanOf } from '../lib/program.ts'
import { ENG,OFF } from '../state/eng.ts'
import { schedRows } from '../state/selectors.ts'
import { pgOf } from '../state/tv.ts'
import { themeOf } from '../lib/judge.ts'

const SmallDot = () => <i className="mx-3 inline-block h-[5px] w-[5px] rounded-full bg-[#D9D9D9] align-middle" />

// 05 전체 편성표 상세 (피그마 06 틀로 초안): 지금 방송 + 이어서 볼 방송 4개
// 12/15 반응형: 왼쪽 지금 방송 판 · 오른쪽 목록이 너비를 반씩, 왼쪽 판은 남는 높이까지
export default function Schedule() {
  const { st } = useTv()
  const rows = schedRows(st), [t0, n0] = rows[0] || ['', ''], pg = pgOf(n0), news = rows.filter(r => r[2]).length
  // 12/16 사용자: 취향을 반영하면 '아 바뀌었구나'가 바로 보이게 → 머리말 한 줄 + 새 칸 표시 + 되돌리기
  const note = news ? `방금 취향을 반영해 새 방송 ${news}개가 들어왔어요.` : OFF.length ? `‘${OFF.slice(-2).join('’, ‘')}’ 방송은 빼고 짠 편성이에요.` : '지금 보고 있는 방송과 이어서 볼 방송을 확인하세요.'
  return (
    <Page right={ENG.plan ? ENG.today : '오늘 · 12월 11일'}>
      <Title className="mt-[26px]" a="오늘의 나만의 편성표" b={note}
        right={<div className="flex gap-4">{news > 0 && <FB id="undo5" w={183} h={55}>↺ 되돌리기</FB>}<FB id="watch" w={183} h={55} kind="pri"><svg width="11" height="14" viewBox="0 0 11 14"><path d="M0 0V14L11 7L0 0Z" fill="#2F2F2F" /></svg>지금 시청하기</FB></div>} />
      <div className="mt-[50px] flex min-h-0 flex-1 gap-[58px]">
        <div className="flex min-w-0 flex-1 flex-col rounded-[23.25px] bg-[#313131] px-[93px] pb-[60px] pt-10 shadow-[inset_0_0_0_1.5px_#818181]">
          <Pill w={104}>지금 방송</Pill>
          <div className="mt-[27px]"><FE wd="100%" px={48} w={700}>{n0}</FE></div>
          <div className="mt-[11px]"><FE wd="100%" px={28} color="#C7CBD3">{pg.sub || ''}</FE></div>
          <div className="mt-[14px]"><PRow name={platOf(n0)} time={rows[0] && rows[0][4] || spanOf(n0, t0)} px={14} h={32} tpx={23} /></div>
          <Img w="100%" h={undefined} r={0} k={pg.img} style={{ marginTop: 24, flex: 1, minHeight: 300 }} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <FT px={36} w={600}>이어서 볼 방송</FT>
          <div className="mt-[34px] flex flex-col gap-4">
            {rows.slice(1, 5).map(([t, n, isNew, was, span], j) => {
              const p = pgOf(n), bits = [span || spanOf(n, t), isNew && was ? `원래 ‘${was}’ 자리` : genreOf(n, PG)].filter(Boolean)
              return (
                <FBox key={n} id={'l' + (j + 1)} h={140} r={24} bg="#454545" className="flex items-center gap-8 px-8">
                  <Img w={156} h={104} r={14} k={p.img} />
                  <div className="flex min-w-0 flex-col gap-[14px]">
                    <div className="flex min-w-0 items-center gap-4">
                      {isNew && <span className="shrink-0 rounded-full bg-[#A50034] px-4 py-[2px] text-[24px] font-semibold text-white">새로 추가</span>}
                      <FE wd="100%" px={32} w={600}>{n}</FE>
                      {isNew && themeOf(n) && <span className="shrink-0 rounded-full border-2 border-white px-4 py-[2px] text-[24px] font-semibold text-white">{themeOf(n)}</span>}
                    </div>
                    <div className="whitespace-nowrap text-[24px] leading-[1.19] text-[#C7CBD3]">{bits.map((b, i) => <span key={i}>{i > 0 && <SmallDot />}{b}</span>)}</div>
                  </div>
                </FBox>
              )
            })}
          </div>
        </div>
      </div>
    </Page>
  )
}
