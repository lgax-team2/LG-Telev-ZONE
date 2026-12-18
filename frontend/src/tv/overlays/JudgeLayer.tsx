// 진행자 Shift+J: 심사위원이 고른 취향이 편성표에 어떻게 반영됐는지 보여 주는 비교 판 (어르신 화면에는 안 나감, 12/18 사용자)
// 12/18 사용자: 비교형 = 같은 엔진·같은 날짜·같은 시각에 '취향 없이' 짠 편성 vs 내 편성표 (둘 다 서버 엔진 답, 정한 값 X)
// + 오늘 LG Channels 칸·분(FAST 광고 자리) + 지금 칸 표시(시간이 되면 이 순서대로 넘어감). 서버 느림·실패·칸 0 도 안내가 나옴
import { useEffect,useState } from 'react'
import { useTv } from '../lib/context.ts'
import { hm,lane,lgStat,pairRows,pickedThemes } from '../lib/judge.ts'
import { tidyTitle } from '../state/server.ts'
import { GEN } from '../data/setup.ts'
import { CLOCK_FIXED,ENG,engAt,kst } from '../state/eng.ts'

type Base = { day: never[] } | null
const clean = (t: string) => tidyTitle(t).replace(/^[[\s]+/, '')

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

  // 지금부터 6시간 (하루 끝을 넘지 않게). 1시간마다 눈금
  const t0 = rows.length ? (now < String(rows[0].mine.start) ? String(rows[0].mine.start) : now) : now
  const endDay = mine.length ? String((mine[mine.length - 1] as { end: string }).end) : t0
  const plus = (iso: string, h: number) => { const d = new Date(Date.parse(iso.slice(0, 19)) + h * 3600000); const p2 = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:00` }
  const t1 = plus(t0, 6) < endDay ? plus(t0, 6) : endDay
  const span = Math.max(1, Date.parse(t1.slice(0, 19)) - Date.parse(t0.slice(0, 19)))
  const ticks: { x: number, t: string }[] = []
  for (let h = 1; h <= 6; h++) { const d = new Date(Date.parse(t0.slice(0, 19))); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + h); const x = (d.getTime() - Date.parse(t0.slice(0, 19))) / span; if (x > 0 && x < 1) ticks.push({ x, t: `${d.getHours()}시` }) }
  const nowX = Math.max(0, Math.min(1, (Date.parse(now.slice(0, 19)) - Date.parse(t0.slice(0, 19))) / span))
  const lanes = [
    { name: '아무것도 안 골랐을 때', sub: '같은 엔진 · 입력 없음', segs: b ? lane(b, t0, t1, want, labels) : null },
    { name: '고르신 취향으로', sub: '지금 이 TV 편성표', segs: plan ? lane(mine, t0, t1, want, labels) : null },
  ]
  return (
    <div className="absolute inset-0 z-[9500] flex flex-col bg-[#0b0d12] px-[96px] pb-[48px] pt-[48px] text-white">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[48px] font-bold">고르신 취향이 오늘 편성을 이렇게 바꿨어요</h1>
        <span className="text-[26px] text-[#C7CBD3]">진행자 화면 · Shift+J 로 닫기</span>
      </div>
      {plan && rows.length > 0 ? <>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-[28px]">
          <span className="text-[#C7CBD3]">고른 취향</span>
          {labels.map(l => <span key={l} className="rounded-full bg-white px-4 py-[2px] font-semibold text-[#111]">{l}</span>)}
        </div>
        <div className="mt-8 flex items-end gap-6">
          <span className="text-[30px] text-[#C7CBD3]">지금부터 6시간, 고른 취향 방송</span>
          <span className="text-[64px] font-bold leading-none">{b ? hm(Math.round(lane(b, t0, t1, want, labels).filter(x => x.hit).reduce((a, x) => a + x.w, 0) * span / 60000)) : '…'}</span>
          <span className="text-[48px] font-bold leading-none">→</span>
          <span className="text-[64px] font-bold leading-none">{hm(Math.round(lane(mine, t0, t1, want, labels).filter(x => x.hit).reduce((a, x) => a + x.w, 0) * span / 60000))}</span>
        </div>
        <div className="relative mt-12">
          <div className="relative ml-[360px] h-[40px]">
            {ticks.map(k => <span key={k.t} className="absolute -translate-x-1/2 text-[26px] text-[#C7CBD3]" style={{ left: `${k.x * 100}%` }}>{k.t}</span>)}
          </div>
          {lanes.map((L, i) => (
            <div key={L.name} className="mt-5 flex items-center">
              <div className="w-[360px] shrink-0 pr-6">
                <div className={`text-[32px] font-bold ${i ? '' : 'text-[#C7CBD3]'}`}>{L.name}</div>
                <div className="text-[24px] text-[#C7CBD3]">{L.sub}</div>
              </div>
              <div className="relative h-[170px] flex-1 overflow-hidden rounded-xl bg-[#1d2026]">
                {L.segs ? L.segs.map((g, k) => (
                  <div key={k} className={`absolute inset-y-0 flex flex-col justify-center overflow-hidden border-r-4 border-[#0b0d12] px-3 ${g.hit ? 'bg-white text-[#111]' : 'bg-[#3a3d44] text-[#C7CBD3]'}`}
                    style={{ left: `${g.x * 100}%`, width: `${g.w * 100}%` }}>
                    {g.w > 0.07 && <div className="truncate text-[26px] font-semibold">{clean(g.title)}</div>}
                    {g.w > 0.07 && g.hit && <div className="truncate text-[24px]">✓ {g.chip}</div>}
                  </div>
                )) : <div className="flex h-full items-center px-6 text-[28px] text-[#C7CBD3]">{i ? '' : base === 'wait' ? '엔진에서 받는 중…' : '받지 못했어요. Shift+J 를 다시 누르면 다시 받아요.'}</div>}
              </div>
            </div>
          ))}
          <div className="pointer-events-none absolute bottom-0 top-[30px] ml-[360px]" style={{ left: 0, right: 0 }}>
            <div className="absolute inset-y-0 w-[4px] bg-[#FF4D6D]" style={{ left: `${nowX * 100}%` }} />
            <span className="absolute -top-[2px] ml-2 rounded bg-[#FF4D6D] px-2 text-[24px] font-bold" style={{ left: `${nowX * 100}%` }}>지금 {String(now).slice(11, 16)}</span>
          </div>
        </div>
        <div className="mt-10 flex gap-6 text-[28px]">
          <div className="flex-1 rounded-2xl bg-[#1d2026] px-7 py-5"><b>흰 칸 ✓</b> = 고른 취향 방송 · <span className="text-[#C7CBD3]">회색 칸 = 그 밖의 방송</span><br />시간이 되면 아래 줄 순서대로 저절로 넘어가요</div>
          <div className="w-[560px] rounded-2xl bg-[#1d2026] px-7 py-5"><span className="text-[#C7CBD3]">오늘 LG Channels · 광고 수익 자리</span><br /><b>{lg.n ? `${lg.n}칸 · ${hm(lg.min)}` : '없음'}</b></div>
        </div>
      </> : <p className="mt-6 text-[32px]">{head}</p>}
    </div>
  )
}
