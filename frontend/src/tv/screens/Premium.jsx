// 11 고급 AI 기능 제안 · 12 이용 방법(이용권) 선택 · 광고 보는 중 · 13 AI 결과물 저장.
// 옛 확인 화면 index.html 의 skinS11 · s12 그림 · skinS13 · ad 그림과 flows.js premVm 을 옮긴 것 (동작은 state/tv.js 의 gate · prem*)
import { PG } from '../data/demo.js'
import { eul, s13New } from '../state/tv.js'
import s13Bg from '../assets/figma/s13_bg.webp'
import s13Trip from '../assets/figma/s13_trip.webp'
import dots from '../assets/figma/dots.svg'
import { useTv } from '../ui/context.js'
import { FB, FigHead, FT, useFocusable } from '../ui/figma.jsx'
import { FE, Img } from '../ui/parts.jsx'
import { LB, T } from '../ui/draw.jsx'
import { Head } from './Schedule.jsx'
import { buddyLine } from './Fx.jsx'

const S11_DEF = { head: 'My Point', img: 'coast', title: '방송 속 장소로 여행 일정을 만들어볼까요?', lines: ['포지타노를 포함한 아말피 해안 여행을', '내 취향에 맞춰 일정표로 정리해 드려요.'],
  card: { title: 'AI 여행 플래너', sub: '방문지 · 이동 순서 · 준비물 정리' }, make: { id: 'make', label: '여행 일정 만들기' }, skip: { id: 'skip', label: '다음에 할게요' },
  foot: '기본 장소 안내는 무료입니다. 개인 일정표 생성은 선택형 고급 기능이에요.' }
const S13_DEF = { head: 'AI 여행 플래너', title: '여행 일정이 준비됐어요.', sub: '방송 속 장소를 바탕으로 만든 예시 일정표입니다.', name: '아말피 해안 2일 여행', note: '내가 관심을 보인 장소를 중심으로 구성했어요.',
  days: [{ label: 'DAY 1', items: ['포지타노 골목 산책', '해변과 전망대 방문', '지역 음식 맛보기'] }, { label: 'DAY 2', items: ['아말피 구시가지', '해안 산책로', '귀가 일정 확인'] }],
  side: { title: '저장해서 이어보기', lines: ['TV에서 찾은 장소와', '일정표를 모바일에서도', '확인할 수 있어요.'], save: { id: 'thinq', label: 'ThinQ에 저장' }, back: { id: 'tv', label: '방송으로 돌아가기' },
    status: '', note: '※ ThinQ 직접 저장은 연동 권한 검증 후 제공' }, foot: 'MVP 시연에서는 자체 모바일 저장함으로 대체 가능합니다.' }

// 그 곳 실제 사진이 있으면 그것, 없으면 보던 방송 그림 (다른 곳 사진이 그 장소처럼 보이지 않게)
const photoOf = p => (p && /^(\/api\/|https?:)/.test(p.image || '') ? p.image : '')
export function premVm(st, s) {
  const m = st.prem; if (!m) return null
  const t = m.kind === 'travel', nm = t ? m.place.name : m.dish.name
  if (s === 's11') return { head: 'My Point', img: (t && photoOf(m.place)) || (PG[st.prog] || {}).img || (t ? 'village' : 'food2'),
    title: t ? '방송 속 장소로 나들이 계획을 짜 볼까요?' : '방송 속 요리, 우리 집에 맞게 만들어 볼까요?',
    lines: t ? [`‘${nm}’${eul(nm)} 포함해 담아 두신 곳을`, '가까운 순서로 묶어 계획표로 정리해 드려요.'] : [`‘${nm}’ 재료와 만드는 순서를 식구 수에 맞춰 정리해 드려요.`, 'LG 스마트 가전이 있으면 조리할 때도 도와드려요.'],
    card: t ? { title: 'AI 나들이 플래너', sub: '갈 곳 · 도는 순서 · 가기 전에 확인할 것' } : { title: 'AI 요리 도우미', sub: '우리 식구 수 · 싱겁게 · 부드럽게 맞춘 재료와 순서' },
    make: { id: 'make', label: t ? '나들이 계획 만들기' : '요리 준비 정리하기' }, skip: { id: 'skip', label: '다음에 할게요' },
    foot: '기본 장소·음식 안내는 무료입니다. 계획표·정리 만들기는 선택형 고급 기능이에요.' }
  if (s !== 's13') return null
  const r = m.result || {}, sent = m.sent ? buddyLine(st, m.sent) : '', arrived = /^✓/.test(sent)
  const save = { id: 'thinq', label: arrived ? '내 폰에 도착했어요' : m.sent ? '다시 보내기' : t ? 'ThinQ에 저장' : 'ThinQ로 레시피 보내기' }
  const side = t ? { title: '저장해서 이어보기', lines: ['TV에서 찾은 내용을', '내 폰에서도', '확인할 수 있어요.'], save, back: { id: 'tv', label: '방송으로 돌아가기' }, status: sent, note: '※ ThinQ 직접 저장은 LG 연동 자리 · 지금은 LG 버디로 내 폰에 보내요' }
    : { title: 'LG 스마트 가전이 있으면', lines: ['ThinQ로 레시피를 보내 두면', '불 세기와 시간을 가전이 맞춰 줘요.', '없으면 이 순서대로 따라 하세요.'], save, back: { id: 'tv', label: '방송으로 돌아가기' },
      status: sent || (r.cook || [])[0] || '', note: '※ 가전 연동은 LG ThinQ 연결 제안 자리 · 지금은 LG 버디로 내 폰에 보내요' }
  return { head: t ? 'AI 나들이 플래너' : 'AI 요리 도우미', loading: !m.result, error: r.error || '',
    title: !m.result ? '만들고 있어요…' : r.error ? '만들지 못했어요.' : r.title, sub: !m.result ? '잠시만 기다려 주세요.' : r.error || r.sub,
    name: r.name || '', note: r.note || '', days: r.days || [], side,
    foot: t ? '여는 날·시간·값은 자료가 없어 넣지 않았어요. 가기 전에 꼭 확인해 주세요.' : '방송 레시피 그대로가 아니라, 같은 음식의 일반 요리법을 우리 집 조건에 맞춘 거예요.' }
}

export function S11() {
  const { st } = useTv(), v = { ...S11_DEF, ...(premVm(st, 's11') || {}) }
  return (
    <>
      <Head right={v.head} />
      <div className="absolute overflow-hidden" style={{ left: 72, top: 155, width: 1776, height: 776, borderRadius: 24, background: '#202226' }}>
        <Img x={908} y={0} w={868} h={776} r={0} k={v.img} />
        <div className="absolute" style={{ left: 0, top: 0, width: 1776, height: 776, background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.96) 36%,rgba(8,9,11,.43) 68%,rgba(8,9,11,.04) 100%)' }} />
      </div>
      <FE x={118} base={269} wd={840} px={39} color="#FAFAFB" w={700}>{v.title}</FE>
      {(v.lines || []).slice(0, 2).map((t, i) => <FE key={i} x={118} base={333 + i * 44} wd={840} px={26} color="#D0D2D5">{t}</FE>)}
      <div className="absolute" style={{ left: 118, top: 488, width: 622, height: 160, borderRadius: 20, background: '#24272D' }} />
      <FE x={148} base={547} wd={570} px={28} color="#FAFAFB" w={700}>{v.card.title}</FE>
      <FE x={148} base={593} wd={570} px={23} color="#D0D2D5">{v.card.sub}</FE>
      <LB id={v.make.id} x={118} y={732} w={360} h={66} kind="pri s13p" px={26}>{v.make.label}</LB>
      <LB id={v.skip.id} x={499} y={732} w={250} h={66} kind="s13o" px={26}>{v.skip.label}</LB>
      <FT x={74} base={1042} px={19} color="#A3A6AB">{v.foot || ''}</FT>
    </>
  )
}

// 피그마 07.1 MyPoint 이용권선택: 고른(포커스) 카드 = 흰 2px 테두리 + 흰 버튼, 나머지 = #2E2E2E + 검은 버튼
const O = [
  ['광고 보고 무료로 이용', ['광고를 시청하면 여행 일정,', '레시피 등 원하는 AI 맞춤 자료를', '한 번 무료로 만들 수 있어요.'], '광고 시청 후 1회 무료 이용', '무료로 체험하기'],
  ['1회 이용권 구매', ['구독하지 않고 필요할 때만 결제하세요.', '원하는 AI 맞춤 자료를', '손쉽게 한 번 만들 수 있어요.'], '한 번 결제하고 1회 이용', '1회 구매하기'],
  ['ZONE+ 구독', ['여행 일정부터 요리, 취미 활동까지', '다양한 AI 맞춤 기능을 구독 기간 동안', '반복해서 이용할 수 있어요.'], '정기 구독으로 반복 이용', '구독 알아보기'],
]
function PassCard({ i }) {
  const [a, b, c, d] = O[i], x = [81, 677, 1274][i], { on, props } = useFocusable('o' + i)
  return (
    <>
      <div {...props} className={`el f fz${on ? ' on' : ''}`} style={{ left: x, top: 340, width: i ? 566 : 564, height: 638, borderRadius: 24, background: on ? '#313131' : '#2E2E2E', boxShadow: on ? 'inset 0 0 0 2px #fff' : 'none', cursor: 'pointer' }} />
      <FT x={x + 65} base={435} px={40} w={700}>{a}</FT>
      {b.map((t, j) => <FT key={j} x={x + 65} base={496 + j * 42} px={28} color="#C7CBD3">{t}</FT>)}
      <div className="absolute" style={{ left: x + 65, top: 631, width: i ? 438 : 434, height: 1, background: '#B0B0B0' }} />
      <FT x={x + 65} base={702} px={32} color="#C7CBD3">이용 조건</FT>
      <FT x={x + 65} base={760} px={32} color="#C7CBD3" w={600}>{c}</FT>
      <div className="el" style={{ left: x + 65, top: 832, width: i ? 437 : 434, height: 89, borderRadius: 16, background: on ? '#fff' : '#141414', boxShadow: on ? 'none' : 'inset 0 0 0 1px #DBDBDB', color: on ? '#2A2A2A' : '#fff', fontSize: 28, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{d}</div>
    </>
  )
}
export function S12() {
  return (
    <>
      <div className="absolute inset-0 bg-tv" />
      <FigHead />
      <FT x={80} base={184} px={53} w={600}>AI 맞춤 기능을 어떻게 이용하시겠어요?</FT>
      <FT x={80} base={240} px={28} color="#C7CBD3">방송에서 관심 있는 여행지, 요리, 취미 정보를 AI가 나에게 맞는 일정표나 정리 자료로 만들어 드려요.</FT>
      <FT x={80} base={282} px={28} color="#C7CBD3">무료 체험, 1회 구매, 구독 중 원하는 방법을 선택해 주세요.</FT>
      {[0, 1, 2].map(i => <PassCard key={i} i={i} />)}
    </>
  )
}

export function Ad() {
  const { st } = useTv()
  return (
    <>
      <Img x={0} y={0} w={1920} h={1080} r={0} k="coast2" />
      <div className="shade" style={{ background: '#000c' }} />
      <T x={760} y={470} px={44} cls="b">광고 보는 중</T>
      <T x={760} y={540} px={28} cls="d">{`${st.ad}초 뒤 1회 무료 이용권을 받아요`}</T>
    </>
  )
}

// 한 칸은 두 줄까지 줄바꿈. 줄 수를 어림해 칸 사이를 정하고, 안 들어가면 판만 아래로 늘림(피그마 362 → 최대 493)
const wid = t => [...String(t)].reduce((a, c) => a + (/[ᄀ-ᇿ㄰-㆏가-힣①-⓿　-〿一-鿿]/.test(c) ? 22 : 12), 0)
// 피그마 07.3 AI 맞춤 기능 이용 (여행 결과). 좌표·색·크기는 SVG 값 그대로. 서버 결과(글 목록)는 칸마다 제목으로 넣음
const T13 = { title: '나만의 아말피 해안 2일 여행 완성', sub: '방송 속 포지타노를 바탕으로 일정 · 이동 · 맛집 · 준비물까지 한 번에 준비했어요.', place: '아말피',
  days: [
    { label: 'DAY 1', title: '포지타노의\n낭만을 걷는 날', xs: [359.5, 637.5, 927.5], stops: [{ time: '오전 10:00', title: '포지타노 골목 산책', desc: '형형색색 골목과\n바다 전망 즐기기' }, { time: '오후 1:00', title: '해변가 레스토랑', desc: '지중해 해산물로 즐기는\n현지 맛집' }, { time: '오후 4:00', title: '전망대 방문', desc: '포지타노 전경이\n한눈에!' }] },
    { label: 'DAY 2', title: '아말피의\n역사와 바다', xs: [359.5, 643, 906], stops: [{ time: '오전 9:30', title: '아말피 구시가지', desc: '두오모 성당과\n역사적인 거리 탐방' }, { time: '오후 12:30', title: '해안 산책로', desc: '바다를 따라 걷는\n힐링 코스' }, { time: '오후 4:00', title: '여행 마무리', desc: '여유로운 해변 카페와\n기념품 쇼핑' }] },
  ] }
const Pill13 = ({ x, y, children }) => <div className="absolute flex h-[43px] items-center whitespace-nowrap rounded-[21.5px] bg-[#292929] px-[21px] text-[19px] font-semibold text-white shadow-[inset_0_0_0_1px_#A5A5A5]" style={{ left: x, top: y }}>{children}</div>
const Lines = ({ x, base, px, lh, color = '#fff', w = 400, text }) => String(text || '').split('\n').slice(0, 2).map((t, i) => <FT key={i} x={x} base={base + i * lh} px={px} color={color} w={w}>{t}</FT>)

function S13Travel() {
  const { st } = useTv()
  const m = st.prem, vm = premVm(st, 's13'), r = m && m.result
  const live = !!vm && !(r && r.error)
  const days = live ? (vm.days || []).slice(0, 2).map(d => ({ label: d.label, title: d.title, xs: [359.5, 637.5, 927.5], stops: (d.stops || (d.items || []).map(t => ({ title: t }))).slice(0, 3) })) : m ? [] : T13.days   // 12/14 사용자: 서버 길이면 아말피 예시를 절대 안 띄움 (예시 = 서버 없이 연 화면만)
  const place = m && m.place ? m.place.name : T13.place
  const bg = !m || /포지타노|아말피/.test(place)
  return (
    <>
      <div className="absolute inset-0 bg-[#08090B]" />
      {bg ? <img src={s13Bg} alt="" className="absolute select-none" style={{ left: 248, top: 0, width: 1672, height: 941 }} draggable={false} />
        : <><Img x={248} y={0} w={1672} h={941} r={0} k={photoOf(m.place) || (PG[st.prog] || {}).img || 'cinque'} /><div className="absolute" style={{ left: 248, top: 0, width: 1672, height: 941, background: 'linear-gradient(90deg,#08090B 0%,rgba(8,9,11,.55) 45%,rgba(8,9,11,0) 100%),linear-gradient(0deg,#08090B 0%,rgba(8,9,11,0) 40%)' }} /></>}
      <FigHead narrow right="AI 여행 플래너" />
      <FE x={83} base={200} wd={1180} px={53} w={600}>{live ? vm.name || vm.title : m ? `나만의 ${place} 여행 계획` : T13.title}</FE>
      <FE x={82} base={255} wd={1180} px={26} color="#C7CBD3">{live ? vm.note || '' : m && m.loading ? '방송 속 장소로 계획을 만들고 있어요…' : r && r.error ? r.error : T13.sub}</FE>
      <FB id="tv" x={1293} y={151} w={263} h={62} px={24}>방송으로 돌아가기</FB>
      <FB id="thinq" x={1576} y={150} w={264} h={63} kind="pri" px={24}>{m && m.sent ? '보냈어요' : st.saved13 ? '저장했어요' : 'ThinQ에 저장하기'}</FB>
      {m && m.loading ? <div className="absolute" style={{ left: 570, top: 560, width: 120, height: 120, borderRadius: '50%', border: '8px solid #3A3D44', borderTopColor: '#fff', boxSizing: 'border-box', animation: 'zfspin 1.2s linear infinite' }} />
        : days.map((d, j) => {
          const y = 323 + j * 328
          return (
            <span key={j}>
              <div className="absolute rounded-[24px] bg-[rgba(46,46,46,0.2)]" style={{ left: 80, top: y, width: 1100, height: 288 }} />
              <img src={dots} alt="" className="absolute select-none" style={{ left: 246, top: y + 75 }} draggable={false} />
              <div className="absolute flex h-[55px] items-center justify-center whitespace-nowrap rounded-[27.5px] bg-white px-[26px] text-[22px] font-bold text-[#0E0E0E]" style={{ left: 138, top: y + 51.5, minWidth: 112 }}>{d.label}</div>
              {d.title && <Lines x={139} base={y + 164} px={30} lh={49} w={600} text={d.title} />}
              {d.stops.map((p, k) => (
                <span key={k}>
                  {p.time && <Pill13 x={d.xs[k]} y={y + 58}>{p.time}</Pill13>}
                  <FE x={d.xs[k]} base={y + 146.5} wd={k < 2 ? 260 : 240} px={26} w={600}>{p.title}</FE>
                  {p.desc && <Lines x={d.xs[k]} base={y + 190} px={22} lh={36.5} color="#CBCBCB" text={p.desc} />}
                </span>
              ))}
            </span>
          )
        })}
      <div className="absolute rounded-[24px] bg-[rgba(46,46,46,0.2)]" style={{ left: 1220, top: 323, width: 620, height: 616 }} />
      {bg ? <img src={s13Trip} alt="" className="absolute rounded-[24px] object-cover" style={{ left: 1307, top: 388, width: 447, height: 214 }} />
        : <Img x={1307} y={388} w={447} h={214} r={24} k={photoOf(m.place) || (PG[st.prog] || {}).img || 'cinque'} />}
      <FE x={1307} base={656} wd={500} px={30} w={600}>실제로 {place}{eu(place)}로 떠나볼까요?</FE>
      <Lines x={1307} base={706} px={24} lh={40} color="#CBCBCB" text={`${place === T13.place ? '포지타노와 아말피' : place}${place === T13.place ? '가' : ga(place)} 포함된 믿을 수 있는 여행 상품을 추천해드려요.`.replace(/(있는) /, '$1\n')} />
      <FB id="trip" x={1307} y={784} w={447} h={90} kind="d4" px={28}>{place} 여행 상품 보기</FB>
    </>
  )
}
const fin = w => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : 0 }
const eu = w => { const f = fin(w); return f && f !== 8 ? '으' : '' }   // 받침 있으면 '으로' (ㄹ 받침은 '로')
const ga = w => (fin(w) ? '이' : '가')

export function S13() {
  const { st } = useTv()
  return s13New(st) ? <S13Travel /> : <S13Old />
}

function S13Old() {
  const { st } = useTv()
  const vm = premVm(st, 's13') || (st.saved13 ? { side: { save: { id: 'thinq', label: '저장했어요' } } } : null)
  const v = { ...S13_DEF, ...(vm || {}) }, sd = { ...S13_DEF.side, ...(v.side || {}) }
  const days = (v.days || []).slice(0, 2), lh = 29
  const cols = days.map((d, j) => { const w = days.length === 1 ? 1067 : 515, items = (d.items || []).slice(0, 7); return { label: d.label, x: days.length === 1 ? 117 : [117, 669][j], w, items, L: items.reduce((a, t) => a + (wid(t) > w - 84 ? 2 : 1), 0) } })
  const need = Math.max(0, ...cols.map(c => c.L * lh + Math.max(0, c.items.length - 1) * 14)), bh = Math.min(493, Math.max(362, need + 125))
  return (
    <>
      <Head right={v.head} />
      <FE x={72} base={187} wd={1776} px={40} color="#FAFAFB" w={700}>{v.title}</FE>
      <FE x={73} base={232} wd={1776} px={23} color="#D0D2D5">{v.sub || ''}</FE>
      <div className="el" style={{ left: 72, top: 275, width: 1160, height: 693, borderRadius: 22, background: '#202226' }} />
      {v.loading ? <div className="el" style={{ left: 592, top: 560, width: 120, height: 120, borderRadius: '50%', border: '8px solid #3A3D44', borderTopColor: '#fff', boxSizing: 'border-box', animation: 'zfspin 1.2s linear infinite' }} />
        : !v.error && (
          <>
            <FE x={116} base={355} wd={1070} px={35} color="#FAFAFB" w={700}>{v.name || ''}</FE>
            <FE x={117} base={398} wd={1070} px={22} color="#D0D2D5">{v.note || ''}</FE>
            {cols.map(({ label, x, w, items, L }, j) => {
              const n = items.length, gap = n > 1 ? Math.max(6, Math.min(40, Math.floor((bh - 125 - L * lh) / (n - 1)))) : 0
              return (
                <span key={j}>
                  <div className="el" style={{ left: x, top: 447, width: w, height: bh, borderRadius: 18, background: '#2B2E32' }} />
                  <FE x={x + 28} base={510} wd={w - 56} px={27} color="#FAFAFB" w={700}>{label}</FE>
                  <div className="el" style={{ left: x + 29, top: 558, width: w - 58, height: bh - 125, display: 'flex', flexDirection: 'column', gap, overflow: 'hidden', whiteSpace: 'normal' }}>
                    {items.map((t, k) => (
                      <div key={k} style={{ display: 'flex', alignItems: 'flex-start', flex: 'none' }}>
                        <div style={{ flex: 'none', width: 10, height: 10, marginTop: (lh - 10) / 2, borderRadius: '50%', background: '#fff' }} />
                        <div className="clamp" style={{ marginLeft: 15, fontSize: 22, lineHeight: `${lh}px`, color: '#FAFAFB', wordBreak: 'keep-all', WebkitLineClamp: 2 }}>{t}</div>
                      </div>
                    ))}
                  </div>
                </span>
              )
            })}
          </>
        )}
      <div className="el" style={{ left: 1260, top: 275, width: 588, height: 693, borderRadius: 22, background: '#202226' }} />
      <FE x={1302} base={355} wd={510} px={32} color="#FAFAFB" w={700}>{sd.title}</FE>
      {(sd.lines || []).slice(0, 3).map((t, i) => <FE key={i} x={1302} base={415 + i * 40} wd={510} px={23} color="#D0D2D5">{t}</FE>)}
      {sd.status && <div className="el" style={{ left: 1302, top: +(560 - 22 * 0.95).toFixed(1), width: 503, fontSize: 22, lineHeight: 1.3, color: '#FAFAFB', fontWeight: 500, whiteSpace: 'pre-line', wordBreak: 'keep-all' }}>{sd.status}</div>}
      <LB id={sd.save.id} x={1300} y={629} w={505} h={66} kind="pri s13p" px={25}>{sd.save.label}</LB>
      <LB id={sd.back.id} x={1300} y={717} w={505} h={66} kind="s13o" px={25}>{sd.back.label}</LB>
      <div className="el" style={{ left: 1304, top: +(876 - 17 * 0.95).toFixed(1), width: 503, fontSize: 17, lineHeight: 1.3, color: '#A3A6AB' }}>{sd.note || ''}</div>
      <FT x={74} base={1042} px={19} color="#A3A6AB">{v.foot || ''}</FT>
    </>
  )
}
