// 이용권 선택과 맞춤 서비스 결과를 관리한다. 결제·가전 제어는 기존 시연 동작 그대로다.
import { mpDish,mpPlace } from './selectors.ts'
import { SV_FREE } from './saved.ts'
import type { makeZf } from './server.ts'
import { enc } from './server.ts'
import { absPic } from '../data/pics.ts'
import { photoOf } from '../lib/premium-view.ts'
import type { TvSnapshot } from './types.ts'

export const AD_SEC = 3
// 12/18 사용자: 쌓인 수고 보여 주기 = 이번 달 본 광고 횟수(이 TV에 기억). 이용 방법 고르기(12) '무료로 체험하기' 밑에만 보임
const adKey = () => { const d = new Date(); return `tz_ad_${d.getFullYear()}-${d.getMonth() + 1}` }
export const adCount = () => { try { return +(localStorage.getItem(adKey()) || 0) } catch { return 0 } }
const adAdd = () => { const n = adCount() + 1; try { localStorage.setItem(adKey(), String(n)) } catch { /* 기억 못 해도 그대로 */ } return n }
// 12/21 사용자: 광고 1편 = 1회, 하루 3번까지 (이 TV에 기억, 날짜가 바뀌면 다시 3번). 다 쓰면 그날은 이용권·구독만
export const AD_DAILY = 3
const dayKey = () => { const d = new Date(); return `tz_adday_${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` }
const dayUsed = () => { try { return +(localStorage.getItem(dayKey()) || 0) } catch { return 0 } }
export const adLeft = () => Math.max(0, AD_DAILY - dayUsed())
export const dayAdd = () => { try { localStorage.setItem(dayKey(), String(dayUsed() + 1)) } catch { /* 기억 못 해도 그대로 */ } }
// 12/21 사용자: 광고 보고 한 번 쓴 기능은 24시간 동안 광고 없이 바로 (이 TV에 기억, 횟수는 안 깎임)
const MAKE_LABEL = 'AI 맞춤 서비스'   // 11→12 길(광고 후 바로 13)의 기능 이름
const FREE_MS = 24 * 60 * 60 * 1000
const freeKey = (label: string) => `tz_adfree_${label}`
const freeOpen = (label: string) => { try { return Date.now() - +(localStorage.getItem(freeKey(label)) || 0) < FREE_MS } catch { return false } }
const freeSet = (label: string) => { try { localStorage.setItem(freeKey(label), String(Date.now())) } catch { /* 기억 못 해도 그대로 */ } }
// 구독 권하기는 결과가 나온 직후에만, 이번 달 5번째 광고 때 딱 한 번 (자주 띄우면 짜증 — 사용자)
export const AD_PITCH_AT = 5

interface PremiumContext {
  readonly state: TvSnapshot
  lastApi: string
  zapi: string | null
  zf: ReturnType<typeof makeZf>
  say(text: string): void
  emit(): void
  go(screen: string, focus?: number): void
  grid(): string[][]
  buddySend(title: string, text: string, card?: unknown): unknown
  setTimer: typeof setTimeout
}

export function createPremiumController(context: PremiumContext) {
  const { zapi, zf, say, emit, go, grid, buddySend, setTimer } = context
  const tripCache = {}
  const tripRequest = pl => ({ place: pl.name, region: pl.region || '', sights: (pl.sights || []).slice(0, 5) })
  function loadTrip(pl) { const k = pl.name + '|' + (pl.region || ''); return tripCache[k] || (tripCache[k] = zf('trip', { method: 'POST', body: tripRequest(pl) }).catch(() => { delete tripCache[k]; return null })) }
  function prefetchTrips(pls) { if (zapi) pls.forEach(pl => pl && pl.name && loadTrip(pl)) }
  // 홈·ZONE 화면에 들어오면 ZONE 기능이 쓸 읽기 답을 미리 받아 둠 (1분 기억) → 기능 버튼을 누르면 바로
  // ── 유료 기능 문 (12/11 사용자: 보내기는 무료, '스마트 가전으로 요리하기'·'여행 계획 짜기'는 유료) ──
  // 광고 1편 = 1번 · 1회 이용권 = 1번 · ZONE+ 구독 = 계속. 결제는 시연용 가짜 (flows.js PAY)
  function gate(label, run) {
    if (context.state.pass.sub) { context.lastApi = `유료 기능 ‘${label}’ → ZONE+ 구독 중이라 바로`; return run() }
    if (freeOpen(label)) { context.lastApi = `유료 기능 ‘${label}’ → 광고 보고 쓴 지 24시간 안이라 바로`; return run() }
    if (context.state.pass.free > 0) { context.state.pass.free--; context.lastApi = `유료 기능 ‘${label}’ → 받아 둔 이용권 1장 씀 (남은 ${context.state.pass.free}장)`; return run() }
    context.state.gate = { from: context.state.s, f: context.state.f, label, run }; go('s12')
    context.lastApi = `유료 기능 ‘${label}’ → 이용 방법 선택 (광고 1편 = 1번 · 1회 이용권 = 1번 · ZONE+ 구독 = 계속, 결제 없음)`
  }
  function finishGate(msg) { const g = context.state.gate; if (!g) return; context.state.gate = null; context.state.s = g.from; context.state.f = g.f; if (msg) say(msg); g.run() }
  function handleGateAction(id) {
    if (id === 'o0') {
      if (!adLeft()) return   // 오늘 3번 다 씀 → 광고 길 막힘, 이용권·구독만
      context.state.s = 'ad'; context.state.ad = AD_SEC
      const t = () => { if (context.state.s !== 'ad' || !context.state.gate) return; if (context.state.ad <= 0) { const n = adAdd(); dayAdd(); if (context.state.gate) freeSet(context.state.gate.label); finishGate('광고를 다 보셨어요. 한 번 쓸 수 있어요.'); emit(); if (n === AD_PITCH_AT) setTimer(() => { if (!context.state.pass.sub) { say(`이번 달 광고를 ${n}번 보셨어요. ZONE+를 구독하시면 광고 없이 바로 쓰고, 담은 것도 계속 쌓여요.`); emit() } }, 6000); return } emit(); setTimer(() => { context.state.ad--; t() }, 1000) }
      return t()
    }
    if (id === 'o2') context.state.pass.sub = true
    finishGate(id === 'o1' ? '시연: 결제 없이 1회 이용권을 드렸어요.' : '시연: ZONE+ 구독으로 계속 쓸 수 있어요.')
  }
  // 광고 보는 중(게이트 없이 11 → 12 에서 고른 길): 3초 뒤 13
  function tickAd() { if (context.state.s !== 'ad') return; if (context.state.ad <= 0) { dayAdd(); freeSet(MAKE_LABEL); context.state.s = 's13'; context.state.f = 0; emit(); return } emit(); setTimer(() => { context.state.ad--; tickAd() }, 1000) }
  // ── AI 맞춤 서비스 (My Point 10 → 11 → 12 → 13). 결과는 지어내지 않음: 여행 = 담기 + 가까운 순서(…/outing), 음식 = 일반 요리법(…/recipe) ──
  function openPremium() {
    const place = mpPlace(context.state), dish = mpDish(context.state); context.state.prem = null
    if (!zapi || !(place || dish)) return false
    context.state.prem = { kind: place ? 'travel' : 'food', place, dish, ep: context.state.mp.ep, result: null, loading: false, sent: null }
    go('s11'); context.lastApi = 'My Point ‘AI 맞춤 서비스’ → 고급 AI 기능 제안 (11)'; return true
  }
  function travelPlan(v) {
    const e = v && v.e, pl = e && (e.places || [])[0]; if (!pl) { say('계획에 넣을 곳이 아직 없어요.'); return }
    context.state.prem = { kind: 'travel', place: pl, dish: null, ep: e, result: null, loading: false, sent: null }; go('s13')
  }
  function loadPremiumResult() {   // 13 에 들어오면 한 번만
    const m = context.state.prem; if (!m || m.result || m.loading) return
    m.loading = true
    const fail = e => { if (context.state.prem !== m) return; m.loading = false; m.result = { error: '지금은 만들지 못했어요. 잠시 뒤에 다시 해 주세요.' }; context.lastApi = `AI 맞춤 서비스 실패: ${e.message}`; emit() }
    if (m.kind === 'travel') {
      const places = (m.ep.places || []).slice(0, 3)
      // 12/15 사용자: 피그마 07.3 처럼 DAY 1·2 시간별 일정이 늘 채워져야 함 → …/trip (AI 일정, 꺼져 있으면 기본 일정). 담기·가까운 순서(…/outing)는 보내는 글에
      const tripP = loadTrip(m.place)
      // 12/18: 저장은 무료 전체 2개까지 → 남은 칸만큼만 담음 (구독이면 다)
      zf('places').then(cur => { const have = new Set(cur.places.map(p => p.name)), room = context.state.pass.sub ? 99 : Math.max(0, SV_FREE - cur.places.length); return places.filter(pl => !have.has(pl.name)).slice(0, room) }).catch(() => [])
        .then(add => Promise.all(add.map(pl => zf('places', { method: 'POST', body: { name: pl.name, program_id: m.ep.program_id } }).catch(() => null))))
        .then(() => Promise.all([zf(`outing${m.place.region ? '?region=' + enc(m.place.region) : ''}`).catch(() => null), tripP])).then(([r, t]) => {
          if (context.state.prem !== m) return
          m.loading = false
          if (t && (t.days || []).length) {
            const one = x => String(x || '').replace(/\n/g, ' ')
            m.result = { title: '여행 계획이 준비됐어요.', name: t.title, note: t.note, shareTitle: '여행 계획', image: t.image || '', image_credit: t.image_credit || '',
              days: t.days.map(d => ({ label: d.label, title: d.title, stops: d.stops, items: d.stops.map(x => `${x.time} ${x.title}`) })),
              card: { kind: 'trip', title: t.title, note: t.note || '', place: m.place.name, abroad: !!m.place.region && !/(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주|한국|[시군구도])$/.test(m.place.region), img: absPic([photoOf(m.place)].find(u => u && !/ytimg\.com/.test(u)) || photoOf(t) || (/포지타노|아말피/.test(m.place.name) ? 'amalfi' : 'cinque')),
                days: t.days.slice(0, 4).map(d => ({ label: d.label, title: one(d.title), stops: (d.stops || []).slice(0, 6).map(x => ({ time: x.time || '', title: x.title, desc: one(x.desc) })) })) },
              share: [`[여행 계획] ${t.title}`, ...t.days.flatMap(d => [`■ ${d.label} ${one(d.title)}`, ...d.stops.map(x => `· ${x.time} ${x.title} — ${one(x.desc)}`)]), r && r.share_text].filter(Boolean).join('\n') }
            context.lastApi = `POST …/features/trip → ${t.days.length}일 (${t.source === 'ai' ? 'AI 일정' : '기본 일정'})`; emit(); return
          }
          if (!r) { m.result = { error: '지금은 만들지 못했어요. 잠시 뒤에 다시 해 주세요.' }; emit(); return }
          const stops = (r.days && r.days.length ? r.days : [r.stops]).filter(d => d.length), two = stops.length > 1
          // 근처 밥집 = 서버가 TourAPI 에서 받은 실제 가게만. 해외는 '프리미엄 준비 중' 한 줄
          const line = x => x.name + (x.from_prev_km != null ? ` (앞 곳에서 약 ${x.from_prev_km}km)` : '') + ((x.eats || []).length ? ` · 근처 밥집 ${x.eats.map(e => e.name).join(', ')}` : x.eats_note ? ` · ${x.eats_note}` : '')
          if (!stops.length) { m.result = { error: r.say || '담아 둔 곳이 없어 계획을 만들지 못했어요.' }; emit(); return }
          const sights = (m.place.sights || []).slice(0, 5), smp = r.sample || (m.place.sources || []).some(x => /샘플/.test(x.title || ''))
          const days = sights.length ? [{ label: stops.flat().length > 1 ? '가는 순서' : '담아 둔 곳', items: stops.flatMap((d, i) => d.map(x => (two ? `${i + 1}일째 · ` : '') + line(x))).slice(0, 7) }, { label: `‘${m.place.name}’ 둘러볼 곳`, items: sights }]
            : stops.map((d, i) => ({ label: `DAY ${i + 1}`, items: d.map(line) }))
          m.result = { title: '나들이 계획이 준비됐어요.', sub: (sights.length ? '담아 두신 곳을 가까운 순서로 잇고, 그 곳의 널리 알려진 볼거리를 붙였어요.' : '방송 속 장소와 담아 두신 곳을 가까운 순서로 이었어요.') + (smp ? ' (시연 샘플 장소 · 방송 내용 아님)' : ''),
            name: `${r.region || m.place.name} 나들이 ${two ? '이틀' : '하루'} 계획`, note: (r.tips || [])[0] || '여는 날과 시간은 가기 전에 확인해 주세요.', days, shareTitle: '나들이 계획',
            share: [r.share_text, ...(sights.length ? [`■ ‘${m.place.name}’ 둘러볼 곳 (널리 알려진 곳 · 방송 일정 아님)`, ...sights.map(x => '· ' + x)] : [])].filter(Boolean).join('\n') }
          context.lastApi = `POST …/features/places ×${places.length} → GET …/features/outing${r.region ? '?region=' + r.region : ''} → ${r.stops.length}곳 (가까운 순서, AI 안 씀)${r.sample ? ' · sample=true' : ''}`; emit()
        }).catch(fail)
    } else if (m.dish && m.dish.recipe) {   // 12/16 사용자: 요리 프로그램에 실제 나온 요리 예시 = 기사에 나온 재료·순서 그대로 (서버·AI 안 거침)
      const rc = m.dish.recipe; m.loading = false
      m.result = { title: m.dish.name, sub: m.dish.show && m.dish.kind ? `${m.dish.show}에 나온 ${m.dish.kind}` : rc.from, img: m.dish.img, name: m.dish.name, note: rc.from, ing: rc.ingredients, steps: rc.steps, cook: [], shareTitle: `${m.dish.name} 요리 준비`,
        days: [{ label: '재료', items: rc.ingredients }, { label: '만드는 순서', items: rc.steps }],
        card: { kind: 'recipe', title: m.dish.name, sub: m.dish.show && m.dish.kind ? `${m.dish.show}에 나온 ${m.dish.kind}` : rc.from, img: absPic(m.dish.img || 'table'), ingredients: rc.ingredients, steps: rc.steps },
        share: [`[요리 준비] ${m.dish.name}`, `(${rc.from})`, '■ 재료', ...rc.ingredients.map(x => '· ' + x), '■ 만드는 순서', ...rc.steps.map((x, i) => `${i + 1}. ${x}`)].join('\n') }
      context.lastApi = `요리 예시 ‘${m.dish.name}’ = 기사 출처 재료 ${rc.ingredients.length} · 순서 ${rc.steps.length} (서버 안 부름)`; emit()
    } else {
      zf('recipe', { method: 'POST', body: { dish: m.dish.name, ...(m.ep.program_id ? { program_id: m.ep.program_id } : {}) } }).then(r => {
        if (context.state.prem !== m) return
        m.loading = false
        if (!r.steps.length) { m.result = { error: r.label }; context.lastApi = `POST …/features/recipe {dish: ${r.dish}} → 요리법 없음 (지어내지 않음)`; emit(); return }
        // 재료가 7줄을 넘으면 뒤에서부터 두 개씩 한 줄에 (빠지는 재료가 없게)
        const pack = (a, n) => { const out = a.slice(); for (let i = out.length - 2; out.length > n && i >= 0; i -= 2) out.splice(i, 2, out[i] + ' · ' + out[i + 1]); return out.slice(0, n) }
        const NUM = '①②③④⑤⑥⑦', ing = r.ingredients.map(i => `${i.name} ${i.amount}`.trim()), cook = r.appliance || []
        const cond = [`${r.servings}인분`, ...(r.home || [])].join(' · ')   // 12/15: 방송 속 요리를 우리 집 조건으로 (방송 레시피인 척 X)
        const tip = r.steps.filter(x => /^(싱겁게|덜 맵게|부드럽게|간단하게):/.test(x)), base = r.steps.filter(x => !tip.includes(x))
        const share = [`[요리 준비] ${r.dish} ${cond}`, '■ 재료', ...ing.map(x => '· ' + x), '■ 만드는 순서', ...r.steps.map((x, i) => `${i + 1}. ${x}`),
          ...(cook.length ? ['■ LG 스마트 가전이 있으면 (ThinQ 연동 자리)', ...cook.map(x => '· ' + x)] : []), `(${r.label})`].join('\n')
        const rimg = String(r.image || '').replace(/^sample:/, '') || (m.dish && m.dish.img) || 'table'
        m.result = { title: r.dish, sub: r.label, img: rimg, ing: r.ingredients.map(i => i.name), steps: base.slice(0, 5), name: `${r.dish} (${cond})`, note: '우리 집 조건에 맞춘 재료와 만드는 순서예요.',
          days: [{ label: `재료 (${r.servings}인분)`, items: pack(ing, 7) }, { label: '만드는 순서', items: [...base.slice(0, 7 - tip.length).map((x, i) => `${NUM[i]} ${x}`), ...tip.map(x => '· ' + x)] }], cook, shareTitle: `${r.dish} 요리 준비`, share,
          card: { kind: 'recipe', title: r.dish, sub: cond, img: absPic(rimg), ingredients: ing, steps: r.steps, tips: cook } }
        context.lastApi = `POST …/features/recipe {dish: ${r.dish}} → 재료 ${r.ingredients.length} · 순서 ${r.steps.length} · 가전 설정 제안 ${cook.length} (${r.label})`; emit()
      }).catch(fail)
    }
  }
  // true = 여기서 끝, false = 원래 길로
  function handlePremiumAction(s, id) {
    const m = context.state.prem
    if (s === 's11') {
      if (id === 'make') {
        if (freeOpen(MAKE_LABEL) && !context.state.pass.sub) { go('s13'); context.lastApi = '광고 보고 쓴 지 24시간 안이라 바로 (AI 맞춤 서비스)' }
        else if (context.state.pass.sub || context.state.pass.free > 0) { if (!context.state.pass.sub) context.state.pass.free--; go('s13'); say(context.state.pass.sub ? 'ZONE+ 구독 중이라 바로 만들어 드려요.' : '받아 두신 무료 이용권을 썼어요.') }
        else { go('s12'); context.lastApi = '이용권 0장 → 이용 방법 선택 (피그마 07.1). 실제 앱은 이용권 장부 API 가 필요 (지금은 이 화면 안 상태, 결제 없음)' }
      } else { context.state.s = 's10'; context.state.toast = ''; context.state.f = Math.max(0, grid().flat().indexOf('adv')) }
      return true
    }
    if (s === 's12') { if (id === 'o2') context.state.pass.sub = true; return false }
    if (s === 's13') {
      if (id === 'trip') { context.state.trip = !context.state.trip; context.lastApi = '여행 상품 보기 = LG Travel+ 연동 자리 (시연, 실제 이동 없음)'; return true }   // 12/16 사용자: 'LG Travel+ 연동 중' 창
      if (id === 'thinq') {
        const r = m && m.result; if (!r || r.error || !r.share) { say('아직 보낼 내용이 없어요.'); return true }
        m.sent = r.shareTitle; buddySend(r.shareTitle, r.share, r.card)
        context.lastApi = m.kind === 'food' ? 'ThinQ로 레시피 보내기 = LG 가전 연동 자리 (가전을 직접 움직이지 않음) → 지금은 LG 버디로 내 폰에 재료·순서·불 세기를 보냄' : 'ThinQ에 저장 = 연동 자리 → 지금은 LG 버디로 내 폰에 보냄 (중계 buddy.note)'
        return true
      }
      context.state.prem = null; return false
    }
    return false
  }
  return { tripPre: prefetchTrips, gate, gateAct: handleGateAction, adTick: tickAd, premOpen: openPremium, travelPlan, premRun: loadPremiumResult, premAct: handlePremiumAction }
}
