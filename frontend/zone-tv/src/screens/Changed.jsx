// 08 변경된 편성 확인 (옛 확인 화면 index.html 의 s08 그림. 옛 화면에서도 가는 길은 없고 화면만 남아 있음)
import { CHANGE, PG } from '../data/demo.js'
import { pic } from '../data/pics.js'
import { useTv } from '../tv/context.js'
import { B, T } from '../tv/draw.jsx'
import { FH1, Head } from './Schedule.jsx'

export default function Changed() {
  const { st } = useTv(), c = CHANGE[st.change] || CHANGE.deeper
  return (
    <>
      <Head right="내 ZONE · 편성 변경" />
      <FH1 a="다음 방송을 이렇게 바꿨어요." b={`선택하신 ‘${c.label}’를 반영한 추천입니다.`} />
      <div className="panel" style={{ left: 72, top: 300, width: 1776, height: 84 }} />
      <div className="el t b" style={{ left: 96, top: 322, width: 36, height: 36, borderRadius: '50%', background: '#f4f5f7', color: '#111', textAlign: 'center', fontSize: 24 }}>i</div>
      <T x={158} y={320} px={29}>{c.why}</T>
      <T x={74} y={428} px={37} cls="b">변경된 다음 방송</T>
      {c.items.map(([n, tag], i) => {
        const x = 72 + i * 602, y = 500, w = 572, h = 324
        return (
          <span key={i}>
            <div className="img ov" style={{ left: x, top: y, width: w, height: h, backgroundImage: `url('${pic((PG[n] || { img: 'coast' }).img)}')` }} />
            <T x={x + 24} y={y + h - 80} px={28} cls="b">{n}</T>
            <T x={x + 24} y={y + h - 42} px={21} cls="d">{tag}</T>
          </span>
        )
      })}
      <B id="undo" x={1430} y={900} w={210} h={72}>되돌리기</B>
      <B id="apply" x={1660} y={900} w={186} h={72} pri>편성 확인</B>
      <T x={74} y={1018} px={20} cls="d">원하지 않는 변경은 즉시 되돌릴 수 있어요. 반영 시 전체 편성표도 갱신됩니다.</T>
    </>
  )
}
