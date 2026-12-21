import { Fragment } from 'react'
import { buddyLine } from '../lib/share-status.ts'
// 06-2 ZONE 기능 화면 (fx): 옛 확인 화면 index.html 의 fxRender · fxBody · fxMine · fxMemoryBody · fxFanBody · fxExerciseBody · fxSheet · fxHero 를 옮긴 것.
// 동작은 state/fx.js. 결과는 서버가 준 것만 그림 (서버 없이 열면 안내 글).
import { B,Box,Chips,Emb,Focus,Num,Photo,SHADE,Stamp,T,Tag,TX } from '../components/kit.tsx'
import { FT,Page } from '../components/layout.tsx'
import { FE } from '../components/media.tsx'
import { ART,picOf } from '../data/art.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { DEX_KIND,DEX_SAMPLE } from '../data/dex.ts'
import { ENG } from '../state/eng.ts'
import { ampm,CULTURE,DEX_FOUND,DEX_PIC,fxNow,hm,md,WD } from '../state/fx.ts'

// 우리나라 지도 그림 (해안선 대략 · 울릉도·독도 포함). 담은 곳에 번호 핀
const KR = [[37.68, 126.35], [37.78, 126.68], [37.95, 126.68], [38.12, 127.05], [38.3, 127.55], [38.32, 128.05], [38.45, 128.2], [38.61, 128.35], [38.32, 128.52], [38.05, 128.68], [37.8, 128.9], [37.55, 129.1], [37.3, 129.27], [37.05, 129.4], [36.75, 129.47], [36.4, 129.4], [36.1, 129.4], [36.07, 129.57], [35.85, 129.48], [35.55, 129.45], [35.35, 129.33], [35.15, 129.15], [35.05, 128.95], [35.05, 128.75], [34.85, 128.65], [34.9, 128.4], [34.82, 128.15], [34.95, 127.95], [34.75, 127.75], [34.85, 127.55], [34.6, 127.4], [34.5, 127.15], [34.6, 126.95], [34.42, 126.8], [34.3, 126.55], [34.45, 126.3], [34.7, 126.3], [34.9, 126.4], [35.1, 126.3], [35.4, 126.45], [35.6, 126.55], [35.85, 126.7], [36.0, 126.65], [36.25, 126.55], [36.5, 126.4], [36.75, 126.15], [36.95, 126.35], [36.98, 126.75], [37.2, 126.7], [37.4, 126.6], [37.55, 126.62]]
function KoreaMap({ w, h, pts }: any) {
  const LAT = [33.0, 38.75], LNG = [125.9, 132.1], k = Math.min((w - 20) / ((LNG[1] - LNG[0]) * 0.81), (h - 20) / (LAT[1] - LAT[0]))
  const mw = (LNG[1] - LNG[0]) * 0.81 * k, mh = (LAT[1] - LAT[0]) * k, ox = (w - mw) / 2, oy = (h - mh) / 2
  const px = (lat, lng) => [ox + (lng - LNG[0]) * 0.81 * k, oy + (LAT[1] - lat) * k]
  const inK = p => p.lat != null && p.lat >= LAT[0] && p.lat <= LAT[1] && p.lng >= LNG[0] && p.lng <= LNG[1]
  const poly = KR.map(([a, b]) => px(a, b).map(n => n.toFixed(1)).join(',')).join(' '), [jx, jy] = px(33.38, 126.55)
  const dot = (a, b, r) => { const [u, v] = px(a, b); return <circle cx={u} cy={v} r={r} fill="#e9e2cf" /> }
  const seen = {}
  return (
    <svg className="shrink-0" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <rect width={w} height={h} rx="20" fill="#bfdbe8" />
      <polygon points={poly} fill="#e9e2cf" stroke="#a89c7e" strokeWidth="2" strokeLinejoin="round" />
      <ellipse cx={jx} cy={jy} rx={0.4 * 0.81 * k} ry={0.17 * k} fill="#e9e2cf" stroke="#a89c7e" strokeWidth="2" />
      {dot(37.5, 130.87, 5)}{dot(37.24, 131.87, 3)}
      {pts.map((p, i) => [p, i]).filter(([p]) => inK(p)).map(([p, i]) => {
        const [u, v] = px(p.lat, p.lng), key = Math.round(u / 20) + ',' + Math.round(v / 20), d = (seen[key] = (seen[key] || 0) + 1) - 1
        return (
          <g key={i} transform={`translate(${u + d * 34} ${v})`}>
            <path d="M0 0 L-12 -22 A20 20 0 1 1 12 -22 Z" fill="#c8102e" stroke="#fff" strokeWidth="3" />
            <text x="0" y="-26" textAnchor="middle" fontSize="28" fontWeight="800" fill="#fff" fontFamily="Pretendard,sans-serif">{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}
const abroad = p => p.lat != null && (p.lat < 33 || p.lat > 38.75 || p.lng < 125.9 || p.lng > 132.1)
const PlaceLegend = ({ w, list }: any) => {
  const out = list.slice(0, 6).map((p, i) => `${i + 1}  ${p.name}${abroad(p) ? ' (해외)' : ''}`)
  return <TX w={w} px={28} cls="pre" lines={6} lh={1.45}>{out.length ? out.join('\n') : '아직 담은 곳이 없어요'}</TX>
}
// 탐방 도장: 모은 유적·전시마다 도장 하나, 빈 자리는 점선 동그라미 (3칸씩 두 줄)
function Stamps({ list, n = 6 }: any) {
  return (
    <div className="mt-[30px] grid grid-cols-3 justify-items-center gap-y-4 px-3">
      {[...Array(n).keys()].map(i => {
        const p = list[i]
        return p ? (
          <div key={i} className="flex w-[176px] flex-col items-center gap-2">
            <Stamp className="h-[136px] w-[136px]" style={{ transform: `rotate(${(i % 3 - 1) * 8}deg)` }}>{p.kind || '탐방'}</Stamp>
            <TX w={176} px={28} cls="c ink" lines={1}>{p.name}</TX>
          </div>
        ) : <Stamp key={i} empty className="h-[136px] w-[136px]">?</Stamp>
      })}
    </div>
  )
}
// 만드는 순서 · 시작하는 법 (한 쪽에 3개)
const StepList = ({ steps, page }: any) => (
  <div className="mt-[18px] flex flex-col gap-4">
    {steps.slice(page * 3, page * 3 + 3).map((s, i) => (
      <div key={i} className="flex min-h-[66px] gap-4">
        <Num>{page * 3 + i + 1}</Num>
        <TX px={28} lines={2} className="mt-1.5">{s}</TX>
      </div>
    ))}
  </div>
)

// 오른쪽: 내가 모은 곳 — 여행 = 지도 그림 + 번호, 문화 = 탐방 도장
function Mine({ v }: any) {
  if (v.theme === 'culture') {
    const got = v.mine.filter(p => CULTURE.includes(p.kind))
    return (
      <Box cls="paper" className="h-full w-[616px] shrink-0 px-7 pt-[22px]">
        <T px={32} cls="b ink">{`내 탐방 수첩 · 도장 ${got.length}개`}</T>
        <Stamps list={got.slice(-6)} />
      </Box>
    )
  }
  return (
    <Box className="h-full w-[616px] shrink-0 px-7 pt-[22px]">
      <T px={32} cls="b">{`가고 싶은 곳 ${v.mine.length}곳`}</T>
      <div className="-ml-3 mt-3 flex gap-[14px]">
        <KoreaMap w={300} h={384} pts={v.mine} />
        <div className="pt-2.5"><PlaceLegend w={266} list={v.mine} /></div>
      </div>
    </Box>
  )
}
// 글만 있는 판 (결과가 없을 때 등)
const Note = ({ cls = '', px = 34, lines = 3, className = 'flex-1', children }: any) => (
  <Box cls={cls} className={`h-full px-10 pt-10 ${className}`}><TX px={px} cls="b pre" lines={lines}>{children}</TX></Box>
)

function MemoryBody({ v }: any) {
  // 12/16 사용자: 카드 사진 = 그 방송 사진 (서버 thumb = 공식 영상 썸네일). 없으면 제목으로 고른 그림
  const PIX = ['mem_singing', 'mem_vinyl', 'mem_show'], items = v.fav.items.slice(0, 3)
  const photo = (it, i) => it.thumb ? `https://i.ytimg.com/vi/${encodeURIComponent(it.thumb)}/mqdefault.jpg`
    : picOf('', /콘서트|가요|노래|트롯|트로트|무대/.test(it.title) ? 'mem_singing' : /라디오/.test(it.title) ? 'mem_radio' : PIX[i]).src
  const c = v.con.concerts[0]
  const left = !items.length ? <Note lines={4} px={32} className="w-[1000px] shrink-0">{v.fav.say}</Note> : (
    <div className="flex w-[1000px] shrink-0 gap-5">
      {items.map((it, i) => {
        const a = it.airings[0]
        return (
          <Box key={i} className="flex h-full w-[320px] flex-col">
            {/* 12/16 사용자: 썸네일 안 잘리게 = 유튜브 16:9 그대로 (320×180) */}
            <Photo src={photo(it, i)} r={0} className="aspect-video w-full shrink-0"><Tag on className="absolute bottom-3 left-3.5">{it.reason}</Tag></Photo>
            <div className="flex flex-col gap-3 px-5 pt-4">
              <TX px={30} cls="b" lines={2}>{it.title}</TX>
              <TX px={28} cls="d" lines={2}>{a ? `다음 방송 ${md(a.start)} ${ampm(a.start)}` : '이번 주 방송 없음'}</TX>
            </div>
          </Box>
        )
      })}
    </div>
  )
  if (!c) return (
    <div className="flex h-full gap-10">
      {left}
      <Box cls="dash" className="flex h-full flex-1 flex-col gap-10 px-10 pt-[60px]">
        <TX px={32} cls="b" lines={4}>{v.con.say}</TX>
        <TX px={28} cls="d" lines={2}>{v.con.credit || ''}</TX>
      </Box>
    </div>
  )
  // eslint-disable-next-line react/purity -- 공연까지 남은 날 = 지금 시각 기준 (옛 화면과 같음)
  const s = new Date(c.start.replace(/\./g, '-') + 'T00:00Z'), today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), dd = (s.getTime() - Date.parse(today)) / 864e5   // 한국 날짜 기준
  const dtag = dd > 0 ? `D-${dd}` : '공연 중'
  return (
    <div className="flex h-full gap-10">
      {left}
      {/* 공연 표: 왼쪽 날짜 띠 + 가운데 홈 두 개 (위·아래) */}
      <div className="relative flex h-full min-w-0 flex-1">
        <Box cls="paper" className="flex h-full flex-1 rounded-[20px]">
          <div className="flex w-[240px] shrink-0 flex-col items-center justify-center gap-1.5 bg-[#a50034] bg-cover bg-center text-[30px] font-semibold text-white"
            style={c.poster ? { backgroundImage: `linear-gradient(#0008,#0008),url('${c.poster.replace(/'/g, '%27')}')` } : undefined}>
            <b className="text-[64px] font-extrabold">{dtag}</b><span>{`${s.getUTCMonth() + 1}월 ${s.getUTCDate()}일`}</span><span>{`${WD[s.getUTCDay()]}요일`}</span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3 px-[30px] pt-[30px]">
            <div className="min-h-[88px]"><TX px={34} cls="b ink" lines={2}>{c.title}</TX></div>
            <TX px={28} cls="ink" lines={1}>{`${c.venue} (${c.area})`}</TX>
            <TX px={28} cls="ink" lines={2}>{c.times || `${c.start} ~ ${c.end}`}</TX>
            <TX px={28} cls="ink2" lines={1}>{c.price}</TX>
            <TX px={28} cls="ink2" lines={1}>{c.sellers.length ? '예매처 · ' + c.sellers.map(x => x.name).join(', ') : '예매는 추후 연동 자리예요'}</TX>
            <TX px={28} cls="ink2" lines={1}>{v.con.credit}</TX>
            {v.con.concerts.length > 1 && <TX px={28} cls="ink2" lines={1}>{`다른 공연 ${v.con.concerts.length - 1}건 더`}</TX>}
          </div>
        </Box>
        <div className="absolute -top-[22px] left-[218px] h-11 w-11 rounded-full bg-tv" /><div className="absolute -bottom-[22px] left-[218px] h-11 w-11 rounded-full bg-tv" />
      </div>
    </div>
  )
}

function FanBody({ v }: any) {
  const g = v.r.games, n = g[0], now = fxNow(), on = x => !!now && new Date(x.start) <= now
  // eslint-disable-next-line react/purity -- 달력 첫 칸 = 화면의 오늘 (엔진 하루표 날짜 → 첫 경기 날 → 지금)
  const today = new Date((ENG.plan && ENG.plan.date ? new Date(ENG.plan.date + 'T00:00') : n ? new Date(n.start) : new Date()).toDateString())
  const vs = x => x.sides && x.sides.length === 2 ? `${x.sides[0]} 대 ${x.sides[1]}` : x.title
  // 날짜 칸의 대표 경기: 생중계 → 아침 6시 뒤 첫 경기 → 그날 첫 경기
  const lead = day => day.find(x => on(x)) || day.find(x => x.live) || day.find(x => new Date(x.start).getHours() >= 6) || day[0]
  return (
    <div className="flex h-full flex-col gap-8">
      {n ? (
        <Box className="flex h-[200px] shrink-0 items-center gap-9 px-8">
          <Emb s={140}>{(n.team || '경기').slice(0, 3)}</Emb>
          <div className="flex min-w-0 flex-col gap-1.5">
            <T px={28} cls="d">{on(n) ? '지금 하는 경기 방송' : '다음 경기 방송'}</T>
            <TX w={1160} px={44} cls="b" lines={1}>{vs(n)}</TX>
            <TX w={1160} px={28} cls="d" lines={1}>{n.league || n.title}</TX>
            <T px={28} cls="m">{`${on(n) ? '지금' : `${md(n.start)} ${WD[new Date(n.start).getDay()]}요일 ${ampm(n.start)}`} · ${n.channel_id}${n.live ? ' · 생중계' : ''}`}</T>
          </div>
          {!on(n) && <Tag on big className="ml-auto">시작 10분 전 알림</Tag>}
        </Box>
      ) : <Box className="flex h-[200px] shrink-0 items-center px-10"><TX px={34} cls="b" lines={2}>{v.r.say}</TX></Box>}
      <div className="flex min-h-0 flex-1 gap-4">
        {[...Array(7).keys()].map(i => {
          const d = new Date(today); d.setDate(d.getDate() + i)
          const day = g.filter(x => new Date(x.start).toDateString() === d.toDateString()), top = day.length ? lead(day) : null
          return (
            <Box key={i} cls={i === 0 ? 'today' : ''} className="flex min-w-0 flex-1 flex-col gap-3 px-5 pt-[18px]">
              <T px={28} cls="b">{`${i === 0 ? '오늘' : WD[d.getDay()] + '요일'} · ${d.getDate()}일`}</T>
              {top ? <><T px={36} cls="b">{on(top) ? '지금' : hm(top.start)}</T><TX px={28} lines={2}>{vs(top)}</TX>{day.length > 1 && <T px={28} cls="d" className="mt-auto pb-5">{`외 ${day.length - 1}경기`}</T>}</>
                : <T px={28} cls="d" className="mt-8">경기 방송 없음</T>}
            </Box>
          )
        })}
      </div>
    </div>
  )
}

function ExerciseBody({ v }: any) {
  const r = v.r, rec = r.record, wk = rec.week && rec.week.length ? rec.week : []
  const slots = (r.slots.filter(s => s.when !== 'other').length ? r.slots.filter(s => s.when !== 'other') : r.slots).slice(0, 3)
  return (
    <div className="flex h-full gap-10">
      <Box className="flex h-full w-[860px] shrink-0 flex-col px-10 pb-6 pt-[30px]">
        <T px={30} cls="d">이번 주 따라 한 운동</T>
        {rec.days ? <T px={76} cls="b" className="mt-5">{`${rec.days}일 · ${rec.minutes}분`}</T> : <T px={52} cls="b" className="mt-8">첫 도장을 찍어 볼까요?</T>}
        <div className="mt-auto flex gap-6">
          {wk.map((d, i) => (
            <div key={i} className="flex w-[88px] flex-col items-center gap-3">
              <T px={28} cls="d">{WD[new Date(d.day + 'T00:00').getDay()]}</T>
              <div className={`flex h-[88px] w-[88px] items-center justify-center rounded-full border-4 text-[44px] font-extrabold text-white ${d.minutes ? 'border-solid border-toast bg-[#2e7d32]' : 'border-dashed border-[#5a606b]'}`}>{d.minutes ? '✓' : ''}</div>
              <T px={28} cls="m" className="h-[34px]">{d.minutes ? `${d.minutes}분` : ''}</T>
            </div>
          ))}
        </div>
      </Box>
      <div className="flex min-w-0 flex-1 flex-col">
        <T px={32} cls="b">오늘 운동 방송</T>
        <div className="mt-[18px] flex flex-col gap-4">
          {!slots.length && <Box className="h-[180px] px-8 pt-[30px]"><TX px={30} cls="m" lines={3}>{r.say.split(' 이번 주')[0]}</TX></Box>}
          {slots.map((s, i) => (
            <Box key={i} className="flex h-[124px] items-center gap-[22px] px-6">
              <img alt="" src={ART[s.when === 'evening' ? 'moon' : 'sun']} className="h-[92px] w-[92px] shrink-0" />
              <div className="flex min-w-0 flex-col gap-2">
                <T px={40} cls="b">{`${s.when === 'morning' ? '아침' : s.when === 'evening' ? '저녁' : new Date(s.start).getHours() < 12 ? '오전' : '오후'} ${ampm(s.start).replace(/^오. /, '')}`}</T>
                <TX px={30} lines={1}>{s.title}</TX>
              </div>
            </Box>
          ))}
        </div>
      </div>
    </div>
  )
}

// 왼쪽 큰 사진 + 오른쪽 (제목 · 알약 · 순서) — 레시피·취미가 같이 씀
function StepsBody({ v, photoW, head, chipsTitle, chips, stepsTitle, steps }: any) {
  const pages = Math.ceil(steps.length / 3)
  return (
    <div className="flex h-full gap-10">
      <Photo src={v.pic && v.pic.src} ov className="h-full" style={{ width: photoW }}>
        <div className="absolute inset-x-8 bottom-8 flex flex-col gap-3">{head}</div>
      </Photo>
      <div className="flex min-w-0 flex-1 flex-col">
        <T px={32} cls="b">{chipsTitle}</T>
        <Chips items={chips} className="mt-[18px] h-[124px]" />
        <T px={32} cls="b" className="mt-[22px]">{`${stepsTitle}${pages > 1 ? ` · ${v.page + 1}/${pages}` : ''}`}</T>
        <StepList steps={steps} page={v.page} />
      </div>
    </div>
  )
}

function Body({ v }: any) {
  if (v.kind === 'recipe') {
    const r = v.r
    return <StepsBody v={v} photoW={760} head={<><T px={52} cls="b">{r.dish}</T><T px={30} cls="m">{`${r.servings}인분 · 일반 요리법`}</T></>}
      chipsTitle="재료 · 장보기 목록에 그대로 들어가요" chips={r.ingredients.map((i, k) => <span key={k}>{i.name} <b>{i.amount}</b></span>)} stepsTitle="만드는 순서" steps={r.steps} />
  }
  if (v.kind === 'hobby') {
    const r = v.r
    return <StepsBody v={v} photoW={720} head={<><TX px={44} cls="b" lines={1}>{r.topic}</TX><TX px={28} lines={3}>{'기록 팁 · ' + r.record_tip}</TX></>}
      chipsTitle="준비물" chips={r.prep} stepsTitle="이렇게 시작해요" steps={r.steps} />
  }
  if (v.kind === 'places') {
    const cul = v.theme === 'culture'
    return (
      <div className="flex h-full gap-10">
        {!v.cards.length ? <Note>{v.e.say + ' 다른 방송에서 찾아볼게요.'}</Note> : (
          <div className="flex min-w-0 flex-1 gap-5">
            {v.cards.map((c, i) => (
              <Focus key={i} id={'c' + i} className="h-full min-w-0 flex-1 rounded-3xl">
                <Box cls={cul ? 'paper' : ''} className="flex h-full flex-col">
                  <Photo src={c.pic && c.pic.src} r={0} className="h-[300px] w-full"><Tag on={c.saved} className="absolute bottom-[18px] left-[18px]">{c.saved ? (cul ? '✓ 수첩에 담음' : '♥ 담았어요') : '확인 = 담기'}</Tag></Photo>
                  {cul && <Stamp sm className="absolute right-7 top-5" style={{ transform: 'rotate(-10deg)' }}>{c.p.kind || '탐방'}</Stamp>}
                  <div className="flex min-w-0 flex-col gap-2.5 px-6 pt-[18px]">
                    <T px={36} cls={cul ? 'b ink' : 'b'}>{c.p.name}</T>
                    <T px={28} cls={cul ? 'ink2' : 'd'}>{[c.p.region, c.p.kind].filter(Boolean).join(' · ')}</T>
                    <TX px={28} cls={cul ? 'ink' : ''} lines={1}>{c.p.note || ''}</TX>
                  </div>
                </Box>
              </Focus>
            ))}
          </div>
        )}
        <Mine v={v} />
      </div>
    )
  }
  if (v.kind === 'saved') return (
    <div className="flex h-full gap-10">
      {!v.tiles.length ? <Note>방송에 나온 곳 카드에서 확인을 누르면 여기에 모여요.</Note> : (
        <div className="grid min-w-0 flex-1 grid-cols-3 content-start gap-x-5 gap-y-3.5">
          {v.tiles.map((x, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-2">
              <Photo src={x.pic && x.pic.src} r={16} className="h-[190px] w-full" />
              <TX px={28} cls="b" lines={1}>{`${v.theme !== 'culture' ? (v.mine.indexOf(x.p) + 1) + '  ' : ''}${x.p.name}`}</TX>
            </div>
          ))}
        </div>
      )}
      <Mine v={v} />
    </div>
  )
  if (v.kind === 'outing') {
    if (!v.stops.length) return <div className="flex h-full"><Note>{v.r.say}</Note></div>
    return (
      <div className="flex h-full gap-5">
        {v.stops.map((c, i) => {
          const p = c.p
          return (
            <Box key={i} className="flex h-full w-[380px] shrink-0 flex-col">
              <Photo src={c.pic && c.pic.src} r={0} className="h-[220px] w-full"><Num className="absolute left-[18px] top-[18px]">{p.order}</Num></Photo>
              <div className="flex flex-col gap-3 px-[22px] pt-4">
                <div className="min-h-[88px]"><TX px={34} cls="b" lines={2}>{p.name}</TX></div>
                <TX px={28} cls="d" lines={1}>{p.program_title ? `‘${p.program_title}’에 나온 곳` : [p.region, p.kind].filter(Boolean).join(' · ')}</TX>
                <TX px={28} cls="m" lines={1}>{p.from_prev_km != null ? `앞 곳에서 직선거리 약 ${p.from_prev_km}km` : i ? '' : '여기서 시작해요'}</TX>
              </div>
            </Box>
          )
        })}
        <Box cls="dash" className="ml-5 flex h-full min-w-0 flex-1 flex-col px-7 pb-6 pt-6">
          <T px={32} cls="b">가기 전에</T>
          <TX px={28} cls="pre" lines={9} lh={1.45} className="mt-6">{v.r.tips.map(t => '· ' + t).join('\n')}</TX>
          {v.r.later.length > 0 && <TX px={28} cls="d" lines={2} className="mt-auto">{'다음에 갈 곳 · ' + v.r.later.join(', ')}</TX>}
        </Box>
      </div>
    )
  }
  if (v.kind === 'album') {
    if (!v.photos.length) return (
      <Box cls="dash" className="flex h-full flex-col gap-8 px-10 pt-[60px]">
        <TX px={38} cls="b" lines={1}>아직 받은 사진이 없어요</TX>
        <TX px={30} cls="pre" lines={4} lh={1.6}>{'가족이 보내 준 우리 집 강아지·고양이 사진이 여기에 앨범처럼 모여요.\n폰 리모컨에서 ‘사진 보내기’를 눌러 한 장 보내 보세요.'}</TX>
      </Box>
    )
    return (
      <div className="relative flex h-full gap-[30px]">
        {v.photos.map((a, i) => {
          const d = new Date(a.at)
          return (
            <Box key={i} cls="paper" className="flex h-full w-[572px] shrink-0 flex-col gap-2 p-5">
              <Photo src={a.src} r={12} className="h-[340px] w-full" />
              <TX px={30} cls="b ink" lines={1} className="mt-1.5 px-1">{a.note || '우리 집 식구'}</TX>
              <TX px={28} cls="ink2" lines={1} className="px-1">{`${a.from}이 보낸 사진 · ${d.getMonth() + 1}월 ${d.getDate()}일`}</TX>
            </Box>
          )
        })}
        {v.total > 3 && <div className="absolute left-0 top-[480px]"><T px={28} cls="d">{`그 밖에 ${v.total - 3}장 더`}</T></div>}
      </div>
    )
  }
  if (v.kind === 'love') {
    const L = v.love
    return (
      <div className="flex h-full flex-col gap-4">
        <div className="flex items-center gap-4">
          <T px={38} cls="b">{`${L.title} · ${L.meta}`}</T>
          <Tag on>샘플</Tag>
        </div>
        <div className="flex items-stretch justify-center gap-6">
          {L.leads.map((p: any, i: number) => (
            <Fragment key={i}>
              {i === 1 && <div className="flex items-center"><T px={64} cls="b">♥</T></div>}
              <Box className="flex min-w-0 flex-1 flex-col gap-2 px-8 py-5">
                <T px={28} cls="d">{p.role}</T>
                <TX px={40} cls="b" lines={1}>{p.name}</TX>
                <TX px={30} lines={1}>{p.actor}</TX>
              </Box>
            </Fragment>
          ))}
        </div>
        <div className="flex gap-6">
          {L.around.map((p: any, i: number) => (
            <Box key={i} className="flex min-w-0 flex-1 flex-col gap-2 px-8 py-4">
              <TX px={34} cls="b" lines={1}>{`${p.name} (${p.actor})`}</TX>
              <TX px={28} cls="d" lines={2}>{p.rel}</TX>
            </Box>
          ))}
        </div>
        <TX px={28} cls="d" lines={2}>{L.family}</TX>
        <T px={28} cls="d">{L.source}</T>
      </div>
    )
  }
  if (v.kind === 'memory') return <MemoryBody v={v} />
  if (v.kind === 'fan') return <FanBody v={v} />
  if (v.kind === 'exercise') return <ExerciseBody v={v} />
  return <div className="flex h-full"><Box className="h-full flex-1 px-10 pt-10"><TX px={34} cls="pre" lines={8} lh={1.5}>{(v.lines || []).filter(Boolean).join('\n')}</TX></Box></div>
}

// LG 버디로 보낸 글이 어디까지 갔는지 (옛 buddyLine)

const BuddyBox = ({ mh, text, className = '' }: any) => (
  <div className={`w-[1100px] overflow-hidden whitespace-pre-line rounded-[18px] bg-toast px-[30px] py-6 text-[30px] leading-[1.5] text-[#191919] [overflow-wrap:anywhere] ${className}`} style={{ maxHeight: mh }}>{text || '보낼 내용이 아직 없어요.'}</div>
)
// 보내기 창의 고르는 알약 (장보기 목록 · 레시피 · 인분)
function Pill({ id, w, pick, className = '', children }: any) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={`flex h-[68px] shrink-0 cursor-pointer items-center rounded-[34px] text-[28px] font-bold outline-none ${pick ? 'bg-[#F3D9A4] text-[#2A1E08]' : 'bg-[#2f333b] text-[#E4E6EA]'} ${on ? 'shadow-[0_0_0_4px_#fff]' : ''} ${className}`} style={{ width: w }}>{children}</div>
  )
}
// 창 안의 번호 순서 한 줄
const Step = ({ n, children }: any) => (
  <div className="flex min-h-[84px] gap-4"><Num>{n}</Num><TX w={1030} px={30} lines={2} lh={1.4} className="mt-1.5">{children}</TX></div>
)
// 창 제목 + 한 줄 설명
const SheetHead = ({ a, b, cls = 'd', lines = 1, chip }: any) => (
  <>
    <div className="flex items-center gap-5"><T px={38} cls="b">{a}</T>{chip}</div>
    <TX w={1100} px={28} cls={cls} lines={lines} className="mt-[22px]">{b}</TX>
  </>
)

// LG 연동 자리 창: 버디(내 폰) · ThinQ · 이지 TV · Travel+ · My Page · 따라 하는 순서
function Sheet({ kind, v }: any) {
  const { tv, st, focus } = useTv(), send = tv.fx.fxSend(v)
  const main = kind === 'buddy' && v.sendOpts   // 고르는 보내기 창은 '보내기'가 주 버튼
  let body = null
  if (kind === 'photo') return <PhotoSheet v={v} />
  if (kind === 'dex') return <DexSheet />
  if (kind === 'steps') {
    const r = v.r || { steps: [] }
    body = <><SheetHead a={`${r.topic || r.dish || ''} · 따라 하는 순서`} b="천천히 하나씩 해 보세요 · 뒤로 = 닫기" /><div className="mt-[46px] flex flex-col gap-4">{r.steps.slice(0, 6).map((x, i) => <Step key={i} n={i + 1}>{x}</Step>)}</div></>
  } else if (kind === 'buddy' && v.sendOpts) {
    const sv = v.r && v.r.servings, sd = tv.fx.fxSide() || { less: null, more: null }
    body = (
      <>
        <SheetHead a="내 폰으로 보내기" b="LG 버디 앱으로 내 폰에 도착해요 · 무엇을 보낼지 고르세요"
          chip={<div className="h-10 rounded-[20px] bg-[#2f333b] px-4 text-[24px] font-bold leading-10 text-[#C9E7C9]">무료</div>} />
        <div className="mt-[30px] flex items-center gap-5">
          <T px={28} cls="d" className="w-[130px]">보낼 것</T>
          {v.sendOpts.slice(0, 3).map((o, i) => <Pill key={i} id={'so' + i} w={280} pick={v.sendPick === i} className="justify-center gap-2.5">{v.sendPick === i ? '✓ ' : ''}{o.label}</Pill>)}
        </div>
        {sv && (
          <div className="mt-7 flex items-center gap-5">
            <T px={28} cls="d" className="w-[130px]">인분</T>
            <Pill id="sserv" w={580} className="justify-between px-7 text-white">
              <span style={{ color: sd.less ? '#fff' : '#5b5f67' }}>◀ {sd.less ? sd.less + '인분' : ''}</span><span className="text-[34px]">{sv}인분</span><span style={{ color: sd.more ? '#fff' : '#5b5f67' }}>{sd.more ? sd.more + '인분' : ''} ▶</span>
            </Pill>
            <TX w={340} px={24} cls="d" lines={1} className="ml-2.5">{focus === 'sserv' ? '리모컨 ◀ ▶ 로 바꿔요' : ''}</TX>
          </div>
        )}
        <BuddyBox mh={340} text={v.share} className="mt-7" />
      </>
    )
  } else if (kind === 'buddy') body = <><SheetHead a={v.shareHead || 'LG 버디로 내 폰에 보내기'} b={buddyLine(st, v.shareTitle || 'TV에서 보낸 글') || '내 폰에서 받는 내용이에요'} cls="m" /><BuddyBox mh={520} text={v.share} className="mt-6" /></>
  else if (kind === 'thinq') {
    const ap = v.lg[1].appliance
    body = (
      <>
        <SheetHead a="스마트 가전으로 요리하기" b="LG ThinQ 연동 자리 · 지금은 레시피가 내 폰에 도착하는 데까지 돼요" />
        <div className="mt-[56px] flex flex-col gap-4">
          <Step n={1}>TV가 이 레시피를 LG 버디로 내 폰에 보내요.</Step>
          <Step n={2}>폰의 LG ThinQ 앱에서 레시피를 열어요.</Step>
          <Step n={3}>광파오븐 같은 스마트 가전이 있으면 조리 시간과 온도를 가전으로 넘겨요. 없으면 장보기 목록까지만 쓰면 돼요.</Step>
        </div>
        {ap && <Box className="mt-4 flex h-[76px] w-[1100px] items-center px-[30px]" style={{ background: '#2f333b' }}><TX px={28} cls="b" lines={1}>{'불 세기 제안 · ' + ap}</TX></Box>}
        <TX w={1100} px={28} cls="m" lines={1} className="mt-[30px]">{buddyLine(st, v.lg[1].send.title)}</TX>
      </>
    )
  } else if (kind === 'easy') body = (
    <>
      <SheetHead a="LG 이지 TV로 더 해 보기" b="LG 이지 TV에 있는 기능으로 이어 가는 자리예요 (연동 자리)" />
      <div className="mt-[46px] flex gap-10">
        {[['키오스크 연습', '무인 주문기 누르는 법을 TV에서 미리 눌러 보며 연습해요.'], ['두뇌건강 게임', '머리를 쓰는 놀이로 하루 한 판 가볍게 해 봐요.']].map(([a, b]) => (
          <Box key={a} className="flex h-[380px] w-[530px] flex-col gap-[30px] px-[30px] pt-[30px]"><TX px={36} cls="b" lines={1}>{a}</TX><TX px={30} lines={4} lh={1.45}>{b}</TX></Box>
        ))}
      </div>
    </>
  )
  else if (kind === 'travel') {
    const a = v.lg[1]
    body = (
      <>
        <SheetHead a="LG Travel+ 로 이어서 보기" b="LG 스마트 TV 여행 앱 · 연동 자리" lines={2} />
        <div className="mt-[46px] flex gap-10">
          <Photo src={a.pic && a.pic.src} className="h-[330px] w-[520px]" />
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <TX px={40} cls="b" lines={2}>{a.place.name}</TX>
            <TX px={30} lines={6} lh={1.45}>{`나들이 계획은 테레비:ZONE이 짜 드리고, ${a.place.region ? a.place.region + ' ' : ''}여행 영상과 가기 좋은 때는 LG Travel+에서 큰 화면으로 봐요. 여행 상품은 화면의 QR을 폰으로 찍어 이어서 볼 수 있어요.`}</TX>
          </div>
        </div>
      </>
    )
  } else if (kind === 'mypage') {
    const g = v.lg[1].game
    body = (
      <>
        <SheetHead a="홈 화면 My Page 응원 팀 위젯에 담기" b="TV를 켜면 홈에서 다음 경기가 바로 보여요 · 시연에서는 미리 보기만 (webOS 연동 자리)" lines={2} />
        <Box className="mt-[56px] flex h-[300px] w-[800px] items-center gap-10 self-center px-10" style={{ background: '#f4f5f7' }}>
          <Emb s={160}>{(g.team || '경기').slice(0, 3)}</Emb>
          <div className="flex min-w-0 flex-col gap-3">
            <TX px={28} cls="ink2" lines={1}>다음 경기</TX><TX px={36} cls="b ink" lines={2}>{g.title}</TX><TX px={32} cls="m ink" lines={1}>{`${md(g.start)} ${hm(g.start)}`}</TX>
          </div>
        </Box>
      </>
    )
  }
  return (
    <>
      <div className={`${SHADE} bg-[#000c]`} />
      <div className="absolute left-1/2 top-1/2 flex h-[820px] w-[1200px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-3xl bg-[#20232a] px-[50px] pb-7 pt-10">
        {body}
        <div className="mt-auto flex justify-end gap-5">
          {send && <B id="psend" w={420} h={72} pri={!!main}>{send.label}</B>}
          <B id="pclose" w={200} h={72} pri={!main}>닫기</B>
        </div>
      </div>
    </>
  )
}

// 12/16 우리 집 동물 앨범 '사진 크게 보기' = 액자처럼 한 장씩 (◀ ▶ 버튼으로 넘김)
// My Point+ 동식물 도감 (12/21 사용자: 포켓몬 도감 채우듯). 15칸, 찾은 칸 = 그림+이름, 빈칸 = '?'+번호. 정답은 샘플 (실제 인식 X)
function DexSheet() {
  const { st } = useTv(), nw = st.fx.dnew, n = DEX_FOUND.length, all = DEX_SAMPLE.length
  const last = nw && !nw.wait ? DEX_SAMPLE.find(x => x.key === nw.key) : null
  return (
    <>
      <div className={`${SHADE} bg-[#08090B]`} />
      <div className="absolute inset-x-0 top-[40px] flex flex-col items-center">
        <div className="flex w-[1760px] items-center gap-5">
          <T px={44} cls="b">나만의 동식물 도감</T>
          <Tag on>샘플</Tag>
          <span className="ml-auto text-[36px] font-bold text-[#ffe9a8]">{`${all}종 중 ${n}종 발견`}</span>
        </div>
        <div className="mt-8 grid w-[1760px] grid-cols-8 gap-5">
          {DEX_SAMPLE.map((x, i) => {
            const got = DEX_FOUND.includes(x.key), wait = nw && nw.wait && nw.key === x.key, fresh = nw && !nw.wait && nw.key === x.key
            const pic = wait ? nw.photo : got ? x.src || DEX_PIC[x.key] : ''
            return (
              <div key={x.key} className={`relative flex h-[300px] flex-col overflow-hidden rounded-[16px] ${got ? 'bg-[#F4F1EA]' : 'bg-[#23262d]'} ${fresh || wait ? 'outline outline-[6px] outline-[#ffd33d]' : ''}`}>
                {pic ? <div className="min-h-0 flex-1 bg-cover bg-center" style={{ backgroundImage: `url('${String(pic).replace(/'/g, '%27')}')` }} />
                  : <div className="flex min-h-0 flex-1 items-center justify-center text-[72px] font-extrabold text-[#5a5f69]">{wait ? '…' : got ? '♥' : '?'}</div>}
                <span className="absolute left-2 top-2 rounded-full bg-black/60 px-3 text-[28px] font-bold text-white">{String(i + 1).padStart(2, '0')}</span>
                <div className={`flex h-[60px] items-center justify-center px-2 text-[28px] font-bold ${got ? 'text-[#222]' : 'text-[#A9ADB5]'}`}>
                  <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">{got ? x.name : wait ? '찾는 중…' : DEX_KIND[x.kind]}</span>
                </div>
              </div>
            )
          })}
        </div>
        <div className="mt-6 flex h-[48px] w-[1760px] items-center text-[30px] text-[#e8e8e8]">
          {last ? `새로 발견! ‘${last.name}’ · ${last.line}` : nw && nw.wait ? '사진을 보고 이름을 찾고 있어요…' : '폰 리모컨 ‘사진 보내기’로 찍어 보내 주세요. 빈칸이 하나씩 채워져요.'}
        </div>
        <div className="mt-5 flex gap-5">
          <B id="dfill" w={420} h={72}>{n >= all ? '처음부터 다시 채우기' : '폰 없이 한 칸 채우기'}</B><B id="dreset" w={300} h={72}>처음 3종으로</B><B id="pclose" w={200} h={72}>닫기</B>
        </div>
      </div>
    </>
  )
}
function PhotoSheet({ v }: any) {
  const { st } = useTv(), ps = v.photos || [], n = ps.length, i = n ? (st.fx.pi || 0) % n : 0, a = ps[i]
  const d = a ? new Date(a.at) : null
  return (
    <>
      <div className={`${SHADE} bg-[#08090B]`} />
      <div className="absolute inset-x-0 top-[50px] flex flex-col items-center">
        <div className="rounded-[18px] bg-[#F4F1EA] p-4 shadow-[0_20px_60px_rgba(0,0,0,.6)]">
          <div className="h-[760px] w-[1350px] rounded-xl bg-[#111] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: a ? `url('${String(a.src).replace(/'/g, '%27')}')` : 'none' }} />
          <div className="flex h-[64px] items-center justify-between px-2 text-[30px] font-semibold text-[#3A3A3A]">
            <span>{a ? `${a.note ? a.note + ' · ' : ''}${a.from} · ${d.getMonth() + 1}월 ${d.getDate()}일` : ''}</span><span>{`${i + 1} / ${n}`}</span>
          </div>
        </div>
        <div className="mt-[30px] flex gap-5">
          <B id="pprev" w={260} h={72}>◀ 이전 사진</B><B id="pnext" w={260} h={72} pri>다음 사진 ▶</B><B id="pclose" w={200} h={72}>닫기</B>
        </div>
      </div>
    </>
  )
}

// 12/11 새 틀: 왼쪽 큰 사진 한 장 + 이름·한 줄, 오른쪽 버튼 몇 개 + '다른 방송 보기 · 닫기'
const FX_ICON = {
  home: <><path d="M4 11l8-7 8 7v9H4z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" /><circle cx="17" cy="17" r="3" fill="none" stroke="#fff" strokeWidth="2" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" fill="none" stroke="#fff" strokeWidth="2" /><path d="M11 18h2" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>,
  heart: <path d="M12 20C5 15 3 11.5 3 8.5a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3-2 6.5-9 11.5z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />,
}
function HeroBtn({ b }: any) {
  const { on, props } = useFocusable(b.id)
  return (
    <div {...props} className={`flex h-[104px] w-full shrink-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] outline-none ${on ? 'bg-[#3A3B3E] shadow-[inset_0_0_0_3px_#E9D3A2]' : 'bg-[#26272A] shadow-[inset_0_0_0_2px_#3E4045]'}`}>
      <div className="flex items-center gap-3 text-[30px] font-bold text-white">{b.icon && <svg width="32" height="32" viewBox="0 0 24 24">{FX_ICON[b.icon]}</svg>}{b.label}</div>
      {b.sub && <div className="text-[23px] font-medium text-[#B9BCC3]">{b.sub}</div>}
    </div>
  )
}
function HeroLink({ id, children }: any) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={`flex h-[60px] w-[220px] cursor-pointer items-center justify-center rounded-[30px] text-[27px] font-semibold outline-none ${on ? 'bg-[#3A3B3E] text-white shadow-[inset_0_0_0_3px_#E9D3A2]' : 'text-[#C9CCD2]'}`}>{children}</div>
}
// 우리 집 동물 앨범: 받은 사진을 사진첩처럼 (1장 = 크게, 2장 = 나란히, 3~4장 = 2×2, 5~6장 = 3×2). 사진 아래 보낸 사람·날짜
function Gallery({ photos }: any) {
  const n = photos.length, cols = n <= 2 ? n : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols), cap = rows > 1 ? 40 : 48
  return (
    <div className="mt-9 grid h-[540px] w-[1040px] gap-6" style={{ gridTemplateColumns: `repeat(${cols},1fr)`, gridTemplateRows: `repeat(${rows},1fr)` }}>
      {photos.map((a, i) => {
        const d = new Date(a.at)
        return (
          <div key={i} className="flex min-h-0 flex-col rounded-[14px] bg-[#F4F1EA] p-3 shadow-[0_10px_30px_rgba(0,0,0,.45)]" style={{ transform: `rotate(${n > 1 ? (i % 2 ? 0.8 : -0.8) : 0}deg)` }}>
            <div className="min-h-0 flex-1 rounded-lg bg-cover bg-center" style={{ backgroundImage: `url('${String(a.src).replace(/'/g, '%27')}')` }} />
            <div className="flex items-center overflow-hidden text-ellipsis whitespace-nowrap text-[24px] font-semibold text-[#3A3A3A]" style={{ height: cap }}>{`${a.note ? a.note + ' · ' : ''}${a.from} · ${d.getMonth() + 1}월 ${d.getDate()}일`}</div>
          </div>
        )
      })}
    </div>
  )
}
function Hero({ v, x, t }: any) {
  const btns = x.btns.slice(0, 4), links = [...(x.other ? [[x.other.id, '다른 방송 보기 ›']] : []), ['close', '↶ 닫기']]
  return (
    <>
      {x.gallery ? <>
        {/* 12/16 사용자: 동물 앨범 배경도 사진 그라데이션 (받은 첫 사진을 흐리게 깔고 어둡게) */}
        <div className={`${SHADE} bg-[#101114]`} />
        {x.pic && x.pic.src && <div className="absolute inset-0 scale-110 bg-cover bg-center blur-[28px]" style={{ backgroundImage: `url('${String(x.pic.src).replace(/'/g, '%27')}')` }} />}
        <div className={SHADE} style={{ background: 'linear-gradient(90deg,rgba(8,9,11,.55) 0%,rgba(8,9,11,.6) 50%,rgba(8,9,11,.9) 62%,#08090B 76%)' }} />
        <div className={SHADE} style={{ background: 'linear-gradient(180deg,rgba(8,9,11,.7) 0%,rgba(8,9,11,0) 30%,rgba(8,9,11,0) 66%,rgba(8,9,11,.88) 100%)' }} /></> : <>
        <div className="absolute inset-0 bg-card bg-cover bg-no-repeat" style={{ backgroundImage: `url('${String((x.pic && x.pic.src) || '').replace(/'/g, '%27')}')`, backgroundPosition: '30% center' }} />
        <div className={SHADE} style={{ background: 'linear-gradient(90deg,rgba(8,9,11,.15) 0%,rgba(8,9,11,.35) 42%,rgba(8,9,11,.93) 60%,#08090B 74%)' }} />
        <div className={SHADE} style={{ background: 'linear-gradient(180deg,rgba(8,9,11,.85) 0%,rgba(8,9,11,0) 30%,rgba(8,9,11,0) 66%,rgba(8,9,11,.88) 100%)' }} /></>}
      <Page bg="" className="!px-24">
        <div className="flex min-h-0 flex-1 gap-[60px]">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="mt-7"><FT px={48} w={700}>{t.name}</FT></div>
            {v.why && <div className="mt-[30px] flex items-center gap-[18px]"><div className="h-[42px] shrink-0 rounded-[21px] bg-[#F3D9A4] px-[18px] text-[24px] font-bold leading-[42px] text-[#3A2A0C]">내 취향</div><FE wd={1000} px={28} color="#EBCB8B" w={500}>{v.why}</FE></div>}
            {x.gallery && <Gallery photos={x.gallery} />}
            <div className="mb-[60px] mt-auto flex flex-col gap-5">
              <FE wd={1040} px={58} w={700}>{x.name}</FE>
              <FE wd={1040} px={28} color="#D6D6D6" w={500}>{x.sub || ''}</FE>
            </div>
          </div>
          <div className="flex w-[637px] shrink-0 flex-col justify-center gap-[22px]">
            <div className="mb-3 flex flex-col items-center gap-3 text-center">
              <div className="text-[30px] font-bold leading-[1.19] text-white">{x.side[0]}</div>
              <div className="text-[24px] font-medium leading-[1.19] text-[#A9ADB5]">{x.side[1]}</div>
            </div>
            {btns.map(b => <HeroBtn key={b.id} b={b} />)}
            <div className="mt-2 flex justify-center gap-10">{links.map(([id, label]) => <HeroLink key={id} id={id}>{label}</HeroLink>)}</div>
          </div>
        </div>
      </Page>
    </>
  )
}

export default function Fx() {
  const { tv, st } = useTv(), f = st.fx
  if (!f) return <Page />
  const t = tv.fx.FX[f.tab], v = f.view || { kind: 'msg', lines: [], acts: [] }
  const hx = tv.fx.fxHeroVm(v)
  if (hx) return <><Hero v={v} x={hx} t={t} />{f.preview && <Sheet kind={f.preview} v={v} />}</>
  const tabs = tv.fx.fxTabs()
  const row = [...(v.lg ? [['lg', v.lg[0]]] : []), ...(v.share ? [['share', v.shareLabel || '내 폰으로 보내기']] : []), ['close', '닫기']]
  return (
    <>
      <Page right={f.solo ? 'ZONE 기능 · 뒤로 = 돌아가기' : 'ZONE 기능 · 리모컨 ◀▶ 로 다른 기능'}>
        <T px={40} cls="b" className="mt-1">{t.name}</T>
        {f.solo ? (f.fromProg && f.items[0] ? <T px={28} cls="d" className="mt-[30px]">뒤로를 누르면 보던 방송으로 돌아가요</T> : null)
          : <div className="mt-4 flex gap-3">{tabs.map(i => <B key={i} id={'t' + i} h={68} pri={i === f.tab} className="max-w-[288px] flex-1">{tv.fx.FX[i].short}</B>)}</div>}
        {v.why && (
          <div className="mt-[22px] overflow-hidden text-ellipsis whitespace-nowrap text-[30px] font-semibold text-[#ffe9a8]">
            <span className="mr-4 inline-block rounded-full bg-[#ffd33d] px-4 text-[28px] font-extrabold text-[#111]">내 취향</span>{v.why}
          </div>
        )}
        <div className="relative mt-[22px] h-[472px] shrink-0"><Body v={v} /></div>
        {(v.acts || []).length > 0 && <div className="mt-6 flex gap-[18px]">{v.acts.map(([label], i) => <B key={i} id={'a' + i} w={420} h={72}>{label}</B>)}</div>}
        <div className="mt-auto flex justify-end gap-5 pt-4">{row.map(([id, label]) => <B key={id} id={id} w={id === 'close' ? 220 : 520} h={76} pri={id !== 'close'}>{label}</B>)}</div>
      </Page>
      {f.preview && <Sheet kind={f.preview} v={v} />}
    </>
  )
}
