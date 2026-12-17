import { FB,FT } from '../components/layout.tsx'
import { FE,FW,Img } from '../components/media.tsx'
import { ZONES } from '../data/demo.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { zoneName as zname } from '../lib/zone-label.ts'
import { answerSentences,fxLabel,thinkLine,yoStyle,mpBare,mpDish,mpHead,mpPlace,mpProgLine,pgOf,progZone } from '../state/tv.ts'
import { PlayBg } from './PlayPage.tsx'

const MicIcon = () => (
  <svg className="shrink-0" width="20" height="28" viewBox="1082 387 20 28"><path d="M1092 387.8C1090.64 387.8 1089.28 388.354 1088.32 389.307L1088.31 389.311C1087.48 390.141 1087.06 391.123 1086.9 392.354L1086.9 392.361C1086.82 392.944 1086.8 393.622 1086.8 394.6V398.4C1086.8 399.378 1086.82 400.056 1086.9 400.639L1086.9 400.646C1087.06 401.877 1087.48 402.859 1088.31 403.689L1088.32 403.693C1089.28 404.646 1090.64 405.2 1092 405.2C1093.37 405.2 1094.71 404.654 1095.68 403.693L1095.69 403.689C1096.52 402.859 1096.95 401.855 1097.11 400.65L1097.11 400.632C1097.18 400.092 1097.2 399.423 1097.2 398.4V394.6C1097.2 393.577 1097.18 392.908 1097.11 392.368L1097.11 392.35C1096.95 391.145 1096.52 390.141 1095.69 389.311L1095.68 389.307C1094.71 388.346 1093.37 387.8 1092 387.8ZM1089.28 392.667C1089.39 391.853 1089.62 391.396 1090.01 391.011C1090.51 390.509 1091.27 390.2 1092 390.2C1092.74 390.2 1093.48 390.501 1093.99 391.011C1094.38 391.396 1094.62 391.877 1094.73 392.665C1094.78 393.052 1094.8 393.599 1094.8 394.6V398.4C1094.8 399.401 1094.78 399.948 1094.73 400.335C1094.62 401.123 1094.38 401.604 1093.99 401.989C1093.48 402.499 1092.74 402.8 1092 402.8C1091.27 402.8 1090.51 402.491 1090.01 401.989C1089.62 401.604 1089.39 401.147 1089.28 400.333C1089.22 399.909 1089.2 399.356 1089.2 398.4V394.6C1089.2 393.644 1089.22 393.091 1089.28 392.667Z" fillRule="evenodd" fill="#fff" /><path d="M1084.53 398C1084.53 397.337 1084 396.8 1083.33 396.8C1082.67 396.8 1082.13 397.337 1082.13 398V400C1082.13 405.043 1085.92 409.202 1090.8 409.794V411.799H1086.67C1086 411.799 1085.47 412.337 1085.47 412.999C1085.47 413.662 1086 414.199 1086.67 414.199H1097.33C1098 414.199 1098.53 413.662 1098.53 412.999C1098.53 412.337 1098 411.799 1097.33 411.799H1093.2V409.794C1098.08 409.202 1101.87 405.043 1101.87 400V398C1101.87 397.337 1101.33 396.8 1100.67 396.8C1100 396.8 1099.47 397.337 1099.47 398V400C1099.47 404.113 1096.14 407.449 1092.03 407.467C1092.02 407.466 1092.01 407.466 1092 407.466C1091.99 407.466 1091.98 407.466 1091.97 407.467C1087.86 407.449 1084.53 404.113 1084.53 400V398Z" fill="#fff" /></svg>
)

// 피그마 07: 굵은 답 32px 두 줄(기준선 513·555) + 설명 26px 세 줄(610·649·688), 폭 684
function Answer({ st, zapi }: any) {
  const p = mpPlace(st), d = mpDish(st), e = st.mp && st.mp.ep
  const A = (hd: any, dt?: any) => (
    <>
      <FW wd={684} px={32} w={600} lines={2} lh={42}>{hd}</FW>
      {dt && <div className="mt-[13px]"><FW wd={684} px={26} color="#C8C8C8" lines={3} lh={39}>{dt}</FW></div>}
    </>
  )
  if (!zapi) return (
    <>
      {A('이탈리아 남부 아말피 해안의 포지타노로 알려진 마을이에요.')}
      <div className="mt-[13px] flex flex-col text-[26px] leading-[39px] text-[#C8C8C8]">
        {['포지타노는 이탈리아 아말피 해안의 대표적인 관광지예요.', '절벽을 따라 형성된 마을과 좁은 골목길, 아름다운 해변으로 유명하며', '세계 각지에서 많은 여행객이 찾아와요.'].map((t, i) => <div key={i} className="whitespace-nowrap">{t}</div>)}
      </div>
    </>
  )
  if (!e) return A(st.mp && st.mp.q ? thinkLine(st.mp.q) : '무슨 방송인지 찾는 중이에요…')   // 12/16: 이어 물은 말도 질문에 맞는 생각 중 문구
  const hd = mpHead(e) + (e.about && e.about.genre ? ' · ' + e.about.genre : '')
  // 12/17 사용자: 장소가 아니어도 질문에 대한 직접 답이 굵은 줄, 방송 설명('○○ 프로그램이에요')은 아래 부연
  if (!p && !d) { const xs = answerSentences(yoStyle(String(e.say || ''))); return xs.length > 1 ? A(xs[0], xs.slice(1).join(' ')) : A(xs[0] || '') }
  if (d) return A(`오늘 방송 음식은 ${(e.dishes || []).slice(0, 2).map(x => x.name).join(' · ')}이에요.`, [hd, '몇 인분으로 정리해 드릴까요?'].filter(Boolean).join(' '))
  const more = e.places.length > 1 ? `이 방송에 나온 곳이 ${e.places.length - 1}곳 더 있어요.` : '', pl = mpProgLine(e)
  // 화면을 보고 찾은 곳(지역·종류 모름)은 서버 답 첫 문장이 곳 설명 → 그대로 머리에, 프로그램은 아래 부연
  // 12/17: 서버 답이 방송 설명으로 시작해도 곳을 말한 문장이 굵은 줄 (없으면 '‘곳’이에요'), 프로그램 줄은 맨 뒤
  const xs = answerSentences(yoStyle(String(e.say || ''))).filter(x => !x.includes(pl)), at = xs.findIndex(x => x.includes(p.name))
  const head = at >= 0 ? xs[at] : `‘${p.name}’${/[가-힣]$/.test(p.name) && (p.name.charCodeAt(p.name.length - 1) - 0xAC00) % 28 ? '이에요' : '예요'}.`
  if (!p.region && !p.kind) return A(head, [...xs.filter((_, i) => i !== at), more, pl].filter(Boolean).join(' '))
  return A(`${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`.replace(/^ /, ''), [p.note, more, pl].filter(Boolean).join(' '))
}

function AdvLink({ label = 'AI 맞춤 서비스' }: { label?: string }) {
  const { on, props } = useFocusable('adv')
  return <div {...props} className={`ml-auto flex h-9 min-w-[130px] shrink-0 cursor-pointer items-center justify-end whitespace-nowrap rounded-lg px-1 text-[20px] font-semibold text-white ${on ? 'tv-focus' : ''}`}>{label}</div>
}

// LG 버디로 내 폰에 보내기 미리 보기 (옛 sharePreview)
function SharePreview({ st }: any) {
  const b = st.buddy, line = !b || b.title !== '가고 싶은 곳' ? '' : b.got ? '✓ 내 폰에 도착했어요' : b.sent ? '보냈어요 · 폰에서 확인해 보세요' : '지금 연결된 폰이 없어요 · 폰 리모컨을 열면 바로 도착해요'
  return (
    <>
      <div className="pointer-events-none absolute inset-0 bg-[#000b]" />
      <div className="absolute left-1/2 top-1/2 flex h-[780px] w-[1100px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl bg-[#20232a] px-[50px] pb-7 pt-10">
        <div className="whitespace-nowrap text-[38px] font-bold leading-[1.19] text-white">LG 버디로 내 폰에 보내기</div>
        <div className="mt-[15px] whitespace-nowrap text-[28px] leading-[1.19] text-dim">{line || '내 폰에서 받는 내용이에요'}</div>
        <div className="mt-[37px] max-h-[480px] w-[1000px] overflow-hidden whitespace-pre-line rounded-[18px] bg-toast px-[30px] py-6 text-[30px] leading-[1.5] text-[#191919] [overflow-wrap:anywhere]">{st.mp.share || '보낼 내용이 아직 없어요.'}</div>
        <div className="mt-auto self-end"><FB id="pclose" w={200} h={72} kind="pri" px={24}>닫기</FB></div>
      </div>
    </>
  )
}

// 오른쪽 판 844×789: 화면 오른쪽 120 · 세로 가운데. 안은 위에서 아래로 쌓음
function MpPanel({ q, ring = false, shadow = false, children }: any) {
  return (
    <div className="absolute right-[120px] top-1/2 flex h-[789px] w-[844px] -translate-y-1/2 flex-col rounded-3xl bg-[#313131] px-20 pb-[70px] pt-[74px]" style={shadow ? { boxShadow: '0 8px 40px rgba(0,0,0,.5)' } : undefined}>
      <FT px={40} w={600}>My Point</FT>
      <div className="mt-[18px]"><FT px={26} color="#C8C8C8">리모컨 마이크로 편하게 질문하세요.</FT></div>
      <div className="mt-[44px] flex h-20 w-[684px] shrink-0 items-center gap-[22px] rounded-[20px] bg-[#454545] pl-[46px] pr-5" style={ring ? { boxShadow: 'inset 0 0 0 2px #F43F5E' } : undefined}>
        <MicIcon />
        <FE wd={580} px={28}>{q}</FE>
      </div>
      <div className="mt-[34px] flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

// 12/15 팀원: 말하기 시작하면 아래 자막 바 대신 My Point 판이 오른쪽에 먼저 열리고, 질문 칸에 들리는 대로 바로 찍힘
export function MpListen({ h }: any) {
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      <MpPanel q={h.text || '말씀해 주세요'} ring shadow>
        <FT px={32} w={600} color="#FFFFFF">{h.look ? '화면을 살펴보는 중이에요…' : h.done ? thinkLine(h.text) : '듣고 있어요…'}</FT>
      </MpPanel>
    </div>
  )
}

// 10 My Point (피그마 07 무료 질문 답변): 방송 그림 + 검정 20% · 오른쪽 판 844×789
export default function Point({ video }: any) {
  const { st, tv } = useTv()
  const zapi = tv.zapiOn, dish = mpDish(st), place = mpPlace(st), bare = mpBare(st, zapi), zi = progZone(st)
  const qz = (st.hear && st.hear.text) || (st.mp && st.mp.q) || (dish ? '이 음식은 뭐예요?' : place || !zapi ? '저 마을은 어디예요?' : '지금 보는 건 뭐예요?')
  // 서버가 그 곳 실제 사진(/api/zones/photos/…)을 주면 방송 그림 대신 배경으로 + 왼쪽 아래 출처
  const phImg = place && /^\/api\//.test(place.image || '') ? place.image : ''
  return (
    <>
      {phImg ? <Img className="absolute inset-0" w="100%" h="100%" r={0} k={phImg} /> : <PlayBg video={video} k={pgOf(st.prog).img} />}
      <div className="pointer-events-none absolute inset-0 bg-black/20" />
      <MpPanel q={qz}>
        <Answer st={st} zapi={zapi} />
        <div className="mt-auto flex gap-5">
          {bare
            ? <div className="ml-auto"><FB id="close" w={331} h={55} kind="pri">닫기</FB></div>
            : (
              <>
                <FB id="kakao" w={332} h={54}>{st.mp && st.mp.sentDone ? '발송 완료' : '나에게 보내기'}</FB>
                <FB id="save" w={331} h={55} kind="pri">{dish ? '레시피 정리' : st.saved ? '저장했어요' : '정보 저장하기'}</FB>
              </>
            )}
        </div>
        {/* 12/16: 방송 정보가 없으면(bare) 엉뚱한 저장함 대신 이 방송의 ZONE 에서 비슷한 방송 보기. ZONE 도 없으면 줄을 안 그림 */}
        {bare ? (zi >= 0 && (
          <div className="mt-[22px] flex items-center">
            <FE wd={480} px={20} color="#C8C8C8">{`‘${zname(ZONES[zi])}’ 기능으로 이어서 즐겨 보세요.`}</FE>
            <AdvLink label={`${fxLabel(st) || '기능 열기'} ›`} />
          </div>
        )) : (
          <div className="mt-[22px] flex items-center">
            <FE wd={540} px={20} color="#C8C8C8">{zi >= 0 ? `‘${zname(ZONES[zi])}’에서 이 방송과 이어지는 기능을 만나요.` : dish ? 'AI로 레시피와 장보기 목록을 정리해드려요.' : 'AI로 손쉽게 나만의 여행 일정을 만들어드려요.'}</FE>
            <AdvLink label={fxLabel(st) ? `${fxLabel(st)} ›` : undefined} />
          </div>
        )}
      </MpPanel>
      {phImg && place.image_credit && <div className="absolute bottom-[40px] left-10 max-w-[880px] overflow-hidden text-ellipsis whitespace-nowrap text-[16px] leading-[1.19] text-[#F2F2F2] [text-shadow:0_1px_3px_#000,0_0_6px_#000]">{place.image_credit}</div>}
      {st.mp && st.mp.preview && <SharePreview st={st} />}
    </>
  )
}
