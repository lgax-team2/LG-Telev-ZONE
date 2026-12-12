import { DAY } from '../data/demo.js'
import { pic } from '../data/pics.js'
import { ENG, engCtx, engSpan, engSrc } from '../state/eng.js'

// 방송 칸 조각 (옛 PLATC · platOf · spanOf · FE · RI · PROW)
export const PLATC = { 'LG Channels': 'rgba(12,35,212,.6)', YouTube: 'rgba(255,0,0,.62)', Wavve: 'rgba(221,0,255,.65)', IPTV: 'rgba(75,161,0,.6)', '실시간': 'rgba(75,161,0,.6)' }
export const platOf = n => { const x = ENG.item[n]; if (!x) return n === '걸어서 세계속으로' || n === '동네 한 바퀴' ? 'IPTV' : 'LG Channels'; return ({ lg: 'LG Channels', yt: 'YouTube', ad: 'LG Channels' })[engSrc(x)] || 'IPTV' }
export function spanOf(n, t) {
  const e = engSpan(n, engCtx.st); if (e) return e   // 엔진 하루표·ZONE 편성 시각
  let i = DAY.findIndex(d => d[1] === n); if (t && i >= 0 && DAY[i][0] !== t) i = -1
  const a = t || (DAY[i] || [])[0] || ''
  const b = (i >= 0 && DAY[i + 1] || [])[0] || (a ? String(+a.slice(0, 2) + 1).padStart(2, '0') + a.slice(2) : '')
  return a && b ? `${a} – ${b}` : a
}

// 기준선 글자 (옛 FE): 폭을 넘으면 … 로 줄임
export function FE({ x, base, wd, px, color = '#fff', w = 400, children }) {
  return <div className="absolute overflow-hidden text-ellipsis whitespace-nowrap leading-[1.19]" style={{ left: x, top: +(base - px * 0.95).toFixed(1), width: wd, fontSize: px, color, fontWeight: w }}>{children}</div>
}
export function Img({ x, y, w, h, r = 18, k, style }) {
  return <div className="absolute overflow-hidden bg-[#2a2d34] bg-cover bg-center bg-no-repeat" style={{ left: x, top: y, width: w, height: h, borderRadius: r, backgroundImage: `url('${String(pic(k)).replace(/'/g, '%27')}')`, ...style }} />
}
export function PRow({ x, y, name, time, px = 12, h = 28, tpx = 20 }) {
  return (
    <div className="absolute flex items-center gap-4 whitespace-nowrap" style={{ left: x, top: y, height: h }}>
      <span className="flex items-center text-white" style={{ height: h, padding: `0 ${Math.round(h * 0.43)}px`, borderRadius: h / 2, background: PLATC[name] || 'rgba(255,255,255,.2)', fontSize: px, fontWeight: px >= 14 ? 500 : 400 }}>{name}</span>
      <span className="text-white" style={{ fontSize: tpx }}>{time}</span>
    </div>
  )
}
// 방송 장르 (엔진이 없으면 설명 첫 칸. 플랫폼 이름이면 비움)
export function genreOf(n, PG) {
  const x = ENG.item[n]; if (x && x.genres && x.genres[0]) return x.genres[0]
  const a = String((PG[n] || {}).sub || '').split(' · ')[0]
  return PLATC[a] || /Channels|IPTV|YouTube|Wavve/.test(a) ? '' : a
}
// 폭 안에서 줄바꿈 (lines 를 넘으면 말줄임). base = 첫 줄 기준선, lh = 줄 간격(px) (옛 FW)
export function FW({ x, base, wd, px, color = '#fff', w = 400, lines = 2, lh = 0, children }) {
  lh = lh || Math.round(px * 1.4)
  return (
    <div className="absolute overflow-hidden break-keep whitespace-normal" style={{ left: x, top: +(base - px * 0.95 - (lh - px * 1.19) / 2).toFixed(1), width: wd, fontSize: px, lineHeight: `${lh}px`, color, fontWeight: w, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines }}>{children}</div>
  )
}
