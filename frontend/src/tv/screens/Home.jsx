import { ICON, FICON } from '../data/icons.js'
import { NEWZONE, TILE, TILE_KEY, ZONES } from '../data/demo.js'
import { pic } from '../data/pics.js'
import { HOME_HERO, homeOrder, mpHead, mpPlace } from '../state/tv.js'
import { svBand, svCount } from '../state/saved.js'
import { ENG } from '../state/eng.js'
import { useTv } from '../ui/context.js'
import { FB, FigHead, FT, Pill, VBar, useFocusable } from '../ui/figma.jsx'
import { FE } from '../ui/parts.jsx'
import iconSearch from '../../../public/icon/icon_search.svg'
import iconPlay from '../../../public/icon/icon_play.svg'
import iconBookmark from '../../../public/icon/icon_bookmark.svg'

// 04 서비스 메인 홈 (피그마 03 LG 테레비 ZONE 메인홈, 좌표·색·글자 그대로)
export const tileOf = k => (k === 'new' ? TILE.new : TILE[k] || TILE_KEY[ZONES[k].key] || TILE.new)
// 12/15 사용자 스크린샷 기준: 칸 색·아이콘은 자리 순서대로 (어느 ZONE 이 오든) 파랑·냄비 → 보라·음표 → 청록·비행기 → 주황·책
const SLOT = [['#487DD5', '#0E2752', 'pot', '#3562B0'], ['#6E3EA8', '#300860', 'note', '#6E3EA8'], ['#1B6D89', '#042F48', 'plane', '#427D90'], ['#E47549', '#B33300', 'book', '#E48A67']]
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
  const z = k === 'new' ? NEWZONE : ZONES[k], [c1, c2, ic, cc] = SLOT[i % SLOT.length], x = 80 + (i - off) * 446
  const { on, props } = useFocusable('z' + k), [pb, pf] = pillOf(c1, c2)
  return (
    <div {...props} className={`absolute top-0 h-[220px] w-[422px] cursor-pointer overflow-hidden rounded-[28px] ${on ? 'tv-focus' : ''}`} style={{ left: x, background: `linear-gradient(90deg,${c1},${c2})` }}>
      <div className="absolute left-[230px] top-[28px] h-[164px] w-[164px] rounded-[82px] opacity-25" style={{ background: cc }} />
      <div className="absolute left-[254px] top-[52px] h-[116px] w-[116px] rounded-[58px] opacity-25" style={{ background: cc }} />
      <FIcon ic={ic} cx={312} cy={110} />
      {(i === 0 || k === 'new') && (
        <div className="absolute left-10 top-9 flex h-[37px] items-center justify-center rounded-[18.5px] text-[18px] font-semibold" style={{ width: k === 'new' ? 100 : 108, background: pb, color: pf }}>{k === 'new' ? '새 ZONE' : '취향 추천'}</div>
      )}
      {/* 12/15 사용자 피그마: 제목 = 고정 '음식 ZONE'(tile), 아래 서브 타이틀 = ZONE 이름 '금강산도 식후경'. 제목은 아래(145px)에 맞춰 위로 자라고, 서브 줄은 158px 고정 */}
      <div className="absolute bottom-[75px] left-10 w-[220px] whitespace-pre text-[28px] font-semibold leading-[30px] text-white">{bal2(`${z.tile || zname(z)} ZONE`)}</div>
      <div className="absolute left-10 top-[158px] w-[260px] overflow-hidden text-ellipsis whitespace-nowrap text-[22px] leading-[26px] text-[#DADADA]">{zname(z)}</div>
    </div>
  )
}

// 프로그램 검색 (12/15 사용자 피그마 상단바: 검색창 + 흰 '이어서 보기'). 누르면 말로 찾기 판 (id 는 예전 마이크 'nmic' 그대로)
function Search() {
  const { on, props } = useFocusable('nmic')
  return (
    <div {...props} className={`absolute left-[1417px] top-10 flex h-16 w-[219px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#222D3D] text-[20px] font-medium text-[#F3F3F3] ${on ? 'tv-focus' : ''}`}>
      <img src={iconSearch} width={24} height={20} alt="" />프로그램 검색하기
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
// 최근 시청 이어서 보기 (12/15 사용자 피그마 상단바: 검색창 오른쪽 흰 버튼)
function Resume() {
  const { on, props } = useFocusable('resume')
  return (
    <div {...props} className={`absolute left-[1654px] top-10 flex h-16 w-[186px] cursor-pointer items-center justify-center gap-2 rounded-2xl bg-white text-[20px] font-semibold text-[#253043] ${on ? 'tv-focus' : ''}`}>
      <img src={iconPlay} width={24} height={24} alt="" />이어서 보기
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
      <Search />
      <Resume />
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
      {/* 나의 저장 정보 (12/15 사용자 스크린샷): 북마크 아이콘 · '저장한 정보' · 개수 · 저장한 것으로 바뀌는 한 줄 · '저장한 정보 보기' */}
      <FT x={80} base={905} px={28} color="#D6DBE8" w={700}>나의 저장 정보</FT>
      <VBar x={255} y={888.5} />
      <FT x={272} base={905} px={28} color="#ABB0BC" w={500}>방송을 보며 궁금했던 내용을 모아 두었어요.</FT>
      <RB x={80} y={928} w={1760} h={104} r={28} bg="#253043" />
      <RB x={120} y={948} w={64} h={64} r={18} bg="rgba(63,84,120,.8)" />
      <img className="absolute left-[136px] top-[964px]" src={iconBookmark} width={32} height={32} alt="" />
      <FT x={216} base={990} px={28} color="#D6DBE8" w={700}>저장한 정보</FT>
      <div className="absolute left-[372px] top-[962px] flex h-9 items-center rounded-[18px] bg-[#3E5C9E] px-3.5 text-[20px] font-semibold text-white">{svCount(st, mpPlace, mpHead)}개</div>
      <VBar x={448} y={973} />
      <FE x={465} base={990} wd={1120} px={28} color="#ABB0BC" w={500}>{svBand(st, mpPlace, mpHead)}</FE>
      <FB id="svgo" x={1612} y={952} w={188} h={56} kind="l">저장한 정보 보기</FB>
    </>
  )
}
