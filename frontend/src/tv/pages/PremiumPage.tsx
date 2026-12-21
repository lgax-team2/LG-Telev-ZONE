import { photoOf, premVm } from '../lib/premium-view.ts'
// 11 고급 AI 기능 제안 · 12 이용 방법(이용권) 선택 · 광고 보는 중 · 13 AI 결과물 저장.
// 옛 확인 화면 index.html 의 skinS11 · s12 그림 · skinS13 · ad 그림과 flows.js premVm 을 옮긴 것 (동작은 state/tv.js 의 gate · prem*)
import dots from '../assets/figma/dots.svg'
import s13Bg from '../assets/figma/s13_bg.webp'
import s13Trip from '../assets/figma/s13_trip.webp'
import { B,SHADE,T } from '../components/kit.tsx'
import { FB,FT,Page } from '../components/layout.tsx'
import { FE,FW,Img } from '../components/media.tsx'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { useAccent } from '../lib/accent.ts'
import { adCount, adLeft, AD_DAILY } from '../state/premium.ts'
import { pic } from '../data/pics.ts'
import { s13New } from '../state/tv.ts'

const S11_DEF = { head: 'My Point+', img: 'coast', title: '방송 속 장소로 여행 일정을 만들어볼까요?', lines: ['포지타노를 포함한 아말피 해안 여행을', '내 취향에 맞춰 일정표로 정리해 드려요.'],
  card: { title: 'AI 여행 플래너', sub: '방문지 · 이동 순서 · 준비물 정리' }, make: { id: 'make', label: '여행 일정 만들기' }, skip: { id: 'skip', label: '다음에 할게요' },
  foot: '기본 장소 안내는 무료예요. 개인 일정표 생성은 선택형 고급 기능이에요.' }
const S13_DEF = { head: 'My Point+ · AI 여행 플래너', title: '여행 일정이 준비됐어요.', sub: '방송 속 장소를 바탕으로 만든 예시 일정표예요.', name: '아말피 해안 2일 여행', note: '내가 관심을 보인 장소를 중심으로 구성했어요.',
  days: [{ label: 'DAY 1', items: ['포지타노 골목 산책', '해변과 전망대 방문', '지역 음식 맛보기'] }, { label: 'DAY 2', items: ['아말피 구시가지', '해안 산책로', '귀가 일정 확인'] }],
  side: { title: '저장해서 이어보기', lines: ['TV에서 찾은 장소와', '일정표를 모바일에서도', '확인할 수 있어요.'], save: { id: 'thinq', label: 'ThinQ에 저장' }, back: { id: 'tv', label: '방송으로 돌아가기' },
    status: '', note: '※ ThinQ 직접 저장은 연동 권한 검증 후 제공' }, foot: 'MVP 시연에서는 자체 모바일 저장함으로 대신할 수 있어요.' }

// 만드는 중 동그라미
const Spin = () => <div className="h-[120px] w-[120px] animate-spin rounded-full border-8 border-[#3A3D44] border-t-white [animation-duration:1.2s]" />

export function S11() {
  const { st } = useTv(), v = { ...S11_DEF, ...(premVm(st, 's11') || {}) }
  return (
    <Page right={v.head}>
      <div className="relative mt-10 min-h-0 flex-1 overflow-hidden rounded-3xl bg-[#202226]">
        <div className="absolute inset-y-0 right-0 w-[49%]"><Img w="100%" h="100%" r={0} k={v.img} /></div>
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.96) 36%,rgba(8,9,11,.43) 68%,rgba(8,9,11,.04) 100%)' }} />
        <div className="relative flex h-full flex-col pl-[46px] pt-[77px]">
          <FE wd={840} px={39} color="#FAFAFB" w={700}>{v.title}</FE>
          <div className="mt-[22px] flex flex-col gap-3">{(v.lines || []).slice(0, 2).map((t, i) => <FE key={i} wd={840} px={26} color="#D0D2D5">{t}</FE>)}</div>
          <div className="mt-11 flex h-40 w-[622px] flex-col justify-center gap-[18px] rounded-[20px] bg-[#24272D] px-[30px]">
            <FE wd={570} px={28} color="#FAFAFB" w={700}>{v.card.title}</FE>
            <FE wd={570} px={23} color="#D0D2D5">{v.card.sub}</FE>
          </div>
          <div className="mt-[84px] flex gap-[21px]">
            <B id={v.make.id} w={360} h={66} kind="pri s13p" px={26}>{v.make.label}</B>
            <B id={v.skip.id} w={250} h={66} kind="s13o" px={26}>{v.skip.label}</B>
          </div>
        </div>
      </div>
      <div className="mt-[60px]"><FT px={19} color="#A3A6AB">{v.foot || ''}</FT></div>
    </Page>
  )
}

// 피그마 07.1 MyPoint 이용권선택: 고른(포커스) 카드 = 흰 2px 테두리 + 흰 버튼, 나머지 = #2E2E2E + 검은 버튼
const O = [
  ['광고 보고 무료로 이용', ['광고를 시청하면 여행 일정,', '레시피 등 원하는 AI 맞춤 자료를', '한 번 무료로 만들 수 있어요.'], '광고 시청 후 1회 무료 이용', '무료로 체험하기'],
  ['1회 이용권 구매', ['구독하지 않고 필요할 때만 결제하세요.', '원하는 AI 맞춤 자료를', '손쉽게 한 번 만들 수 있어요.'], '한 번 결제하고 1회 이용', '1회 구매하기'],
  ['ZONE+ 구독', ['여행 일정부터 요리, 취미 활동까지', '다양한 AI 맞춤 기능을 구독 기간 동안', '반복해서 이용할 수 있어요.'], '정기 구독으로 반복 이용', '구독 알아보기'],
]
function PassCard({ i }: any) {
  const [a, b, c, d] = O[i] as any, { on, props } = useFocusable('o' + i)
  return (
    <div {...props} className={`flex h-[638px] min-w-0 flex-1 cursor-pointer flex-col rounded-3xl px-[65px] pb-[57px] pt-[57px] ${on ? 'bg-[#313131] shadow-[inset_0_0_0_2px_#fff]' : 'bg-[#2E2E2E]'}`}>
      <FT px={40} w={700}>{a}</FT>
      <div className="mt-6 flex flex-col text-[28px] leading-[42px] text-dim">{b.map((t, j) => <div key={j} className="whitespace-nowrap">{t}</div>)}</div>
      <div className="mt-[22px] h-px w-full bg-[#B0B0B0]" />
      <div className="mt-[33px]"><FT px={32} color="#C7CBD3">이용 조건</FT></div>
      <div className="mt-[20px]"><FT px={32} color="#C7CBD3" w={600}>{c}</FT></div>
      <div className={`mt-auto flex h-[89px] w-full items-center justify-center rounded-2xl text-[28px] font-semibold ${on ? 'bg-white text-[#2A2A2A]' : 'bg-[#141414] text-white shadow-[inset_0_0_0_1px_#DBDBDB]'}`}>{d}</div>
      {i === 0 && <div className="mt-4 text-center text-[28px] font-semibold text-white">{`${adLeft()}/${AD_DAILY}`}</div>}
      {i === 0 && adCount() > 0 && <div className="mt-4 text-center text-[28px] text-white">{`이번 달 광고를 ${adCount()}번 보셨어요`}</div>}
    </div>
  )
}
export function S12() {
  return (
    <Page>
      <div className="mt-[26px]"><FT px={53} w={600}>AI 맞춤 기능을 어떻게 이용하시겠어요?</FT></div>
      <div className="mt-5 flex flex-col gap-[14px]">
        <FT px={28} color="#C7CBD3">방송에서 관심 있는 여행지, 요리, 취미 정보를 AI가 나에게 맞는 일정표나 정리 자료로 만들어 드려요.</FT>
        <FT px={28} color="#C7CBD3">무료 체험, 1회 구매, 구독 중 원하는 방법을 선택해 주세요.</FT>
      </div>
      <div className="mt-[52px] flex gap-8">{[0, 1, 2].map(i => <PassCard key={i} i={i} />)}</div>
    </Page>
  )
}

export function Ad() {
  const { st } = useTv()
  return (
    <>
      <Img className="absolute inset-0" w="100%" h="100%" r={0} k="coast2" />
      <div className={`${SHADE} bg-[#000c]`} />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-[18px]">
        <T px={44} cls="b">광고 보는 중</T>
        <T px={28} cls="d">{`${st.ad}초 뒤 1회 무료 이용권을 받아요`}</T>
      </div>
    </>
  )
}

// 한 칸은 두 줄까지 줄바꿈. 줄 수를 어림해 칸 사이를 정하고, 안 들어가면 판만 아래로 늘림(피그마 362 → 최대 493)
const wid = t => [...String(t)].reduce((a, c) => a + (/[ᄀ-ᇿ㄰-㆏가-힣①-⓿　-〿一-鿿]/.test(c) ? 22 : 12), 0)
// 피그마 07.3 AI 맞춤 기능 이용 (여행 결과). 서버 결과(글 목록)는 칸마다 제목으로 넣음
const T13 = { title: '나만의 아말피 해안 2일 여행 완성', sub: '방송 속 포지타노를 바탕으로 일정 · 이동 · 맛집 · 준비물까지 한 번에 준비했어요.', place: '아말피',
  days: [
    { label: 'DAY 1', title: '포지타노의\n낭만을 걷는 날', stops: [{ time: '오전 10:00', title: '포지타노 골목 산책', desc: '형형색색 골목과\n바다 전망 즐기기' }, { time: '오후 1:00', title: '해변가 레스토랑', desc: '지중해 해산물로 즐기는\n현지 맛집' }, { time: '오후 4:00', title: '전망대 방문', desc: '포지타노 전경이\n한눈에!' }] },
    { label: 'DAY 2', title: '아말피의\n역사와 바다', stops: [{ time: '오전 9:30', title: '아말피 구시가지', desc: '두오모 성당과\n역사적인 거리 탐방' }, { time: '오후 12:30', title: '해안 산책로', desc: '바다를 따라 걷는\n힐링 코스' }, { time: '오후 4:00', title: '여행 마무리', desc: '여유로운 해변 카페와\n기념품 쇼핑' }] },
  ] }
const Pill13 = ({ children }: any) => <div className="flex h-[43px] w-fit items-center whitespace-nowrap rounded-[21.5px] bg-[#292929] px-[21px] text-[19px] font-semibold text-white shadow-[inset_0_0_0_1px_#A5A5A5]">{children}</div>
// 두 줄까지 (줄 사이 lh)
const Lines = ({ px, lh, color = '#fff', w = 400, text, className = '' }: any) => (
  <div className={`flex flex-col whitespace-nowrap ${className}`} style={{ fontSize: px, lineHeight: `${lh}px`, color, fontWeight: w }}>
    {String(text || '').split('\n').slice(0, 2).map((t, i) => <div key={i}>{t}</div>)}
  </div>
)

// 일정 제목 두 줄: 서버가 글자 수로 자른 줄('왕궁 관람 강 / 위의 저녁')을 낱말 경계에서 고르게 다시 나눔 (한 줄로 펴면 옆 칸과 겹침, 12/17)
const twoLines = (t: unknown) => {
  const w = String(t || '').split(/\s+/).filter(Boolean)
  if (w.length < 2) return w.join(' ')
  let best = 1, gap = Infinity
  for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < gap) { gap = d; best = i } }
  return `${w.slice(0, best).join(' ')}\n${w.slice(best).join(' ')}`
}

function S13Travel() {
  const { st } = useTv()
  const m = st.prem, vm = premVm(st, 's13'), r = m && m.result
  const live = !!vm && !(r && r.error)
  const days = live ? (vm.days || []).slice(0, 2).map(d => ({ label: d.label, title: twoLines(d.title), stops: (d.stops || (d.items || []).map(t => ({ title: t }))).slice(0, 3) })) : m ? [] : T13.days   // 12/14 사용자: 서버 길이면 아말피 예시를 절대 안 띄움 (예시 = 서버 없이 연 화면만)
  const place = m && m.place ? m.place.name : T13.place
  const bg = !m || /포지타노|아말피/.test(place)
  // 12/17 녹화: 사진 없는 곳에 지금 방송 그림(체코)·유튜브 썸네일(글자 박힌 '베트남 나짱')이 깔림 → 그 곳 실제 사진만, 없으면 사진 없이 어두운 바탕
  // 12/21 사용자: 아무 곳이나 저장해 계획을 짜도 사진 칸이 비면 안 됨 → 그 곳 사진이 없으면 서버가 준 지역 대표 실사진(r.image)
  const own = m && photoOf(m.place), ph = own && !/ytimg\.com/.test(own) ? own : r && photoOf(r), pic = !bg && ph ? ph : ''
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      {/* 배경 그림: 오른쪽 위에 붙임 */}
      <div className="absolute right-0 top-0 h-[941px] w-[1672px]">
        {bg ? <img src={s13Bg} alt="" className="h-full w-full select-none" draggable={false} />
          : !pic ? null : <><Img w="100%" h="100%" r={0} k={pic} /><div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.55) 45%,rgba(8,9,11,0) 100%),linear-gradient(0deg,#08090B 0%,rgba(8,9,11,0) 40%)' }} /></>}
      </div>
      <Page bg="" sub="My Point+ · AI 여행 플래너">
        <div className="mt-[42px] flex items-start gap-5">
          <div className="flex min-w-0 flex-1 flex-col gap-[17px]">
            <FE wd={1180} px={53} w={600}>{live ? vm.name || vm.title : m ? `나만의 ${place} 여행 계획` : T13.title}</FE>
            <FE wd={1180} px={26} color="#C7CBD3">{live ? vm.note || '' : m && m.loading ? '방송 속 장소로 계획을 만들고 있어요…' : r && r.error ? r.error : T13.sub}</FE>
          </div>
          <FB id="tv" w={263} h={62} px={24}>방송으로 돌아가기</FB>
          <FB id="thinq" w={264} h={63} kind="pri" px={24}>{m && m.sent ? '보냈어요' : st.saved13 ? '저장했어요' : 'ThinQ에 저장하기'}</FB>
        </div>
        <div className="mt-[60px] flex gap-10">
          <div className="flex min-w-0 flex-[1.8] flex-col gap-10">
            {m && m.loading ? <div className="flex h-[616px] items-center justify-center"><Spin /></div>
              : days.map((d, j) => (
                <div key={j} className="relative flex h-[288px] rounded-3xl bg-[rgba(46,46,46,0.2)] px-[40px] pt-[51px]">
                  <div className="absolute left-[166px] right-10 top-[75px] h-2 overflow-hidden"><img src={dots} alt="" className="max-w-none select-none" draggable={false} /></div>   {/* 12/16 사용자: 점선이 상자 밖으로 안 나가게 */}
                  <div className="flex w-[200px] shrink-0 flex-col">
                    <div className="relative flex h-[55px] w-fit min-w-[112px] items-center justify-center whitespace-nowrap rounded-[27.5px] bg-white px-[26px] text-[22px] font-bold text-[#0E0E0E]">{d.label}</div>
                    {d.title && <Lines px={30} lh={49} w={600} text={d.title} className="mt-[22px]" />}
                  </div>
                  {d.stops.map((p, k) => (
                    <div key={k} className="relative flex min-w-0 flex-1 flex-col pt-[7px]">
                      {p.time ? <Pill13>{p.time}</Pill13> : <div className="h-[43px]" />}
                      <div className="mt-[21px]"><FE wd={k < 2 ? 260 : 240} px={26} w={600}>{p.title}</FE></div>
                      {p.desc && <Lines px={22} lh={36.5} color="#CBCBCB" text={p.desc} className="mt-3" />}
                    </div>
                  ))}
                </div>
              ))}
          </div>
          <div className="flex h-[616px] min-w-0 flex-1 flex-col rounded-3xl bg-[rgba(46,46,46,0.2)] px-[60px] pb-[65px] pt-[65px]">
            {bg ? <img src={s13Trip} alt="" className="h-[214px] w-full rounded-3xl object-cover" />
              : <div className="relative"><Img w="100%" h={214} r={24} k={pic} />
                {pic && r && pic === photoOf(r) && /^지역 대표/.test(r.image_credit || '') && <div className="absolute bottom-3 left-3 rounded-full bg-black/65 px-4 text-[24px] font-semibold leading-[38px] text-white">{String(r.image_credit).split(' · ')[0]}</div>}</div>}
            <div className="mt-[26px]"><FE wd={500} px={30} w={600}>실제로 {place}{eu(place)}로 떠나볼까요?</FE></div>
            <Lines px={24} lh={40} color="#CBCBCB" className="mt-3" text={`${place === T13.place ? '포지타노와 아말피' : place}${place === T13.place ? '가' : ga(place)} 포함된 믿을 수 있는 여행 상품을 추천해드려요.`.replace(/(있는) /, '$1\n')} />
            <div className="mt-auto"><FB id="trip" w="100%" h={90} kind="d4" px={28}>{place} 여행 상품 보기</FB></div>
          </div>
        </div>
      </Page>
      {/* 12/16 사용자: 여행 상품 보기 = LG Travel+ 로 넘어가는 자리 (시연은 연동 중 창, 확인·뒤로 = 닫기) */}
      {st.trip && (
        <div role="dialog" aria-label="LG Travel+ 연동" className="absolute inset-0 z-40 flex items-center justify-center bg-[rgba(0,0,0,.72)]">
          <div className="flex w-[760px] flex-col items-center gap-7 rounded-[28px] bg-[#1E2128] px-16 py-14 text-center">
            <Spin />
            <FT px={40} w={700}>LG Travel+ 연결 중이에요</FT>
            <FW wd={620} px={28} color="#C7CBD3" lines={3} lh={42}>{`‘${place}’ 여행 상품을 LG Travel+에서 이어서 보여 드려요.`}</FW>
            <FT px={22} color="#8E939C">시연: 실제 이동·예약은 제휴 뒤 · 확인이나 뒤로를 누르면 닫혀요</FT>
          </div>
        </div>
      )}
    </>
  )
}
const fin = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0 }
const eu = w => { const f = fin(w); return f && f !== 8 ? '으' : '' }   // 받침 있으면 '으로' (ㄹ 받침은 '로')
const ga = w => (fin(w) ? '이' : '가')

export function S13() {
  const { st } = useTv()
  return s13New(st) ? <S13Travel /> : st.prem && st.prem.kind === 'food' ? <S13Food /> : <S13Old />
}

// 12/16 사용자: 요리 결과 = 글 적게, 크게, 한눈에. 왼쪽 = 재료 칩 + 순서(번호·한 줄), 오른쪽 = 'ThinQ로 우리 집에 맞춰 보내기' 한 판
// 12/16 사용자: TV 앞에서 요리하진 않음 → TV = 사진으로 '먹고 싶다' + 보내기만. 재료·순서는 폰·ThinQ 로 (공유 글에 그대로)
// 보내면 뭐가 편한지 = 그림 + 짧은 두 줄 (12/16 사용자: 왜 ThinQ로 보내는지 한눈에)
const FOOD_PERKS: { icon: string; top: string; bot: string }[] = [
  { icon: 'cart', top: '장보기 목록', bot: '폰에 바로 떠요' },
  { icon: 'steps', top: '만드는 순서', bot: '폰에서 한 단계씩' },
  { icon: 'oven', top: 'LG 가전이 있으면', bot: '불·시간도 맞춰 줘요' },
]
function PerkIcon({ k, color }: { k: string; color: string }) {
  const c = { fill: 'none', stroke: color, strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" {...c}>
      {k === 'cart' && <><path d="M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6" /><circle cx="9.5" cy="19.5" r="1.3" /><circle cx="17" cy="19.5" r="1.3" /></>}
      {k === 'steps' && <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M9.5 8h5M9.5 12h5M9.5 16h3" /></>}
      {k === 'oven' && <><rect x="3" y="4" width="18" height="16" rx="2.5" /><rect x="6" y="9" width="12" height="8" rx="1.2" /><path d="M7 6.5h.01M10 6.5h.01M17 6.5h-3" /></>}
    </svg>
  )
}

function S13Food() {
  const { st } = useTv()
  const m = st.prem, r = (m && m.result) || {}, vm = premVm(st, 's13'), sd = vm ? vm.side : S13_DEF.side
  const sent = m && m.sent, img = r.img || (m && m.dish && m.dish.img) || 'table', accent = useAccent(pic(img))
  const title = m && m.loading ? '정리하고 있어요…' : r.error ? '정리하지 못했어요.' : r.title || (m && m.dish ? m.dish.name : '')
  // 12/16 사용자: 여행 결과(포지타노)처럼 사진을 오른쪽 위에 깔고 왼쪽으로 어둡게 번지게
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <div className="absolute right-0 top-0 h-[941px] w-[1672px]">
        <Img w="100%" h="100%" r={0} k={img} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.88) 32%,rgba(8,9,11,.2) 72%,rgba(8,9,11,0) 100%),linear-gradient(0deg,#08090B 0%,rgba(8,9,11,0) 45%)' }} />
      </div>
      <Page bg="" sub="My Point+ · AI 레시피">
        <div className="mt-[160px] flex w-[900px] flex-col">
          {!r.error && r.sub && <div className="text-[28px] font-semibold tracking-[0.02em]" style={{ color: accent }}>{r.sub}</div>}
          <div className="mt-3 whitespace-nowrap text-[96px] font-extrabold leading-[1.1] tracking-[-0.03em] text-white">{title}</div>
          <div className="mt-8 text-[40px] font-medium leading-[1.35] tracking-[-0.02em] text-[#E8E9EC]">TV에서 보던 그 맛,<br /><span className="font-bold text-white">우리 집 식탁으로</span></div>
          {r.error ? <div className="mt-10"><FW wd={820} px={30} color="#C7CBD3" lines={3} lh={44}>{r.error}</FW></div> : (
            <div className="mt-12 flex gap-10">
              {FOOD_PERKS.map(p => (
                <div key={p.icon} className="flex flex-col gap-3">
                  <PerkIcon k={p.icon} color={accent} />
                  <div className="text-[28px] font-bold leading-[1.3] text-white">{p.top}</div>
                  <div className="text-[28px] leading-[1.3] text-[#C7CBD3]">{p.bot}</div>
                </div>
              ))}
            </div>
          )}
          {sent && <div className="mt-6"><FW wd={820} px={28} color="#9FD3A8" lines={2} lh={38}>{sd.status}</FW></div>}
          <div className="mt-12 flex gap-6">
            <B id={sd.save.id} w={400} h={84} kind="pri s13p" px={30}>{sent ? sd.save.label : 'ThinQ로 우리 집에 보내기'}</B>
            <B id={sd.back.id} w={320} h={84} kind="s13o" px={30}>{sd.back.label}</B>
          </div>
        </div>
        {m && m.loading && <div className="absolute inset-0 flex items-center justify-center"><Spin /></div>}
      </Page>
    </>
  )
}

function S13Old() {
  const { st } = useTv()
  const vm = premVm(st, 's13') || (st.saved13 ? { side: { save: { id: 'thinq', label: '저장했어요' } } } : null)
  const v: any = { ...S13_DEF, ...(vm || {}) }, sd = { ...S13_DEF.side, ...(v.side || {}) }
  const days = (v.days || []).slice(0, 2), lh = 29
  const cols = days.map(d => { const w = days.length === 1 ? 1067 : 515, items = (d.items || []).slice(0, 7); return { label: d.label, w, items, L: items.reduce((a, t) => a + (wid(t) > w - 84 ? 2 : 1), 0) } })
  const need = Math.max(0, ...cols.map(c => c.L * lh + Math.max(0, c.items.length - 1) * 14)), bh = Math.min(493, Math.max(362, need + 125))
  return (
    <Page right={v.head}>
      <div className="mt-[30px] flex flex-col gap-[17px]">
        <FE wd={1776} px={40} color="#FAFAFB" w={700}>{v.title}</FE>
        <FE wd={1776} px={23} color="#D0D2D5">{v.sub || ''}</FE>
      </div>
      <div className="mt-[34px] flex h-[693px] shrink-0 gap-7">
        <div className="flex min-w-0 flex-[2] flex-col rounded-[22px] bg-[#202226] px-11 pt-[46px]">
          {v.loading ? <div className="flex flex-1 items-center justify-center"><Spin /></div>
            : !v.error && (
              <>
                <FE wd={1070} px={35} color="#FAFAFB" w={700}>{v.name || ''}</FE>
                <div className="mt-[18px]"><FE wd={1070} px={22} color="#D0D2D5">{v.note || ''}</FE></div>
                <div className="mt-[28px] flex gap-[37px]">
                  {cols.map(({ label, w, items, L }, j) => {
                    const n = items.length, gap = n > 1 ? Math.max(6, Math.min(40, Math.floor((bh - 125 - L * lh) / (n - 1)))) : 0
                    return (
                      <div key={j} className="flex min-w-0 flex-1 flex-col rounded-[18px] bg-[#2B2E32] px-7 pt-[38px]" style={{ height: bh }}>
                        <FE wd={w - 56} px={27} color="#FAFAFB" w={700}>{label}</FE>
                        <div className="mt-[22px] flex flex-col overflow-hidden whitespace-normal" style={{ gap, height: bh - 125 }}>
                          {items.map((t, k) => (
                            <div key={k} className="flex flex-none items-start">
                              <div className="h-2.5 w-2.5 flex-none rounded-full bg-white" style={{ marginTop: (lh - 10) / 2 }} />
                              <div className="ml-[15px] overflow-hidden text-[22px] text-[#FAFAFB] [word-break:keep-all]" style={{ lineHeight: `${lh}px`, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 }}>{t}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col rounded-[22px] bg-[#202226] px-[42px] pb-[85px] pt-[49px]">
          <FE wd={510} px={32} color="#FAFAFB" w={700}>{sd.title}</FE>
          <div className="mt-[22px] flex flex-col gap-3">{(sd.lines || []).slice(0, 3).map((t, i) => <FE key={i} wd={510} px={23} color="#D0D2D5">{t}</FE>)}</div>
          {sd.status && <div className="mt-[30px] w-full whitespace-pre-line text-[22px] font-medium leading-[1.3] text-[#FAFAFB] [word-break:keep-all]">{sd.status}</div>}
          <div className="mt-auto flex flex-col gap-[22px]">
            <B id={sd.save.id} w="100%" h={66} kind="pri s13p" px={25}>{sd.save.label}</B>
            <B id={sd.back.id} w="100%" h={66} kind="s13o" px={25}>{sd.back.label}</B>
          </div>
          <div className="mt-[60px] w-full text-[17px] leading-[1.3] text-[#A3A6AB]">{sd.note || ''}</div>
        </div>
      </div>
      <div className="mt-auto"><FT px={19} color="#A3A6AB">{v.foot || ''}</FT></div>
    </Page>
  )
}
