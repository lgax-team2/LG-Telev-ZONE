// 진행자 Shift+J: 심사위원이 고른 취향 → 오늘 편성표에 들어간 방송 (입력→결과 연결, 어르신 화면에는 안 나감, 12/18 사용자)
// 12/18 사용자: 비교 줄은 뺌. 고른 장르마다 서버 엔진이 짠 오늘 편성(ENG.day)에서 가장 가까운 방송 1칸을 사진·시간과 함께 이어 보여 줌 (정한 값 X)
import { useEffect,useState } from 'react'
import { useTv } from '../lib/context.ts'
import { chipOf,hm,linkRows,pickedThemes,tasteCount } from '../lib/judge.ts'
import { Img } from '../components/media.tsx'
import { pgOf } from '../state/tv.ts'
import { engShort,tidyTitle } from '../state/server.ts'
import { GEN } from '../data/setup.ts'
import { CLOCK_FIXED,ENG,engAt,kst } from '../state/eng.ts'

const clean = (t: string) => tidyTitle(t).replace(/^[[\s]+/, '')

export default function JudgeLayer() {
  const { tv, st } = useTv()
  const [, setTick] = useState(0)
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 10000); return () => clearInterval(t) }, [])
  const plan = ENG.plan
  const labels = (st.genres.length ? st.genres : [0]).map(i => GEN[i][0]).slice(0, 4)
  const want = pickedThemes(labels)
  const live = plan && !CLOCK_FIXED ? `${plan.date}T${kst().hm}:00` : ''
  const now = live > engAt() ? live : engAt()
  const mine = (ENG.day || []) as never[]
  const links = plan ? linkRows(mine, now, labels) : []
  const tc = tasteCount(mine, now, want)
  const head = !plan ? (!tv.zapiOn ? '서버 연결 없이 연 화면이라 엔진 편성을 볼 수 없어요.' : ENG.waiting ? '고르신 취향으로 편성을 만드는 중이에요. 잠시 뒤 다시 열어 주세요.' : '아직 받은 편성이 없어요. 처음 설정을 마치면 열어 주세요.')
    : '오늘 남은 편성 칸이 없어요.'
  return (
    <div className="absolute inset-0 z-[9500] flex flex-col bg-[#0f1115] px-[80px] pb-[40px] pt-[44px] text-white">
      <div className="flex items-center justify-between">
        <div className="flex h-[44px] items-center rounded-full bg-[#A50034] px-6 text-[24px] font-semibold">진행자 화면 · 고른 취향이 편성표가 된 모습</div>
        <span className="text-[24px] text-[#C7CBD3]">Shift+J 로 닫기</span>
      </div>
      {plan && links.length > 0 ? <>
        <div className="mt-6 flex items-center gap-10 rounded-[36px] bg-[#253043] px-12 py-8">
          <div className="min-w-0 flex-1">
            <div className="text-[30px] text-[#D6DBE8]">고르신 취향 · {labels.join(', ')}</div>
            <div className="mt-2 text-[52px] font-bold leading-tight">오늘 남은 편성에 {tc.n}칸 · {hm(tc.min)} 들어갔어요</div>
          </div>
        </div>
        <div className="mt-6 flex flex-col gap-4">
          {links.map(L => (
            <div key={L.label} className="flex items-center gap-6">
              <div className="flex h-[150px] w-[300px] shrink-0 items-center justify-center rounded-[28px] bg-white px-4 text-center text-[34px] font-bold leading-tight text-[#111]">{L.label}</div>
              <div className="text-[48px] font-bold">→</div>
              {L.item ? (
                <div className="relative h-[150px] min-w-0 flex-1 overflow-hidden rounded-[28px]">
                  <Img w="100%" h="100%" r={28} k={pgOf(engShort(L.item.title)).img} className="absolute inset-0" />
                  <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg,rgba(0,0,0,.88) 10%,rgba(0,0,0,.25) 100%)' }} />
                  <div className="absolute inset-y-0 left-8 right-8 flex items-center gap-8">
                    <div className="shrink-0 text-[44px] font-bold">{L.now ? '지금' : String(L.item.start).slice(11, 16)}</div>
                    <div className="min-w-0 flex-1 truncate text-[38px] font-bold">{clean(L.item.title)}</div>
                    <div className="shrink-0 rounded-full bg-white px-5 py-1 text-[26px] font-bold text-[#111]">✓ {chipOf(L.item, labels) || L.label}</div>
                  </div>
                </div>
              ) : <div className="flex h-[150px] flex-1 items-center rounded-[28px] bg-[#2a2d34] px-8 text-[32px] text-[#C7CBD3]">오늘 남은 시간에는 이 취향 방송이 없어요</div>}
            </div>
          ))}
        </div>
        <div className="mt-auto text-[26px] text-[#C7CBD3]">시간이 되면 이 방송들이 편성표 순서대로 저절로 이어져요</div>
      </> : <p className="mt-10 text-[36px]">{head}</p>}
    </div>
  )
}
