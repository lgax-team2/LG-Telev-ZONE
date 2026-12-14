// 엔진 하루표가 있을 때만 뜨는 것 (옛 engOsd · engFfHtml · flows.js '만들고 있어요' 가림판)
//   채널 띠: 채널 ▲▼·번호로 틀거나 편성에서 방송이 바뀌면 왼쪽 위 번호(LG 채널이면 'LG 채널'), 오른쪽 위 방송사 (4초, 03 에서만)
//   빨리 감기 전/후 판 (진행자 Shift+F) · 처음 설정 직후 고른 취향 편성이 올 때까지 가림판
import { ENG, ffView } from '../state/eng.js'
import { T } from './draw.jsx'

function ChannelBand({ o }) {
  return (
    <>
      <div className="shade top" />
      <div className="glass" style={{ left: 72, top: 56, width: 820, height: 196 }} />
      <T x={104} y={70} px={72} cls="b">{o.head || (o.n ? `CH ${o.n}` : o.name)}</T>
      <T x={104} y={166} px={34} cls="b">{o.title}</T>
      <T x={104} y={210} px={28} cls="gsub">{`${o.time}${o.next ? ' · 다음 ' + o.next : ''}`}</T>
      <div className="el glass" style={{ right: 72, top: 56, width: 'auto', minWidth: 240, height: 110, padding: '0 36px', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 48, fontWeight: 700 }}>{o.lg ? '무료 · 광고' : o.name}</div>
    </>
  )
}

function FastForward({ ff }) {
  const v = ffView(ff)
  const col = (x, head, rows) => (
    <>
      <div className="panel" style={{ left: x, top: 250, width: 860, height: 520, background: '#262a33' }} />
      <T x={x + 36} y={276} px={34} cls="b">{head}</T>
      {rows.map((r, i) => { const y = 350 + i * 80; return (
        <span key={i}>
          <T x={x + 36} y={y} px={28} cls="d">{r.hm}</T>
          <T x={x + 150} y={y} px={32} cls={r.nu ? 'b' : ''}>{r.n}</T>
          {r.nu && <div className="pill" style={{ left: x + 700, top: y - 2, width: 110, height: 42, fontSize: 24, background: '#f4f5f7', color: '#1f4f8f' }}>새로</div>}
        </span>
      ) })}
    </>
  )
  return (
    <>
      <div className="shade" style={{ background: '#0b0d12', zIndex: 5 }} />
      <div className="el" style={{ left: 0, top: 0, width: 1920, height: 1080, zIndex: 6 }}>
        <T x={72} y={70} px={30} cls="m">{`시연용 빨리 감기 · ${v.days}일 뒤`}</T>
        <T x={72} y={120} px={46} cls="b">{`${v.days}일 동안 보신 걸 반영해 오늘 편성이 이렇게 바뀌었어요`}</T>
        <T x={72} y={190} px={28} cls="d">{`자주 보신 방송: ${v.fav}`}</T>
        {col(72, v.beforeHead, v.before)}{col(988, `${v.days}일 보신 뒤`, v.after)}
        <T x={72} y={800} px={30} cls="d">{`나의 ZONE 순서  전: ${v.zBefore}`}</T>
        <T x={72} y={850} px={30} cls="b">{`나의 ZONE 순서  뒤: ${v.zAfter}`}</T>
        <T x={72} y={960} px={30} cls="m">확인: 바뀐 편성으로 보기 · 뒤로: 닫기 (진행자: Shift+R 되돌리기)</T>
      </div>
    </>
  )
}

export function EngBand({ st }) {
  return (
    <>
      {st.engOsd && st.s === 's03' && <ChannelBand o={st.engOsd} />}
      {st.ff && <FastForward ff={st.ff} />}
    </>
  )
}
export function EngWait({ st }) {
  if (!(st.fresh && ENG.waiting && st.s === 's03')) return null
  return <div className="el" style={{ left: 0, top: 0, width: 1920, height: 1080, background: '#0B1120', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 44, fontWeight: 600 }}>고르신 취향으로 오늘 편성을 만들고 있어요…</div>
}
