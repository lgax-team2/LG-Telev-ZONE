// ZONE+ 구독 안내 (12/16 사용자: '저장 한도 늘리기' → 구독 혜택을 보여 주는 랜딩, 좀 꼬시게)
// 버튼: go = 구독 시작(시연: 결제 없음, pass.sub = true) · later = 저장한 정보로 돌아감. 동작 = state/tv.ts 'sub'
import { FB,FT,Page } from '../components/layout.tsx'
import { Img } from '../components/media.tsx'
import { useTv } from '../lib/context.ts'

// 혜택은 지금 서비스에 실제로 있는 것만 (보내기는 원래 무료라 넣지 않음)
const PERKS = [
  { img: 'subsave', head: '보고 싶은 건 다 모아 두기', lines: ['방송에서 본 곳·음식·노래를', '개수 걱정 없이 저장해요.'] },
  { img: 'subplus', head: 'My Point+ 마음껏', lines: ['여행 플래너·레시피 정리·공연 예매·', '체험 예약을 횟수 제한 없이 써요.'] },
  { img: 'subnoad', head: '광고 기다림 없이 바로', lines: ['AI 맞춤 기능을 광고 없이', '누르는 즉시 열어 드려요.'] },
]

export function Sub() {
  const { st } = useTv()
  const on = !!(st.pass && st.pass.sub)
  return (
    <Page bg="bg-[#08090B]">
      <div className="mt-[34px] flex flex-col gap-4">
        <FT px={30} w={600} color="#9CC2FF">ZONE+ 구독</FT>
        <FT px={56} w={700}>TV에서 찾은 즐거움, 하루로 이어 가세요.</FT>
        <FT px={30} color="#C7CBD3">구경만 하던 곳은 여행이 되고, 본 요리는 우리 집 밥상이 돼요.</FT>
      </div>
      <div className="mt-[52px] flex gap-8">
        {PERKS.map(p => (
          <div key={p.head} className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl bg-[#2E2E2E]">
            <Img w="100%" h={250} r={0} k={p.img} />
            <div className="flex flex-col gap-4 px-[44px] pb-[40px] pt-[34px]">
              <FT px={38} w={700}>{p.head}</FT>
              <div className="flex flex-col text-[28px] leading-[42px] text-[#DADADA]">{p.lines.map(t => <div key={t} className="whitespace-nowrap">{t}</div>)}</div>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-auto mb-[60px] flex items-center gap-8">
        <FB id="go" w={520} h={89} kind="pri" px={30}>{on ? 'ZONE+ 이용 중이에요' : 'ZONE+ 구독 시작하기'}</FB>
        <FB id="later" w={300} h={89} px={30}>다음에 할게요</FB>
        <FT px={28} color="#C7CBD3">{on ? '저장 개수 제한 없이 모아 둘 수 있어요.' : '언제든 해지할 수 있어요.'}</FT>
      </div>
    </Page>
  )
}
