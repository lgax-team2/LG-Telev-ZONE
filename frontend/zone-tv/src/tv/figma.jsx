// 피그마 좌표 그대로 그리는 조각들 (옛 확인 화면의 FT · FHEAD · FB · FCHK · dotted).
// 글자: base = 기준선 y (Pretendard 기준선 = 글자 칸 위 + 0.95×크기, 줄 높이 1.19 = 피그마 자동 줄 높이)
import lgLogo from '../assets/lg-logo.png'
import { useTv } from './context.js'

export function FT({ x, base, px, color = '#fff', w = 400, children }) {
  return (
    <div className="absolute whitespace-nowrap leading-[1.19]" style={{ left: x, top: +(base - px * 0.95).toFixed(1), fontSize: px, color, fontWeight: w }}>
      {children}
    </div>
  )
}

// 피그마 머리줄: LG 로고 + 테레비:ZONE | 나만의 방송국. narrow = 07.1·07.3 판 (로고 71px, 글자 7px 왼쪽), right = 오른쪽 글자
export function FigHead({ right = '나만의 방송국', narrow = false }) {
  const d = narrow ? 7 : 0
  return (
    <>
      <div className="absolute left-[80px] top-[56px] h-[30px] bg-no-repeat" style={{ width: 78 - d, backgroundImage: `url('${lgLogo}')`, backgroundSize: `${78 - d}px 30px` }} />
      <FT x={158 - d} base={79} px={23} w={700}>테레비:ZONE</FT>
      <div className="absolute top-[64px] h-[14px] w-px bg-[#787878]" style={{ left: 302 - d }} />
      <FT x={319 - d} base={79} px={23} color="#D6DBE8" w={700}>{right}</FT>
    </>
  )
}

// 포커스 칸: 고르면 흰 고리. 마우스로 눌러도 리모컨 확인과 같음
export function useFocusable(id) {
  const { tv, focus } = useTv()
  return { on: focus === id, props: { 'data-id': id, onClick: () => tv.click(id) } }
}

// 버튼: pri = 흰 바탕(#2F2F2F 글자), 기본 = #282828 + 흰 1px 테두리. off = 흐리게 (아직 못 누름)
export function FB({ id, x, y, w, h, kind = '', px = 18, off = false, children }) {
  const { on, props } = useFocusable(id)
  // pri = 흰 바탕, g = #352D2F, l = 연파랑(#C5D6F2), 기본 = #282828 + 흰 1px 테두리
  const look = { d4: 'bg-[#4D4D4D] text-white', pri: 'bg-white text-[#2F2F2F]', g: 'bg-[#352D2F] text-white', l: 'bg-[#C5D6F2] text-[#253043]', gs: 'bg-[#352D2F] text-white shadow-[inset_0_0_0_1px_#fff]' }[kind] || 'bg-btn text-white shadow-[inset_0_0_0_1px_#fff]'
  return (
    <div {...props} className={`absolute flex cursor-pointer items-center justify-center gap-2.5 rounded-2xl font-semibold ${look} ${off ? 'opacity-40' : ''} ${on ? 'tv-focus' : ''}`}
      style={{ left: x, top: y, width: w, height: h, fontSize: px }}>
      {children}
    </div>
  )
}

// 고른 표시 (흰 동그라미 + 빈 체크)
export function FCHK({ x, y }) {
  return (
    <div className="absolute h-[33px] w-[33px]" style={{ left: x, top: y }}>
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

// 세로 줄 (제목 | 설명 사이)
export const VBar = ({ x, y, h = 14 }) => <div className="absolute w-px bg-[#787878]" style={{ left: x, top: y, height: h }} />
// 빨간 알약 배지 (옛 .pill)
export const Pill = ({ x, y, w, h = 37, children }) => (
  <div className="absolute flex items-center justify-center rounded-full bg-[#A50034] text-[18px] font-medium text-white" style={{ left: x, top: y, width: w, height: h }}>{children}</div>
)
