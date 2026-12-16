// My Point+ 결과 화면 (AI 최애 모음 · AI 활동 플래너). 틀 = 피그마 07.3 여행 플래너(PremiumPage S13Travel):
// 위 제목 + 돌아가기·보내기, 왼쪽 DAY 카드 2장(시간 알약 3칸), 오른쪽 사진 + 다음 행동 버튼. 내용 = data/plus.ts (시연 샘플)
import dots from '../assets/figma/dots.svg'
import { FE,Img } from '../components/media.tsx'
import { FB,Page } from '../components/layout.tsx'
import { useTv } from '../lib/context.ts'
import { buddyLine } from '../lib/share-status.ts'

const Pill = ({ children }: any) => <div className="flex h-[46px] w-fit items-center whitespace-nowrap rounded-[23px] bg-[#292929] px-[22px] text-[24px] font-semibold text-white shadow-[inset_0_0_0_1px_#A5A5A5]">{children}</div>
const Lines = ({ px, lh, color = '#fff', w = 400, text, className = '' }: any) => (
  <div className={`flex flex-col whitespace-nowrap ${className}`} style={{ fontSize: px, lineHeight: `${lh}px`, color, fontWeight: w }}>
    {String(text || '').split('\n').slice(0, 2).map((t, i) => <div key={i}>{t}</div>)}
  </div>
)

export function Plus() {
  const { st } = useTv()
  const p = st.plus; if (!p) return <Page><FE wd={1200} px={40}>보여 드릴 내용이 없어요.</FE></Page>
  const v = p.view, sent = p.sent ? buddyLine(st, v.shareTitle) : ''
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <div className="absolute right-0 top-0 h-[941px] w-[1672px]">
        <Img w="100%" h="100%" r={0} k={v.bg} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.7) 45%,rgba(8,9,11,.2) 100%),linear-gradient(0deg,#08090B 0%,rgba(8,9,11,0) 45%)' }} />
      </div>
      <Page bg="" sub={v.head}>
        <div className="mt-[42px] flex items-start gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-[17px]">
            <FE wd={1150} px={53} w={600}>{v.title}</FE>
            <FE wd={1150} px={28} color="#C7CBD3">{v.sub}</FE>
          </div>
          <FB id="tv" w={280} h={66} px={28}>방송으로 돌아가기</FB>
          <FB id="send" w={280} h={66} kind="pri" px={28}>{/^✓/.test(sent) ? '내 폰에 도착' : p.sent ? '다시 보내기' : '내 폰으로 보내기'}</FB>
        </div>
        <div className="mt-[52px] flex gap-10">
          <div className="flex min-w-0 flex-[1.8] flex-col gap-8">
            {v.days.map((d, j) => (
              <div key={j} className="relative flex h-[300px] rounded-3xl bg-[rgba(46,46,46,0.35)] px-[36px] pt-[44px]">
                <img src={dots} alt="" className="absolute left-[166px] top-[67px] select-none" draggable={false} />
                <div className="flex w-[210px] shrink-0 flex-col">
                  <div className="relative flex h-[55px] w-fit min-w-[112px] items-center justify-center whitespace-nowrap rounded-[27.5px] bg-white px-[24px] text-[24px] font-bold text-[#0E0E0E]">{d.label}</div>
                  <Lines px={30} lh={46} w={600} text={d.title} className="mt-[20px]" />
                </div>
                {d.stops.map((s, k) => (
                  <div key={k} className="relative flex min-w-0 flex-1 flex-col pt-[5px]">
                    <Pill>{s.time}</Pill>
                    <div className="mt-[18px]"><FE wd={270} px={30} w={600}>{s.title}</FE></div>
                    <Lines px={28} lh={38} color="#CBCBCB" text={s.desc} className="mt-2" />
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="flex h-[632px] min-w-0 flex-1 flex-col rounded-3xl bg-[rgba(46,46,46,0.35)] px-[48px] pb-[44px] pt-[44px]">
            <Img w="100%" h={150} r={24} k={v.side.pic} />
            <div className="mt-[22px]"><FE wd={560} px={32} w={600}>{v.side.title}</FE></div>
            <div className="mt-3 whitespace-pre-line text-[28px] leading-[38px] text-[#CBCBCB] [word-break:keep-all]">{v.side.text}</div>
            <div className="mt-auto flex flex-col gap-3">
              {v.side.acts.map((a, i) => <FB key={a.id} id={a.id} w="100%" h={70} kind={i ? undefined : 'd4'} px={28}>{p.done[a.id] ? '✓ ' + a.done : a.label}</FB>)}
            </div>
          </div>
        </div>
      </Page>
    </>
  )
}
