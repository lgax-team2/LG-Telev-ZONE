// 08 변경된 편성 확인 (옛 확인 화면 index.html 의 s08 그림. 옛 화면에서도 가는 길은 없고 화면만 남아 있음)
import { B,Photo,T } from '../components/kit.tsx'
import { Page,Title } from '../components/layout.tsx'
import { CHANGE,PG } from '../data/demo.ts'
import { fitOf,pic } from '../data/pics.ts'
import { useTv } from '../lib/context.ts'

// 12/15 반응형: 바뀐 방송 3칸이 너비를 나눠 가짐, 아래 줄 = 안내(왼쪽) · 버튼(오른쪽)
export default function Changed() {
  const { st } = useTv(), c = CHANGE[st.change] || CHANGE.deeper
  return (
    <Page right="내 ZONE · 편성 변경">
      <Title className="mt-[26px]" a="다음 방송을 이렇게 바꿨어요." b={`선택하신 ‘${c.label}’를 반영한 추천이에요.`} />
      <div className="mt-[60px] flex h-[84px] shrink-0 items-center gap-[26px] rounded-3xl bg-[#313131] px-6">
        <div className="h-9 w-9 shrink-0 rounded-full bg-[#f4f5f7] text-center text-[24px] font-bold leading-9 text-[#111]">i</div>
        <T px={29}>{c.why}</T>
      </div>
      <div className="mt-11"><T px={37} cls="b">변경된 다음 방송</T></div>
      <div className="mt-[26px] flex h-[324px] shrink-0 gap-[30px]">
        {c.items.map(([n, tag], i) => (
          <Photo key={i} src={pic((PG[n] || { img: 'coast' }).img)} ov className="min-w-0 flex-1" style={{ height: 324, ...fitOf((PG[n] || { img: 'coast' }).img, 'top') }}>
            <div className="absolute bottom-[42px] left-6 z-10 text-[28px] font-bold leading-[1.19] text-white">{n}</div>
            <div className="absolute bottom-[16px] left-6 z-10 text-[21px] leading-[1.19] text-[#c7cbd3]">{tag}</div>
          </Photo>
        ))}
      </div>
      <div className="mt-auto flex items-end">
        <T px={20} cls="d">원하지 않는 변경은 즉시 되돌릴 수 있어요. 반영 시 전체 편성표도 같이 바뀌어요.</T>
        <div className="ml-auto flex gap-5"><B id="undo" w={210} h={72}>되돌리기</B><B id="apply" w={186} h={72} pri>편성 확인</B></div>
      </div>
    </Page>
  )
}
