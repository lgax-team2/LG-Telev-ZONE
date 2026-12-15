import { ZONES } from '../data/demo.js'
import { mpBare, mpDish, mpHead, mpPlace, pgOf, progZone } from '../state/tv.js'
import { useTv } from '../ui/context.js'
import { FB, FT, useFocusable } from '../ui/figma.jsx'
import { FE, FW, Img } from '../ui/parts.jsx'
import { zname } from './Home.jsx'
import { PlayBg } from './Play.jsx'

const MicIcon = () => (
  <svg className="absolute left-[1082px] top-[387px]" width="20" height="28" viewBox="1082 387 20 28"><path d="M1092 387.8C1090.64 387.8 1089.28 388.354 1088.32 389.307L1088.31 389.311C1087.48 390.141 1087.06 391.123 1086.9 392.354L1086.9 392.361C1086.82 392.944 1086.8 393.622 1086.8 394.6V398.4C1086.8 399.378 1086.82 400.056 1086.9 400.639L1086.9 400.646C1087.06 401.877 1087.48 402.859 1088.31 403.689L1088.32 403.693C1089.28 404.646 1090.64 405.2 1092 405.2C1093.37 405.2 1094.71 404.654 1095.68 403.693L1095.69 403.689C1096.52 402.859 1096.95 401.855 1097.11 400.65L1097.11 400.632C1097.18 400.092 1097.2 399.423 1097.2 398.4V394.6C1097.2 393.577 1097.18 392.908 1097.11 392.368L1097.11 392.35C1096.95 391.145 1096.52 390.141 1095.69 389.311L1095.68 389.307C1094.71 388.346 1093.37 387.8 1092 387.8ZM1089.28 392.667C1089.39 391.853 1089.62 391.396 1090.01 391.011C1090.51 390.509 1091.27 390.2 1092 390.2C1092.74 390.2 1093.48 390.501 1093.99 391.011C1094.38 391.396 1094.62 391.877 1094.73 392.665C1094.78 393.052 1094.8 393.599 1094.8 394.6V398.4C1094.8 399.401 1094.78 399.948 1094.73 400.335C1094.62 401.123 1094.38 401.604 1093.99 401.989C1093.48 402.499 1092.74 402.8 1092 402.8C1091.27 402.8 1090.51 402.491 1090.01 401.989C1089.62 401.604 1089.39 401.147 1089.28 400.333C1089.22 399.909 1089.2 399.356 1089.2 398.4V394.6C1089.2 393.644 1089.22 393.091 1089.28 392.667Z" fillRule="evenodd" fill="#fff" /><path d="M1084.53 398C1084.53 397.337 1084 396.8 1083.33 396.8C1082.67 396.8 1082.13 397.337 1082.13 398V400C1082.13 405.043 1085.92 409.202 1090.8 409.794V411.799H1086.67C1086 411.799 1085.47 412.337 1085.47 412.999C1085.47 413.662 1086 414.199 1086.67 414.199H1097.33C1098 414.199 1098.53 413.662 1098.53 412.999C1098.53 412.337 1098 411.799 1097.33 411.799H1093.2V409.794C1098.08 409.202 1101.87 405.043 1101.87 400V398C1101.87 397.337 1101.33 396.8 1100.67 396.8C1100 396.8 1099.47 397.337 1099.47 398V400C1099.47 404.113 1096.14 407.449 1092.03 407.467C1092.02 407.466 1092.01 407.466 1092 407.466C1091.99 407.466 1091.98 407.466 1091.97 407.467C1087.86 407.449 1084.53 404.113 1084.53 400V398Z" fill="#fff" /></svg>
)

// 피그마 07: 굵은 답 32px 두 줄(기준선 513·555) + 설명 26px 세 줄(610·649·688), 폭 684
function Answer({ st, zapi }) {
  const p = mpPlace(st), d = mpDish(st), e = st.mp && st.mp.ep
  const A = (hd, dt) => (
    <>
      <FW x={1036} base={513} wd={684} px={32} w={600} lines={2} lh={42}>{hd}</FW>
      {dt && <FW x={1036} base={610} wd={684} px={26} color="#C8C8C8" lines={3} lh={39}>{dt}</FW>}
    </>
  )
  if (!zapi) return (
    <>
      {A('이탈리아 남부 아말피 해안의 포지타노로 알려진 마을입니다.')}
      {['포지타노는 이탈리아 아말피 해안의 대표적인 관광지예요.', '절벽을 따라 형성된 마을과 좁은 골목길, 아름다운 해변으로 유명하며', '세계 각지에서 많은 여행객이 찾아옵니다.'].map((t, i) => <FT key={i} x={1036} base={610 + i * 39} px={26} color="#C8C8C8">{t}</FT>)}
    </>
  )
  if (!e) return A('무슨 방송인지 찾는 중이에요…')
  const hd = mpHead(e) + (e.about && e.about.genre ? ' · ' + e.about.genre : '')
  if (!p && !d) { const t = String(e.say || ''), k = t.search(/[.?!요]\s/); return k > 0 ? A(t.slice(0, k + 1), t.slice(k + 2)) : A(t) }
  if (d) return A(`오늘 방송 음식은 ${(e.dishes || []).slice(0, 2).map(x => x.name).join(' · ')}이에요.`, [hd, '몇 인분으로 정리해 드릴까요?'].filter(Boolean).join(' '))
  return A(`${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳입니다.`.replace(/^ /, ''),
    [p.note || `‘${e.title}’ ${e.air_date} 방송에 나왔어요.`, e.places.length > 1 ? `이 방송에 나온 곳이 ${e.places.length - 1}곳 더 있어요.` : '', hd].filter(Boolean).join(' '))
}

function AdvLink() {
  const { on, props } = useFocusable('adv')
  return <div {...props} className={`absolute left-[1590px] flex h-9 w-[130px] cursor-pointer items-center justify-end whitespace-nowrap rounded-lg text-[20px] font-semibold text-white ${on ? 'tv-focus' : ''}`} style={{ top: +(855 - 20 * 0.95 - 6).toFixed(1) }}>AI 맞춤 서비스</div>
}

// LG 버디로 내 폰에 보내기 미리 보기 (옛 sharePreview)
function SharePreview({ st }) {
  const b = st.buddy, line = !b || b.title !== '가고 싶은 곳' ? '' : b.got ? '✓ 내 폰에 도착했어요' : b.sent ? '보냈어요 · 폰에서 확인해 보세요' : '지금 연결된 폰이 없어요 · 폰 리모컨을 열면 바로 도착해요'
  return (
    <>
      <div className="pointer-events-none absolute inset-0 bg-[#000b]" />
      <div className="absolute left-[410px] top-[150px] h-[780px] w-[1100px] rounded-3xl bg-[#20232a]" />
      <div className="absolute left-[460px] top-[190px] whitespace-nowrap text-[38px] font-bold leading-[1.19] text-white">LG 버디로 내 폰에 보내기</div>
      <div className="absolute left-[460px] top-[250px] whitespace-nowrap text-[28px] leading-[1.19] text-dim">{line || '내 폰에서 받는 내용이에요'}</div>
      <div className="absolute left-[460px] top-[320px] max-h-[480px] w-[1000px] overflow-hidden whitespace-pre-line rounded-[18px] bg-toast px-[30px] py-6 text-[30px] leading-[1.5] text-[#191919] [overflow-wrap:anywhere]">{st.mp.share || '보낼 내용이 아직 없어요.'}</div>
      <FB id="pclose" x={1270} y={830} w={200} h={72} kind="pri" px={24}>닫기</FB>
    </>
  )
}

// 12/15 팀원: 말하기 시작하면 아래 자막 바 대신 My Point 판이 오른쪽에 먼저 열리고, 질문 칸에 들리는 대로 바로 찍힘
export function MpListen({ h }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      <div className="absolute left-[956px] top-[146px] h-[789px] w-[844px] rounded-3xl bg-[#313131]" style={{ boxShadow: '0 8px 40px rgba(0,0,0,.5)' }} />
      <FT x={1036} base={258} px={40} w={600}>My Point</FT>
      <FT x={1036} base={311} px={26} color="#C8C8C8">리모컨 마이크로 편하게 질문하세요.</FT>
      <div className="absolute left-[1036px] top-[361px] h-20 w-[684px] rounded-[20px] bg-[#454545]" style={{ boxShadow: 'inset 0 0 0 2px #F43F5E' }} />
      <MicIcon />
      <FE x={1124} base={411} wd={580} px={28}>{h.text || '말씀해 주세요'}</FE>
      <FT x={1036} base={513} px={32} w={600} color="#F9A8B8">{h.look ? '화면 보는 중…' : h.done ? '알아들었어요. 찾고 있어요…' : '듣고 있어요…'}</FT>
    </div>
  )
}

// 10 My Point (피그마 07 무료 질문 답변): 방송 그림 + 검정 20% · 오른쪽 판 844×789
export default function Point({ video }) {
  const { st, tv } = useTv()
  const zapi = tv.zapiOn, dish = mpDish(st), place = mpPlace(st), bare = mpBare(st, zapi), zi = progZone(st)
  const qz = (st.hear && st.hear.text) || (st.mp && st.mp.q) || (dish ? '이 음식은 뭐예요?' : place || !zapi ? '저 마을은 어디예요?' : '지금 보는 건 뭐예요?')
  // 서버가 그 곳 실제 사진(/api/zones/photos/…)을 주면 방송 그림 대신 배경으로 + 왼쪽 아래 출처
  const phImg = place && /^\/api\//.test(place.image || '') ? place.image : ''
  return (
    <>
      {phImg ? <Img x={0} y={0} w={1920} h={1080} r={0} k={phImg} /> : <PlayBg video={video} k={pgOf(st.prog).img} />}
      <div className="pointer-events-none absolute inset-0 bg-black/20" />
      <div className="absolute left-[956px] top-[146px] h-[789px] w-[844px] rounded-3xl bg-[#313131]" />
      <FT x={1036} base={258} px={40} w={600}>My Point</FT>
      <FT x={1036} base={311} px={26} color="#C8C8C8">리모컨 마이크로 편하게 질문하세요.</FT>
      <div className="absolute left-[1036px] top-[361px] h-20 w-[684px] rounded-[20px] bg-[#454545]" />
      <MicIcon />
      <FE x={1124} base={411} wd={580} px={28}>{qz}</FE>
      <Answer st={st} zapi={zapi} />
      {bare
        ? <FB id="close" x={1389} y={754} w={331} h={55} kind="pri">닫기</FB>
        : (
          <>
            <FB id="kakao" x={1036.5} y={754.5} w={332} h={54}>{st.mp && st.mp.sentDone ? '발송 완료' : '나에게 보내기'}</FB>
            <FB id="save" x={1389} y={754} w={331} h={55} kind="pri">{dish ? '레시피 정리' : st.saved ? '저장했어요' : '정보 저장하기'}</FB>
          </>
        )}
      <FE x={1036} base={855} wd={540} px={20} color="#C8C8C8">{zi >= 0 ? `‘${zname(ZONES[zi])}’에서 이 방송과 이어지는 기능을 만나요.` : dish ? 'AI로 레시피와 장보기 목록을 정리해드려요.' : 'AI로 손쉽게 나만의 여행 일정을 만들어드려요.'}</FE>
      <AdvLink />
      {phImg && place.image_credit && <div className="absolute left-10 max-w-[880px] overflow-hidden text-ellipsis whitespace-nowrap text-[16px] leading-[1.19] text-[#F2F2F2] [text-shadow:0_1px_3px_#000,0_0_6px_#000]" style={{ top: +(1024 - 16 * 0.95).toFixed(1) }}>{place.image_credit}</div>}
      {st.mp && st.mp.preview && <SharePreview st={st} />}
    </>
  )
}
