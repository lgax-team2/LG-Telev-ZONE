import { Dotted,HeadRow } from '../components/layout.tsx'
import { NEWZONE,TILE_KEY,ZONES } from '../data/demo.ts'
import { FICON,ICON } from '../data/icons.ts'
import { pic } from '../data/pics.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { zoneName as zname } from '../lib/zone-label.ts'
import { ENG } from '../state/eng.ts'
import { svSummary } from '../state/saved.ts'
import { homeOrder,mpHead,mpPlace } from '../state/tv.ts'

// 04 서비스 메인 홈 (피그마 03 LG 테레비 ZONE 메인홈). 색·글자 크기는 피그마 그대로, 배치는 flex (반응형)

// 12/15 사용자 스크린샷 기준: 칸 색·아이콘은 자리 순서대로 (어느 ZONE 이 오든) 파랑·냄비 → 보라·음표 → 청록·비행기 → 주황·책
const KEY_ICON = { food: 'pot', travel: 'plane', memory: 'note', culture: 'book', animal: 'paw', love: 'heart' }
const SLOT = [['#487DD5', '#0E2752', 'pot', '#3562B0'], ['#6E3EA8', '#300860', 'note', '#6E3EA8'], ['#1B6D89', '#042F48', 'plane', '#427D90'], ['#E47549', '#B33300', 'book', '#E48A67']]
// '취향 추천' 배지 (12/14 사용자: 위 큰 화면 = '나만의 편성표', 아래 ZONE = '취향 추천') = 칸 바탕색을 연하게, 글자는 같은 색 진하게 (대비 4.5 이상)
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * t).toString(16).padStart(2, '0') }).join('')
const hexLum = c => { const v = [1, 3, 5].map(i => { const x = parseInt(c.slice(i, i + 2), 16) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
function pillOf(c1, c2) {
  const bg = hexMix(c1, '#ffffff', 0.55); let fg = hexMix(c2, c1, 0.3)
  for (let n = 0; n < 8 && (hexLum(bg) + 0.05) / (hexLum(fg) + 0.05) < 4.5; n++) fg = hexMix(fg, '#000000', 0.15)
  return [bg, fg]
}

// 칸 안 이름: 10자 넘으면 띄어쓰기에서 두 줄로 고르게
function bal2(t) {
  if (t.length <= 10) return t
  const w = t.split(' '); let best = null
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), d = Math.max(a.length, b.length); if (!best || d < best[0]) best = [d, a + '\n' + b] }
  return best ? best[1] : t
}
export function FIcon({ ic, cx, cy }: any) {
  const f = FICON[ic]
  return f
    ? <svg className="absolute" style={{ left: cx - 40, top: cy - 40 }} width="80" height="80" viewBox={`${f[0] - 40} ${f[1] - 40} 80 80`} dangerouslySetInnerHTML={{ __html: f[2] }} />
    : <svg className="absolute opacity-60" style={{ left: cx - 27, top: cy - 27 }} width="54" height="54" viewBox="0 0 72 72" dangerouslySetInnerHTML={{ __html: ICON[ic] || ICON.spark }} />
}

// ZONE 칸 (반응형: 줄 너비를 4칸이 나눠 가짐, 높이 220 고정. 안의 원·아이콘은 오른쪽에 붙음)
function ZoneTile({ k, i }: any) {
  // 12/21 사용자: 사랑 ZONE 은 늘 핑크, 5번째부터(동물 등)는 자리 색이 앞 칸과 겹치지 않게 ZONE 고유 색
  const z = k === 'new' ? NEWZONE : ZONES[k], base = z && z.key ? z.key.split('+')[0] : ''
  const [c1, c2, ic0, cc] = TILE_KEY[base] && (base === 'love' || i >= SLOT.length) ? TILE_KEY[base] : SLOT[i % SLOT.length]
  // 12/16 2차 점검: 아이콘은 칸 순서가 아니라 ZONE 주제로 (여행 칸에 음표·추억 칸에 비행기가 뜨던 것)
  const ic = (z && z.key && KEY_ICON[z.key.split('+')[0]]) || ic0
  const { on, props } = useFocusable('z' + k), [pb, pf] = pillOf(c1, c2)
  return (
    <div {...props} className={`relative h-[220px] min-w-0 flex-1 cursor-pointer overflow-hidden rounded-[28px] ${on ? 'tv-focus' : ''}`} style={{ background: `linear-gradient(90deg,${c1},${c2})` }}>
      <div className="absolute right-[28px] top-[28px] h-[164px] w-[164px]">
        <div className="absolute inset-0 rounded-full opacity-25" style={{ background: cc }} />
        <div className="absolute inset-6 rounded-full opacity-25" style={{ background: cc }} />
        <FIcon ic={ic} cx={82} cy={82} />
      </div>
      {(i === 0 || k === 'new') && (
        <div className="absolute left-10 top-9 flex h-[37px] items-center rounded-[18.5px] px-4 text-[18px] font-semibold" style={{ background: pb, color: pf }}>{k === 'new' ? '새 ZONE' : '취향 추천'}</div>
      )}
      {/* 12/16 사용자: 제목 = ZONE 이름('금강산도 식후경'), 아래 줄 = 다루는 주제. 12/15 '음식 ZONE' 고정 제목은 되돌림. 제목은 아래(145px)에 맞춰 위로 자라고, 주제 줄은 158px 고정 */}
      <div className="absolute bottom-[75px] left-10 right-[162px] whitespace-pre text-[28px] font-semibold leading-[30px] text-white">{bal2(zname(z))}</div>
      <div className="absolute left-10 right-[122px] top-[158px] truncate text-[22px] leading-[26px] text-[#DADADA]">{z.theme ? <Dotted text={z.theme} /> : `${z.tile} ZONE`}</div>
    </div>
  )
}

// 12/15 사용자 시안: 오른쪽 위 = '프로그램 검색하기'(어두운 버튼) + '이어서 보기'(흰 버튼). 검색창·마이크·프로필 동그라미 없음
function Search() {
  const { on, props } = useFocusable('nmic')
  return (
    <div {...props} className={`flex h-[60px] w-[214px] shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#222D3D] text-[20px] font-semibold text-[#F3F3F3] ${on ? 'tv-focus' : ''}`}>
      <svg width="20" height="20" viewBox="1306 62 20 20"><path d="M1314.33 63.75C1310.7 63.75 1307.75 66.6975 1307.75 70.3333C1307.75 73.9692 1310.7 76.9167 1314.33 76.9167C1315.88 76.9167 1317.3 76.3826 1318.43 75.4886L1322.55 79.6136C1322.85 79.9065 1323.32 79.9065 1323.61 79.6136C1323.91 79.3207 1323.91 78.8459 1323.61 78.553L1319.49 74.4279C1320.38 73.3039 1320.92 71.881 1320.92 70.3333C1320.92 66.6975 1317.97 63.75 1314.33 63.75ZM1309.25 70.3333C1309.25 67.5259 1311.53 65.25 1314.33 65.25C1317.14 65.25 1319.42 67.5259 1319.42 70.3333C1319.42 73.1408 1317.14 75.4167 1314.33 75.4167C1311.53 75.4167 1309.25 73.1408 1309.25 70.3333Z" fillRule="evenodd" fill="#F3F3F3" /></svg>방송 찾기
    </div>
  )
}
function AllLink() {
  const { on, props } = useFocusable('all')
  return (
    <div {...props} className={`flex h-[34px] cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-lg px-2 text-[20px] font-medium text-[#D6DBE8] ${on ? 'tv-focus' : ''}`}>
      전체보기<svg width="9" height="15" viewBox="1831 575 9 15"><path d="M1831.55 575.302C1831.26 575.595 1831.26 576.07 1831.55 576.363L1837.69 582.499L1831.55 588.636C1831.26 588.928 1831.26 589.403 1831.55 589.696C1831.85 589.989 1832.32 589.989 1832.61 589.696L1839.28 583.03C1839.57 582.737 1839.57 582.262 1839.28 581.969L1832.61 575.302C1832.32 575.009 1831.85 575.009 1831.55 575.302Z" fill="#D6DBE8" /></svg>
    </div>
  )
}
function Resume() {
  const { on, props } = useFocusable('resume')
  return (
    <div {...props} className={`flex h-[60px] w-[182px] shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-white text-[20px] font-semibold text-[#111827] ${on ? 'tv-focus' : ''}`}>
      <svg width="22" height="22" viewBox="0 0 22 22"><circle cx="11" cy="11" r="9.5" fill="none" stroke="#111827" strokeWidth="1.6" /><path d="M8.5 6.8V15.2L15.2 11L8.5 6.8Z" fill="#111827" /></svg>이어서 보기
    </div>
  )
}
// 배너 오른쪽 사진 = 앞줄 첫 ZONE 의 대표 사진 (없으면 지금 추천 방송 사진)
const heroPic = HO => { const z = ZONES[HO.find(k => k !== 'new')]; return (z && z.hero) || (ENG.hero ? ENG.hero.img : 'homehero') }
// 반응형 버튼 (피그마 FB 와 같은 모양, 좌표 없음)
function Btn({ id, w, kind, children }: any) {
  const { on, props } = useFocusable(id)
  const look = { pri: 'bg-white text-[#2F2F2F]', g: 'bg-[#352D2F] text-white', l: 'bg-[#C5D6F2] text-[#253043]' }[kind]
  return <div {...props} className={`flex h-14 shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-2xl text-[18px] font-semibold ${look} ${on ? 'tv-focus' : ''}`} style={{ width: w }}>{children}</div>
}
// 줄 제목: '나의 ZONE | 내 취향대로…'
function SecHead({ title, sub, children }: any) {
  return (
    <div className="flex h-[34px] items-center whitespace-nowrap text-[28px] leading-[1.19]">
      <span className="font-bold text-[#D6DBE8]">{title}</span>
      <span className="mx-[17px] h-[14px] w-px bg-[#787878]" />
      <span className="font-medium text-[#ABB0BC]">{sub}</span>
      <div className="ml-auto">{children}</div>
    </div>
  )
}

// 04 서비스 메인 홈 = 반응형 (12/15 사용자: Tailwind flex 로). 판 전체를 씀: 창이 넓으면 칸·띠가 옆으로, 높으면 큰 화면이 위아래로 커짐.
// 크기·색·글자는 피그마 1920×1080 값 그대로 (좌우 여백 80, 위 48, 아래 48)
export default function Home() {
  const { st } = useTv()
  const HO = homeOrder(st), off = Math.min(st.homeOff || 0, Math.max(0, HO.length - 4)), band = svSummary(st, mpPlace, mpHead)
  return (
    <div className="absolute inset-0 flex flex-col px-20 pb-12 pt-12" style={{ background: 'linear-gradient(150.6deg,#0B1120,#111827)' }}>
      <header className="flex h-[60px] shrink-0 items-center">
        <HeadRow />
        <div className="ml-auto flex gap-5"><Search /><Resume /></div>
      </header>

      {/* 큰 화면: 그림 + 왼쪽 검정 그라데이션. 창이 높으면 이 칸이 커짐 */}
      <section className="relative mt-[25px] min-h-[397px] flex-1 overflow-hidden rounded-[40px] bg-black">
        <div className="absolute inset-y-0 left-[640px] right-0 bg-cover bg-center" style={{ backgroundImage: `url('${pic(heroPic(HO))}')` }} />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,#000 0,#000 640px,rgba(0,0,0,.55) 920px,rgba(0,0,0,0) 1260px)' }} />
        {/* 12/15 사용자: 배너 글은 시안 그대로 고정, 오른쪽 사진만 취향(앞줄 첫 ZONE)에 따라 */}
        <div className="relative flex h-full flex-col justify-center pl-20 whitespace-nowrap leading-[1.19]">
          <div className="flex h-[37px] w-fit items-center rounded-full bg-[#A50034] px-5 text-[18px] font-medium text-white">오늘의 나만의 편성표</div>
          <div className="mt-[23px] text-[28px] font-medium text-white">오늘 볼 방송을 이어 놓았어요.</div>
          <div className="mt-3 max-w-[900px] truncate text-[53px] font-bold text-white">좋아하는 방송부터 새로운 발견까지</div>
          <div className="mt-5 max-w-[900px] truncate text-[28px] text-[#BFBFBF]">요리·여행·고향 이야기까지, 좋아하실 방송만 골랐어요.</div>
          <div className="mt-[37px] flex gap-6">
            <Btn id="watch" w={150} kind="pri"><svg width="11" height="14" viewBox="0 0 11 14"><path d="M0 0V14L11 7L0 0Z" fill="#2F2F2F" /></svg>바로 보기</Btn>
            <Btn id="sched" w={131} kind="g">편성표 보기</Btn>
          </div>
        </div>
      </section>

      {/* 나의 ZONE: 4칸이 줄 너비를 나눠 가짐 (옆으로 넘기면 다음 칸) */}
      <div className="mt-[35px]"><SecHead title="나의 ZONE" sub="좋아하는 주제별로 이어 보는 방송"><AllLink /></SecHead></div>
      <div className="mt-6 flex shrink-0 gap-6">{HO.slice(off, off + 4).map((k, j) => <ZoneTile key={k} k={k} i={off + j} />)}</div>

      {/* 12/15 사용자 시안: '나의 저장 정보' 띠 = 북마크 · 저장한 정보 · 개수 · 실제 저장한 것으로 만든 한 줄 · 저장한 정보 보기 */}
      <div className="mt-[35px]"><SecHead title="저장한 정보" sub="방송을 보며 궁금했던 내용을 모아 두었어요." /></div>
      <div className="mt-4 flex h-[104px] shrink-0 items-center rounded-[28px] bg-[#253043] pl-10 pr-10">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[18px] bg-[rgba(63,84,120,.8)]">
          <svg width="32" height="32" viewBox="0 0 24 24"><path d="M6 3.5h12a.5.5 0 0 1 .5.5v16.2l-6.5-4.1-6.5 4.1V4a.5.5 0 0 1 .5-.5Z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /></svg>
        </div>
        <span className="ml-8 whitespace-nowrap text-[28px] font-bold text-[#D6DBE8]">저장한 정보</span>
        <span className="ml-7 flex h-9 shrink-0 items-center rounded-[18px] bg-[#3B5BA5] px-4 text-[22px] font-semibold text-white">{band.count ? `${band.count}개` : '예시'}</span>
        <span className="mx-[17px] h-[14px] w-px shrink-0 bg-[#787878]" />
        <span className="min-w-0 flex-1 truncate text-[28px] font-medium text-[#ABB0BC]">{band.line}</span>
        <Btn id="svgo" w={190} kind="l">저장한 정보 보기</Btn>
      </div>
    </div>
  )
}
