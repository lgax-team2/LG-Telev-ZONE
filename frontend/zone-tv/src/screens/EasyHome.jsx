// 00 이지 TV 홈 (피그마 01): webOS 이지 TV 홈 첫 줄의 '테레비:ZONE' 타일로 들어옴. 다른 타일은 시연에서 안 열림 (안내 한 줄)
import netflix from '../assets/netflix.svg'
import profile from '../assets/profile.jpg'
import youtube from '../assets/youtube.svg'
import { EZ_ROW2, EZ_TILES } from '../data/setup.js'
import { img } from '../tv/context.js'
import { useFocusable } from '../tv/figma.jsx'

const TX = [57, 420, 784, 1147, 1510]

function Tile({ id, x, y, bg, h = 152, children }) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={`absolute flex w-[348px] cursor-pointer flex-col items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl ${on ? 'tv-focus' : ''}`}
      style={{ left: x, top: y, height: h, background: bg }}>
      {children}
    </div>
  )
}

function Row2Inner({ i, label, fg }) {
  if (i === 0) return (
    <>
      <svg width="48" height="48" viewBox="0 0 48 48"><rect x="2" y="2" width="20" height="20" rx="7" fill="#fff" /><rect x="26" y="2" width="20" height="20" rx="7" fill="#fff" /><rect x="2" y="26" width="20" height="20" rx="7" fill="#fff" /><rect x="26" y="26" width="20" height="20" rx="7" fill="#fff" /></svg>
      <div className="text-[22px] font-semibold text-white">APPS</div>
    </>
  )
  if (i === 1) return <div className="text-[34px] font-medium leading-[1.19]" style={{ color: fg }}>{label}</div>
  if (i === 2) return <img alt="넷플릭스" src={netflix} width={150} height={40} />
  if (i === 3) return <img alt="유튜브" src={youtube} width={160} height={36} />
  return <div className="text-[40px] font-black leading-none tracking-[-1px] text-white">TVING</div>
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315]

export default function EasyHome() {
  return (
    <>
      <div className="absolute inset-0 bg-card bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url('${img('p-easyhome.webp')}')` }} />
      {EZ_TILES.map(([a, b, bg], i) => (
        <Tile key={i} id={'ez' + i} x={TX[i]} y={713} bg={bg}>
          <div className="text-[34px] font-medium leading-[1.19] text-white">{a}</div>
          <div className="text-[22px] leading-[1.19]" style={{ color: i ? '#fff' : '#FFFCD6' }}>{b}</div>
        </Tile>
      ))}
      {EZ_ROW2.map(([a, bg, fg], i) => (
        <Tile key={i} id={'ey' + i} x={TX[i]} y={893} h={155} bg={bg}><Row2Inner i={i} label={a} fg={fg} /></Tile>
      ))}
      {/* 왼쪽 위 프로필·알림·아이콘 (배경에서 지우고 선명하게 다시 그림) */}
      <img alt="" src={profile} className="absolute left-[56px] top-[36px] h-[56px] w-[56px] rounded-full shadow-[0_0_0_2px_rgba(255,255,255,.85)]" />
      <svg className="absolute left-[138px] top-[40px]" width="48" height="50" viewBox="0 0 48 50"><path d="M24 4c-8.3 0-14 6.4-14 15v10.5L5.5 37.5h37L38 29.5V19c0-8.6-5.7-15-14-15z" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinejoin="round" /><path d="M18.5 41.5a5.5 5.5 0 0 0 11 0" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" /></svg>
      <svg className="absolute left-[214px] top-[41px]" width="50" height="48" viewBox="0 0 50 48"><g fill="none" stroke="#fff" strokeWidth="3.2"><ellipse cx="25" cy="24" rx="10.5" ry="21" transform="rotate(42 25 24)" /><ellipse cx="25" cy="24" rx="10.5" ry="21" transform="rotate(-42 25 24)" /></g></svg>
      {/* 위쪽 시계·날씨 */}
      <div className="absolute left-[1380px] top-[44px] w-[282px] text-right text-[40px] font-medium leading-[1.19] text-white">오전 7:00</div>
      <div className="absolute left-[1686px] top-[52px] h-[40px] w-[2px] bg-white/45" />
      <svg className="absolute left-[1712px] top-[44px]" width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="12" fill="#FFC21A" />{RAYS.map(a => <rect key={a} x="26.5" y="3" width="3" height="9" rx="1.5" fill="#FFC21A" transform={`rotate(${a} 28 28)`} />)}</svg>
      <div className="absolute left-[1776px] top-[44px] text-[40px] font-medium leading-[1.19] text-white">17.8°</div>
      <div className="absolute left-[1700px] top-[108px] w-[160px] text-right font-[Arial,sans-serif] text-[15px] font-extrabold italic leading-none tracking-[-.3px] text-white/85">AccuWeather<span className="text-[9px] font-semibold">.com</span></div>
    </>
  )
}
