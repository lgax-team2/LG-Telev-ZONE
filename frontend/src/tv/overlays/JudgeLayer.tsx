// 진행자 Shift+J: 심사위원이 고른 취향이 편성표에 어떻게 반영됐는지 보여 주는 비교 판 (어르신 화면에는 안 나감, 12/18 사용자)
// 12/18 사용자: 비교형 = 같은 엔진·같은 날짜·같은 시각에 '취향 없이' 짠 편성 vs 내 편성표 (둘 다 서버 엔진 답, 정한 값 X)
// + 오늘 LG Channels 칸·분(FAST 광고 자리) + 지금 칸 표시(시간이 되면 이 순서대로 넘어감). 서버 느림·실패·칸 0 도 안내가 나옴
import { useEffect,useState } from 'react'
import { useTv } from '../lib/context.ts'
import { chipOf,hm,lgStat,pairRows,pickedThemes,tasteMin } from '../lib/judge.ts'
import { Img } from '../components/media.tsx'
import { pgOf } from '../state/tv.ts'
import { engShort,tidyTitle } from '../state/server.ts'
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

  // 12/18 사용자: 가시성 — 홈·ZONE 화면처럼 사진 카드. 같은 시각 4칸을 위(아무것도 안 골랐을 때)·아래(고르신 취향) 나란히
  const cols = rows.slice(0, 4)
  // 12/21 사용자: 같은 방송 4칸 연속 X → 취향 없이 짠 편성에서 지금부터 서로 다른 방송 4개(시각은 카드에)
  const seen = new Set<string>()
  const bcols = (b || []).filter((y: any) => Date.parse(String(y.end).slice(0, 19)) > Date.parse(now.slice(0, 19)))
    .filter((y: any) => { const k = y.series_key || clean(y.title); return !seen.has(k) && !!seen.add(k) }).slice(0, 4) as any[]
  // 12/21 사용자: 늘었다/줄었다 문구는 실제 증감대로. 비교는 4칸 창이 아니라 오늘 남은 시간 전체
  const tb = b ? tasteMin(b, now, want, labels).min : 0, tm = tasteMin(mine, now, want, labels).min
  const verdict = !b ? `오늘 남은 취향 방송 ${hm(tm)}` : tm > tb ? `오늘 남은 취향 방송이 ${hm(tb)} → ${hm(tm)}로 늘었어요` : tm < tb ? `오늘 남은 취향 방송이 ${hm(tb)} → ${hm(tm)}로 줄었어요` : `오늘 남은 취향 방송은 ${hm(tm)}로 같아요`
  const Card = ({ x, hit, chip, dim, at }: { x: { title: string } | null, hit: boolean, chip: string, dim?: boolean, at?: string }) => (
    <div className="relative h-[250px] min-w-0 flex-1 overflow-hidden rounded-[28px]">
      {x ? <Img w="100%" h="100%" r={28} k={pgOf(engShort(x.title)).img} className={`absolute inset-0 ${dim ? 'grayscale' : ''}`} /> : <div className="absolute inset-0 bg-[#2a2d34]" />}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(0,0,0,.1) 15%,rgba(0,0,0,.92) 100%)' }} />
      {at && <div className="absolute left-6 top-6 flex h-[44px] items-center rounded-full bg-[rgba(0,0,0,.6)] px-5 text-[26px] font-bold text-white">{at}</div>}
      {hit && <div className="absolute left-6 top-6 flex h-[44px] items-center rounded-full bg-white px-5 text-[26px] font-bold text-[#111]">✓ {chip}</div>}
      <div className="absolute inset-x-6 bottom-6 line-clamp-2 text-[34px] font-bold leading-[1.2] text-white">{x ? clean(x.title) : '같은 시각 방송 없음'}</div>
      {hit && <div className="pointer-events-none absolute inset-0 rounded-[28px] shadow-[inset_0_0_0_5px_#fff]" />}
    </div>
  )
  return (
    <div className="absolute inset-0 z-[9500] flex flex-col bg-[#0f1115] px-[80px] pb-[40px] pt-[44px] text-white">
      <div className="flex items-center justify-between">
        <div className="flex h-[44px] items-center rounded-full bg-[#A50034] px-6 text-[24px] font-semibold">진행자 화면 · 입력 반영 비교</div>
      </div>
      {plan && cols.length > 0 ? <>
        <div className="mt-6 flex items-center gap-10 rounded-[36px] bg-[#253043] px-12 py-8">
          <div className="min-w-0 flex-1">
            <div className="text-[30px] text-[#D6DBE8]">고르신 취향 · {labels.join(', ')}</div>
            <div className="mt-2 text-[56px] font-bold leading-tight">{verdict}</div>
          </div>
          <div className="shrink-0 rounded-[24px] bg-[rgba(63,84,120,.8)] px-8 py-5 text-right">
            <div className="text-[24px] text-[#D6DBE8]">오늘 LG Channels</div>
            <div className="text-[36px] font-bold">{lg.n ? `${lg.n}칸 · ${hm(lg.min)}` : '없음'}</div>
          </div>
        </div>
        <div className="mt-8 flex gap-6 pl-[220px] text-[30px] font-semibold">
          {cols.map(r => <div key={r.at} className="flex-1">{r.now ? <span className="rounded-full bg-[#A50034] px-4 py-1">▶ 지금 {r.at}</span> : r.at}</div>)}
        </div>
        {[{ name: '아무것도\n안 골랐을 때', base: true }, { name: '고르신\n취향으로', base: false }].map(L => (
          <div key={L.name} className="mt-5 flex items-center gap-6">
            <div className={`w-[196px] shrink-0 whitespace-pre-line text-[32px] font-bold leading-tight ${L.base ? 'text-[#9AA0AA]' : ''}`}>{L.name}</div>
            {cols.map((r, i) => L.base
              ? (b ? <Card key={r.at} x={bcols[i] || null} hit={false} chip="" dim at={bcols[i] ? String(bcols[i].start).slice(11, 16) : ''} /> : <div key={r.at} className="flex h-[250px] flex-1 items-center justify-center rounded-[28px] bg-[#2a2d34] text-[28px] text-[#C7CBD3]">{base === 'wait' ? '받는 중…' : '못 받음'}</div>)
              : <Card key={r.at} x={r.mine} hit={!r.same && !!chipOf(r.mine, labels)} chip={chipOf(r.mine, labels)} />)}
          </div>
        ))}
        <div className="mt-auto text-[26px] text-[#C7CBD3]">흰 테두리 ✓ = 고르신 취향으로 바뀐 방송 · 시간이 되면 아래 줄 순서대로 저절로 넘어가요</div>
      </> : <p className="mt-10 text-[36px]">{head}</p>}
    </div>
  )
}
