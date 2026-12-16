import { DAY } from '../data/demo.ts';
import { ENG,engCtx,engSpan,engSrc } from '../state/eng.ts';

// 방송 칸 조각 (옛 PLATC · platOf · spanOf · FE · RI · PROW)
export const PLATC = { 'LG Channels': 'rgba(12,35,212,.6)', YouTube: 'rgba(255,0,0,.62)', Wavve: 'rgba(221,0,255,.65)', IPTV: 'rgba(75,161,0,.6)', '실시간': 'rgba(75,161,0,.6)' }
export const platOf = n => { const x = ENG.item[n]; if (!x) return n === '걸어서 세계속으로' || n === '동네 한 바퀴' ? 'IPTV' : 'LG Channels'; return ({ lg: 'LG Channels', yt: 'YouTube', ad: 'LG Channels' })[engSrc(x)] || 'IPTV' }
export function spanOf(n: string, t?: string) {
  const e = engSpan(n, engCtx.st); if (e) return e   // 엔진 하루표·ZONE 편성 시각
  let i = DAY.findIndex(d => d[1] === n); if (t && i >= 0 && DAY[i][0] !== t) i = -1
  const a = t || (DAY[i] || [])[0] || ''
  const b = (i >= 0 && DAY[i + 1] || [])[0] || (a ? String(+a.slice(0, 2) + 1).padStart(2, '0') + a.slice(2) : '')
  return a && b ? `${a} – ${b}` : a
}

// 방송 장르 (엔진이 없으면 설명 첫 칸. 플랫폼 이름이면 비움)
export function genreOf(n, PG) {
  const x = ENG.item[n]; if (x && x.genres && x.genres[0]) return x.genres[0]
  const a = String((PG[n] || {}).sub || '').split(' · ')[0]
  return PLATC[a] || /Channels|IPTV|YouTube|Wavve/.test(a) ? '' : a
}
