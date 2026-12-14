// 06-2 ZONE 기능 화면 (fx): 옛 확인 화면 index.html 의 fxRender · fxBody · fxMine · fxMemoryBody · fxFanBody · fxExerciseBody · fxSheet · fxHero 를 옮긴 것.
// 동작은 state/fx.js. 결과는 서버가 준 것만 그림 (서버 없이 열면 안내 글).
import { CULTURE, WD, ampm, fxNow, hm, md } from '../state/fx.js'
import { ENG } from '../state/eng.js'
import { ART, picOf } from '../data/art.js'
import { useTv } from '../ui/context.js'
import { FigHead, FT, useFocusable } from '../ui/figma.jsx'
import { FE } from '../ui/parts.jsx'
import { B, BOX, Chips, F, FC, PH, T, TX } from '../ui/draw.jsx'
import { Head } from './Schedule.jsx'

const Y = 340
// 우리나라 지도 그림 (해안선 대략 · 울릉도·독도 포함). 담은 곳에 번호 핀
const KR = [[37.68, 126.35], [37.78, 126.68], [37.95, 126.68], [38.12, 127.05], [38.3, 127.55], [38.32, 128.05], [38.45, 128.2], [38.61, 128.35], [38.32, 128.52], [38.05, 128.68], [37.8, 128.9], [37.55, 129.1], [37.3, 129.27], [37.05, 129.4], [36.75, 129.47], [36.4, 129.4], [36.1, 129.4], [36.07, 129.57], [35.85, 129.48], [35.55, 129.45], [35.35, 129.33], [35.15, 129.15], [35.05, 128.95], [35.05, 128.75], [34.85, 128.65], [34.9, 128.4], [34.82, 128.15], [34.95, 127.95], [34.75, 127.75], [34.85, 127.55], [34.6, 127.4], [34.5, 127.15], [34.6, 126.95], [34.42, 126.8], [34.3, 126.55], [34.45, 126.3], [34.7, 126.3], [34.9, 126.4], [35.1, 126.3], [35.4, 126.45], [35.6, 126.55], [35.85, 126.7], [36.0, 126.65], [36.25, 126.55], [36.5, 126.4], [36.75, 126.15], [36.95, 126.35], [36.98, 126.75], [37.2, 126.7], [37.4, 126.6], [37.55, 126.62]]
function KoreaMap({ x, y, w, h, pts }) {
  const LAT = [33.0, 38.75], LNG = [125.9, 132.1], k = Math.min((w - 20) / ((LNG[1] - LNG[0]) * 0.81), (h - 20) / (LAT[1] - LAT[0]))
  const mw = (LNG[1] - LNG[0]) * 0.81 * k, mh = (LAT[1] - LAT[0]) * k, ox = (w - mw) / 2, oy = (h - mh) / 2
  const px = (lat, lng) => [ox + (lng - LNG[0]) * 0.81 * k, oy + (LAT[1] - lat) * k]
  const inK = p => p.lat != null && p.lat >= LAT[0] && p.lat <= LAT[1] && p.lng >= LNG[0] && p.lng <= LNG[1]
  const poly = KR.map(([a, b]) => px(a, b).map(n => n.toFixed(1)).join(',')).join(' '), [jx, jy] = px(33.38, 126.55)
  const dot = (a, b, r) => { const [u, v] = px(a, b); return <circle cx={u} cy={v} r={r} fill="#e9e2cf" /> }
  const seen = {}
  return (
    <svg className="el" style={{ left: x, top: y }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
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
const PlaceLegend = ({ x, y, w, list }) => {
  const out = list.slice(0, 6).map((p, i) => `${i + 1}  ${p.name}${abroad(p) ? ' (해외)' : ''}`)
  return <TX x={x} y={y} w={w} px={28} cls="pre" lines={6} lh={1.45}>{out.length ? out.join('\n') : '아직 담은 곳이 없어요'}</TX>
}
// 탐방 도장: 모은 유적·전시마다 도장 하나, 빈 자리는 점선 동그라미
function Stamps({ x, y, w, list, n = 6 }) {
  const cols = 3, sz = 136, gx = (w - cols * sz) / (cols - 1)
  return [...Array(n).keys()].map(i => {
    const p = list[i], cx = x + (i % cols) * (sz + gx), cy = y + Math.floor(i / cols) * (sz + 64)
    return p ? (
      <span key={i}>
        <div className="el stamp" style={{ left: cx, top: cy, width: sz, height: sz, transform: `rotate(${(i % 3 - 1) * 8}deg)` }}>{p.kind || '탐방'}</div>
        <TX x={cx - 20} y={cy + sz + 8} w={sz + 40} px={28} cls="c ink" lines={1}>{p.name}</TX>
      </span>
    ) : <div key={i} className="el stamp empty" style={{ left: cx, top: cy, width: sz, height: sz }}>?</div>
  })
}
const StepList = ({ x, y, w, steps, page }) => steps.slice(page * 3, page * 3 + 3).map((s, i) => (
  <span key={i}>
    <div className="el num" style={{ left: x, top: y + i * 82 }}>{page * 3 + i + 1}</div>
    <TX x={x + 66} y={y + i * 82 + 6} w={w - 66} px={28} lines={2}>{s}</TX>
  </span>
))
const Tag = ({ x, y, on, big, children }) => <div className={`el tag${on ? ' on' : ''}${big ? ' big' : ''}`} style={{ left: x, top: y }}>{children}</div>

// 오른쪽: 내가 모은 곳 — 여행 = 지도 그림 + 번호, 문화 = 탐방 도장
function Mine({ v, x, y, w, h }) {
  if (v.theme === 'culture') {
    const got = v.mine.filter(p => CULTURE.includes(p.kind))
    return <><BOX x={x} y={y} w={w} h={h} cls="paper" /><T x={x + 28} y={y + 22} px={32} cls="b ink">{`내 탐방 수첩 · 도장 ${got.length}개`}</T><Stamps x={x + 40} y={y + 84} w={w - 80} list={got.slice(-6)} /></>
  }
  return <><BOX x={x} y={y} w={w} h={h} /><T x={x + 28} y={y + 22} px={32} cls="b">{`가고 싶은 곳 ${v.mine.length}곳`}</T><KoreaMap x={x + 16} y={y + 74} w={300} h={384} pts={v.mine} /><PlaceLegend x={x + 330} y={y + 84} w={w - 350} list={v.mine} /></>
}

function MemoryBody({ v }) {
  const PIX = ['mem_singing', 'mem_vinyl', 'mem_show'], items = v.fav.items.slice(0, 3)
  const c = v.con.concerts[0], X = 1112, W = 736
  const left = (
    <>
      {!items.length && <><BOX x={72} y={Y} w={1000} h={472} /><TX x={112} y={Y + 40} w={920} px={32} cls="b" lines={4}>{v.fav.say}</TX></>}
      {items.map((it, i) => {
        const x = 72 + i * 340, a = it.airings[0]
        return (
          <span key={i}>
            <BOX x={x} y={Y} w={320} h={472} /><PH x={x} y={Y} w={320} h={240} p={picOf('', PIX[i])} />
            <Tag x={x + 14} y={Y + 186} on>{it.reason}</Tag>
            <TX x={x + 20} y={Y + 256} w={280} px={30} cls="b" lines={2}>{it.title}</TX>
            <TX x={x + 20} y={Y + 346} w={280} px={28} cls="d" lines={2}>{a ? `다음 방송 ${md(a.start)} ${ampm(a.start)}` : '이번 주 방송 없음'}</TX>
          </span>
        )
      })}
    </>
  )
  if (!c) return <>{left}<BOX x={X} y={Y} w={W} h={472} cls="dash" /><TX x={X + 40} y={Y + 60} w={W - 80} px={32} cls="b" lines={4}>{v.con.say}</TX><TX x={X + 40} y={Y + 250} w={W - 80} px={28} cls="d" lines={2}>{v.con.sample ? '' : '공연 일정은 KOPIS(공연예술통합전산망)에서 찾아요'}</TX></>
  // eslint-disable-next-line react/purity -- 공연까지 남은 날 = 지금 시각 기준 (옛 화면과 같음)
  const s = new Date(c.start.replace(/\./g, '-') + 'T00:00'), e = new Date(c.end.replace(/\./g, '-') + 'T23:59'), now = new Date(), dd = Math.ceil((s - new Date(now.toDateString())) / 864e5)
  const dtag = now >= s && now <= e ? '공연 중' : dd > 0 ? `D-${dd}` : '끝남'
  return (
    <>
      {left}
      <BOX x={X} y={Y} w={W} h={472} cls="paper" />
      <div className="el stub" style={{ left: X, top: Y, height: 472, ...(c.poster ? { backgroundImage: `linear-gradient(#0008,#0008),url('${c.poster.replace(/'/g, '%27')}')` } : {}) }}><b>{dtag}</b><span>{`${s.getMonth() + 1}월 ${s.getDate()}일`}</span><span>{`${WD[s.getDay()]}요일`}</span></div>
      <div className="el notch" style={{ left: X + 218, top: Y - 22 }} /><div className="el notch" style={{ left: X + 218, top: Y + 450 }} />
      <TX x={X + 270} y={Y + 30} w={W - 300} px={34} cls="b ink" lines={2}>{c.title}</TX>
      <TX x={X + 270} y={Y + 130} w={W - 300} px={28} cls="ink" lines={1}>{`${c.venue} (${c.area})`}</TX>
      <TX x={X + 270} y={Y + 176} w={W - 300} px={28} cls="ink" lines={2}>{c.times || `${c.start} ~ ${c.end}`}</TX>
      <TX x={X + 270} y={Y + 258} w={W - 300} px={28} cls="ink2" lines={1}>{c.price}</TX>
      <TX x={X + 270} y={Y + 304} w={W - 300} px={28} cls="ink2" lines={1}>{c.sellers.length ? '예매처 · ' + c.sellers.map(x => x.name).join(', ') : '예매처 정보 없음'}</TX>
      <TX x={X + 270} y={Y + 350} w={W - 300} px={28} cls="ink2" lines={1}>예매 대신 해 드리기는 추후 연동 자리예요</TX>
      {v.con.concerts.length > 1 && <TX x={X + 270} y={Y + 400} w={W - 300} px={28} cls="ink2" lines={1}>{`다른 공연 ${v.con.concerts.length - 1}건 더`}</TX>}
    </>
  )
}

function FanBody({ v }) {
  const g = v.r.games, n = g[0], now = fxNow(), on = x => !!now && new Date(x.start) <= now
  // eslint-disable-next-line react/purity -- 달력 첫 칸 = 화면의 오늘 (엔진 하루표 날짜 → 첫 경기 날 → 지금)
  const today = new Date((ENG.plan && ENG.plan.date ? new Date(ENG.plan.date + 'T00:00') : n ? new Date(n.start) : new Date()).toDateString())
  const vs = x => x.sides && x.sides.length === 2 ? `${x.sides[0]} 대 ${x.sides[1]}` : x.title
  const badge = (x, y, s, t) => <div className="el emb" style={{ left: x, top: y, width: s, height: s, fontSize: Math.round(s / 3.6) }}>{t}</div>
  // 날짜 칸의 대표 경기: 생중계 → 아침 6시 뒤 첫 경기 → 그날 첫 경기
  const lead = day => day.find(x => on(x)) || day.find(x => x.live) || day.find(x => new Date(x.start).getHours() >= 6) || day[0]
  return (
    <>
      {n ? (
        <>
          <BOX x={72} y={Y} w={1776} h={200} />{badge(104, Y + 30, 140, (n.team || '경기').slice(0, 3))}
          <T x={280} y={Y + 24} px={28} cls="d">{on(n) ? '지금 하는 경기 방송' : '다음 경기 방송'}</T>
          <TX x={280} y={Y + 60} w={1160} px={44} cls="b" lines={1}>{vs(n)}</TX>
          <TX x={280} y={Y + 122} w={1160} px={28} cls="d" lines={1}>{n.league || n.title}</TX>
          <T x={280} y={Y + 160} px={28} cls="m">{`${on(n) ? '지금' : `${md(n.start)} ${WD[new Date(n.start).getDay()]}요일 ${ampm(n.start)}`} · ${n.channel_id}${n.live ? ' · 생중계' : ''}`}</T>
          {!on(n) && <Tag x={1480} y={Y + 68} on big>시작 10분 전 알림</Tag>}
        </>
      ) : <><BOX x={72} y={Y} w={1776} h={200} /><TX x={112} y={Y + 60} w={1700} px={34} cls="b" lines={2}>{v.r.say}</TX></>}
      {[...Array(7).keys()].map(i => {
        const d = new Date(today); d.setDate(d.getDate() + i)
        const day = g.filter(x => new Date(x.start).toDateString() === d.toDateString()), x = 72 + i * 254, y = Y + 232, top = day.length ? lead(day) : null
        return (
          <span key={i}>
            <BOX x={x} y={y} w={238} h={240} cls={i === 0 ? 'today' : ''} />
            <T x={x + 20} y={y + 18} px={28} cls="b">{`${i === 0 ? '오늘' : WD[d.getDay()] + '요일'} · ${d.getDate()}일`}</T>
            {top ? <><T x={x + 20} y={y + 62} px={36} cls="b">{on(top) ? '지금' : hm(top.start)}</T><TX x={x + 20} y={y + 112} w={200} px={28} lines={2}>{vs(top)}</TX>{day.length > 1 && <T x={x + 20} y={y + 192} px={28} cls="d">{`외 ${day.length - 1}경기`}</T>}</>
              : <T x={x + 20} y={y + 100} px={28} cls="d">경기 방송 없음</T>}
          </span>
        )
      })}
    </>
  )
}

function ExerciseBody({ v }) {
  const r = v.r, rec = r.record, wk = rec.week && rec.week.length ? rec.week : []
  const slots = (r.slots.filter(s => s.when !== 'other').length ? r.slots.filter(s => s.when !== 'other') : r.slots).slice(0, 3)
  return (
    <>
      <BOX x={72} y={Y} w={860} h={472} /><T x={112} y={Y + 30} px={30} cls="d">이번 주 따라 한 운동</T>
      {rec.days ? <T x={112} y={Y + 80} px={76} cls="b">{`${rec.days}일 · ${rec.minutes}분`}</T> : <T x={112} y={Y + 92} px={52} cls="b">첫 도장을 찍어 볼까요?</T>}
      {wk.map((d, i) => {
        const x = 112 + i * 112, y = Y + 250, dt = new Date(d.day + 'T00:00')
        return (
          <span key={i}>
            <T x={x + 14} y={y - 46} px={28} cls="d">{WD[dt.getDay()]}</T>
            <div className={`el dot${d.minutes ? ' on' : ''}`} style={{ left: x, top: y }}>{d.minutes ? '✓' : ''}</div>
            <T x={x + (d.minutes >= 100 ? 0 : 8)} y={y + 104} px={28} cls="m">{d.minutes ? `${d.minutes}분` : ''}</T>
          </span>
        )
      })}
      <T x={972} y={Y} px={32} cls="b">오늘 운동 방송</T>
      {!slots.length && <><BOX x={972} y={Y + 56} w={876} h={180} /><TX x={1004} y={Y + 86} w={812} px={30} cls="m" lines={3}>{r.say.split(' 이번 주')[0]}</TX></>}
      {slots.map((s, i) => {
        const y = Y + 56 + i * 140
        return (
          <span key={i}>
            <BOX x={972} y={y} w={876} h={124} />
            <img alt="" src={ART[s.when === 'evening' ? 'moon' : 'sun']} style={{ position: 'absolute', left: 996, top: y + 16, width: 92, height: 92 }} />
            <T x={1110} y={y + 20} px={40} cls="b">{`${s.when === 'morning' ? '아침' : s.when === 'evening' ? '저녁' : new Date(s.start).getHours() < 12 ? '오전' : '오후'} ${ampm(s.start).replace(/^오. /, '')}`}</T>
            <TX x={1110} y={y + 72} w={710} px={30} lines={1}>{s.title}</TX>
          </span>
        )
      })}
    </>
  )
}

function Body({ v }) {
  if (v.kind === 'recipe') {
    const r = v.r, pages = Math.ceil(r.steps.length / 3)
    return (
      <>
        <PH x={72} y={Y} w={760} h={472} p={v.pic} ov /><T x={106} y={Y + 352} px={52} cls="b">{r.dish}</T><T x={108} y={Y + 420} px={30} cls="m">{`${r.servings}인분 · 일반 요리법`}</T>
        <T x={872} y={Y} px={32} cls="b">재료 · 장보기 목록에 그대로 들어가요</T>
        <Chips x={872} y={Y + 50} w={976} h={124} items={r.ingredients.map((i, k) => <span key={k}>{i.name} <b>{i.amount}</b></span>)} />
        <T x={872} y={Y + 196} px={32} cls="b">{`만드는 순서${pages > 1 ? ` · ${v.page + 1}/${pages}` : ''}`}</T>
        <StepList x={872} y={Y + 248} w={976} steps={r.steps} page={v.page} />
      </>
    )
  }
  if (v.kind === 'hobby') {
    const r = v.r, pages = Math.ceil(r.steps.length / 3)
    return (
      <>
        <PH x={72} y={Y} w={720} h={472} p={v.pic} ov /><TX x={104} y={Y + 290} w={660} px={44} cls="b" lines={1}>{r.topic}</TX>
        <TX x={106} y={Y + 352} w={660} px={28} lines={3}>{'기록 팁 · ' + r.record_tip}</TX>
        <T x={832} y={Y} px={32} cls="b">준비물</T><Chips x={832} y={Y + 50} w={1016} h={124} items={r.prep} />
        <T x={832} y={Y + 196} px={32} cls="b">{`이렇게 시작해요${pages > 1 ? ` · ${v.page + 1}/${pages}` : ''}`}</T>
        <StepList x={832} y={Y + 248} w={1016} steps={r.steps} page={v.page} />
      </>
    )
  }
  if (v.kind === 'places') {
    const cul = v.theme === 'culture', cw = v.cards.length === 1 ? 1140 : 560   // 한 곳뿐이면 넓은 카드 한 장
    return (
      <>
        {!v.cards.length && <><BOX x={72} y={Y} w={1120} h={472} /><TX x={112} y={Y + 40} w={1040} px={34} cls="b" lines={3}>{v.e.say + ' 다른 방송에서 찾아볼게요.'}</TX></>}
        {v.cards.map((c, i) => {
          const x = 72 + i * 580
          return (
            <span key={i}>
              <BOX x={x} y={Y} w={cw} h={472} cls={cul ? 'paper' : ''} /><PH x={x} y={Y} w={cw} h={300} p={c.pic} />
              <T x={x + 24} y={Y + 318} px={36} cls={cul ? 'b ink' : 'b'}>{c.p.name}</T>
              <T x={x + 24} y={Y + 368} px={28} cls={cul ? 'ink2' : 'd'}>{[c.p.region, c.p.kind].filter(Boolean).join(' · ')}</T>
              <TX x={x + 24} y={Y + 410} w={cw - 48} px={28} cls={cul ? 'ink' : ''} lines={1}>{c.p.note || ''}</TX>
              {cul && <div className="el stamp sm" style={{ left: x + cw - 140, top: Y + 20, transform: 'rotate(-10deg)' }}>{c.p.kind || '탐방'}</div>}
              <Tag x={x + 18} y={Y + 240} on={c.saved}>{c.saved ? (cul ? '✓ 수첩에 담음' : '♥ 담았어요') : '확인 = 담기'}</Tag>
              <F id={'c' + i} x={x} y={Y} w={cw} h={472} />
            </span>
          )
        })}
        <Mine v={v} x={1232} y={Y} w={616} h={472} />
      </>
    )
  }
  if (v.kind === 'saved') return (
    <>
      {!v.tiles.length && <><BOX x={72} y={Y} w={1120} h={472} /><TX x={112} y={Y + 40} w={1040} px={34} cls="b" lines={3}>방송에 나온 곳 카드에서 확인을 누르면 여기에 모여요.</TX></>}
      {v.tiles.map((x, i) => {
        const cx = 72 + (i % 3) * 380, cy = Y + Math.floor(i / 3) * 246
        return <span key={i}><PH x={cx} y={cy} w={360} h={190} p={x.pic} r={16} /><TX x={cx + 4} y={cy + 198} w={352} px={28} cls="b" lines={1}>{`${v.theme !== 'culture' ? (v.mine.indexOf(x.p) + 1) + '  ' : ''}${x.p.name}`}</TX></span>
      })}
      <Mine v={v} x={1232} y={Y} w={616} h={472} />
    </>
  )
  if (v.kind === 'outing') {
    if (!v.stops.length) return <><BOX x={72} y={Y} w={1776} h={472} /><TX x={112} y={Y + 40} w={1696} px={34} cls="b" lines={3}>{v.r.say}</TX></>
    const X = 72 + Math.max(2, v.stops.length) * 400, W = 1848 - X
    return (
      <>
        {v.stops.map((c, i) => {
          const x = 72 + i * 400, w = 380, p = c.p
          return (
            <span key={i}>
              <BOX x={x} y={Y} w={w} h={472} /><PH x={x} y={Y} w={w} h={220} p={c.pic} />
              <div className="el num" style={{ left: x + 18, top: Y + 18 }}>{p.order}</div>
              <TX x={x + 22} y={Y + 236} w={w - 44} px={34} cls="b" lines={2}>{p.name}</TX>
              <TX x={x + 22} y={Y + 330} w={w - 44} px={28} cls="d" lines={1}>{p.program_title ? `‘${p.program_title}’에 나온 곳` : [p.region, p.kind].filter(Boolean).join(' · ')}</TX>
              <TX x={x + 22} y={Y + 376} w={w - 44} px={28} cls="m" lines={1}>{p.from_prev_km != null ? `앞 곳에서 직선거리 약 ${p.from_prev_km}km` : i ? '' : '여기서 시작해요'}</TX>
            </span>
          )
        })}
        <BOX x={X} y={Y} w={W} h={472} cls="dash" /><T x={X + 28} y={Y + 24} px={32} cls="b">가기 전에</T>
        <TX x={X + 28} y={Y + 80} w={W - 56} px={28} cls="pre" lines={9} lh={1.45}>{v.r.tips.map(t => '· ' + t).join('\n')}</TX>
        {v.r.later.length > 0 && <TX x={X + 28} y={Y + 400} w={W - 56} px={28} cls="d" lines={2}>{'다음에 갈 곳 · ' + v.r.later.join(', ')}</TX>}
      </>
    )
  }
  if (v.kind === 'album') {
    if (!v.photos.length) return (
      <>
        <BOX x={72} y={Y} w={1776} h={472} cls="dash" /><TX x={112} y={Y + 60} w={1696} px={38} cls="b" lines={1}>아직 받은 사진이 없어요</TX>
        <TX x={112} y={Y + 130} w={1696} px={30} cls="pre" lines={4} lh={1.6}>{'가족이 LG 버디로 우리 집 강아지·고양이 사진을 보내면 여기에 앨범처럼 모여요.\n폰 리모컨에서 ‘사진 보내기’를 눌러 한 장 보내 보세요.'}</TX>
      </>
    )
    return (
      <>
        {v.photos.map((a, i) => {
          const x = 72 + i * 602, w = 572, d = new Date(a.at)
          return (
            <span key={i}>
              <BOX x={x} y={Y} w={w} h={472} cls="paper" /><PH x={x + 20} y={Y + 20} w={w - 40} h={340} p={{ src: a.src }} r={12} />
              <TX x={x + 24} y={Y + 374} w={w - 48} px={30} cls="b ink" lines={1}>{a.note || '우리 집 식구'}</TX>
              <TX x={x + 24} y={Y + 420} w={w - 48} px={28} cls="ink2" lines={1}>{`${a.from}이 보낸 사진 · ${d.getMonth() + 1}월 ${d.getDate()}일`}</TX>
            </span>
          )
        })}
        {v.total > 3 && <TX x={72} y={Y + 480} w={1776} px={28} cls="d" lines={1}>{`그 밖에 ${v.total - 3}장 더`}</TX>}
      </>
    )
  }
  if (v.kind === 'memory') return <MemoryBody v={v} />
  if (v.kind === 'fan') return <FanBody v={v} />
  if (v.kind === 'exercise') return <ExerciseBody v={v} />
  return <><BOX x={72} y={Y} w={1776} h={472} /><TX x={112} y={Y + 40} w={1696} px={34} cls="pre" lines={8} lh={1.5}>{(v.lines || []).filter(Boolean).join('\n')}</TX></>
}

// LG 버디로 보낸 글이 어디까지 갔는지 (옛 buddyLine)
export const buddyLine = (st, title) => { const b = st.buddy; return !b || b.title !== title ? '' : b.got ? '✓ 내 폰에 도착했어요' : b.sent ? '보냈어요 · 폰에서 확인해 보세요' : '지금 연결된 폰이 없어요 · 폰 리모컨을 열면 바로 도착해요' }
const BuddyBox = ({ x, y, w, mh, text }) => (
  <div className="el t" style={{ left: x, top: y, width: w, maxHeight: mh, overflow: 'hidden', fontSize: 30, lineHeight: 1.5, whiteSpace: 'pre-line', overflowWrap: 'anywhere', background: '#f4f5f7', color: '#191919', textShadow: 'none', borderRadius: 18, padding: '24px 30px' }}>{text || '보낼 내용이 아직 없어요.'}</div>
)
// 보내기 창의 고르는 알약 (장보기 목록 · 레시피 · 인분)
function Pill({ id, x, w, y, pick, style, children }) {
  const { on, props } = useFocusable(id)
  return (
    <div {...props} className={`el f${on ? ' on' : ''}`} style={{ left: x, top: y, width: w, height: 68, borderRadius: 34, boxSizing: 'border-box', display: 'flex', alignItems: 'center', fontSize: 28, fontWeight: 700, cursor: 'pointer', outline: 'none',
      background: pick ? '#F3D9A4' : '#2f333b', color: pick ? '#2A1E08' : '#E4E6EA', boxShadow: on ? '0 0 0 4px #fff' : 'none', ...style }}>{children}</div>
  )
}

// LG 연동 자리 창: 버디(내 폰) · ThinQ · 이지 TV · Travel+ · My Page · 따라 하는 순서
function Sheet({ kind, v }) {
  const { tv, st, focus } = useTv(), send = tv.fx.fxSend(v)
  const step = (y, n, t) => <span key={n}><div className="el num" style={{ left: 410, top: y }}>{n}</div><TX x={476} y={y + 6} w={1030} px={30} lines={2} lh={1.4}>{t}</TX></span>
  const main = kind === 'buddy' && v.sendOpts   // 고르는 보내기 창은 '보내기'가 주 버튼
  let body = null
  if (kind === 'steps') {
    const r = v.r || { steps: [] }
    body = <><T x={410} y={160} px={38} cls="b">{`${r.topic || r.dish || ''} · 따라 하는 순서`}</T><TX x={410} y={220} w={1100} px={28} cls="d" lines={1}>천천히 하나씩 해 보세요 · 뒤로 = 닫기</TX>{r.steps.slice(0, 6).map((x, i) => step(300 + i * 100, i + 1, x))}</>
  } else if (kind === 'buddy' && v.sendOpts) {
    const sv = v.r && v.r.servings, sd = tv.fx.fxSide() || {}
    body = (
      <>
        <T x={410} y={160} px={38} cls="b">내 폰으로 보내기</T>
        <div className="el" style={{ left: 710, top: 166, height: 40, padding: '0 16px', borderRadius: 20, background: '#2f333b', color: '#C9E7C9', fontSize: 24, fontWeight: 700, lineHeight: '40px' }}>무료</div>
        <TX x={410} y={222} w={1100} px={28} cls="d" lines={1}>LG 버디 앱으로 내 폰에 도착해요 · 무엇을 보낼지 고르세요</TX>
        <T x={410} y={290} px={28} cls="d">보낼 것</T>
        {v.sendOpts.slice(0, 3).map((o, i) => <Pill key={i} id={'so' + i} x={560 + i * 300} y={274} w={280} pick={v.sendPick === i} style={{ justifyContent: 'center', gap: 10 }}>{v.sendPick === i ? '✓ ' : ''}{o.label}</Pill>)}
        {sv && (
          <>
            <T x={410} y={386} px={28} cls="d">인분</T>
            <Pill id="sserv" x={560} y={370} w={580} style={{ justifyContent: 'space-between', padding: '0 28px', color: '#fff' }}>
              <span style={{ color: sd.less ? '#fff' : '#5b5f67' }}>◀ {sd.less ? sd.less + '인분' : ''}</span><span style={{ fontSize: 34 }}>{sv}인분</span><span style={{ color: sd.more ? '#fff' : '#5b5f67' }}>{sd.more ? sd.more + '인분' : ''} ▶</span>
            </Pill>
            <TX x={1170} y={388} w={340} px={24} cls="d" lines={1}>{focus === 'sserv' ? '리모컨 ◀ ▶ 로 바꿔요' : ''}</TX>
          </>
        )}
        <BuddyBox x={410} y={466} w={1100} mh={340} text={v.share} />
      </>
    )
  } else if (kind === 'buddy') body = <><T x={410} y={160} px={38} cls="b">LG 버디로 내 폰에 보내기</T><TX x={410} y={220} w={1100} px={28} cls="m" lines={1}>{buddyLine(st, v.shareTitle || 'TV에서 보낸 글') || '내 폰에서 받는 내용이에요'}</TX><BuddyBox x={410} y={280} w={1100} mh={520} text={v.share} /></>
  else if (kind === 'thinq') {
    const ap = v.lg[1].appliance
    body = (
      <>
        <T x={410} y={160} px={38} cls="b">스마트 가전으로 요리하기</T><TX x={410} y={220} w={1100} px={28} cls="d" lines={1}>LG ThinQ 연동 자리 · 지금은 레시피가 내 폰에 도착하는 데까지 돼요</TX>
        {step(310, 1, 'TV가 이 레시피를 LG 버디로 내 폰에 보내요.')}{step(410, 2, '폰의 LG ThinQ 앱에서 레시피를 열어요.')}{step(510, 3, '광파오븐 같은 스마트 가전이 있으면 조리 시간과 온도를 가전으로 넘겨요. 없으면 장보기 목록까지만 쓰면 돼요.')}
        {ap && <><BOX x={410} y={610} w={1100} h={76} style={{ background: '#2f333b' }} /><TX x={440} y={632} w={1040} px={28} cls="b" lines={1}>{'불 세기 제안 · ' + ap}</TX></>}
        <TX x={410} y={ap ? 720 : 640} w={1100} px={28} cls="m" lines={1}>{buddyLine(st, v.lg[1].send.title)}</TX>
      </>
    )
  } else if (kind === 'easy') body = (
    <>
      <T x={410} y={160} px={38} cls="b">LG 이지 TV로 더 해 보기</T><TX x={410} y={220} w={1100} px={28} cls="d" lines={1}>LG 이지 TV에 있는 기능으로 이어 가는 자리예요 (연동 자리)</TX>
      <BOX x={410} y={300} w={530} h={380} /><TX x={440} y={330} w={470} px={36} cls="b" lines={1}>키오스크 연습</TX><TX x={440} y={400} w={470} px={30} lines={4} lh={1.45}>무인 주문기 누르는 법을 TV에서 미리 눌러 보며 연습해요.</TX>
      <BOX x={980} y={300} w={530} h={380} /><TX x={1010} y={330} w={470} px={36} cls="b" lines={1}>두뇌건강 게임</TX><TX x={1010} y={400} w={470} px={30} lines={4} lh={1.45}>머리를 쓰는 놀이로 하루 한 판 가볍게 해 봐요.</TX>
    </>
  )
  else if (kind === 'travel') {
    const a = v.lg[1]
    body = (
      <>
        <T x={410} y={160} px={38} cls="b">LG Travel+ 로 이어서 보기</T><TX x={410} y={220} w={1100} px={28} cls="d" lines={2}>LG 스마트 TV 여행 앱 · 연동 자리</TX>
        <PH x={410} y={300} w={520} h={330} p={a.pic} /><TX x={970} y={300} w={540} px={40} cls="b" lines={2}>{a.place.name}</TX>
        <TX x={970} y={410} w={540} px={30} lines={6} lh={1.45}>{`나들이 계획은 테레비:ZONE이 짜 드리고, ${a.place.region ? a.place.region + ' ' : ''}여행 영상과 가기 좋은 때는 LG Travel+에서 큰 화면으로 봐요. 여행 상품은 화면의 QR을 폰으로 찍어 이어서 볼 수 있어요.`}</TX>
      </>
    )
  } else if (kind === 'mypage') {
    const g = v.lg[1].game
    body = (
      <>
        <T x={410} y={160} px={38} cls="b">홈 화면 My Page 응원 팀 위젯에 담기</T><TX x={410} y={220} w={1100} px={28} cls="d" lines={2}>TV를 켜면 홈에서 다음 경기가 바로 보여요 · 시연에서는 미리 보기만 (webOS 연동 자리)</TX>
        <BOX x={560} y={330} w={800} h={300} style={{ background: '#f4f5f7' }} />
        <div className="el emb" style={{ left: 600, top: 390, width: 160, height: 160, fontSize: 44 }}>{(g.team || '경기').slice(0, 3)}</div>
        <TX x={800} y={380} w={520} px={28} cls="ink2" lines={1}>다음 경기</TX><TX x={800} y={424} w={520} px={36} cls="b ink" lines={2}>{g.title}</TX><TX x={800} y={520} w={520} px={32} cls="m ink" lines={1}>{`${md(g.start)} ${hm(g.start)}`}</TX>
      </>
    )
  }
  return (
    <>
      <div className="shade" style={{ background: '#000c' }} />
      <BOX x={360} y={120} w={1200} h={820} style={{ background: '#20232a' }} />
      {body}
      {send && <B id="psend" x={870} y={840} w={420} h={72} pri={!!main}>{send.label}</B>}
      <B id="pclose" x={1310} y={840} w={200} h={72} pri={!main}>닫기</B>
    </>
  )
}

// 12/11 새 틀: 왼쪽 큰 사진 한 장 + 이름·한 줄, 오른쪽 버튼 몇 개 + '다른 방송 보기 · 닫기'
const FX_ICON = {
  home: <><path d="M4 11l8-7 8 7v9H4z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" /><circle cx="17" cy="17" r="3" fill="none" stroke="#fff" strokeWidth="2" /></>,
  phone: <><rect x="7" y="2.5" width="10" height="19" rx="2.5" fill="none" stroke="#fff" strokeWidth="2" /><path d="M11 18h2" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>,
  heart: <path d="M12 20C5 15 3 11.5 3 8.5a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3-2 6.5-9 11.5z" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />,
}
function HeroBtn({ b, x, y, w, h }) {
  const { on, props } = useFocusable(b.id)
  return (
    <div {...props} className={`el f${on ? ' on' : ''}`} style={{ left: x, top: y, width: w, height: h, borderRadius: 18, boxSizing: 'border-box', cursor: 'pointer', background: on ? '#3A3B3E' : '#26272A',
      boxShadow: `inset 0 0 0 ${on ? 3 : 2}px ${on ? '#E9D3A2' : '#3E4045'}`, outline: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 30, fontWeight: 700, color: '#fff' }}>{b.icon && <svg width="32" height="32" viewBox="0 0 24 24">{FX_ICON[b.icon]}</svg>}{b.label}</div>
      {b.sub && <div style={{ fontSize: 23, color: '#B9BCC3', fontWeight: 500 }}>{b.sub}</div>}
    </div>
  )
}
function HeroLink({ id, x, y, children }) {
  const { on, props } = useFocusable(id)
  return <div {...props} className={`el f${on ? ' on' : ''}`} style={{ left: x, top: y, width: 220, height: 60, borderRadius: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 27, fontWeight: 600, color: on ? '#fff' : '#C9CCD2', cursor: 'pointer', outline: 'none', ...(on ? { background: '#3A3B3E', boxShadow: 'inset 0 0 0 3px #E9D3A2' } : {}) }}>{children}</div>
}
// 우리 집 동물 앨범: 받은 사진을 사진첩처럼 (1장 = 크게, 2장 = 나란히, 3~4장 = 2×2, 5~6장 = 3×2). 사진 아래 보낸 사람·날짜
function Gallery({ photos }) {
  const n = photos.length, cols = n <= 2 ? n : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols)
  const X0 = 96, Y0 = 290, W = 1040, H = 540, gap = 24, w = (W - gap * (cols - 1)) / cols, h = (H - gap * (rows - 1)) / rows, cap = rows > 1 ? 40 : 48
  return photos.map((a, i) => {
    const x = X0 + (i % cols) * (w + gap), y = Y0 + Math.floor(i / cols) * (h + gap), d = new Date(a.at)
    return (
      <div key={i} className="el" style={{ left: x, top: y, width: w, height: h, background: '#F4F1EA', borderRadius: 14, padding: 12, boxSizing: 'border-box', boxShadow: '0 10px 30px rgba(0,0,0,.45)', transform: `rotate(${n > 1 ? (i % 2 ? 0.8 : -0.8) : 0}deg)` }}>
        <div style={{ width: '100%', height: h - 24 - cap, borderRadius: 8, backgroundImage: `url('${String(a.src).replace(/'/g, '%27')}')`, backgroundSize: 'cover', backgroundPosition: 'center' }} />
        <div style={{ height: cap, display: 'flex', alignItems: 'center', fontSize: 24, fontWeight: 600, color: '#3A3A3A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{`${a.note ? a.note + ' · ' : ''}${a.from} · ${d.getMonth() + 1}월 ${d.getDate()}일`}</div>
      </div>
    )
  })
}
function Hero({ v, x, t }) {
  const bw = 637, bx = 1197, btns = x.btns.slice(0, 4), bh = 104, gap = 22, y0 = 382
  const ly = y0 + btns.length * (bh + gap) + 30, links = [...(x.other ? [[x.other.id, '다른 방송 보기 ›']] : []), ['close', '↶ 닫기']]
  return (
    <>
      {x.gallery ? <><div className="shade" style={{ background: '#101114' }} /><Gallery photos={x.gallery} /></> : <>
        <div className="img" style={{ left: 0, top: 0, width: 1920, height: 1080, borderRadius: 0, backgroundImage: `url('${String((x.pic && x.pic.src) || '').replace(/'/g, '%27')}')`, backgroundPosition: '30% center' }} />
        <div className="shade" style={{ background: 'linear-gradient(90deg,rgba(8,9,11,.15) 0%,rgba(8,9,11,.35) 42%,rgba(8,9,11,.93) 60%,#08090B 74%)' }} />
        <div className="shade" style={{ background: 'linear-gradient(180deg,rgba(8,9,11,.85) 0%,rgba(8,9,11,0) 30%,rgba(8,9,11,0) 66%,rgba(8,9,11,.88) 100%)' }} /></>}
      <FigHead />
      <FT x={96} base={182} px={48} w={700}>{t.name}</FT>
      {v.why && <><div className="el" style={{ left: 96, top: 212, height: 42, padding: '0 18px', borderRadius: 21, background: '#F3D9A4', color: '#3A2A0C', fontSize: 24, fontWeight: 700, lineHeight: '42px' }}>내 취향</div><FE x={220} base={243} wd={1000} px={28} color="#EBCB8B" w={500}>{v.why}</FE></>}
      <FE x={96} base={892} wd={1040} px={58} w={700}>{x.name}</FE><FE x={98} base={948} wd={1040} px={28} color="#D6D6D6" w={500}>{x.sub || ''}</FE>
      <FC cx={bx + bw / 2} base={305} px={30} w={700}>{x.side[0]}</FC><FC cx={bx + bw / 2} base={346} px={24} color="#A9ADB5" w={500}>{x.side[1]}</FC>
      {btns.map((b, i) => <HeroBtn key={b.id} b={b} x={bx} y={y0 + i * (bh + gap)} w={bw} h={bh} />)}
      {links.map(([id, label], i) => <HeroLink key={id} id={id} x={links.length === 2 ? bx + 120 + i * 260 : bx + bw / 2 - 110} y={ly}>{label}</HeroLink>)}
    </>
  )
}

export default function Fx() {
  const { tv, st } = useTv(), f = st.fx
  if (!f) return <Head />
  const t = tv.fx.FX[f.tab], v = f.view || { kind: 'msg', lines: [], acts: [] }
  const hx = tv.fx.fxHeroVm(v)
  if (hx) return <><Hero v={v} x={hx} t={t} />{f.preview && <Sheet kind={f.preview} v={v} />}</>
  const tabs = tv.fx.fxTabs(), stepW = Math.min(300, Math.floor(1788 / tabs.length))
  const row = [...(v.lg ? [['lg', v.lg[0]]] : []), ...(v.share ? [['share', v.shareLabel || '내 폰으로 보내기']] : []), ['close', '닫기']]
  // 오른쪽 끝(1848)에서부터 닫기 220 · 나머지 520, 사이 20
  const rowX = i => 1848 - row.slice(i).reduce((a, [id]) => a + (id === 'close' ? 220 : 520) + 20, 0) + 20
  const rowEls = row.map(([id, label], i) => <B key={id} id={id} x={rowX(i)} y={944} w={id === 'close' ? 220 : 520} h={76} pri={id !== 'close'}>{label}</B>)
  return (
    <>
      <Head right={f.solo ? 'ZONE 기능 · 뒤로 = 돌아가기' : 'ZONE 기능 · 리모컨 ◀▶ 로 다른 기능'} />
      <T x={72} y={112} px={40} cls="b">{t.name}</T>
      {f.solo ? (f.fromProg && f.items[0] ? <T x={74} y={190} px={28} cls="d">{`‘${f.items[0]}’ 보다가 연 기능 · 뒤로를 누르면 방송으로 돌아가요`}</T> : null)
        : tabs.map((i, n) => <B key={i} id={'t' + i} x={72 + n * stepW} y={176} w={stepW - 12} h={68} pri={i === f.tab}>{tv.fx.FX[i].short}</B>)}
      {v.why && <div className="el why" style={{ left: 72, top: 266, width: 1776 }}>{v.why}</div>}
      <Body v={v} />
      {(v.acts || []).map(([label], i) => <B key={i} id={'a' + i} x={72 + i * 438} y={836} w={420} h={72}>{label}</B>)}
      {rowEls}
      {f.preview && <Sheet kind={f.preview} v={v} />}
    </>
  )
}
