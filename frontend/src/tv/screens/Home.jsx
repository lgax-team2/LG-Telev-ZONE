import { ICON, FICON } from '../data/icons.js'
import { NEWZONE, TILE, TILE_KEY, ZONES } from '../data/demo.js'
import { pic } from '../data/pics.js'
import { HOME_HERO, homeOrder, mpHead, mpPlace } from '../state/tv.js'
import { svBand } from '../state/saved.js'
import { ENG } from '../state/eng.js'
import { useTv } from '../ui/context.js'
import { Dotted, FB, FigHead, FT, Pill, VBar, useFocusable } from '../ui/figma.jsx'
import { FE } from '../ui/parts.jsx'

// 04 서비스 메인 홈 (피그마 03 LG 테레비 ZONE 메인홈, 좌표·색·글자 그대로)
export const tileOf = k => (k === 'new' ? TILE.new : TILE[k] || TILE_KEY[ZONES[k].key] || TILE.new)
// '취향 추천' 배지 (12/14 사용자: 위 큰 화면 = '나만의 편성표', 아래 ZONE = '취향 추천') = 칸 바탕색을 연하게, 글자는 같은 색 진하게 (대비 4.5 이상)
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * t).toString(16).padStart(2, '0') }).join('')
const hexLum = c => { const v = [1, 3, 5].map(i => { const x = parseInt(c.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
export function pillOf(c1, c2) {
  const bg = hexMix(c1, '#ffffff', 0.55); let fg = hexMix(c2, c1, 0.3)
  for (let n = 0; n < 8 && (hexLum(bg) + 0.05) / (hexLum(fg) + 0.05) < 4.5; n++) fg = hexMix(fg, '#000000', 0.15)
  return [bg, fg]
}
export const zname = z => z.name.replace(/\s*ZONE$/, '')
// 칸 안 이름: 10자 넘으면 띄어쓰기에서 두 줄로 고르게
export function bal2(t) {
  if (t.length <= 10) return t
  const w = t.split(' '); let best = null
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), d = Math.max(a.length, b.length); if (!best || d < best[0]) best = [d, a + '\n' + b] }
  return best ? best[1] : t
}
export function FIcon({ ic, cx, cy }) {
  const f = FICON[ic]
  return f
    ? <svg className="absolute" style={{ left: cx - 40, top: cy - 40 }} width="80" height="80" viewBox={`${f[0] - 40} ${f[1] - 40} 80 80`} dangerouslySetInnerHTML={{ __html: f[2] }} />
    : <svg className="absolute opacity-60" style={{ left: cx - 27, top: cy - 27 }} width="54" height="54" viewBox="0 0 72 72" dangerouslySetInnerHTML={{ __html: ICON[ic] || ICON.spark }} />
}

function ZoneTile({ k, i, off }) {
  const z = k === 'new' ? NEWZONE : ZONES[k], [c1, c2, ic, cc] = tileOf(k), x = 80 + (i - off) * 446
  const { on, props } = useFocusable('z' + k), [pb, pf] = pillOf(c1, c2)
  return (
    <div {...props} className={`absolute top-0 h-[220px] w-[422px] cursor-pointer overflow-hidden rounded-[28px] ${on ? 'tv-focus' : ''}`} style={{ left: x, background: `linear-gradient(90deg,${c1},${c2})` }}>
      <div className="absolute left-[230px] top-[28px] h-[164px] w-[164px] rounded-[82px] opacity-25" style={{ background: cc }} />
      <div className="absolute left-[254px] top-[52px] h-[116px] w-[116px] rounded-[58px] opacity-25" style={{ background: cc }} />
      <FIcon ic={ic} cx={312} cy={110} />
      {(i === 0 || k === 'new') && (
        <div className="absolute left-10 top-9 flex h-[37px] items-center justify-center rounded-[18.5px] text-[18px] font-semibold" style={{ width: k === 'new' ? 100 : 108, background: pb, color: pf }}>{k === 'new' ? '새 ZONE' : '취향 추천'}</div>
      )}
      {/* 이름은 아래(145px)에 맞춰 위로 자라고, 설명 줄은 158px 고정 */}
      <div className="absolute bottom-[75px] left-10 w-[220px] whitespace-pre text-[28px] font-semibold leading-[30px] text-white">{bal2(zname(z))}</div>
      <div className="absolute left-10 top-[158px] whitespace-nowrap text-[22px] leading-[26px] text-[#DADADA]"><Dotted text={z.theme} /></div>
    </div>
  )
}

function Mic() {
  const { on, props } = useFocusable('nmic')
  return (
    <div {...props} className={`absolute left-[1720px] top-12 h-12 w-12 cursor-pointer rounded-3xl bg-[#222D3D] ${on ? 'tv-focus' : ''}`}>
      <svg width="48" height="48" viewBox="1720 48 48 48"><path d="M1744 59.0771C1745.62 59.0771 1746.93 60.4385 1746.93 62.1179V70.4799C1746.93 72.1592 1745.62 73.5206 1744 73.5206C1742.38 73.5206 1741.07 72.1592 1741.07 70.4799V62.1179C1741.07 60.4385 1742.38 59.0771 1744 59.0771Z" fill="none" strokeWidth="1.52036" stroke="#F0F4F9" /><path d="M1737.41 68.9595C1737.41 76.0545 1739.61 79.602 1744 79.602M1744 79.602C1748.39 79.602 1750.59 76.0545 1750.59 68.9595M1744 79.602V84.9233M1744 84.9233H1738.88M1744 84.9233H1749.12" fill="none" strokeWidth="1.52036" strokeLinecap="round" strokeLinejoin="round" stroke="#F0F4F9" /></svg>
    </div>
  )
}
function AllLink() {
  const { on, props } = useFocusable('all')
  return (
    <div {...props} className={`absolute left-[1744px] top-[566px] flex h-[34px] cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-lg px-2 text-[20px] font-medium text-[#D6DBE8] ${on ? 'tv-focus' : ''}`}>
      전체보기<svg width="9" height="15" viewBox="1831 575 9 15"><path d="M1831.55 575.302C1831.26 575.595 1831.26 576.07 1831.55 576.363L1837.69 582.499L1831.55 588.636C1831.26 588.928 1831.26 589.403 1831.55 589.696C1831.85 589.989 1832.32 589.989 1832.61 589.696L1839.28 583.03C1839.57 582.737 1839.57 582.262 1839.28 581.969L1832.61 575.302C1832.32 575.009 1831.85 575.009 1831.55 575.302Z" fill="#D6DBE8" /></svg>
    </div>
  )
}
// 최근 시청 이어보기 (12/15: 아래 띠 자리를 '저장한 정보'에 내주고 검색창 왼쪽 작은 버튼으로). 검색창과 같은 높이·둥글기
function Resume() {
  const { on, props } = useFocusable('resume')
  return (
    <div {...props} className={`absolute left-[1124px] top-12 flex h-12 w-[156px] cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#222D3D] text-[20px] font-semibold text-[#F3F3F3] ${on ? 'tv-focus' : ''}`}>
      <svg width="12" height="14" viewBox="0 0 11 14"><path d="M0 0V14L11 7L0 0Z" fill="#F3F3F3" /></svg>이어보기
    </div>
  )
}
const RB = ({ x, y, w, h, r, bg }) => <div className="absolute" style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: bg }} />

export default function Home() {
  const { st } = useTv()
  const HO = homeOrder(st), off = Math.min(st.homeOff || 0, Math.max(0, HO.length - 4))
  return (
    <>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(150.6deg,#0B1120,#111827)' }} />
      <FigHead />
      <Resume />
      <RB x={1292} y={48} w={388} h={48} r={12} bg="#222D3D" />
      <svg className="absolute left-[1306px] top-[62px]" width="20" height="20" viewBox="1306 62 20 20"><path d="M1314.33 63.75C1310.7 63.75 1307.75 66.6975 1307.75 70.3333C1307.75 73.9692 1310.7 76.9167 1314.33 76.9167C1315.88 76.9167 1317.3 76.3826 1318.43 75.4886L1322.55 79.6136C1322.85 79.9065 1323.32 79.9065 1323.61 79.6136C1323.91 79.3207 1323.91 78.8459 1323.61 78.553L1319.49 74.4279C1320.38 73.3039 1320.92 71.881 1320.92 70.3333C1320.92 66.6975 1317.97 63.75 1314.33 63.75ZM1309.25 70.3333C1309.25 67.5259 1311.53 65.25 1314.33 65.25C1317.14 65.25 1319.42 67.5259 1319.42 70.3333C1319.42 73.1408 1317.14 75.4167 1314.33 75.4167C1311.53 75.4167 1309.25 73.1408 1309.25 70.3333Z" fillRule="evenodd" fill="#F3F3F3" /></svg>
      <FT x={1332} base={78} px={16} color="#F3F3F3">검색어를 입력해주세요.</FT>
      <Mic />
      <RB x={1792} y={48} w={48} h={48} r={24} bg="#222D3D" />
      <FT x={1806} base={80} px={22} color="#D6DBE8" w={500}>영</FT>
      {/* 큰 화면 (80,133 1759×397 둥글기 40): 그림 + 왼쪽 검정 그라데이션 */}
      <div className="absolute left-20 top-[133px] h-[397px] w-[1759px] overflow-hidden rounded-[40px] bg-black">
        <div className="absolute inset-y-0 left-[640px] right-0 bg-cover bg-center" style={{ backgroundImage: `url('${pic(ENG.hero ? ENG.hero.img : 'homehero')}')` }} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#000 0,#000 36%,rgba(0,0,0,.55) 52%,rgba(0,0,0,0) 72%)' }} />
      </div>
      <Pill x={160} y={175} w={128}>나만의 편성표</Pill>
      <FT x={160} base={262} px={28} w={500}>오늘은 이런 방송 어떠세요?</FT>
      <FE x={160} base={331} wd={900} px={53} w={700}>{ENG.hero ? ENG.hero.title : HOME_HERO.title}</FE>
      <FE x={160} base={390} wd={900} px={28} color="#BFBFBF">{ENG.hero ? ENG.hero.line : HOME_HERO.line}</FE>
      <FB id="watch" x={160} y={433} w={166} h={56} kind="pri"><svg width="11" height="14" viewBox="184 454 11 14"><path d="M184 454V468L195 461L184 454Z" fill="#2F2F2F" /></svg>지금 시청하기</FB>
      <FB id="sched" x={350} y={433} w={131} h={56} kind="g">편성표 보기</FB>
      {/* 나의 ZONE */}
      <FT x={80} base={592} px={28} color="#D6DBE8" w={700}>나의 ZONE</FT>
      <VBar x={226} y={575.5} />
      <FT x={243} base={592} px={28} color="#ABB0BC" w={500}>내 취향대로 편성되는 방송 공간</FT>
      <AllLink />
      <div className="absolute left-[70px] top-[613px] h-[240px] w-[1780px] overflow-hidden">
        <div className="absolute left-[-70px] top-2.5">{HO.map((k, i) => <ZoneTile key={k} k={k} i={i} off={off} />)}</div>
      </div>
      {/* 나만의 방송국 · 저장한 정보 (12/15 사용자: 최근 시청 이어보기 자리 → 저장한 정보 = ZONE 유료 기능 입구, 문구는 최근 저장한 것으로 매번 바뀜.
          머리말도 시니어가 알아듣게 '나만의 편성표 | 취향에…' → '나만의 방송국 | 저장한 정보가 모여 있어요') */}
      <FT x={80} base={905} px={28} color="#D6DBE8" w={700}>나만의 방송국</FT>
      <VBar x={248} y={888.5} />
      <FT x={265} base={905} px={28} color="#ABB0BC" w={500}>저장한 정보가 모여 있어요</FT>
      <RB x={80} y={928} w={1760} h={104} r={28} bg="#253043" />
      <RB x={120} y={948} w={64} h={64} r={18} bg="rgba(63,84,120,.8)" />
      <svg className="absolute left-[132px] top-[962px]" width="40" height="40" viewBox="132 962 40 40"><path d="M152 973.333C146.483 973.333 142 977.817 142 983.333C142 986.517 143.467 988.217 144.867 989.883C145.4 990.5 145.95 991.15 146.45 991.9C146.75 992.35 146.967 992.85 147.117 993.333H145.333V996.667H158.667V993.333H156.883C157.05 992.85 157.25 992.35 157.55 991.9C158.05 991.167 158.583 990.517 159.117 989.9C160.533 988.233 162 986.5 162 983.333C162 977.817 157.517 973.333 152 973.333ZM156.567 987.733C156 988.4 155.367 989.133 154.767 990.033C154.05 991.1 153.65 992.283 153.417 993.317H150.55C150.317 992.283 149.917 991.1 149.2 990.033C148.583 989.117 147.95 988.367 147.383 987.7C146.133 986.233 145.317 985.267 145.317 983.317C145.317 979.633 148.3 976.65 151.983 976.65C155.667 976.65 158.65 979.633 158.65 983.317C158.65 985.25 157.817 986.233 156.55 987.717L156.567 987.733ZM150.333 967.083V970H153.667V964.167H150.333V967.083ZM136.25 971.95L135.333 973.333L134.417 974.717L136.917 976.383L139.417 978.05L140.333 976.667L141.25 975.283L138.75 973.617L136.25 971.95ZM143.383 965.75L142 966.667L140.617 967.583L142.283 970.083L143.95 972.583L145.333 971.667L146.717 970.75L145.05 968.25L143.383 965.75ZM167.75 971.95L165.25 973.617L162.75 975.283L163.667 976.667L164.583 978.05L167.083 976.383L169.583 974.717L168.667 973.333L167.75 971.95ZM158.95 968.25L157.283 970.75L158.667 971.667L160.05 972.583L161.717 970.083L163.383 967.583L162 966.667L160.617 965.75L158.95 968.25Z" fill="#fff" /></svg>
      <FT x={216} base={990} px={28} color="#D6DBE8" w={700}>저장한 정보</FT>
      <VBar x={378} y={973} />
      <FE x={395} base={990} wd={1240} px={28} color="#ABB0BC" w={500}>{svBand(st, mpPlace, mpHead)}</FE>
      <FB id="svgo" x={1666} y={952} w={134} h={56} kind="l">바로 보기</FB>
    </>
  )
}
