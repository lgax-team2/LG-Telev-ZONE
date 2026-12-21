// 화면에 표시할 값과 리모컨 포커스 목록을 계산한다. 상태를 변경하지 않는다.
import { CHANGE,DAY,LIST,NEWZONE,PG,SIDE_ZONE,THEME_OF,ZONES } from '../data/demo.ts'
import { BYGEN,EZ_ROW2,EZ_TILES,GEN,HOME_DEF,ONB_MAX } from '../data/setup.ts'
import { ENG,engAt,engBand,engMore,engSrcOf } from './eng.ts'
import { svView } from './saved.ts'
import { engShort } from './server.ts'
export const ONB_COLS = 4
export const ONB_ROWS = 2
export const TOAST_MS = 5000
export const CAP_MS = 8000

export const INFO_IDLE = 5000, INFO_IDLE_FOC = 5000, OK2 = 300   // 12/17 사용자: 정보 띠는 단추에 있어도 5초 뒤 내려감

// 지금 ZONE (취향 더하기·넓히기를 반영했으면 바뀐 편성)
export function zoneOf(st) {
  const z = st.zone === 'new' ? NEWZONE : ZONES[st.zi]
  const ch = st.zone !== 'new' && st.applied[st.zi]
  return ch ? { ...z, items: (CHANGE[ch].all || CHANGE[ch].items).map(([t, tag, w], i) => [t, w || ['지금 방송 · 10:00', '다음 방송 · 11:00', '이어서 · 12:00'][i], tag === '새롭게 추가']) } : z
}
// 오늘 취향 더하기·넓히기를 반영한 ZONE 을 보고 있으면 (정보 띠에 바뀐 칸 + 되돌리기)
export const changed = st => !!(st.fromZone && st.zone !== 'new' && st.applied[st.zi])
// 지금 방송의 장르 (대체 영상 고르기)
export function curTheme(st) {
  if (st.demo) return st.demo
  if (!st.fromZone) return THEME_OF[st.prog] || 'travel'
  const z = zoneOf(st), parts = z.key.split('+'), own = THEME_OF[st.prog]
  return parts.includes(own) ? own : parts[Math.max(0, z.items.findIndex(x => x[0] === st.prog)) % parts.length]
}
// 12/21 사용자: 다음 3칸은 실시간·LG 채널·유튜브가 섞여 보이게. 시각 순서는 지키고, 같은 출처가 이어지면
// 바로 뒤 몇 칸(최대 6칸 앞까지) 중 아직 안 나온 출처 칸을 당겨 옴. 엔진 편성이 없으면(예시 화면) 앞 3칸 그대로
export function mix3(all, st) {
  const win = all.slice(0, 8), src = x => engSrcOf(x[0], st)
  if (win.length <= 3 || !win.some(src)) return win.slice(0, 3)
  const out = [win[0]], used = new Set([src(win[0])]), rest = win.slice(1)
  while (out.length < 3 && rest.length) {
    const j = rest.findIndex(x => src(x) && !used.has(src(x)))
    const k = j >= 0 && j <= 5 ? j : 0, x = rest.splice(k, 1)[0]
    out.push(x); used.add(src(x))
  }
  return out.sort((a, b) => win.indexOf(a) - win.indexOf(b))
}
// 정보 띠 다음 3칸: ZONE 에서 틀었으면 그 ZONE 편성, 아니면 하루표 [이름, 시각, 바뀜]
// 12/16 사용자: 취향을 반영해 바뀌면 편성표 화면을 따로 띄우지 않고 이 띠에서 확 보이게 → 바뀐 칸이 3칸 밖이면 뒤 칸을 빼고 당겨 옴
export const nextItems = st => bandCore(st).head
// 12/21 사용자: 화살표로 3칸에서 멈추지 말고 편성된 칸 끝까지 → 앞 3칸(위 규칙) + 나머지 편성 칸
export const bandAll = st => { const { head, all } = bandCore(st), used = new Set(head.map(x => x[0])); return [...head, ...all.filter(x => !used.has(x[0])).map(([n, t, ch, was]) => [n, t, st.hl ? ch : false, st.hl ? was : ''])] }
function bandCore(st) {
  const band = st.fromZone && engBand(st)
  const seen = new Set([st.prog])
  const all = band ? band.filter(([n]) => !seen.has(n) && !!seen.add(n)).map(([n, when, ch, was]) => [n, when.split(' · ')[1] || '', ch, was])
    : st.fromZone ? zoneOf(st).items.filter(([n]) => n !== st.prog).map(([n, when, ch]) => [n, when.split(' · ')[1] || '', ch, ''])
      : Object.values(st.applied || {}).some(Boolean) ? schedRows(st).filter(r => r[1] !== st.prog).map(([t, n, ch, was]) => [n, t, ch, was])
        : DAY.filter(([, n]) => n !== st.prog).map(([t, n]) => [n, t, false, ''])
  // 12/21 사용자: 무조건 3칸 → 모자라면 엔진 편성(그 ZONE 전체 → 하루표)에서 이어 채움
  if (all.length < 3) for (const [n, t] of engMore(st)) { if (all.length >= 3) break; if (!seen.has(n) && n !== st.prog) { seen.add(n); all.push([n, t, false, '']) } }
  // 12/17 사용자: 바뀐 표시는 채널을 직접 바꾸면 사라짐(st.hl) — 편성 자체는 그대로
  if (!st.hl) return { all, head: mix3(all, st).map(([n, t]) => [n, t, false, '']) }
  const keep = all.slice(0, 3), more = all.slice(3).filter(x => x[2])
  while (more.length) { const j = keep.map(x => !!x[2]).lastIndexOf(false); if (j < 0) break; keep.splice(j, 1); keep.push(more.shift()) }
  return { all, head: keep }
}
// 12/17 사용자: 취향 카드 '다음에 볼 프로그램' = 고르면 바로 트는 방송 = 편성에 처음 들어오는 새 칸 (카드와 실제가 같게)
export function tasteTarget(st, d) {
  // 12/21 사용자: 더하기·넓히기 두 칸에 같은 방송이 뜸 → 넓히기는 더하기와 다른 방송 (고르면 실제로 그 방송을 틂, tv.tasteVoice)
  const avoid = d === 'wider' ? tastePick(st, 'deeper', '') : ''
  return tastePick(st, d, avoid) || (avoid && tastePick(st, d, ''))
}
function tastePick(st, d, avoid) {
  const zi = progZone(st), i = zi >= 0 ? zi : st.zi || 0, ok = (n: string) => !!n && n !== st.prog && n !== avoid
  const rows = schedRows({ ...st, applied: { ...(st.applied || {}), [i]: d } }), r = rows.find(x => x[2] && ok(x[1]))
  if (r) return r[1]
  // 12/21 사용자·QA: 넣을 새 방송이 없을 때 카드가 비어 보임 → 고르면 실제로 이어서 볼 지금 편성의 다음 방송 (그림·제목 그대로)
  if (ENG.plan) { const nx = rows.find(x => ok(x[1])); return nx ? nx[1] : '' }
  const items = ((CHANGE[d] && CHANGE[d].items) || []).filter(v => ok(v[0]))
  const it = items.find(v => v[1] === '새롭게 추가') || items[0]
  return it ? it[0] : ''
}
// 방송 길이(분): 엔진 칸의 시작·끝으로. 모르면 0
export function durOf(n) {
  const x = ENG.item[n]; if (!x || !x.start || !x.end) return 0
  const m = (a: string) => { const t = /(\d{1,2}):(\d{2})/.exec(String(a).slice(-8)); return t ? +t[1] * 60 + +t[2] : 0 }
  const v = m(x.end) - m(x.start); return v > 0 ? v : v + 1440
}
// 지금 띠에 바뀐 칸이 있으면 (띠 위 알림 줄 + 되돌리기)
export const bandChanged = st => (st.hl ? Math.max(addedCount(st), nextItems(st).filter(x => x[2]).length) : 0)
// 이번 취향 반영으로 들어온 방송 수 (지금 트는 칸 포함) — 알림 줄·말 같은 숫자
export const addedCount = st => schedRows(st).filter(r => r[2]).length
// 04 홈 '나의 ZONE' 줄: 고정한 ZONE 먼저, 숨은·뺀 ZONE 빼고 6개 (새로 만든 ZONE 이 있으면 맨 앞)
// 12/18 사용자: 처음 설정에서 '로맨스·인연'처럼 숨김 주제 장르를 고르면 그 ZONE(내가 중매 서고 싶네)도 홈 앞줄에 나옴 (서버 편성 themes 에 들어온 것)
export const zoneShown = i => !ZONES[i].hidden || ZONES[i].key === 'love' || !!(ENG.plan && (ENG.plan.themes || []).includes(ZONES[i].key))
export function homeOrder(st, order = ENG.order || HOME_DEF) {
  const base = order.filter(i => zoneShown(i) && !st.pinned.includes(i) && !st.dropped.includes(i))
  // 12/14 사용자: 홈 앞줄에 같은 이름 ZONE 이 두 번 나오면 안 됨 → 이름(ZONE 뗀 것)이 같으면 앞의 것만
  const seen = new Set(), uniq = k => { const z = k === 'new' ? NEWZONE : ZONES[k]; const n = z && z.name.replace(/\s*ZONE$/, ''); if (!z || seen.has(n)) return false; seen.add(n); return true }
  const o = [...(st.added ? ['new'] : []), ...new Set([...st.pinned, ...base])].filter(k => k === 'new' || !ZONES[k].gone).filter(uniq); return o.slice(0, 6)
}
export const HOME_HERO = { title: '요리 대결의 맛있고 짜릿한 순간', line: '즐겨 보신 요리 서바이벌 취향을 담았어요', prog: '요리 대결 서바이벌' }
// ZONE 기능 열쇠 (state/fx.js 의 FX 와 같은 순서)
export const FX_KEYS = ['food', 'travel', 'memory', 'culture', 'note', 'animal', 'sports', 'exercise', 'love']
// 06 ZONE 화면의 기능 단추: 요리 ZONE 은 없음(레시피는 My Point·음성으로), 기능이 없는 ZONE 도 없음
export const zmore = st => { const k = zoneOf(st).key.split('+')[0]; return k !== 'food' && FX_KEYS.includes(k) }
export const FX_NAME = { travel: '가고 싶은 곳 지도', memory: '최애·공연 일정', culture: '취미 가이드' }
export const eul = t => { const c = String(t).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0); return (c - 0xAC00) % 28 ? '을' : '를' }
// My Point(10) 도움 (옛 mpPlace · mpDish · MP_BARE · mpHead · ida)
export const ida = w => { const c = (w || ' ').slice(-1); return c >= '가' && c <= '힣' && (c.charCodeAt(0) - 0xAC00) % 28 === 0 ? '예요' : '이에요' }
export const mpPlace = st => st.mp && st.mp.ep && st.mp.ep.places[0]
export const mpDish = st => st.mp && st.mp.ep && !mpPlace(st) && (st.mp.ep.dishes || [])[0]
// 답을 못 찾았을 때만 '닫기' 하나 (12/14 사용자: 답이 있으면 피그마 07 처럼 나에게 보내기·정보 저장하기)
export const mpBare = (st, zapi) => !!(zapi && st.mp && st.mp.ep && !mpPlace(st) && !mpDish(st) && ['none', 'error', 'not_topic'].includes(st.mp.ep.status))
export const mpHead = e => e && e.about ? `${e.about.number ? e.about.number + '번 ' : ''}${e.about.channel} ‘${e.title}’${e.about.rerun ? ' 재방송' : e.about.live ? ' 생방송' : ''}` : ''
// 12/16 사용자: "저기 어디야" = 장소를 먼저, 그 아래 부연으로 '○○ 프로그램이에요' (air_date 가 없는 화면 답에 'undefined' 가 찍히던 것도 이 줄로 대체)
export const mpProgLine = e => { const t = e && (e.title || (e.about && e.about.title)); if (!t) return ''; const a = e.about, ch = a && a.channel ? `${a.number ? a.number + '번 ' : ''}${a.channel} ` : ''; return `${ch}‘${t}’ 프로그램이에요.` }
// 지금 방송의 ZONE (My Point → ZONE 들어가기)
export const progZone = st => {
  if (st.fromZone && st.zone !== 'new' && ZONES[st.zi]) return st.zi   // 12/16 2차 점검: ZONE 에서 보는 중이면 그 ZONE
  const k = curTheme(st); return ZONES.findIndex(z => !z.hidden && z.key === (SIDE_ZONE[k] || k))
}
// 12/16 2차 점검: ZONE 기능 이름 (방송 띠 단추 · My Point 줄). 저장한 정보 펼침 목록 이름과 같게
export const FX_LABEL = { food: '우리 집 레시피', travel: '방송 속 그곳 담기', memory: '최애 가수 공연', culture: '가까운 체험 예약', animal: '동물 앨범·도감', love: '인물 관계도' }
export const fxLabel = st => { const zi = progZone(st), z = zi >= 0 && ZONES[zi]; return (z && FX_LABEL[z.key.split('+')[0]]) || '' }
export const pgOf = n => PG[n] || { sub: '', img: 'coast' }

// 01-2 후보: 고른 장르의 프로그램을 장르마다 번갈아 섞음 (최대 ONB_MAX). [제목, 사진 열쇠, 장르]
export function onbAll(st, bygen = BYGEN) {
  const lists = st.genres.map(g => bygen[g].map(([t, k]) => [t, k, GEN[g][0]])), out = [], seen = new Set()
  for (let r = 0; out.length < ONB_MAX && lists.some(l => r < l.length); r++)
    for (const l of lists) if (r < l.length && !seen.has(l[r][0]) && out.length < ONB_MAX) { seen.add(l[r][0]); out.push(l[r]) }
  return out
}
// 말로 찾기 중이면 찾은 프로그램이 카드 목록
export const onbList = (st, bygen) => st.q && st.q.list ? st.q.list : onbAll(st, bygen)

// 말 → 찾을 낱말 (서버 setup_search.words_of 와 같은 생각, 서버 없이 열 때만)
const ONB_DROP = /(이|가|을|를|은|는|도)?(나오는|나온|출연하는|하는|하던|보던|봤던|본)?(거|것|프로그램|프로|방송)?(좀)?(찾아|보여|틀어|검색해)?(줘|주세요|봐)?$/
export const onbWords = t => String(t).toLowerCase().split(/[\s.,!?~“”"‘’'·]+/).map(w => w.replace(ONB_DROP, '')).filter(w => w && !/^(나오는|거|것|좀|그|그거|찾아줘|보여줘|틀어줘|프로그램|방송)$/.test(w))
export const squash = t => String(t || '').replace(/[\s.,!?~“”"‘’]/g, '')
const cardRows = (n, pre) => { const rows = []; for (let r = 0; r * ONB_COLS < n; r++) rows.push([...Array(ONB_COLS).keys()].map(c => r * ONB_COLS + c).filter(i => i < n).map(i => pre + i)); return rows }

// 피그마 07.3 새 결과 화면 = 여행(또는 서버 없이 연 기본). 음식 결과는 옛 틀
export const s13New = st => !(st.prem && st.prem.kind !== 'travel')

export function gridOf(st, bygen = BYGEN, zapi = null, fx = null) {
  switch (st.s) {
    case 's00': return [EZ_TILES.map((_, i) => 'ez' + i), EZ_ROW2.map((_, i) => 'ey' + i)]
    case 's01': return [['next'], ...cardRows(GEN.length, 'g')]
    case 's01b': return [st.q ? ['sall', 'skip', 'next'] : ['skip', 'next'], ...cardRows(onbList(st, bygen).length, 'p')]
    case 's03': return [['noop']]   // 12/17 사용자: 방송 화면 띠 위 ZONE 단추를 모두 뺌 (기능 들어가는 길 = My Point)
    case 's04': return [['nmic', 'resume'], ['watch', 'sched'], ['all'], homeOrder(st).map(k => 'z' + k), ['svgo']]   // 12/15: 이어보기 = 검색창 왼쪽, 아래 띠 = 저장한 정보
    case 's05': { const r = schedRows(st); return [r.some(x => x[2]) ? ['undo5', 'watch'] : ['watch'], ...r.slice(1, 5).map((_, i) => ['l' + (i + 1)])] }
    case 's07': return st.s07p ? [['p7']] : [st.auto ? ['keep', 'skip7'] : ['keep'], ['deeper', 'wider']]
    case 's08': return [['undo', 'apply']]
    case 's09': return [['later', 'add']]
    case 's10': return st.mp && st.mp.preview ? [['pclose']] : mpBare(st, zapi) ? (progZone(st) >= 0 ? [['close'], ['adv']] : [['close']]) : [['kakao', 'save'], ['adv']]
    case 'fx': return fx && st.fx ? fx.fxGrid(st) : [['close']]
    case 's11': return [['make', 'skip']]
    case 's12': return [['o0', 'o1', 'o2']]
    case 'sub': return [['go', 'later']]
    case 'mpp': { const ids = new Set(((st.plus && st.plus.view && st.plus.view.acts) || [{ id: 'p0' }, { id: 'p1' }]).map(a => a.id)); return [['tv', 'send'], ['k0', 'k1', 'k2', 'p2'], ['j0', 'j1', 'j2', ...(ids.has('p0') ? ['p0'] : [])], ids.has('p1') ? ['p1'] : []].filter(r => r.length) }   // My Point+ 결과 (pages/PlusPage): 고르는 칸 + 제휴 랜딩 p2
    case 's13': return s13New(st) ? [['tv', 'thinq'], ['trip']] : st.prem && st.prem.kind === 'food' ? [['thinq', 'tv']] : [['thinq'], ['tv']]   // 요리 결과 = 버튼 가로 → ◀▶ (12/16 사용자)   // 피그마 07.3 (여행): 위 버튼 가로 + 여행 상품 보기
    case 'sv': { const v = svView(st, null, mpPlace, mpHead), sub = st.pass && st.pass.sub; return [['more'], ['tz', 'sort'], ...v.list.map((_, i) => (i ? ['i' + i] : v.cur && v.cur.plan ? ['i0', 'plan'] : ['i0'])), ...(sub ? [] : [['lock']])] }   // tz = 펼침 목록(ZONE 이름 · 기능), lock = 무료 2칸 아래 잠금
    default: return [['noop']]
  }
}

// 12/16 사용자: 생각 중 문구도 질문에 맞게 여러 개 (늘 '찾고 있어요…' 한 줄이면 기계 같음). 같은 말이면 같은 문구 (깜빡임 X)
const THINK: [RegExp, string[]][] = [
  [/어디|장소|곳|동네|나라/, ['어디인지 찾아보고 있어요…', '화면 속 장소를 살펴보는 중이에요…', '지도에서 찾아보고 있어요…']],
  [/음식|요리|레시피|뭐 먹|만드/, ['무슨 음식인지 살펴보고 있어요…', '요리 이름을 찾아보는 중이에요…', '재료랑 요리법을 알아보고 있어요…']],
  [/누구|가수|배우|사람|출연/, ['누구신지 찾아보고 있어요…', '출연하신 분을 알아보는 중이에요…']],
  [/노래|곡|음악/, ['무슨 노래인지 알아보고 있어요…', '곡 이름을 찾아보는 중이에요…']],
  [/공연|콘서트|예매/, ['공연 일정을 살펴보고 있어요…', '가까운 공연을 찾아보는 중이에요…']],
  [/동물|강아지|고양이|새|물고기/, ['어떤 동물인지 살펴보고 있어요…', '동물 이름을 찾아보는 중이에요…']],
  [/날씨|비|눈|기온|미세/, ['오늘 날씨를 알아보고 있어요…', '바깥 날씨를 확인하는 중이에요…']],
  [/언제|몇 시|시간|끝나/, ['방송 시간을 확인하고 있어요…', '편성표를 살펴보는 중이에요…']],
]
const THINK_ANY = ['잠깐만요, 알아보고 있어요…', '말씀하신 걸 찾아보는 중이에요…', '조금만 기다려 주세요, 확인하고 있어요…', '좋은 질문이에요. 알아보고 있어요…']
export function thinkLine(text = '') {
  const t = String(text), l = (THINK.find(([re]) => re.test(t)) || [null, THINK_ANY])[1]
  let h = 0; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return l[h % l.length]
}
// 12/16 사용자: TV 대답은 '~했습니다'·'~랍니다' 말고 '~했어요'처럼 자연스럽게. 서버·AI 가 만든 글 끝말만 바꿈 (녹음된 문장은 이미 ~요라 그대로)
const YO: [RegExp, string][] = [
  [/있습니다/g, '있어요'], [/없습니다/g, '없어요'], [/했습니다/g, '했어요'], [/됐습니다|되었습니다/g, '됐어요'], [/였습니다/g, '였어요'],
  [/었습니다/g, '었어요'], [/았습니다/g, '았어요'], [/겠습니다/g, '게요'], [/합니다/g, '해요'], [/됩니다/g, '돼요'], [/랍니다/g, '래요'],
  [/줍니다/g, '줘요'], [/옵니다/g, '와요'], [/집니다/g, '져요'], [/갑니다/g, '가요'], [/납니다/g, '나요'], [/봅니다/g, '봐요'],
  [/드립니다/g, '드려요'], [/입니다/g, '이에요'], [/습니다/g, '어요'], [/ㅂ니다/g, '요'],
]
export function yoStyle(text = '') {
  let t = String(text); for (const [re, to] of YO) t = t.replace(re, to)
  return t.replace(/([가-힣])이에요/g, (m, c) => ((c.charCodeAt(0) - 0xAC00) % 28 ? m : c + '예요'))   // 받침 없으면 '~예요'
}

// 12/17 사용자: My Point 답은 질문에 대한 직접 답이 무조건 먼저, '○○ 프로그램이에요'·'지금 보시는 건 ○○'·'대신 영상' 같은 방송 설명은 뒤로.
// 문장 순서만 바꿈 (내용은 그대로): 방송 설명 문장 = 뒤, 나머지 = 원래 순서대로 앞. 방송 설명뿐이면 그대로
const PROG_SENT = /프로그램이에요|프로그램입니다|지금 보시는 건|(재방송|생방송|본방송|방송)이에요\.?$|방송 대신 비슷한 영상/
export function answerSentences(text = '') {
  const xs = (String(text).match(/[^.?!]+[.?!]*/g) || []).map(x => x.trim()).filter(Boolean)
  const lead = xs.filter(x => !PROG_SENT.test(x)), tail = xs.filter(x => PROG_SENT.test(x))
  return lead.length ? [...lead, ...tail] : xs
}
export const answerFirst = (text = '') => answerSentences(text).join(' ')

// 12/16 사용자: "이런 거 더 보여줘"·취향 더하기·넓히기를 반영하면 오늘의 편성표에서도 바뀐 게 바로 보여야 함
// → 반영한 ZONE 의 새 방송을 하루표 같은 시각에 끼움(겹치는 칸을 대신함). [시각, 이름, 새로 추가, 원래 방송, 'HH:MM – HH:MM']
// 지금 방송 + 이어서 4칸. 새 방송이 4칸 밖이면 뒤쪽 보통 칸을 빼고 새 방송을 보여 줌 (시각 순서는 그대로)
export type SchedRow = [string, string, boolean, string, string]
const hm = t => String(t).slice(11, 16)
export function schedRows(st): SchedRow[] {
  const adds = Object.entries(st.applied || {}).filter(([, d]) => d) as [string, string][]
  let rows: (SchedRow & { k?: string })[]
  if (ENG.plan && ENG.day) {
    const day = ENG.day.slice(ENG.now).filter(x => x.source !== 'ad').map(x => ({ x, isNew: false, was: '' }))
    adds.forEach(([zi, d]) => {
      const t = ZONES[+zi] && ZONES[+zi].eng && ZONES[+zi].eng[d]
      ;((t && t.items) || []).filter(x => x.changed && x.source !== 'ad').slice(0, 3).forEach(x => {
        if (!day.length || day.some(y => y.x.title === x.title)) return
        // 12/17 사용자: 지금 다른 채널에서 하는 고른 쪽 방송 = 지금 칸을 바꿈 (고르자마자 그 채널로)
        const at = engAt()
        if (at && String(x.start) <= at && at < String(x.end)) { if (!day[0].isNew) day[0] = { x, isNew: true, was: engShort(day[0].x.title) }; return }
        if (String(day[0].x.end) > String(x.start)) return   // 지난 칸은 그대로
        const hit = day.find((y, i) => i > 0 && !y.isNew && String(y.x.start) < String(x.end) && String(y.x.end) > String(x.start))
        day.push({ x, isNew: true, was: hit ? engShort(hit.x.title) : '' })
      })
    })
    // 12/17 회사 PC 실측: 새 칸과 원래 칸이 겹치거나(10:20–10:40 뒤 10:35 시작) 겹친 칸을 통째로 빼서 빈 시간(11:10–12:00)이 생김
    // → 새 칸 시간은 그대로, 원래 칸은 새 칸에 가린 부분만 잘라 냄 (남는 앞·뒤 토막이 5분 이상이면 그 시각부터 이어서 보여 줌)
    const news = day.filter(y => y.isNew), MIN = 5 * 60000, ms = v => Date.parse(String(v).replace(' ', 'T'))
    const iso = (t: number) => { const d = new Date(t), z = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}` }
    const cut = day.filter(y => !y.isNew).flatMap(y => {
      let segs = [[ms(y.x.start), ms(y.x.end)]]
      news.forEach(({ x }) => { const a = ms(x.start), b = ms(x.end); segs = segs.flatMap(([s0, e0]) => b <= s0 || a >= e0 ? [[s0, e0]] : [[s0, a], [b, e0]].filter(([p, q]) => q - p >= MIN)) })
      return segs.map(([s0, e0]) => s0 === ms(y.x.start) && e0 === ms(y.x.end) ? y : { ...y, x: { ...y.x, start: iso(s0), end: iso(e0) } })
    })
    // 12/17 녹화: 취향 고른 뒤 '15:23–16:23' 다음 칸이 '15:15–15:48' (겹침). 시각 글자 모양이 달라('T'·빈칸) 글자 순 정렬이 틀리고,
    // 새 칸끼리 겹치는 건 안 자름 → 숫자 시각으로 정렬하고, 지금 칸을 맨 앞에 둔 뒤 앞 칸 끝보다 먼저 시작하는 칸은 그 끝부터(5분 안 남으면 뺌)
    const head = day[0], all = [...news, ...cut].sort((a, b) => ms(a.x.start) - ms(b.x.start))
    const hi = all.findIndex(y => y === head || (y.isNew === head.isNew && y.x.title === head.x.title))
    const ordered = hi > 0 ? [all[hi], ...all.slice(0, hi), ...all.slice(hi + 1)] : all
    let last = -Infinity
    const swept = ordered.flatMap((y, i) => {
      const a = ms(y.x.start), b = ms(y.x.end)
      if (i > 0 && a < last) { if (b - last < MIN) return []; y = { ...y, x: { ...y.x, start: iso(last) } } }
      last = Math.max(last, b); return [y]
    })
    day.splice(0, day.length, ...swept)
    rows = day.map(({ x, isNew, was }, i) => Object.assign([hm(x.start), engShort(x.title), isNew, was, `${hm(x.start)} – ${hm(x.end)}`] as SchedRow, { k: String(i).padStart(4, '0') }))
  } else {   // 서버 없을 때 예시: 새 방송을 이어서 칸 앞쪽에 끼움
    rows = LIST.map(([t, n], i) => Object.assign([t, n, false, '', ''] as SchedRow, { k: String(i) }))
    let k = 1
    adds.forEach(([, d]) => ((CHANGE[d] && CHANGE[d].items) || []).filter(x => x[1] === '새롭게 추가').forEach(([n]) => {
      if (k < rows.length && !rows.some(r => r[1] === n)) { rows[k] = Object.assign([rows[k][0], n, true, rows[k][1], ''] as SchedRow, { k: rows[k].k }); k++ }
    }))
  }
  const [r0, ...rest] = rows
  const keep = rest.slice(0, 4), more = rest.slice(4).filter(r => r[2])
  while (more.length) { const j = keep.map(r => r[2]).lastIndexOf(false); if (j < 0) break; keep.splice(j, 1); keep.push(more.shift()) }
  keep.sort((a, b) => String(a.k).localeCompare(String(b.k)))
  return r0 ? [r0, ...keep].map(r => [r[0], r[1], r[2], r[3], r[4]] as SchedRow) : []
}
