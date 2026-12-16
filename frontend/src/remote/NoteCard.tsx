// 12/16 사용자: TV 에서 'ThinQ로 우리 집에 보내기'·'여행 계획 내 폰에 보내기' 한 것이 글 주르륵이 아니라
// 폰에서 바로 쓰기 좋은 카드로 보이게. 레시피 = 장보기 체크 + 한 단계씩 넘기기, 여행 = 날짜별 시간표 + 지도
import { useState } from 'react'
import type { NoteCard as Card, RecipeCard, TicketCard, TripCard } from './connection'

const ACCENT = '#FFC98A'
// 12/16 사용자: 국내 = 카카오맵(길찾기 됨), 해외 = 구글 지도. 구글 지도가 한국 길찾기를 열면 여기 한 곳만 바꾸면 됨
const mapLink = (q: string, abroad?: boolean) =>
  abroad ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) : 'https://map.kakao.com/link/search/' + encodeURIComponent(q)
const keyOf = (id: string) => 'tz_chk_' + id
const loadChk = (id: string): number[] => { try { const v = JSON.parse(sessionStorage.getItem(keyOf(id)) || '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }   // 새로고침하면 받은 글과 같이 사라짐

function Hero({ img, over, title, note }: { img?: string; over?: string; title: string; note?: string }) {
  return (
    <div className="relative -mx-4 -mt-4 mb-4 overflow-hidden rounded-t-2xl">
      {img ? <div className="h-44 bg-cover bg-center" style={{ backgroundImage: `url('${img.replace(/'/g, '%27')}')` }} /> : <div className="h-20" />}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg,rgba(18,19,23,0) 25%,rgba(18,19,23,.92) 100%)' }} />
      <div className="absolute inset-x-4 bottom-3">
        {over && <div className="text-[14px] font-semibold" style={{ color: ACCENT }}>{over}</div>}
        <h2 className="text-[24px] font-extrabold leading-tight tracking-tight">{title}</h2>
        {note && <p className="mt-1 text-[14px] leading-snug text-sub">{note}</p>}
      </div>
    </div>
  )
}

function Recipe({ id, c }: { id: string; c: RecipeCard }) {
  const [chk, setChk] = useState<number[]>(() => loadChk(id))
  const [open, setOpen] = useState(false)   // 12/16 사용자: 장보기 목록은 접었다 폈다
  const [step, setStep] = useState(0)
  const toggle = (i: number) => setChk(v => { const n = v.includes(i) ? v.filter(x => x !== i) : [...v, i]; try { sessionStorage.setItem(keyOf(id), JSON.stringify(n)) } catch { /* 저장 못 해도 화면은 됨 */ } return n })
  const n = c.steps.length, s = Math.min(step, n - 1)
  return (
    <>
      <Hero img={c.img} over={c.sub} title={c.title} />
      <section className="mb-4 rounded-xl bg-chip">
        <button className="flex h-14 w-full items-center justify-between px-4" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="text-[17px] font-bold">장보기 목록 <span className="ml-1 text-[15px] font-medium text-sub">{chk.length}/{c.ingredients.length} 담음</span></span>
          <span className="text-[15px] text-sub">{open ? '접기 ▲' : '펼치기 ▼'}</span>
        </button>
        {open && (
          <ul className="flex flex-col gap-1 px-2 pb-2">
            {c.ingredients.map((t, i) => {
              const on = chk.includes(i)
              return (
                <li key={i}>
                  <button className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left text-[16px] ${on ? 'text-sub line-through' : ''}`} onClick={() => toggle(i)} aria-pressed={on}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-[14px] font-bold" style={{ borderColor: on ? ACCENT : '#777', background: on ? ACCENT : 'transparent', color: '#121317' }}>{on ? '✓' : ''}</span>
                    {t}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {n > 0 && (
        <section className="rounded-xl bg-chip p-3">
          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-[15px] font-bold">따라 하기</span>
            {c.steps.map((_, i) => <span key={i} className="h-1.5 flex-1 rounded-full" style={{ background: i <= s ? ACCENT : '#3a3d47' }} />)}
          </div>
          <div className="mt-2.5 flex items-start gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold text-[#121317]" style={{ background: ACCENT }}>{s + 1}</span>
            <p className="text-[17px] font-semibold leading-snug">{c.steps[s]}</p>
          </div>
          <div className="mt-2.5 flex gap-2">
            <button className="h-10 w-20 rounded-full bg-chip-press text-[15px] font-bold disabled:opacity-40" disabled={s === 0} onClick={() => setStep(s - 1)}>‹ 이전</button>
            <button className="h-10 flex-1 rounded-full text-[15px] font-bold text-[#121317] disabled:opacity-60" style={{ background: ACCENT }} disabled={s === n - 1} onClick={() => setStep(s + 1)}>{s === n - 1 ? '완성! 맛있게 드세요' : '다음 ›'}</button>
          </div>
        </section>
      )}
      {!!c.tips?.length && (
        <section className="mt-3 rounded-xl border border-line p-3">
          <h3 className="mb-1 text-[15px] font-bold">LG 가전이 있으면</h3>
          {c.tips.map((t, i) => <p key={i} className="text-[15px] text-sub">· {t}</p>)}
        </section>
      )}
    </>
  )
}

function Trip({ c }: { c: TripCard }) {
  const [d, setD] = useState(0)
  const day = c.days[Math.min(d, c.days.length - 1)]
  const map = (q: string) => mapLink(c.abroad ? [q, c.place].filter(Boolean).join(' ') : q, c.abroad)
  return (
    <>
      <Hero img={c.img} over={c.place ? `${c.place} 여행 계획` : '여행 계획'} title={c.title} note={c.note} />
      {c.days.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto">
          {c.days.map((x, i) => (
            <button key={i} className={`h-10 shrink-0 rounded-full px-4 text-[15px] font-bold ${i === d ? 'text-[#121317]' : 'bg-chip text-sub'}`} style={i === d ? { background: ACCENT } : undefined} onClick={() => setD(i)}>{x.label}</button>
          ))}
        </div>
      )}
      {day?.title && <h3 className="mb-3 text-[18px] font-bold">{day.title}</h3>}
      <ol className="relative mb-3 ml-2 border-l-2 border-line pl-5">
        {day?.stops.map((x, i) => (
          <li key={i} className="relative mb-4">
            <span className="absolute -left-[29px] top-1 h-4 w-4 rounded-full border-2 border-bg" style={{ background: ACCENT }} />
            {x.time && <div className="text-[14px] font-bold" style={{ color: ACCENT }}>{x.time}</div>}
            <div className="text-[18px] font-bold leading-snug">{x.title}</div>
            {x.desc && <p className="mt-0.5 text-[15px] leading-snug text-sub">{x.desc}</p>}
            <a className="mt-1 inline-block text-[14px] font-semibold text-white underline" href={map(x.title)} target="_blank" rel="noreferrer">지도에서 보기 ›</a>
          </li>
        ))}
      </ol>
      <p className="text-[12px] text-sub">LG Travel+ 연동 자리 · 여는 날과 시간은 가기 전에 확인해 주세요</p>
    </>
  )
}

// 공연·체험 = 표 한 장처럼 (12/16 사용자: 문화생활도 비슷하게)
function Ticket({ c }: { c: TicketCard }) {
  const map = c.map ? mapLink(c.map, c.abroad) : null
  return (
    <>
      <Hero img={c.img} over={c.over} title={c.title} />
      <div className="grid grid-cols-2 gap-2">
        {c.when && <div className="rounded-xl bg-chip p-3"><div className="text-[13px] text-sub">언제</div><div className="text-[17px] font-bold leading-snug">{c.when}</div></div>}
        {c.where && <div className="rounded-xl bg-chip p-3"><div className="text-[13px] text-sub">어디서</div><div className="text-[17px] font-bold leading-snug">{c.where}</div></div>}
      </div>
      <div className="relative my-3 border-t-2 border-dashed border-line">
        <span className="absolute -left-6 -top-2.5 h-5 w-5 rounded-full bg-bg" /><span className="absolute -right-6 -top-2.5 h-5 w-5 rounded-full bg-bg" />
      </div>
      <dl className="flex flex-col gap-2">
        {c.rows.map(([k, v], i) => (
          <div key={i} className="flex gap-3">
            <dt className="w-[72px] shrink-0 text-[15px] text-sub">{k}</dt>
            <dd className="text-[16px] font-semibold leading-snug">{v}</dd>
          </div>
        ))}
      </dl>
      {c.open && <div className="mt-3 rounded-xl px-3 py-2.5 text-[15px] font-bold text-[#121317]" style={{ background: ACCENT }}>🔔 {c.open}</div>}
      {map && <a className="mt-3 inline-block text-[14px] font-semibold text-white underline" href={map} target="_blank" rel="noreferrer">가는 길 지도에서 보기 ›</a>}
    </>
  )
}

export function NoteCard({ id, card }: { id: string; card: Card }) {
  return card.kind === 'recipe' ? <Recipe id={id} c={card} /> : card.kind === 'trip' ? <Trip c={card} /> : <Ticket c={card} />
}
