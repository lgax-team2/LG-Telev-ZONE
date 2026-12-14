import { PG } from '../data/demo.js'
import { mpHead, mpPlace } from '../state/tv.js'
import { useTv } from '../ui/context.js'
import { FB, FigHead, FT } from '../ui/figma.jsx'
import { FE, FW, Img } from '../ui/parts.jsx'
import { FBox } from './Schedule.jsx'
import icTv from '../assets/figma/ic_tv.svg'
import icLock from '../assets/figma/ic_lock.svg'
import icChev from '../assets/figma/ic_chev.svg'
import planIll from '../assets/figma/plan_ill.svg'

// 피그마 07.1 MyPoint 정보 저장 (저장한 정보). 좌표·색·크기는 SVG 값 그대로 (글자 기준선 = 위 + 0.79×크기)
const DEF = [
  { q: '포지타노는 어디에 있나요?', prog: '걸어서 세계 속으로', tag: '여행', when: '오늘 저장', img: 'cinque',
    head: '이탈리아 포지타노 편', ask: '저 마을은 어디예요?', ans: '포지타노는 이탈리아 아말피 해안에 위치한 마을이에요. 절벽을 따라 이어지는 알록달록한 집들과 아름다운 해변 풍경으로 유명해요.',
    plan: ['이 정보로 여행 계획도 만들 수 있어요', 'AI가 여행 일정과 이동 경로, 방문지 추천, 준비물까지 나에게 맞게 정리해 드려요.'] },
  { q: '방송에 나온 요리는?', prog: '한국인의 밥상', tag: '요리', when: '어제 저장', img: 'food2',
    head: '한국인의 밥상', ask: '저 음식은 뭐예요?', ans: '방송에 나온 된장찌개예요. 집된장과 제철 채소로 끓여 구수한 맛이 나요.',
    plan: ['이 정보로 요리 준비도 할 수 있어요', 'AI가 재료와 만드는 순서를 식구 수에 맞게 정리해 드려요.'] },
]
const Ico = ({ src, x, y }) => <img src={src} alt="" className="absolute select-none" style={{ left: x, top: y }} draggable={false} />
const Dot = () => <span className="mx-[14px]">•</span>

// 지금 My Point 에서 저장한 것 = 첫 칸 (서버가 있으면 그 방송·곳, 없으면 피그마 예시)
function items(st) {
  const e = st.mp && st.mp.ep, p = mpPlace(st)
  if (!e) return DEF
  const first = { ...DEF[0], q: p ? `${p.name}${/[가-힣]$/.test(p.name) && (p.name.charCodeAt(p.name.length - 1) - 0xac00) % 28 ? '은' : '는'} 어디에 있나요?` : (st.mp.q || DEF[0].q),
    prog: e.title || st.prog, img: (PG[st.prog] || {}).img || DEF[0].img, head: mpHead(e) || e.title || st.prog, ask: st.mp.q || DEF[0].ask,
    ans: p ? [p.note, `${[p.region, p.kind].filter(Boolean).join(' ')} ‘${p.name}’로 알려진 곳이에요.`].filter(Boolean).join(' ') : String(e.say || DEF[0].ans) }
  return [first, DEF[1]]
}

export default function Saved() {
  const { st, focus } = useTv()
  const all = items(st), list = st.svOld ? [...all].reverse() : all
  const cur = list[/^i\d$/.test(focus) ? +focus.slice(1) : st.svi || 0] || list[0]
  return (
    <>
      <div className="absolute inset-0 bg-[#08090B]" />
      <FigHead narrow />
      <FT x={81} base={200} px={53} w={600}>저장한 정보</FT>
      <FB id="more" x={495} y={150} w={311} h={61} kind="pri" px={24}>저장 한도 늘리기</FB>
      <FT x={81} base={291} px={31} w={600}>총 {list.length}개</FT>
      <FBox id="sort" x={672} y={258} w={st.svOld ? 175 : 140} h={46} r={12} />
      <FT x={688} base={291} px={31} w={600}>{st.svOld ? '오래된순' : '최신순'}</FT>
      <Ico src={icChev} x={st.svOld ? 815 : 783} y={273} />
      {list.map((it, i) => {
        const y = 326 + i * 256
        return (
          <span key={i}>
            <FBox id={'i' + i} x={80.5} y={y} w={725} h={230} r={23.5} bg="#373737" />
            <Img x={133} y={y + 39} w={186} h={153} r={16} k={it.img} />
            <FE x={360} base={y + 74} wd={420} px={36} w={600}>{it.q}</FE>
            <Ico src={icTv} x={359} y={y + 110} />
            <FE x={404} base={y + 132} wd={380} px={28}>{it.prog}</FE>
            <FT x={360} base={y + 179} px={27} color="#CBCBCB">{it.tag}<Dot />{it.when}</FT>
          </span>
        )
      })}
      <svg className="absolute" style={{ left: 80, top: 836 }} width="727" height="200"><rect x="0.5" y="0.5" width="725" height="198" rx="23.5" fill="#2A2A2A" stroke="#A4A4A4" strokeDasharray="2 2" /></svg>
      <div className="absolute rounded-full bg-[#5F5F5F]" style={{ left: 136, top: 891, width: 88, height: 88 }} />
      <Ico src={icLock} x={165} y={918} />
      <FT x={246} base={923} px={32} w={600}>이제 1개만 더 무료로 저장할 수 있어요.</FT>
      <FT x={246} base={968} px={25} color="#C7CBD3">더 많은 정보를 저장하려면 이용권이 필요해요</FT>

      <div className="absolute rounded-[24px] bg-[rgba(147,147,147,0.2)]" style={{ left: 850, top: 150, width: 990, height: 885 }} />
      <Img x={850} y={150} w={990} h={241} r={24} k={cur.img} />
      <div className="absolute rounded-[24px]" style={{ left: 850, top: 150, width: 990, height: 241, background: 'linear-gradient(90deg, #151728 15.8%, rgba(102,102,102,0) 100%)' }} />
      <FE x={937} base={250} wd={860} px={47} w={700}>{cur.head}</FE>
      <FT x={936} base={322} px={36} color="#E2E2E2">{cur.prog}<Dot />{cur.tag}</FT>
      <div className="absolute flex items-center justify-center rounded-[7.4px] bg-[#373737] text-[26px] font-semibold text-[#E2E2E2]" style={{ left: 931, top: 459, width: 59, height: 59 }}>Q</div>
      <FE x={1021} base={500} wd={780} px={31} w={600}>{cur.ask}</FE>
      <div className="absolute flex items-center justify-center rounded-[7.4px] bg-[#373737] text-[26px] font-semibold text-[#E2E2E2]" style={{ left: 931, top: 556, width: 59, height: 59 }}>A</div>
      <FW x={1021} base={587} wd={640} px={28} color="#DADADA" lines={3} lh={44}>{cur.ans}</FW>
      <FBox id="plan" x={909} y={733} w={875} h={231} r={22} bg="#393A44" />
      <FT x={977} base={814} px={31} w={600}>{cur.plan[0]}</FT>
      <FW x={976} base={870} wd={560} px={24} color="#DADADA" lines={2} lh={40}>{cur.plan[1]}</FW>
      <Ico src={planIll} x={1565} y={790} />
    </>
  )
}
