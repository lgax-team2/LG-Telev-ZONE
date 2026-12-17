// My Point+ 결과 화면 (AI 최애 모음 = 공연 예매·굿즈 · AI 활동 플래너). 틀 = 피그마 07.3 여행 플래너(PremiumPage S13Travel):
// 위 제목 + 돌아가기·보내기, 왼쪽 카드 2장(고르는 칸 3개씩: k0~k2 · j0~j2), 오른쪽 사진 + 제휴사 랜딩(p2) + 버튼 2개. 내용 = data/plus.ts (시연 샘플)
import dots from '../assets/figma/dots.svg'
import { FB,Page } from '../components/layout.tsx'
import { FE,Img } from '../components/media.tsx'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { buddyLine } from '../lib/share-status.ts'

const Lines = ({ px, lh, color = '#fff', w = 400, text, className = '' }: any) => (
  <div className={`flex flex-col whitespace-nowrap ${className}`} style={{ fontSize: px, lineHeight: `${lh}px`, color, fontWeight: w }}>
    {String(text || '').split('\n').slice(0, 2).map((t, i) => <div key={i}>{t}</div>)}
  </div>
)
// 고르는 칸: 고른 것 = 흰 알약 + 밝은 바탕, 포커스 = tv-focus
function Opt({ id, o, picked }: any) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={`relative flex min-w-0 flex-1 cursor-pointer flex-col rounded-2xl px-4 pb-3 pt-[5px] ${picked ? 'bg-[rgba(255,255,255,0.12)]' : ''} ${on ? 'tv-focus' : ''}`}>
      <div className={`flex h-[46px] w-fit items-center whitespace-nowrap rounded-[23px] px-[20px] text-[24px] font-semibold ${picked ? 'bg-white text-[#111]' : 'bg-[#292929] text-white shadow-[inset_0_0_0_1px_#A5A5A5]'}`}>{picked ? '✓ ' : ''}{o.tag}</div>
      <div className="mt-[16px]"><FE wd={250} px={30} w={600}>{o.title}</FE></div>
      <Lines px={28} lh={38} color="#CBCBCB" text={o.desc} className="mt-2" />
    </div>
  )
}

export function Plus() {
  const { st } = useTv()
  const p = st.plus; if (!p) return <Page><FE wd={1200} px={40}>보여 드릴 내용이 없어요.</FE></Page>
  const v = p.view, sel = p.sel, side = v.side(sel), cta = v.cta(sel), sent = p.sent ? buddyLine(st, v.shareTitle) : ''
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <div className="absolute right-0 top-0 h-[941px] w-[1672px]">
        <Img w="100%" h="100%" r={0} k={v.bg} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.75) 45%,rgba(8,9,11,.25) 100%),linear-gradient(0deg,#08090B 0%,rgba(8,9,11,0) 45%)' }} />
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
            {v.rows.map((d, j) => (
              <div key={j} className="relative flex h-[300px] rounded-3xl bg-[rgba(46,46,46,0.35)] px-[24px] pt-[44px]">
                <div className="absolute left-[166px] right-10 top-[71px] h-2 overflow-hidden"><img src={dots} alt="" className="max-w-none select-none" draggable={false} /></div>   {/* 12/16 사용자: 점선이 상자 밖으로 안 나가게 */}
                <div className="flex w-[196px] shrink-0 flex-col pl-3">
                  {/* 12/16 사용자: 왼쪽 이름 알약·글 = 오른쪽 칸 알약·제목과 같은 높이 (pt 5 + 알약 46 + 16) */}
                  <div className="relative mt-[5px] flex h-[46px] w-fit min-w-[112px] items-center justify-center whitespace-nowrap rounded-[23px] bg-white px-[22px] text-[24px] font-bold text-[#0E0E0E]">{d.label}</div>
                  <Lines px={30} lh={40} w={600} text={d.title} className="mt-[16px]" />
                </div>
                {d.opts.map((o, k) => <Opt key={k} id={(j ? 'j' : 'k') + k} o={o} picked={sel[j] === k} />)}
              </div>
            ))}
          </div>
          <div className="flex h-[632px] min-w-0 flex-1 flex-col rounded-3xl bg-[rgba(46,46,46,0.35)] px-[48px] pb-[44px] pt-[44px]">
            <Img w="100%" h={150} r={24} k={side.pic} />
            <div className="mt-[22px]"><FE wd={560} px={32} w={600}>{side.title}</FE></div>
            <div className="mt-3 whitespace-pre-line text-[28px] leading-[38px] text-[#CBCBCB] [word-break:keep-all]">{side.text}</div>
            <div className="mt-auto flex flex-col gap-3">
              <FB id="p2" w="100%" h={70} kind="d4" px={28}>{p.done.p2 ? '✓ ' + cta.done : cta.label}</FB>
              {v.acts.map(a => <FB key={a.id} id={a.id} w="100%" h={70} px={28}>{p.done[a.id] ? '✓ ' + a.done : a.label}</FB>)}
            </div>
          </div>
        </div>
      </Page>
    </>
  )
}
