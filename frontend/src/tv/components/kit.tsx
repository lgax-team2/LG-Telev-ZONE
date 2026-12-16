import type { CSSProperties,ReactNode } from "react"
// 12/15 반응형: 옛 draw.jsx(좌표 조각 + legacy.css) 대신 쓰는 Tailwind 부품. 좌표 없음 → flex 줄 안에 놓아 씀
import { useFocusable } from '../lib/focus.ts'

const cx = (...a) => a.filter(Boolean).join(' ')
// 옛 글자 class 이름 → Tailwind (d = 흐린 글, b = 굵게, m = 중간 굵기, ink = 종이 위 글 …)
const TOK = { d: 'text-dim', b: 'font-bold', m: 'font-semibold', gsub: 'text-[#c6c6c6]', ink: '!text-[#2a2418]', ink2: '!text-[#6b5d45]', pre: '!whitespace-pre-line', c: 'text-center' }
const tok = (cls = '') => cls.split(' ').filter(Boolean).map(k => TOK[k] || k).join(' ')
const url = s => `url('${String(s || '').replace(/'/g, '%27')}')`

// 한 줄 글자
export const T = ({ px, cls = '', className = '', children }: { px: number; cls?: string; className?: string; children?: ReactNode }) => (
  <div className={cx('shrink-0 whitespace-nowrap leading-[1.19] text-white', tok(cls), className)} style={{ fontSize: px }}>{children}</div>
)
// 줄바꿈 글 (w = 최대 폭, lines 를 넘으면 말줄임)
export const TX = ({ w, px, cls = '', lines = 0, lh = 1.3, className = '', children }: { w?: CSSProperties["maxWidth"]; px: number; cls?: string; lines?: number; lh?: number; className?: string; children?: ReactNode }) => (
  <div className={cx('min-w-0 whitespace-normal text-white', lines && 'overflow-hidden', tok(cls), className)}
    style={{ maxWidth: w, fontSize: px, lineHeight: lh, ...(lines ? { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines } : {}) }}>{children}</div>
)
// 판 (paper = 종이색, dash = 점선, today = 흰 테두리)
const BOXK = { paper: 'bg-[#f1e8d4]', dash: 'border-[3px] border-dashed border-[#4a4f5a]', today: 'bg-[#313131] shadow-[inset_0_0_0_4px_#f4f5f7]' }
export const Box = ({ cls = '', className = '', style, children }: { cls?: string; className?: string; style?: CSSProperties; children?: ReactNode }) => (
  <div className={cx('relative overflow-hidden rounded-3xl', BOXK[cls] || 'bg-[#313131]', className)} style={style}>{children}</div>
)
// 사진 (ov = 아래쪽 어둡게)
export const Photo = ({ src, ov = false, r = 20, className = '', style, children }: { src: string; ov?: boolean; r?: number; className?: string; style?: CSSProperties; children?: ReactNode }) => (
  <div className={cx('relative shrink-0 overflow-hidden bg-card bg-cover bg-center bg-no-repeat', className)} style={{ borderRadius: r, backgroundImage: url(src), ...style }}>
    {ov && <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_45%,rgba(0,0,0,.82))]" />}
    {children}
  </div>
)
export const Chips = ({ items, className = '' }: { items: ReactNode[]; className?: string }) => (
  <div className={cx('flex flex-wrap content-start gap-3 overflow-hidden', className)}>
    {items.map((t, i) => <span key={i} className="rounded-full bg-[#30343d] px-[22px] py-1.5 text-[28px] leading-[1.4] text-white [&_b]:ml-2">{t}</span>)}
  </div>
)
// 포커스 되는 칸 (카드 전체)
export function Focus({ id, className = '', style, children }: { id: string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={cx('relative cursor-pointer', on && 'tv-focus', className)} style={style}>{children}</div>
}
// 큰 버튼: 둥글기 16 · 흰 테두리 · pri = 흰 바탕. 높이 70 넘으면 글자 24px
const BTNK = { pri: 'bg-white text-[#2F2F2F]', s13o: 'bg-transparent text-[#FAFAFB] font-normal shadow-[inset_0_0_0_2px_#565A60]', 'pri s13p': 'bg-white text-[#111215] !font-bold', gs: 'bg-[#352D2F] text-white shadow-[inset_0_0_0_1px_#fff]' }
export function B({ id, w, h, pri = false, kind = '', off = false, px, className = '', children }: { id: string; w?: CSSProperties["width"]; h: number; pri?: boolean; kind?: string; off?: boolean; px?: number; className?: string; children?: ReactNode }) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={cx('flex shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl font-semibold', BTNK[kind || (pri ? 'pri' : '')] || 'bg-btn text-white shadow-[inset_0_0_0_1px_#fff]', off && 'opacity-40', on && 'tv-focus', className)}
      style={{ width: w, height: h, fontSize: px || (h >= 70 ? 24 : h >= 60 ? 22 : 18) }}>{children}</div>
  )
}
// 동그라미 번호 · 알약 꼬리표
export const Num = ({ children, className = '' }: { children?: ReactNode; className?: string }) => <div className={cx('flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-full bg-toast text-[28px] font-extrabold text-[#111]', className)}>{children}</div>
export const Tag = ({ on, big, className = '', children }: { on?: boolean; big?: boolean; className?: string; children?: ReactNode }) => (
  <div className={cx('w-fit whitespace-nowrap rounded-full font-bold', on ? 'bg-toast text-[#111]' : 'bg-[#000c] text-white', big ? 'px-6 py-2.5 text-[30px]' : 'px-[18px] py-1 text-[28px]', className)}>{children}</div>
)
// 탐방 도장 (빈 자리 = 점선 ?)
export const Stamp = ({ empty, sm, className = '', style, children }: { empty?: boolean; sm?: boolean; className?: string; style?: CSSProperties; children?: ReactNode }) => (
  <div className={cx('flex shrink-0 items-center justify-center rounded-full font-extrabold', empty ? 'border-4 border-dashed border-[#b9ab8c] text-[44px] text-[#b9ab8c]' : 'border-[7px] border-double border-[#b3261e] text-[#b3261e]', !empty && (sm ? 'h-28 w-28 bg-[#f6efe0e6] text-[28px]' : 'bg-[#f6efe0aa] text-[32px]'), className)} style={style}>{children}</div>
)
// 응원 팀 엠블럼
export const Emb = ({ s, className = '', children }: { s: number; className?: string; children?: ReactNode }) => (
  <div className={cx('flex shrink-0 items-center justify-center rounded-full border-4 border-white bg-[#c8102e] text-center font-extrabold text-white', className)} style={{ width: s, height: s, fontSize: Math.round(s / 3.6) }}>{children}</div>
)
// 유리판 · 그늘
export const SHADE = 'pointer-events-none absolute inset-0'
export const SHADE_TOP = 'pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[linear-gradient(0deg,rgba(8,9,11,0),rgba(8,9,11,.88))]'

// 카드 전체를 선택하는 공통 부품.
export function FBox({ id, w, h, r, bg, className = '', children }: { id?: string; w?: CSSProperties["width"]; h?: CSSProperties["height"]; r?: number; bg?: string; className?: string; children?: ReactNode }) {
  const { on, props } = useFocusable(id)
  return <div {...(id ? props : {})} className={`relative shrink-0 overflow-hidden ${id ? 'cursor-pointer' : ''} ${on ? 'tv-focus' : ''} ${className}`} style={{ width: w, height: h, borderRadius: r, background: bg }}>{children}</div>
}
