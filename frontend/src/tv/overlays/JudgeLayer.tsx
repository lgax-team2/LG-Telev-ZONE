// 진행자 Shift+J: 심사위원이 고른 취향이 편성표에 어떻게 반영됐는지 보여 주는 비교 판 (어르신 화면에는 안 나감, 12/18 사용자)
// 12/18 사용자: 비교형 = 같은 엔진·같은 날짜·같은 시각에 '취향 없이' 짠 편성 vs 내 편성표 (둘 다 서버 엔진 답, 정한 값 X)
// + 오늘 LG Channels 칸·분(FAST 광고 자리) + 지금 칸 표시(시간이 되면 이 순서대로 넘어감). 서버 느림·실패·칸 0 도 안내가 나옴
import { useEffect,useState } from 'react'
import { useTv } from '../lib/context.ts'
import { chipOf,hm,lgStat,pairRows,pickedThemes,tasteMin,tasteShare } from '../lib/judge.ts'
import { tidyTitle } from '../state/server.ts'
import { GEN } from '../data/setup.ts'
import { CLOCK_FIXED,ENG,engAt,kst } from '../state/eng.ts'

type Base = { day: never[] } | null
const clean = (t: string) => tidyTitle(t).replace(/^[[\s]+/, '')
const Chip = ({ t }: { t: string }) => (t ? <span className="shrink-0 rounded-full border-2 border-white px-3 py-[1px] text-[24px] font-semibold">{t}</span> : null)

export default function JudgeLayer() {
  const { tv, st } = useTv()
  const [got, setGot] = useState<{ k: string, v: Base | 'fail' } | null>(null)
  const [, setTick] = useState(0)
  const plan = ENG.plan, key = plan ? String(plan.date) : ''
  useEffect(() => {
    if (!key) return
    let on = true
    Promise.resolve(tv.judgeBase()).then(p => { if (on) setGot({ k: key, v: p || 'fail' }) }, () => { if (on) setGot({ k: key, v: 'fail' }) })
    return () => { on = false }
  }, [key, tv])
  const base = got && got.k === key ? got.v : 'wait'
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 10000); return () => clearInterval(t) }, [])

  const labels = (st.genres.length ? st.genres : [0]).map(i => GEN[i][0])
  const want = pickedThemes(labels)
  const live = plan && !CLOCK_FIXED ? `${plan.date}T${kst().hm}:00` : ''
  const now = live > engAt() ? live : engAt()
  const mine = (ENG.day || []) as never[], b = typeof base === 'object' && base ? base.day : null
  const rows = plan ? pairRows(mine, b, now, 12) : []
  const diff = rows.slice(0, 5).filter(r => r.base && !r.same).length
  const lg = lgStat(mine)
  const head = !plan ? (!tv.zapiOn ? '서버 연결 없이 연 화면이라 엔진 편성 비교를 할 수 없어요.' : ENG.waiting ? '고르신 취향으로 편성을 만드는 중이에요. 잠시 뒤 다시 열어 주세요.' : '아직 받은 편성이 없어요. 처음 설정을 마치면 열어 주세요.')
    : !rows.length ? '오늘 남은 편성 칸이 없어요.'
      : base === 'wait' ? `고른 취향 ‘${labels.join(', ')}’ · 취향 없이 짠 편성을 엔진에서 받는 중이에요…`
        : base === 'fail' ? `고른 취향 ‘${labels.join(', ')}’ · 취향 없이 짠 편성을 못 받았어요. Shift+J 를 다시 누르면 다시 받아요.`
          : diff ? `고른 취향 ‘${labels.join(', ')}’ 로 지금부터 ${Math.min(5, rows.length)}칸 중 ${diff}칸이 바뀌었어요.`
            : `고른 취향 ‘${labels.join(', ')}’ · 이 시간대는 취향 없이 짠 편성과 같아요. 취향 방송은 뒤 시간대에 있어요.`
  const tm = (d: never[] | null) => (d ? hm(tasteMin(d, now, want).min) : '–')
  const pc = (d: never[] | null) => (d ? `${tasteShare(d, now, want)}%` : '–')

  return (
    <div className="absolute inset-0 z-[9500] flex flex-col bg-[#0b0d12f2] px-[96px] pb-[40px] pt-[48px] text-white">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[44px] font-bold">입력이 편성표에 이렇게 반영됐어요</h1>
        <span className="text-[28px] text-[#C7CBD3]">진행자 화면 · Shift+J 로 닫기</span>
      </div>
      <p className="mt-2 text-[32px] text-[#F5F5F5]">{head}</p>
      {plan && (
        <div className="mt-6 flex gap-6">
          <div className="flex-1 rounded-2xl bg-[#2a2d33] px-7 py-4">
            <div className="text-[26px] text-[#C7CBD3]">고른 취향 방송 시간 (지금부터 오늘 끝까지)</div>
            <div className="mt-1 whitespace-nowrap text-[36px] font-bold">{tm(b)} → {tm(mine)}</div>
            <div className="text-[24px] text-[#C7CBD3]">취향 없이 → 내 편성 · 남은 시간의 {pc(b)} → {pc(mine)}</div>
          </div>
          <div className="flex-1 rounded-2xl bg-[#2a2d33] px-7 py-4">
            <div className="text-[26px] text-[#C7CBD3]">오늘 LG Channels · 광고 수익 자리</div>
            <div className="mt-1 text-[36px] font-bold">{lg.n ? `${lg.n}칸 · ${lg.min}분` : '없음'}</div>
          </div>
          <div className="flex-1 rounded-2xl bg-[#2a2d33] px-7 py-4">
            <div className="text-[26px] text-[#C7CBD3]">지금 {String(now).slice(11, 16)}</div>
            <div className="mt-1 text-[32px] font-bold">시간이 되면 이 순서대로 넘어가요</div>
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <div className="mt-6 flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex gap-5 px-6 text-[26px] text-[#C7CBD3]">
            <span className="w-[120px] shrink-0">시각</span>
            <span className="flex-1">취향 없이 짠 편성 (같은 엔진 · 입력 없음)</span>
            <span className="flex-1">내 편성표 (고른 취향 반영)</span>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-2">
          {rows.map(r => (
            <div key={r.at + r.mine.title} className={`flex shrink-0 items-center gap-5 rounded-2xl px-6 py-3 ${r.now ? 'bg-[#454545]' : 'bg-[#2a2d33]'}`}>
              <div className="w-[120px] shrink-0">
                <div className="text-[28px]">{r.at}</div>
                {r.now && <div className="text-[26px] font-bold">▶ 지금</div>}
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-3 text-[#C7CBD3]">
                <span className="truncate text-[28px]">{b ? (r.base ? clean(r.base.title) : '같은 시각 방송 없음') : base === 'wait' ? '받는 중…' : '못 받음'}</span>
                {r.base && <Chip t={chipOf(r.base, labels)} />}
              </div>
              <div className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-1 ${r.base && !r.same ? 'shadow-[inset_0_0_0_3px_#fff]' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[30px] font-semibold">{clean(r.mine.title)}</div>
                  <div className="truncate text-[24px] text-[#C7CBD3]">
                    {r.mine.changed ? '취향 키우기로 새로 들어왔어요' : r.base && !r.same ? '바뀜 · 고른 취향 반영' : r.base ? '같음' : ''}
                  </div>
                  {r.now && <div className="mt-1 h-[8px] rounded-full bg-[#4a4d55]"><div className="h-full rounded-full bg-white" style={{ width: `${r.pct}%` }} /></div>}
                </div>
                <Chip t={chipOf(r.mine, labels)} />
              </div>
            </div>
          ))}
          </div>
          {rows.length > 5 && <div className="text-center text-[24px] text-[#C7CBD3]">마우스 휠로 뒤 시간대도 볼 수 있어요</div>}
        </div>
      )}
    </div>
  )
}
