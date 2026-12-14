// 피그마에 없는 화면(ZONE 기능 fx · 이용권 11~13)의 그림 조각. 옛 확인 화면 index.html 의 T · TX · BOX · PH · chips · F · B 와 같은 모양
// (class 는 tv/legacy.css). 좌표는 옛 화면 숫자 그대로 넘김.
import { useFocusable } from './figma.jsx'

const cx = (...a) => a.filter(Boolean).join(' ')
// 한 줄 글자 (x·y = 글자 칸 왼쪽 위)
export const T = ({ x, y, px, cls = '', children }) => <div className={cx('el t', cls)} style={{ left: x, top: y, fontSize: px }}>{children}</div>
// 폭 안에서 줄바꿈 (lines 를 넘으면 말줄임)
export const TX = ({ x, y, w, px, cls = '', lines = 0, lh = 1.3, children }) => (
  <div className={cx('el t', cls, lines && 'clamp')} style={{ left: x, top: y, width: w, fontSize: px, lineHeight: lh, whiteSpace: 'normal', ...(lines ? { WebkitLineClamp: lines } : {}) }}>{children}</div>
)
export const BOX = ({ x, y, w, h, cls = '', style }) => <div className={cx('panel', cls)} style={{ left: x, top: y, width: w, height: h, ...style }} />
export const PH = ({ x, y, w, h, p, ov = false, r = 20 }) => (
  <div className={cx('img', ov && 'ov')} style={{ left: x, top: y, width: w, height: h, borderRadius: r, backgroundImage: `url('${String((p && p.src) || '').replace(/'/g, '%27')}')` }} />
)
export const Chips = ({ x, y, w, h, items }) => (
  <div className="el chips" style={{ left: x, top: y, width: w, height: h }}>{items.map((t, i) => <span key={i} className="chip">{t}</span>)}</div>
)
// 포커스만 되는 투명 칸 (카드 위에 덮음)
export function F({ id, x, y, w, h }) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={cx('el f', on && 'on')} style={{ left: x, top: y, width: w, height: h, borderRadius: h > 120 ? 20 : 999, cursor: 'pointer' }} />
}
// 큰 버튼: 둥글기 16 · 흰 테두리 · 주 버튼은 흰 바탕. 높이 70 넘으면 글자 24px
export function B({ id, x, y, w, h, pri = false, off = false, children }) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={cx('btn f', pri && 'pri', off && 'off', on && 'on')} style={{ left: x, top: y, width: w, height: h, fontSize: h >= 70 ? 24 : h >= 60 ? 22 : 18, cursor: 'pointer' }}>{children}</div>
}
// 피그마 좌표 버튼 (옛 FB: kind = pri | g | l | s13o | 'pri s13p') — 옛 class 그대로 쓰는 판
export function LB({ id, x, y, w, h, kind = '', px = 18, children }) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={cx('btn f', kind, on && 'on')} style={{ left: x, top: y, width: w, height: h, fontSize: px, cursor: 'pointer' }}>{children}</div>
}
// 가운데 맞춤 글자 (옛 FC: cx = 가운데 x, base = 기준선)
export const FC = ({ cx: c, base, px, color = '#fff', w = 400, children }) => (
  <div className="el" style={{ left: c - 400, top: +(base - px * 0.95).toFixed(1), width: 800, textAlign: 'center', fontSize: px, lineHeight: 1.19, color, fontWeight: w }}>{children}</div>
)
