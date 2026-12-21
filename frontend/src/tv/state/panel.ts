// 화면 위에 얹는 판: 나의 ZONE 드로어(피그마 04 · 04.4) · 말로 새 ZONE 만들기(04.1~04.3) · 홈 말로 찾기.
// 옛 확인 화면 flows.js 의 openPanel · drawer* · make* · search* 를 옮긴 것 (그림은 screens/Panel.jsx).
// 판이 열려 있으면 그리드 = 판의 포커스 줄, 방향키·확인·뒤로는 여기서 받음. 판 밖 칸은 눌러도 안 먹음.
import { COPY,NEWZONE,PART_IMG,PART_ITEMS,PG,ZONES } from '../data/demo.ts'
import { HOME_DEF } from '../data/setup.ts'
import { ENG,engItems,engLearn } from './eng.ts'
import { enc,engShort } from './server.ts'
import { zoneShown } from './selectors.ts'

const eul = w => { const context = String(w).replace(/[^가-힣]+$/, '').slice(-1).charCodeAt(0); return (context - 0xAC00) % 28 ? '을' : '를' }
const eun = w => (eul(w) === '을' ? '은' : '는')
const hm = t => String(t).slice(11, 16)
const mins = x => Math.max(1, Math.round((new Date(x.end).getTime() - new Date(x.start).getTime()) / 60000))
const clean = t => String(t).replace(/^(\[[^\]]*\]\s*)+/, '').trim() || String(t)
const tagsOf = t => String(t || '').split(/\s*[·+]\s*/).filter(Boolean).slice(0, 3)
export const zname = z => z.name.replace(/\s*ZONE$/, '')
const KO = { food: '음식', travel: '여행', memory: '추억', culture: '교양', drama: '드라마', variety: '예능', animal: '동물', love: '연애', sports: '스포츠', exercise: '운동', news: '뉴스' }

export const EXAMPLES = ['80년대 그 시절 노래와 추억의\n드라마를 보고 싶어.', '해외의 맛있는 음식 구경하면서\nTV 여행 떠나고 싶어.',
  '오늘은 지치는 날이라서 잔잔하거나\n조용한 프로그램 보며 쉬고 싶어.', '신나는 공연이나 예능 같이\n기분 좋아지는 방송 보고 싶어.']
// 서버 없이: 화면에 든 이름표(copy.json)와 고정 예시 방송으로 같은 흐름 (낱말 규칙은 서버 wish.py 의 줄임판). 조합 이름표는 커서 쓸 때만 불러옴
const LOCAL_WORDS = { memory: /추억|옛날|그\s*시절|[6-9]0년대|노래|가요|트로트|음악|공연|콘서트/, drama: /드라마|연속극|사극/, variety: /예능|웃|코미디|개그/,
  travel: /여행|풍경|해외|세계|떠나|동네|시장/, food: /음식|요리|맛집|먹|밥상|맛있/, culture: /교양|다큐|역사|취미|배우|배워/, animal: /동물|강아지|고양이/ }
const LOCAL_MOODS: [RegExp, string[]][] = [[/잔잔|조용|차분|쉬고|쉬면서|힐링/, ['travel', 'animal']], [/신나|흥겨|기분\s*좋|즐거운/, ['memory', 'variety']]]
let copyAll = null
// ?raw = 따로 떼어 낸 파일로 (홈 첫 화면 크기에 안 들어가게)
const loadCopy = () => copyAll || (copyAll = import('../../../../backend/app/zone/copy.json?raw').then(m => JSON.parse(m.default)))
export async function localMake(text) {
  const at = {}
  Object.entries(LOCAL_WORDS).forEach(([k, re]) => { const m = re.exec(text); if (m) at[k] = m.index })
  LOCAL_MOODS.forEach(([re, ks]) => { const m = re.exec(text); if (m) ks.forEach((k, i) => { at[k] = Math.min(at[k] ?? 1e9, m.index + 0.1 * (i + 1)) }) })
  const keys = Object.keys(at).sort((a, b) => at[a] - at[b]).slice(0, 3)
  if (!keys.length) return { heard: text, ok: false, say: '어떤 방송이 보고 싶으신지 잘 못 알아들었어요. “옛날 노래랑 드라마 보고 싶어”처럼 한 번 더 말씀해 주세요.' }
  const C = keys.length > 1 ? await loadCopy() : COPY
  const main = keys[0], parts = [...keys].sort(), key = parts.join('+')
  const row = keys.length === 1 ? C.themes[main] : (C.ordered[main + '>' + parts.filter(k => k !== main).join('+')] || C.mixes[key] || { name: keys.map(k => C.themes[k].short).join(' · '), intro: '말씀하신 방송을 한데 모았어요.' })
  const titles = keys.flatMap(k => (PART_ITEMS[k] || []).slice(0, 1).map(x => [x[0], k])).concat((PART_ITEMS[main] || []).slice(1).map(x => [x[0], main])).slice(0, 3)
  return { heard: text, ok: true, local: true, kind: keys.length === 1 ? 'theme' : 'mix', key: keys.length === 1 ? main : key, main, parts, part_names: keys.map(k => C.themes[k].short),
    name: row.name, intro: row.intro, items: [], titles, say: `‘${String(row.name).replace(/\s*ZONE$/, '')}’ ZONE으로 모아 봤어요. 지금 시청하시겠어요?` }
}
// 처음 만든 ZONE 은 ZONES 끝에 붙임 → 새로 열 때(createTv) 지움 (옛 ready 감싸기)
export const dropMade = () => { for (let i = ZONES.length - 1; i >= 0; i--) if (ZONES[i].made) ZONES.splice(i, 1) }

export function makePanel(c) {
  const st = () => c.st()
  let timer = 0, tok = 0
  const open = () => st().panel
  // ── 판 공통 ──
  function openPanel(p) { const s = st(); c.clearTimer(timer); tok++; s.panel = { ...p, at: s.s, backF: s.panel ? s.panel.backF : s.f }; return true }
  function closePanel() { const s = st(), p = s.panel; c.clearTimer(timer); tok++; if (!p) return; s.panel = null; s.f = s.s === 's03' && !s.info ? -1 : p.backF }
  function panelGrid(p) {
    if (p.kind === 'drawer') return [...drawerRows().map(r => r.flatMap(slotIds)), ...(hasSuggest() ? [['zf:sug']] : [])]
    if (p.kind === 'make') return p.step === 1 ? [['zf:mic'], ['zf:x0', 'zf:x1'], ['zf:x2', 'zf:x3']] : p.step === 3 ? [['zf:edit', 'zf:start']] : [['zf:wait']]
    return [['zf:mic'], ...searchRows(p).map(r => [r.id])]
  }
  function moveIn(g, f, k) {
    let r = g.findIndex(row => row.includes(f)); if (r < 0) return g[0][0]
    let col = g[r].indexOf(f)
    if (k === 'ArrowLeft') col = Math.max(0, col - 1)
    if (k === 'ArrowRight') col = Math.min(g[r].length - 1, col + 1)
    if (k === 'ArrowUp' && r > 0) { r--; col = Math.min(col, g[r].length - 1) }
    if (k === 'ArrowDown' && r < g.length - 1) { r++; col = Math.min(col, g[r].length - 1) }
    return g[r][col]
  }

  // ── 나의 ZONE 목록: 추천으로 더한 ZONE · 말로 올리거나 만든 ZONE · 기본 ZONE (홈 앞줄과 같은 순서) ──
  const zoneAt = k => (k === 'new' ? NEWZONE : ZONES[k])
  const mine = () => { const s = st(), base = (ENG.order || HOME_DEF).filter(i => zoneShown(i) && !s.pinned.includes(i) && !s.dropped.includes(i)); return [...(s.added ? ['new'] : []), ...s.pinned, ...base].map(k => ({ k, z: zoneAt(k) })).filter(x => x.z && !x.z.gone).filter((x, i, a) => a.findIndex(y => zname(y.z) === zname(x.z)) === i) }   // 같은 이름은 한 번만
  // 12/15 팀원: 드로어 = ZONE 3칸 + 오른쪽 아래 '새 ZONE 만들기' 고정 (내리지 않아도 보임). 3칸 = 방금 만든 것 → 자주 본 것(시청 기록 분) → 요리·여행 먼저
  const FAV = ['food', 'travel']
  const seen = z => ((ENG.plan && ENG.plan.history) || []).reduce((n, h) => n + ((h.themes || []).some(t => String(z.key || '').split('+').includes(t)) ? h.minutes || 0 : 0), 0)
  const shown = () => mine().map((x, i) => ({ ...x, i, m: x.k === 'new' || x.z.made ? 1e9 : seen(x.z), f: FAV.indexOf(String(x.z.key || '').split('+')[0]) }))
    .sort((a, b) => b.m - a.m || Number(a.f < 0) - Number(b.f < 0) || a.f - b.f || a.i - b.i).slice(0, 3)
  const drawerRows = () => { const slots = [...shown().map(x => String(x.k)), '+'], rows = []; for (let i = 0; i < slots.length; i += 2) rows.push(slots.slice(i, i + 2)); return rows }
  const slotIds = s => (s === '+' ? ['zf:new'] : ['zf:z' + s, 'zf:e' + s, 'zf:d' + s])
  const hasSuggest = () => !st().added && !!NEWZONE

  // ── 드로어 ──
  function openDrawer(badge = '', focus = '') {
    if (c.setup()) return false
    const list = shown()
    openPanel({ kind: 'drawer', f: focus || (list.length ? 'zf:z' + list[0].k : 'zf:new'), badge: badge || '', confirm: null, top: 0 })
    c.api('ZONE 사이드 드로어 = 나의 ZONE(홈 앞줄 · 말로 만든 ZONE) + 새 ZONE 만들기 + 추천 ZONE (목록 = GET /api/zones/{senior_id})')
    return true
  }
  function drawerKey(k) {
    const p = open(), rows = drawerRows(); p.confirm = null
    if (p.f === 'zf:sug') { if (k === 'ArrowUp') p.f = slotIds(rows[rows.length - 1][0])[0]; return }
    const r = rows.findIndex(row => row.some(x => slotIds(x).includes(p.f))); if (r < 0) { p.f = slotIds(rows[0][0])[0]; return }
    // 12/14 사용자: 오른쪽을 누르면 편집·삭제를 거치지 않고 옆 카드(새 ZONE 만들기)로 감.
    // 편집·삭제 = 카드에서 위(칩이 카드 위쪽에 있음), 칩에서 아래 = 그 카드, 칩에서 위 = 윗줄 카드
    const col = rows[r].findIndex(x => slotIds(x).includes(p.f)), ids = slotIds(rows[r][col]), part = ids.indexOf(p.f)
    const card = (rr, cc) => slotIds(rows[rr][Math.max(0, Math.min(cc, rows[rr].length - 1))])[0]
    if (part === 0) {
      if (k === 'ArrowLeft') p.f = card(r, col - 1)
      if (k === 'ArrowRight') p.f = card(r, col + 1)
      if (k === 'ArrowUp') p.f = ids.length > 1 ? ids[1] : r > 0 ? card(r - 1, col) : p.f
    } else {
      if (k === 'ArrowLeft') p.f = part === 2 ? ids[1] : col > 0 ? card(r, col - 1) : p.f
      if (k === 'ArrowRight') p.f = part === 1 ? ids[2] : col < rows[r].length - 1 ? card(r, col + 1) : p.f
      if (k === 'ArrowUp' && r > 0) p.f = card(r - 1, col)
      if (k === 'ArrowDown') { p.f = ids[0]; return }
    }
    if (k === 'ArrowDown') { if (r < rows.length - 1) p.f = card(r + 1, col); else if (hasSuggest()) p.f = 'zf:sug' }
  }
  function drawerAct(id) {
    const p = open(), s = st(), kind = id.slice(3, 4), raw = id.slice(4), k = raw === 'new' ? 'new' : +raw
    if (id === 'zf:new') return openMake(null, true)
    if (id === 'zf:sug') { closePanel(); c.go('s09'); c.api('GET /api/zones/{senior_id} → mix_suggestion (추천 조합 ZONE)'); return }
    const z = zoneAt(k); if (!z) return
    const enter = to => { closePanel(); if (k === 'new') s.zone = 'new'; else { s.zone = null; s.zi = k } c.go(to) }
    if (kind === 'z') { closePanel(); if (k === 'new') s.zone = 'new'; else { s.zone = null; s.zi = k } c.play(z.items[0][0], true); c.api('GET /api/zones/{senior_id}/{ref}?at=… → ZONE 편성 (드로어에서 들어옴)') }
    else if (kind === 'e') {   // 편집: 말로 만든 ZONE = 말로 다시 만들기, 나머지 = 취향 더하기·넓히기
      if (z.made) return openMake(k, true)
      enter('s07'); s.fromZone = false; s.auto = false; s.s07p = null; s.f = Math.max(0, c.grid().flat().indexOf('deeper'))
      c.api("GET /api/zones/{senior_id}/{ref}/taste → 고를 수 있는 세부 주제 (드로어 '편집')")
    } else if (kind === 'd') {   // 삭제: 한 번 더 눌러야 뺌 (잘못 누름 막기). 되돌리는 법을 같이 알림
      const nm = zname(z)
      if (p.confirm !== id) { p.confirm = id; return }
      p.confirm = null
      if (mine().length < 2) { c.say('나의 ZONE이 하나는 있어야 해서 그대로 둘게요.'); return }
      if (k === 'new') { s.added = false; c.say(`‘${nm}’${eul(nm)} 나의 ZONE에서 뺐어요. 아래 추천 ZONE에서 다시 더할 수 있어요.`); c.api('DELETE /api/zones/{senior_id}/zone:{id} → 204 (추천으로 더한 조합 ZONE 빼기)') }
      else if (z.made) { z.gone = true; s.pinned = s.pinned.filter(i => i !== k); c.say(`‘${nm}’${eul(nm)} 나의 ZONE에서 뺐어요. ‘새 ZONE 만들기’로 다시 만들 수 있어요.`); c.api('말로 만든 ZONE 빼기 · 실제 앱은 DELETE /api/zones/{senior_id}/zone:{id}') }
      else if (z.hidden) { s.pinned = s.pinned.filter(i => i !== k); c.say(`‘${nm}’${eul(nm)} 나의 ZONE에서 뺐어요. “${KO[z.key] || nm} 좋아해”라고 말씀하시면 다시 넣어 드려요.`); c.api(`DELETE /api/zones/{senior_id}/theme:${z.key}/show → 숨김 ZONE 을 앞줄에서 내림`) }
      else { s.dropped = [...s.dropped, k]; c.say(`‘${nm}’${eul(nm)} 나의 ZONE에서 뺐어요. “${KO[z.key] || nm} 좋아해”라고 말씀하시면 다시 넣어 드려요.`); c.api(`기본 ZONE ‘${nm}’ 을 홈 앞줄에서 내림 (말로 되돌림)`) }
      const now = shown(); p.f = now.length ? 'zf:z' + now[0].k : 'zf:new'
    }
  }
  function drawerVm() {
    const p = open(), list = shown(), rows = drawerRows(), sug = hasSuggest() ? NEWZONE : null
    const fr = rows.findIndex(row => row.some(x => slotIds(x).includes(p.f)))
    if (fr >= 0) { if (fr < p.top) p.top = fr; if (fr > p.top + 1) p.top = fr - 1 }
    p.top = Math.max(0, Math.min(p.top, rows.length - 2))
    return { kind: 'drawer', top: p.top, toast: p.badge || '', add: 'zf:new',
      zones: list.map(({ k, z }) => { const ids = slotIds(String(k)); return { id: ids[0], name: zname(z), tags: tagsOf(z.theme || z.tile), img: z.img, made: !!z.made, edit: ids[1], del: ids[2], ...(p.confirm === ids[2] ? { badge: '확인을 한 번 더 누르면 빼요' } : {}) } }),
      suggest: !!sug && { id: 'zf:sug', name: zname(sug), tags: tagsOf(sug.theme || sug.tile), desc: sug.line || '', img: sug.img } }
  }

  // ── 말로 새 ZONE 만들기 ──
  function openMake(replace, fromDrawer) {
    if (c.setup()) return false
    return openPanel({ kind: 'make', step: 1, f: 'zf:mic', replace: replace == null ? null : replace, fromDrawer: !!fromDrawer, heard: '', r: null })
  }
  function makeHear(text) {
    const p = open(); if (!p || p.kind !== 'make') return
    text = String(text).replace(/\s*\n\s*/g, ' ').trim()
    const my = ++tok, t0 = Date.now(); p.step = 2; p.f = 'zf:wait'; p.heard = text; p.r = null; st().toast = ''; c.emit()
    const done = r => {
      const wait = Math.max(0, 900 - (Date.now() - t0))   // 살펴보는 화면이 너무 빨리 지나가지 않게
      c.setTimer(() => {
        if (my !== tok || open() !== p) return
        if (!r.ok) { p.step = 1; p.f = 'zf:mic' } else { (r.items || []).forEach(x => { if (!r.local) engLearn(x) }); p.r = r; p.step = 3; p.f = 'zf:start' }
        if (r.ok) st().toast = ''; else c.say(r.say)
        c.reply({ heard: text, status: r.ok ? 'confirm' : 'guide', say: r.say }); c.emit()
      }, wait)
    }
    if (!c.zapi) { c.api('서버 없이 연 화면: 이름표(COPY)와 고정 예시 방송으로 미리보기'); return localMake(text).then(done) }
    c.api(`POST /api/zones/${c.zapi}/tv/make {text:'${text}'} → 주제 고르기 · 그날 편성에서 방송 고르는 중…`)
    c.fetchJson(`/api/zones/${enc(c.zapi)}/tv/make`, { method: 'POST', body: { ...c.engReq(), text } }).then(r => {
      c.api(`POST /api/zones/${c.zapi}/tv/make {text:'${text}'} → ${r.ok ? `${r.kind} ${r.key} (주 ${r.main}) · ‘${r.name}’ · 방송 ${r.items.length}칸 · ${r.via}` : '못 알아들음 → 다시 묻기'}`)
      done(r)
    }).catch(e => { c.api(`POST …/tv/make 실패: ${e.message}`); done({ heard: text, ok: false, say: '지금은 ZONE을 만들지 못했어요. 한 번 더 말씀해 주시거나, 홈의 ZONE 중에서 골라 보세요.' }) })
  }
  const previewItems = r => (r.local ? r.titles.map(([t, k]) => ({ title: t, genre: KO[k] || '', min: 0, img: (PG[t] || {}).img || 'village' }))
    : r.items.filter(x => x.source !== 'ad').slice(0, 3).map(x => { const n = engShort(x.title); return { title: clean(x.title), genre: (x.genres || [])[0] || KO[(x.themes || [])[0]] || '', min: mins(x), img: (PG[n] || {}).img || 'village' } }))
  function addMade(r) {   // 미리보기에서 '지금 시청하기' → 나의 ZONE 맨 앞. 돌려주는 값 = ZONES 번호
    const s = st()
    if (r.kind === 'theme') {   // 주제 하나 = 그 주제 ZONE 을 앞줄 맨 앞으로 (숨김 ZONE 이면 꺼냄)
      const zi = ZONES.findIndex(z => z.key === r.key && !z.made); if (zi < 0) return -1
      s.dropped = s.dropped.filter(i => i !== zi); s.pinned = [zi, ...s.pinned.filter(i => i !== zi)]
      if (r.items.length) { ZONES[zi].items = engItems(r.items); if (!ZONES[zi].eng) ZONES[zi].eng = { key: r.key, items: r.items, deeper: null, wider: null }; delete ZONES[zi].sample }
      if (ZONES[zi].hidden && !(s.called || []).includes(zi)) { s.called = [...(s.called || []), zi]; c.engStart() }
      return zi
    }
    // 12/14 사용자: 같은 이름 ZONE 이 여러 개 생기면 안 됨 → 이미 있는 ZONE(같은 조합이나 같은 이름)이면 새로 안 만들고 그 ZONE 을 맨 앞으로
    const same = ZONES.findIndex(z => !z.gone && (z.made && z.key === r.key || zname(z) === zname(r)))
    if (same >= 0) {
      const z = ZONES[same]
      if (z.made && !r.local && r.items.length) { const e = { key: r.key, items: r.items, deeper: null, wider: null }; z.items = engItems(r.items); z.eng = z.madeEng = e; delete z.sample }
      s.dropped = s.dropped.filter(i => i !== same); s.pinned = [same, ...s.pinned.filter(i => i !== same)]; r.dup = true
      return same
    }
    const order = [r.main, ...r.parts.filter(k => k !== r.main)], eng = r.local ? null : { key: r.key, items: r.items, deeper: null, wider: null }
    const items = r.local ? r.titles.map(([t], i) => [t, ['지금 방송 · 10:00', '다음 방송 · 11:00', '이어서 · 12:00'][i] || '이어서']) : engItems(r.items)
    ZONES.push({ name: r.name, tile: r.part_names.join(' + '), img: PART_IMG[order[0]] || 'village', hero: PART_IMG[order[1] || order[0]] || 'village', theme: r.part_names.join(' · '),
      personal: '말씀하신 취향으로 만든 ZONE', key: r.key, line: r.intro, items, eng, madeEng: eng, made: true, hidden: true, heard: r.heard, ...(r.local ? { sample: 1 } : {}) })
    const zi = ZONES.length - 1; s.pinned = [zi, ...s.pinned.filter(i => i !== zi)]
    return zi
  }
  function makeStart() {
    const p = open(), r = p && p.r; if (!r) return
    const s = st(), old = p.replace
    if (old != null && ZONES[old] && ZONES[old].made) { ZONES[old].gone = true; s.pinned = s.pinned.filter(i => i !== old) }
    const zi = addMade(r); if (zi < 0) { c.say('지금은 그 ZONE을 열지 못했어요.'); return }
    const nm = zname(ZONES[zi])
    openDrawer(r.dup ? '이미 있는 ZONE이에요' : '새 ZONE을 만들었어요!', 'zf:z' + zi)
    c.say(r.dup ? `‘${nm}’${eul(nm)} 이미 나의 ZONE에 있어서 맨 앞으로 올렸어요. 곧 방송을 틀어 드려요.` : `‘${nm}’${eul(nm)} 나의 ZONE에 넣었어요. 곧 방송을 틀어 드려요.`)
    c.api(r.kind === 'mix' ? `새 ZONE ‘${r.name}’ (${r.key}, 주 ${r.main}) → 나의 ZONE 맨 앞 · 실제 앱은 POST /api/zones/{senior_id}/mix {key:'${r.main}>${r.parts.filter(k => k !== r.main).join('+')}'}`
      : `주제 하나 → ‘${nm}’ ZONE 을 나의 ZONE 맨 앞으로 · POST /api/zones/{senior_id}/theme:${r.key}/show`)
    const panel = open()   // '지금 시청하기' = 완료 화면(04.4)을 잠깐 보여 주고 바로 방송. 그 사이 리모컨을 누르면 드로어에 머묾
    timer = c.setTimer(() => { if (open() !== panel || panel.touched) return; closePanel(); c.zonePlay(zi); c.emit() }, 4000)
  }
  function makeAct(id) {
    const p = open()
    if (id === 'zf:mic') { c.say('리모컨의 마이크 버튼을 누르고 말씀해 주세요. 아래 문장을 골라도 돼요.'); return }
    if (/^zf:x\d$/.test(id)) return makeHear(EXAMPLES[+id.slice(4)])
    if (id === 'zf:edit') { p.step = 1; p.f = 'zf:mic'; c.say('어떻게 바꿀지 다시 말씀해 주세요.'); return }
    if (id === 'zf:start') return makeStart()
  }
  function makeBack() {
    const p = open(); tok++
    if (p.step !== 1) { p.step = 1; p.f = 'zf:mic'; return }
    if (p.fromDrawer) openDrawer('', 'zf:new'); else closePanel()
  }
  function makeVoice(text) {   // 만들기 판이 열려 있을 때 들은 말 = 만들 말
    const p = open(), t = text.replace(/[\s.?!~]/g, '')
    if (/^(취소|닫아|그만|됐어|안할래|안해|나가)/.test(t)) { if (p.fromDrawer) openDrawer('', 'zf:new'); else closePanel(); c.say('알겠어요. 그만둘게요.'); c.reply({ heard: text, status: 'cancel', say: '알겠어요. 그만둘게요.' }); return }
    if (p.step === 3 && /^(응|어|예|네|그래|좋아|맞아|시작|틀어|지금시청|이걸로|볼래|보자)/.test(t)) { makeStart(); c.reply({ heard: text, status: 'do', say: st().toast }); return }
    if (p.step === 3 && /^(수정|다시|바꿔|아니|말고)/.test(t) && t.length <= 6) { makeAct('zf:edit'); c.reply({ heard: text, status: 'confirm', say: st().toast }); return }
    makeHear(text)
  }
  function makeVm() {
    const p = open(), old = p.replace != null ? ZONES[p.replace] : null, remake = old ? zname(old) : ''
    if (p.step === 1) return { kind: 'make', step: 1, remake, mic: 'zf:mic', examples: EXAMPLES.map((t, i) => ({ id: 'zf:x' + i, text: t })), note: st().toast || '' }
    if (p.step === 2) return { kind: 'make', step: 2, remake, heard: p.heard }
    return { kind: 'make', step: 3, remake, name: String(p.r.name).replace(/\s*ZONE$/, ''), intro: p.r.intro, items: previewItems(p.r), edit: 'zf:edit', watch: 'zf:start' }
  }

  // ── 홈 말로 찾기 ──
  function openSearch(q = '', spoken = false) {
    if (c.setup()) return false
    openPanel({ kind: 'search', f: 'zf:mic', q: '', items: [], zones: [], loading: false })
    if (q) searchRun(q, spoken)
    return true
  }
  // 이렇게 말해 보세요: 지금 하는 방송 이름 하나 + 가요무대 · 동물
  const searchHints = () => { const now = ENG.plan ? ENG.plan.channels.filter(x => x.now).map(x => clean(x.now.title)) : []; return [...new Set([...now.filter(t => t.length <= 12).slice(0, 1), '가요무대', '동물'])].slice(0, 3) }
  const isNow = x => x.source === 'youtube' || x.source === 'lgch' || !x.start || !ENG.plan || !ENG.plan.at || x.start <= ENG.plan.at
  function searchRows(p) {   // 방송 → 그 주제 ZONE → (아무것도 없으면) 이렇게 말해 보세요. 한 판에 네 줄
    if (p.loading) return []
    const rows = p.items.slice(0, p.zones.length ? 3 : 4).map((x, i) => {
      const n = x.local ? x.title : engShort(x.title), now = isNow(x), stn = ENG.station[x.channel_id] || ''
      return { id: 'zf:s' + i, title: clean(x.title), img: (PG[n] || {}).img || 'village',
        sub: x.local ? (PG[n] || {}).sub || '' : [x.source === 'youtube' ? '유튜브 영상' : x.source === 'lgch' ? 'LG 채널' : now ? '지금 방송' : `오늘 ${hm(x.start)}`, [x.channel_number ? x.channel_number + '번' : '', stn].filter(Boolean).join(' '), (x.genres || [])[0]].filter(Boolean).join(' · ') }
    })
    p.zones.slice(0, 4 - rows.length).forEach((k, i) => { const z = ZONES.find(y => y.key === k && !y.made); rows.push({ id: 'zf:t' + i, title: `${zname(z)} ZONE`, sub: `${KO[k] || ''} 방송을 모아 둔 ZONE 열기`, img: z.img }) })
    if (!rows.length) searchHints().forEach((t, i) => rows.push({ id: 'zf:q' + i, title: `“${t} 찾아 줘”`, sub: '이렇게 말씀해 보세요 · 확인을 누르면 이 말로 찾아요', img: (PG[t] || {}).img || 'vinyl' }))
    return rows
  }
  function searchRun(q, _spoken = false) {
    const p = open(); if (!p || p.kind !== 'search') return
    const my = ++tok; p.loading = true; p.q = q; p.items = []; p.zones = []; p.f = 'zf:mic'; st().toast = ''; c.emit()
    const done = r => {
      if (my !== tok || open() !== p) return
      ;(r.items || []).forEach(x => { if (!x.local) engLearn(x) }); p.items = r.items || []; p.zones = (r.zones || []).filter(k => ZONES.some(z => z.key === k && !z.made)); p.loading = false
      const rows = searchRows(p); p.f = rows.length && !rows[0].id.startsWith('zf:q') ? rows[0].id : 'zf:mic'
      st().toast = ''; c.reply({ heard: q, status: 'do', say: r.say }); c.emit()
    }
    if (!c.zapi) {   // 서버 없이: 화면이 아는 방송 이름에서만
      const t = q.replace(/\s/g, ''), hit = Object.keys(PG).filter(n => n.replace(/\s/g, '').includes(t)).slice(0, 4)
      return done({ items: hit.map(n => ({ title: n, local: true })), zones: [], say: hit.length ? `‘${q}’ 방송 ${hit.length}개를 찾았어요.` : `‘${q}’ 방송을 찾지 못했어요.` })
    }
    c.fetchJson(`/api/zones/${enc(c.zapi)}/tv/search`, { method: 'POST', body: { ...c.engReq(), q } }).then(r => {
      c.api(`POST /api/zones/${c.zapi}/tv/search {q:'${q}'} → 방송 ${r.items.length}개${r.zones.length ? ' · ZONE ' + r.zones.join(',') : ''} (오늘 편성표 제목·출연자에서만)`); done(r)
    }).catch(() => done({ items: [], zones: [], say: '지금은 찾아 드리지 못했어요. 방송 이름을 한 번 더 말씀해 주시거나, “편성표 보여줘”라고 해 보세요.' }))
  }
  function searchAct(id) {
    const p = open(), i = +id.slice(4)
    if (id === 'zf:mic') { c.say('리모컨의 마이크 버튼을 누르고 찾으실 방송을 말씀해 주세요.'); return }
    if (id.startsWith('zf:q')) return searchRun(searchHints()[i], false)
    if (id.startsWith('zf:t')) { const k = p.zones[i]; closePanel(); c.openZone(k); return }
    if (id.startsWith('zf:s')) {
      const x = p.items[i]; if (!x) return
      const n = x.local ? x.title : engShort(x.title), t = clean(x.title)
      if (!isNow(x)) { c.say(`‘${t}’${eun(t)} 오늘 ${hm(x.start)}에 ${x.channel_number ? x.channel_number + '번에서 ' : ''}해요. 그때 다시 찾아 주세요.`); return }
      closePanel(); c.play(n, false); c.say(`‘${t}’${eul(t)} 틀어 드릴게요.`)
      c.api(`찾은 방송 재생 → ${x.channel_number ? x.channel_number + '번 ' : ''}${t}`)
    }
  }
  const searchVm = () => { const p = open(); return { kind: 'search', q: p.q, mic: 'zf:mic', loading: p.loading, results: searchRows(p) } }

  // ── 리모컨 · 말 ──
  // 판이 열려 있으면 여기서 받음. true = 받음
  function key(k) {
    const p = open(); if (!p) return false
    p.touched = true; st().toast = ''
    if (k === 'Home') { closePanel(); return false }   // 홈은 원래 길도 감
    if (k === 'Escape') { if (p.kind === 'make') makeBack(); else closePanel(); return true }
    if (k === 'Enter') { act(p.f); return true }
    if (p.kind === 'drawer') drawerKey(k); else p.f = moveIn(panelGrid(p), p.f, k)
    return true
  }
  function act(id) {
    const p = open(); id = String(id == null ? '' : id)
    if (!id.startsWith('zf:')) return   // 판 뒤쪽 화면은 누르지 못함
    p.touched = true; st().toast = ''; p.f = id
    if (p.kind === 'drawer') drawerAct(id); else if (p.kind === 'make') makeAct(id); else searchAct(id)
  }
  // 말: true = 판이 받음 (만들기·찾기 판의 말 · 닫기 말)
  function voice(text) {
    const p = open(); if (!p) return false
    const t = text.replace(/[\s.?!~]/g, '')
    if (p.kind === 'make') { makeVoice(text); return true }
    if (p.kind === 'search' && !/^(닫아|닫기|취소|그만|뒤로|나가|홈)/.test(t)) {
      searchRun(text.replace(/\s*(을|를|좀)?\s*(찾아|검색)\s*(해)?\s*(줘|주세요|봐|줄래|줘요)?[.?!]*\s*$/, '').trim() || text, true); return true
    }
    if (/^(닫아|닫기|취소|그만|뒤로|나가)/.test(t)) { closePanel(); c.say('닫았어요.'); c.reply({ heard: text, status: 'do', say: '닫았어요.' }); return true }
    closePanel(); return false
  }
  // 그리기 전에: 다른 화면으로 넘어갔으면 판을 닫고, 판 포커스를 화면 포커스 번호에 맞춤
  function sync(setup) {
    const s = st(), p = s.panel; if (!p) return
    if (setup || s.s !== p.at) { c.clearTimer(timer); tok++; s.panel = null; return }
    const flat = panelGrid(p).flat(); if (!flat.includes(p.f)) p.f = flat[0]; s.f = flat.indexOf(p.f)
  }
  const vm = () => { const p = open(); return p ? { drawer: drawerVm, make: makeVm, search: searchVm }[p.kind]() : null }
  return { open, openDrawer, openMake, openSearch, closePanel, panelGrid, key, act, voice, sync, vm, mine }
}
