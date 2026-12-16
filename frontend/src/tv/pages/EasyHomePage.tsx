// 00 이지 TV 홈 (피그마 01): webOS 이지 TV 홈 첫 줄의 '테레비:ZONE' 타일로 들어옴. 다른 타일은 시연에서 안 열림 (안내 한 줄)
import netflix from '../assets/netflix.svg'
import profile from '../assets/profile.jpg'
import youtube from '../assets/youtube.svg'
import { pic } from '../data/pics.ts'
import { EZ_ROW2,EZ_TILES } from '../data/setup.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'

// nudge = 처음 들어왔을 때 누를 곳 안내 (칸이 숨 쉬듯 + 위에 노란 말풍선, 처음 설정 전까지만)
function Tile({ id, bg, h = 152, nudge = false, children }: any) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={`flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl ${on ? 'tv-focus' : ''} ${nudge ? 'tv-nudge' : ''}`}
      style={{ height: h, background: bg }}>
      {nudge && <div className="nudge-tip">{on ? '확인 버튼을 눌러 시작해 보세요' : '여기를 눌러 시작해 보세요'}</div>}
      {children}
    </div>
  )
}

function Row2Inner({ i, label, fg }: any) {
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

// 12/15 반응형: 타일 두 줄은 아래에 붙어 너비를 5칸이 나눠 가짐, 왼쪽 위 아이콘·오른쪽 위 시계는 양 끝에 붙음
export default function EasyHome() {
  const { st } = useTv()
  const nudge = !st.genres.length && !st.op   // 오프닝이 끝난 뒤, 아직 처음 설정 전
  return (
    <>
      <div className="absolute inset-0 bg-card bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url('${pic('easyhome')}')` }} />
      <div className="absolute inset-x-[57px] bottom-8 flex flex-col gap-7">
        <div className="flex gap-[15px]">
          {EZ_TILES.map(([a, b, bg], i) => (
            <Tile key={i} id={'ez' + i} bg={bg} nudge={nudge && i === 0}>
              <div className="text-[34px] font-medium leading-[1.19] text-white">{a}</div>
              <div className="text-[22px] leading-[1.19]" style={{ color: i ? '#fff' : '#FFFCD6' }}>{b}</div>
            </Tile>
          ))}
        </div>
        <div className="flex gap-[15px]">
          {EZ_ROW2.map(([a, bg, fg], i) => <Tile key={i} id={'ey' + i} h={155} bg={bg}><Row2Inner i={i} label={a} fg={fg} /></Tile>)}
        </div>
      </div>
      {/* 왼쪽 위 프로필·알림·아이콘 (배경에서 지우고 선명하게 다시 그림) */}
      <div className="absolute left-14 top-9 flex items-center gap-[26px]">
        <img alt="" src={profile} className="h-[56px] w-[56px] rounded-full shadow-[0_0_0_2px_rgba(255,255,255,.85)]" />
        <svg width="48" height="50" viewBox="0 0 48 50"><path d="M24 4c-8.3 0-14 6.4-14 15v10.5L5.5 37.5h37L38 29.5V19c0-8.6-5.7-15-14-15z" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinejoin="round" /><path d="M18.5 41.5a5.5 5.5 0 0 0 11 0" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" /></svg>
        <svg width="50" height="48" viewBox="0 0 50 48"><g fill="none" stroke="#fff" strokeWidth="3.2"><ellipse cx="25" cy="24" rx="10.5" ry="21" transform="rotate(42 25 24)" /><ellipse cx="25" cy="24" rx="10.5" ry="21" transform="rotate(-42 25 24)" /></g></svg>
      </div>
      {/* 위쪽 시계·날씨 (오른쪽 끝에 붙음) */}
      <div className="absolute right-[60px] top-[44px] flex flex-col items-end">
        <div className="flex items-center gap-6 text-[40px] font-medium leading-[1.19] text-white">
          <span>오전 7:00</span>
          <span className="h-[40px] w-[2px] bg-white/45" />
          <span className="flex items-center gap-2"><svg width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="12" fill="#FFC21A" />{RAYS.map(a => <rect key={a} x="26.5" y="3" width="3" height="9" rx="1.5" fill="#FFC21A" transform={`rotate(${a} 28 28)`} />)}</svg>17.8°</span>
        </div>
        <div className="mt-1 font-[Arial,sans-serif] text-[15px] font-extrabold italic leading-none tracking-[-.3px] text-white/85">AccuWeather<span className="text-[9px] font-semibold">.com</span></div>
      </div>
    </>
  )
}
