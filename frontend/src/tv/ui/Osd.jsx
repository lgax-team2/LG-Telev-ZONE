// 음량 · 채널 알림 (옛 osdHtml). 채널 알림은 시청 화면(03)에서만
import { T } from './draw.jsx'

const BG = 'rgba(20,22,27,.92)'

export default function Osd({ st }) {
  const o = st.osd
  if (!o || (o.kind === 'ch' && st.s !== 's03')) return null
  if (o.kind === 'vol') return (
    <>
      <div className="panel" style={{ left: 1640, top: 300, width: 200, height: 480, background: BG }} />
      <T x={1672} y={330} px={30} cls="m">음량</T>
      <div className="el" style={{ left: 1716, top: 390, width: 48, height: 300, borderRadius: 24, background: '#3a3f49', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, bottom: 0, width: 48, height: st.vol * 3, background: '#f4f5f7' }} />
      </div>
      <div className="el t b" style={{ left: 1640, top: 708, width: 200, textAlign: 'center', fontSize: 44 }}>{st.vol}</div>
    </>
  )
  return (
    <>
      <div className="shade top" />
      <div className="glass" style={{ left: 72, top: 140, width: 640, height: 150 }} />
      <T x={104} y={162} px={56} cls="b">CH {o.n}</T>
      <T x={330} y={160} px={30} cls="gsub">{o.station || ''}</T>
      <T x={330} y={198} px={34} cls="b">{o.title}</T>
      <T x={104} y={238} px={28} cls="gsub">{o.note || '직접 돌린 채널이에요'}</T>
    </>
  )
}
