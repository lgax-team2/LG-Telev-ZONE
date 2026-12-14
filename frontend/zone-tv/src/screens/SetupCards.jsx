// 01 장르 고르기 (피그마 02.1, 필수) · 01-2 최근 본 프로그램 (피그마 02.2, 건너뛰기 가능)
// 4열 카드 420×266, 고르면 흰 테두리 + 체크. 화면에 두 줄씩 보이고 아래로 내리면 줄이 올라감 (움직임 없이 바로: 애니메이션 최소)
import { GLAB } from '../data/setup.js'
import { pic } from '../data/pics.js'
import { ONB_COLS, ONB_ROWS } from '../state/tv.js'
import { useTv } from '../tv/context.js'
import { Dotted, FB, FCHK, FigHead, FT, useFocusable } from '../tv/figma.jsx'

const ONB_PITCH = 298, ONB_TOP = 287
const COL_X = [80, 526, 974, 1420]

function FigCard({ id, x, y, w, title, k, on, sub }) {
  const f = useFocusable(id)
  return (
    <>
      <div {...f.props} className={`absolute h-[266px] cursor-pointer overflow-hidden rounded-[18px] bg-card bg-cover bg-center ${f.on ? 'tv-focus' : ''}`}
        style={{ left: x, top: y, width: w, backgroundImage: `url('${pic(k)}')`, boxShadow: on ? 'inset 0 0 0 1.5px #fff' : undefined }}>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_45.2%,rgba(0,0,0,.82))]" />
        {sub && <div className="absolute left-[36px] overflow-hidden text-ellipsis whitespace-nowrap text-[28px] leading-[1.19] text-[#E3E6EC]" style={{ top: 190 - 28 * 0.95, width: w - 72 }}>{sub}</div>}
        <div className="absolute left-[36px] overflow-hidden text-ellipsis whitespace-nowrap text-[32px] font-semibold leading-[1.19] text-white" style={{ top: 234 - 32 * 0.95, width: w - 72 }}>
          <Dotted text={title} />
        </div>
      </div>
      {on && <FCHK x={x + w - 68.5} y={y + 27.5} />}
    </>
  )
}

function CardGrid({ list, pre, top, isOn, subOf = () => '' }) {
  const { tv } = useTv()
  const rows = Math.ceil(list.length / ONB_COLS)
  const H = 1080 - ONB_TOP - 40, th = Math.max(60, (H * ONB_ROWS) / rows)
  return (
    <>
      <div className="absolute left-0 w-[1860px] overflow-hidden" style={{ top: ONB_TOP - 14, height: 1080 - ONB_TOP + 14 }}
        onWheel={e => tv.wheel(e.deltaY > 0)}>
        <div className="absolute left-0 w-full" style={{ top: 14 - top * ONB_PITCH }}>
          {list.map((it, i) => {
            const r = Math.floor(i / ONB_COLS), c = i % ONB_COLS
            if (r < top - 1 || r > top + ONB_ROWS) return null   // 안 보이는 줄은 그리지 않음
            return <FigCard key={pre + i} id={pre + i} x={COL_X[c]} y={r * ONB_PITCH} w={c === 1 ? 421 : 420} title={it[0]} k={it[1]} on={isOn(it, i)} sub={subOf(it)} />
          })}
        </div>
      </div>
      {rows > ONB_ROWS && (
        <div className="absolute left-[1866px] w-2 rounded bg-[#3a3f49]" style={{ top: ONB_TOP, height: H }}>
          <i className="absolute left-0 w-2 rounded bg-white" style={{ top: ((H - th) * top) / (rows - ONB_ROWS), height: th }} />
        </div>
      )}
    </>
  )
}

export default function SetupCards() {
  const { tv, st } = useTv()
  const one = st.s === 's01', q = st.q
  const list = one ? tv.cards().map(([t, k], i) => [GLAB[i] || t, k]) : tv.cards()
  return (
    <>
      <div className="absolute inset-0 bg-setup" />
      <FigHead />
      {one ? (
        <>
          <FT x={80} base={190} px={40} w={700}>관심 있는 방송 주제를 골라주세요.</FT>
          <FT x={80} base={233} px={24} color="#C7CBD3">평소 즐겨 보거나 관심 있는 주제를 3개 이상 선택해 주세요. 취향에 맞는 방송을 편성해 드릴게요.</FT>
        </>
      ) : (
        <>
          <FT x={80} base={190} px={40} w={700}>최근 재미있게 본 프로그램을 골라주세요.</FT>
          <FT x={80} base={233} px={24} color="#C7CBD3">{q ? q.say : '최근 시청한 방송 중 재밌었거나 보고싶었던 프로그램을 3개 이상 선택해 나만의 방송을 편성해 보세요.'}</FT>
        </>
      )}
      {!one && q && <FB id="sall" x={1260} y={150} w={180} h={54}>전체 목록</FB>}
      {!one && <FB id="skip" x={1460} y={150} w={180} h={54}>건너뛰기</FB>}
      <FB id="next" x={1660} y={150} w={180} h={53} kind="pri" off={one ? st.genres.length < 1 : st.picked.length < 1}>다음</FB>
      {one
        ? <CardGrid list={list} pre="g" top={st.gTop || 0} isOn={(_, i) => st.genres.includes(i)} />
        : <CardGrid list={list} pre="p" top={st.pTop || 0} isOn={([t]) => st.picked.includes(t)} subOf={([, , g]) => (/^출연/.test(g || '') ? g : '')} />}
      {!one && q && !q.busy && !list.length && (
        <div className="absolute left-[80px] top-[420px] w-[1760px] text-center text-[30px] leading-[1.19] text-white">찾은 프로그램이 없어요. 다시 말씀하시거나 ‘전체 목록’을 눌러 주세요.</div>
      )}
    </>
  )
}
