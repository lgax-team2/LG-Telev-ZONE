// 진행자 Shift+J: 심사위원이 고른 취향이 편성표에 어떻게 반영됐는지 보여 주는 비교 판 (어르신 화면에는 안 나감, 12/18 사용자)
// 왼쪽 = 칸별 전→후 + 들어온 이유 · 오른쪽 = 주제별 비중 · 뺀 방송
import { useTv } from '../lib/context.ts'
import { themeOf } from '../lib/judge.ts'
import { ENG,OFF } from '../state/eng.ts'
import { schedRows } from '../state/selectors.ts'

export default function JudgeLayer() {
  const { st } = useTv()
  const rows = schedRows(st).slice(0, 7), news = rows.filter(r => r[2]).length
  const count: Record<string, number> = {}
  rows.forEach(r => { const t = themeOf(r[1]) || '그 밖'; count[t] = (count[t] || 0) + 1 })
  const top = Object.entries(count).sort((a, b) => b[1] - a[1])
  const max = Math.max(1, ...top.map(t => t[1]))
  return (
    <div className="absolute inset-0 z-[9500] flex flex-col bg-[#0b0d12f2] px-[96px] pb-[48px] pt-[56px] text-white">
      <div className="flex items-baseline justify-between">
        <h1 className="text-[44px] font-bold">입력이 편성표에 이렇게 반영됐어요</h1>
        <span className="text-[28px] text-[#C7CBD3]">진행자 화면 · Shift+J 로 닫기</span>
      </div>
      <p className="mt-3 text-[32px] text-[#F5F5F5]">{news ? `고른 취향으로 새 방송 ${news}칸이 들어왔어요.` : '지금은 고른 취향으로 바뀐 칸이 없어요. 취향을 고른 뒤 다시 열어 주세요.'}</p>
      <div className="mt-8 flex min-h-0 flex-1 gap-14">
        <div className="flex min-w-0 flex-[3] flex-col gap-3">
          {rows.map(([t, n, isNew, was]) => (
            <div key={t + n} className={`flex items-center gap-5 rounded-2xl px-6 py-3 ${isNew ? 'bg-[#454545] shadow-[inset_0_0_0_3px_#fff]' : 'bg-[#2a2d33]'}`}>
              <span className="w-[96px] shrink-0 text-[28px] text-[#C7CBD3]">{t}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[30px] font-semibold">{isNew && was ? `${was} → ${n}` : n}</div>
                <div className="truncate text-[26px] text-[#C7CBD3]">{isNew ? (ENG.item[n] && ENG.item[n].reason) || '고른 취향에 맞춰 넣었어요' : '그대로 유지'}</div>
              </div>
              {themeOf(n) && <span className="shrink-0 rounded-full border-2 border-white px-4 py-[2px] text-[26px] font-semibold">{themeOf(n)}</span>}
              {isNew && <span className="shrink-0 text-[26px] font-bold">새로 추가</span>}
            </div>
          ))}
        </div>
        <div className="flex min-w-0 flex-[2] flex-col rounded-2xl bg-[#2a2d33] p-8">
          <div className="text-[32px] font-bold">주제별 칸 수</div>
          {top.map(([k, v]) => (
            <div key={k} className="mt-5">
              <div className="flex justify-between text-[28px]"><span>{k}</span><span>{v}칸</span></div>
              <div className="mt-1 h-[16px] rounded-full bg-[#4a4d55]"><div className="h-full rounded-full bg-white" style={{ width: `${(v / max) * 100}%` }} /></div>
            </div>
          ))}
          {OFF.length > 0 && <div className="mt-8 text-[28px] text-[#C7CBD3]">뺀 방송: {OFF.slice(-3).join(', ')}</div>}
        </div>
      </div>
    </div>
  )
}
