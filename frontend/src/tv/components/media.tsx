import type { CSSProperties,ReactNode } from "react";
import { fitOf,pic } from '../data/pics.ts';
import { PLATC } from '../lib/program.ts';

// 한 줄 말줄임 글자와 방송 사진.
export function FE({ wd, px, color = '#fff', w = 400, children }: { wd?: CSSProperties["maxWidth"]; px: number; color?: string; w?: number; children?: ReactNode }) {
  return <div className="relative min-w-0 shrink overflow-hidden text-ellipsis whitespace-nowrap leading-[1.19]" style={{ maxWidth: wd, fontSize: px, color, fontWeight: w }}>{children}</div>
}
export function Img({ w, h, r = 18, k, className = 'relative shrink-0', style }: { w?: CSSProperties["width"]; h?: CSSProperties["height"]; r?: number; k: string; className?: string; style?: CSSProperties }) {
  return <div className={`${className} overflow-hidden bg-[#2a2d34] bg-cover bg-center bg-no-repeat`} style={{ width: w, height: h, borderRadius: r, backgroundImage: `url('${String(pic(k)).replace(/'/g, '%27')}')`, ...fitOf(k), ...style }} />
}
export function PRow({ name, time, px = 12, h = 28, tpx = 20 }) {
  return (
    <div className="relative flex shrink-0 items-center gap-4 whitespace-nowrap" style={{ height: h }}>
      <span className="flex items-center text-white" style={{ height: h, padding: `0 ${Math.round(h * 0.43)}px`, borderRadius: h / 2, background: PLATC[name] || 'rgba(255,255,255,.2)', fontSize: px, fontWeight: px >= 14 ? 500 : 400 }}>{name}</span>
      <span className="text-white" style={{ fontSize: tpx }}>{time}</span>
    </div>
  )
}
// 폭 안에서 줄바꿈하고 지정한 줄 수를 넘으면 말줄임한다.
export function FW({ wd, px, color = '#fff', w = 400, lines = 2, lh = 0, children }: { wd?: CSSProperties["maxWidth"]; px: number; color?: string; w?: number; lines?: number; lh?: number; children?: ReactNode }) {
  return <div className="relative overflow-hidden break-keep whitespace-normal" style={{ maxWidth: wd, fontSize: px, lineHeight: `${lh || Math.round(px * 1.4)}px`, color, fontWeight: w, display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines }}>{children}</div>
}
