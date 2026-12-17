import type { CSSProperties,ReactNode } from "react";
// 공통 화면 틀, 머리줄, 버튼, 체크 표시. 배치는 flex 흐름을 따른다.
import lgLogo from '../assets/lg-logo.png';
import { useFocusable } from '../lib/focus.ts';

// 화면 흐름 안에 놓는 글자.
export function FT({ px, color = '#fff', w = 400, children }: { px: number; color?: string; w?: number; children?: ReactNode }) {
  return <div className="relative shrink-0 whitespace-nowrap leading-[1.19]" style={{ fontSize: px, color, fontWeight: w }}>{children}</div>
}

// 머리줄 반응형 판 (flex 줄 안에 놓음, 좌표 없음): 로고 + 테레비:ZONE | 나만의 테레비존 (12/17 통합기획안 용어)
export function HeadRow({ right = '나만의 테레비존' }) {
  return (
    <div className="flex items-center whitespace-nowrap text-[23px] font-bold leading-[1.19]">
      <div className="h-[30px] w-[78px] shrink-0 bg-no-repeat" style={{ backgroundImage: `url('${lgLogo}')`, backgroundSize: '78px 30px' }} />
      <span className="text-white">테레비:ZONE</span>
      <span className="mx-[17px] h-[14px] w-px bg-[#787878]" />
      <span className="text-[#D6DBE8]">{right}</span>
    </div>
  )
}

// 버튼: pri = 흰 바탕(#2F2F2F 글자), 기본 = #282828 + 흰 1px 테두리. off = 흐리게 (아직 못 누름)
export function FB({ id, w, h, kind = '', px = 18, off = false, children }: { id: string; w?: CSSProperties["width"]; h: number; kind?: string; px?: number; off?: boolean; children?: ReactNode }) {
  const { on, props } = useFocusable(id)
  // pri = 흰 바탕, g = #352D2F, l = 연파랑(#C5D6F2), 기본 = #282828 + 흰 1px 테두리
  const look = { d4: 'bg-[#4D4D4D] text-white', pri: 'bg-white text-[#2F2F2F]', g: 'bg-[#352D2F] text-white', l: 'bg-[#C5D6F2] text-[#253043]', gs: 'bg-[#352D2F] text-white shadow-[inset_0_0_0_1px_#fff]' }[kind] || 'bg-btn text-white shadow-[inset_0_0_0_1px_#fff]'
  return (
    <div {...props} className={`relative shrink-0 flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl font-semibold ${look} ${off ? 'opacity-40' : ''} ${on ? 'tv-focus' : ''}`}
      style={{ width: w, height: h, fontSize: px }}>
      {children}
    </div>
  )
}

// 고른 표시 (흰 동그라미 + 빈 체크)
export function FCHK() {
  return (
    <div className={`relative shrink-0 h-[33px] w-[33px]`}>
      <svg width="33" height="33" viewBox="431.5 314.5 33 33"><path fillRule="evenodd" fill="#fff" d="M431.5 330.999C431.5 321.886 438.888 314.499 448 314.499C457.113 314.499 464.5 321.886 464.5 330.999C464.5 340.111 457.113 347.499 448 347.499C438.888 347.499 431.5 340.111 431.5 330.999ZM455.745 327.458C456.321 326.863 456.305 325.913 455.71 325.337C455.115 324.761 454.165 324.777 453.589 325.372L445.796 333.423L442.413 329.919C441.838 329.323 440.888 329.306 440.292 329.881C439.696 330.457 439.679 331.406 440.254 332.002L444.715 336.623C444.998 336.916 445.387 337.081 445.793 337.082C446.2 337.082 446.589 336.917 446.872 336.625L455.745 327.458Z" /></svg>
    </div>
  )
}

// '음식·요리' → 가운뎃점을 피그마처럼 작은 동그라미로
export function Dotted({ text }) {
  const parts = String(text).split(/\s*·\s*/)
  return parts.map((p, i) => (
    <span key={i}>{i > 0 && <i className="mr-2 ml-[7px] inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" />}{p}</span>
  ))
}

// 빨간 알약 배지 (옛 .pill)
export const Pill = ({ w, h = 37, children }: { w?: CSSProperties["width"]; h?: number; children?: ReactNode }) => (
  <div className={`relative shrink-0 flex items-center justify-center rounded-full bg-[#A50034] text-[18px] font-medium text-white`} style={{ width: w, height: h }}>{children}</div>
)

// ---------- 반응형 화면 틀 (12/15: 모든 화면 flex). 크기·색은 피그마 1920×1080 값 그대로
// 화면 바탕 + 위 48 · 좌우 80 · 아래 48 여백, 머리줄(로고 | 오른쪽 글자·버튼). children 은 아래로 쌓임
export function Page({ right, sub, head = true, bg = 'bg-tv', className = '', style, children }: { right?: ReactNode; sub?: string; head?: boolean; bg?: string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return (
    <div className={`absolute inset-0 flex flex-col px-20 pb-12 pt-12 ${bg} ${className}`} style={style}>
      {head && (
        <header className="flex h-[60px] shrink-0 items-center">
          <HeadRow {...(sub ? { right: sub } : {})} />
          <div className="ml-auto flex items-center gap-5 whitespace-nowrap text-[23px] font-medium text-[#C7CBD3]">{right}</div>
        </header>
      )}
      {children}
    </div>
  )
}
// 큰 제목 + 설명 (53/28, small = 40/24). right = 같은 줄 오른쪽 (버튼 등)
export function Title({ a, b, small = false, right, className = 'mt-[50px]' }: { a: ReactNode; b?: ReactNode; small?: boolean; right?: ReactNode; className?: string }) {
  return (
    <div className={`flex shrink-0 items-end ${className}`}>
      <div className="min-w-0 leading-[1.19]">
        <div className={small ? 'text-[40px] font-bold text-white' : 'text-[53px] font-semibold text-white'}>{a}</div>
        {b && <div className={`mt-2 ${small ? 'text-[24px]' : 'text-[28px]'} text-[#C7CBD3]`}>{b}</div>}
      </div>
      {right && <div className="ml-auto flex shrink-0 gap-5 self-start">{right}</div>}
    </div>
  )
}
