import { FB,FT,Page,Title } from '../components/layout.tsx'
import { FE,Img } from '../components/media.tsx'
import { NEWZONE,PG } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { genreOf } from '../lib/program.ts'

// 09 AI 추천 ZONE 만들기 (피그마 06). 12/15 반응형: 왼쪽 판 · 오른쪽 목록이 너비를 반씩
export default function Suggest() {
  useTv()
  const nz = NEWZONE, ln = String(nz.line || ''), ci = ln.indexOf(', '), L1 = ci > 0 ? ln.slice(0, ci + 1) : ln, L2 = ci > 0 ? ln.slice(ci + 2) : ''
  return (
    <Page>
      <Title className="mt-[26px]" a="이런 ZONE은 어떠세요?" b="최근 시청한 방송을 바탕으로 취향이 이어지는 방송국을 제안했어요."
        right={<><FB id="later" w={182} h={54}>나중에</FB><FB id="add" w={183} h={55} kind="pri">내 ZONE에 추가</FB></>} />
      <div className="mt-[50px] flex min-h-0 flex-1 gap-[58px]">
        <div className="flex min-w-0 flex-1 flex-col rounded-[23.25px] bg-[#313131] px-[93px] pb-[60px] pt-[72px] shadow-[inset_0_0_0_1.5px_#818181]">
          <FE wd="100%" px={nz.name.length > 15 ? 40 : 48} w={700}>{nz.name}</FE>
          <div className="mt-[22px]"><FE wd="100%" px={28} color="#C7CBD3">{L1}</FE></div>
          {L2 && <div className="mt-[9px]"><FE wd="100%" px={28} color="#C7CBD3">{L2}</FE></div>}
          <Img w="100%" r={0} k={nz.img} style={{ marginTop: 24, flex: 1, minHeight: 300 }} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <FT px={36} w={600}>이런 방송이 들어 있어요</FT>
          <div className="mt-[34px] flex flex-col gap-5">
            {(nz.items || []).slice(0, 3).map(([n]) => {
              const bits = [genreOf(n, PG), '약 60분'].filter(Boolean)
              return (
                <div key={n} className="flex h-[188px] items-center gap-8 rounded-3xl bg-[#454545] pl-[52px] pr-[52px]">
                  <div className="flex min-w-0 flex-1 flex-col gap-5">
                    <FE wd="100%" px={32} w={600}>{n}</FE>
                    <div className="whitespace-nowrap text-[28px] leading-[1.19] text-white">
                      {bits.map((b, j) => <span key={j}>{j > 0 && <i className="inline-block h-1.5 w-1.5 rounded-full bg-[#D9D9D9] align-middle" style={{ margin: '0 16px 0 17px' }} />}{b}</span>)}
                    </div>
                  </div>
                  <Img w={188} h={132} k={(PG[n] || { img: nz.img }).img} r={16} />
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </Page>
  )
}
