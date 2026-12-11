// 01 좋아하는 장르 고르기 (피그마 02.1, 필수): 4열 카드 420×266, 고르면 흰 테두리 + 체크. 다음 = 1개 이상 골라야
// 화면에 두 줄씩 보이고 아래로 내리면 줄이 올라감 (움직임 없이 바로: 애니메이션 최소)
import { GEN, GLAB } from '../data/setup.js'
import { ONB_COLS, ONB_ROWS } from '../state/tv.js'
import { img, useTv } from '../tv/context.js'
import { Dotted, FB, FCHK, FigHead, FT, useFocusable } from '../tv/figma.jsx'

const ONB_PITCH = 298, ONB_TOP = 287
const COL_X = [80, 526, 974, 1420]

function FigCard({ id, x, y, w, title, file, on }) {
  const f = useFocusable(id)
  return (
    <>
      <div {...f.props} className={`absolute h-[266px] cursor-pointer overflow-hidden rounded-[18px] bg-card bg-cover bg-center ${f.on ? 'tv-focus' : ''}`}
        style={{ left: x, top: y, width: w, backgroundImage: `url('${img(file)}')`, boxShadow: on ? 'inset 0 0 0 1.5px #fff' : undefined }}>
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_45.2%,rgba(0,0,0,.82))]" />
        <div className="absolute left-[36px] overflow-hidden text-ellipsis whitespace-nowrap text-[32px] font-semibold leading-[1.19] text-white"
          style={{ top: 234 - 32 * 0.95, width: w - 72 }}>
          <Dotted text={title} />
        </div>
      </div>
      {on && <FCHK x={x + w - 68.5} y={y + 27.5} />}
    </>
  )
}

export default function GenrePick() {
  const { st } = useTv()
  const top = st.gTop || 0
  const rows = Math.ceil(GEN.length / ONB_COLS)
  const H = 1080 - ONB_TOP - 40, th = Math.max(60, (H * ONB_ROWS) / rows)
  return (
    <>
      <div className="absolute inset-0 bg-setup" />
      <FigHead />
      <FT x={80} base={190} px={40} w={700}>관심 있는 방송 주제를 골라주세요.</FT>
      <FT x={80} base={233} px={24} color="#C7CBD3">평소 즐겨 보거나 관심 있는 주제를 3개 이상 선택해 주세요. 취향에 맞는 방송을 편성해 드릴게요.</FT>
      <FB id="next" x={1660} y={150} w={180} h={53} kind="pri" off={st.genres.length < 1}>다음</FB>
      <div className="absolute left-0 w-[1860px] overflow-hidden" style={{ top: ONB_TOP - 14, height: 1080 - ONB_TOP + 14 }}>
        <div className="absolute left-0 w-full" style={{ top: 14 - top * ONB_PITCH }}>
          {GEN.map(([t, file], i) => {
            const r = Math.floor(i / ONB_COLS), c = i % ONB_COLS
            if (r < top - 1 || r > top + ONB_ROWS) return null   // 안 보이는 줄은 그리지 않음
            return <FigCard key={i} id={'g' + i} x={COL_X[c]} y={r * ONB_PITCH} w={c === 1 ? 421 : 420} title={GLAB[i] || t} file={file} on={st.genres.includes(i)} />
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
