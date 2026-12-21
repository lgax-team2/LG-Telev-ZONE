// My Point: 방송 정보 조회·화면 질문·저장. 늦게 온 응답은 현재 질문과 일치할 때만 반영한다.
import { PG,THEME_OF } from '../data/demo.ts'
import type { ytPos,ytStore } from '../lib/yt.ts'
import { engEndSay,engLike,engSrc,engSrcName,mpItem } from './eng.ts'
import { answerFirst,curTheme,eul,ida,mpHead,mpPlace,mpProgLine } from './selectors.ts'
import type { makeZf } from './server.ts'
import { enc,tidyTitle } from './server.ts'
import type { SpeechOutput,TvSnapshot } from './types.ts'
import { curVideo as pickVideo } from './video.ts'
import { SV_FULL_SAY,svFull } from './saved.ts'

interface PointContext {
  readonly state: TvSnapshot
  readonly speech: SpeechOutput
  lastApi: string
  zapi: string | null
  zf: ReturnType<typeof makeZf>
  ytNow(): (ReturnType<typeof ytStore.get> & { pos?: typeof ytPos }) | null
  say(text: string): void
  emit(): void
  talkAdd(question: string, answer: string, subject: string, kind: string): void
  buddySend(title: string, text: string): unknown
  setTimer: typeof setTimeout
  clearTimer: typeof clearTimeout
}

export function createPointController(context: PointContext) {
  const { zapi, zf, ytNow, say, emit, talkAdd, buddySend, setTimer, clearTimer } = context
  // ── My Point(10) "저게 뭐야?": 첫 대답 = 무슨 방송인지, 그다음 방송 속 곳·음식 (출처 있는 회차 정보만, 없으면 없다고) ──
  let pendingQuestion = '', pendingScreenQuestion = '', pendingScreenshot = ''
  let screenQuestionTimer: ReturnType<typeof setTimeout>
  const MP_WANT = ['food', 'travel', 'culture']
  // 서버 편성표에 없는 칸(LG 채널·유튜브·예시 방송): 화면에 이미 보이는 정보(어디서 하는지·전체 제목)만으로 한 줄
  // 12/16 사용자: "저기 어디야" 류는 장소를 먼저, 프로그램은 아래 부연 ('○○ 프로그램이에요'). 곳을 모르면 영상 한 줄 소개(곳이 든 경우가 많음) 먼저
  const PLACE_Q = /어디|장소|동네|마을|나라|도시|바다|섬|시장/
  const isPlaceQ = () => { const m = context.state.mp; return !!m && PLACE_Q.test(String(m.q || m.ask || '')) }
  const localPlaceAnswer = t => { const it = mpItem(t), n = (it && it.title ? String(it.title).replace(/^(\[[^\]]*\]\s*)+/, '').trim() : '') || t, where = ((PG[t] || {}).sub || '').split(' · ')[0], sum = it && it.summary ? String(it.summary) : ''
    return `${sum || '어느 곳인지는 아직 찾지 못했어요.'} ${where ? where + ' ' : ''}‘${n}’ 프로그램이에요.` }
  const fallbackAnswer = t => isPlaceQ() ? localPlaceAnswer(t) : localProgramAnswer(t)
  const localProgramAnswer = t => { const it = mpItem(t), n = (it && it.title ? String(it.title).replace(/^(\[[^\]]*\]\s*)+/, '').trim() : '') || t, where = ((PG[t] || {}).sub || '').split(' · ')[0]; return `지금 보시는 건 ${where ? where + ' ' : ''}‘${n}’${ida(n)}.` }
  // 지금 재생 중인 시연용 대체 영상 제목 (앞 [..] 꼬리표·끝 '방송사 날짜 방송' 뗌). 안 나오는 중이면 ''
  function currentVideoTitle() {
    const y = ytNow(), v = y && !y.dead && (context.state.s === 's03' || context.state.s === 's10') ? pickVideo(context.state.prog, curTheme(context.state)) : null
    if (!v || !(y.playing && y.cur === v.id)) return ''
    return tidyTitle(String(v.title || '')).replace(/[“”"]/g, '').trim()   // 12/16: 유튜브 제목 정리 한 곳(server.tidyTitle)
  }
  // 12/17: 화면에 걸린 영상 제목 (재생 상태와 상관없이). 영상이 아직 뜨는 중·멈춤·막힘이어도 이 칸에 걸린 영상은 같음 →
  // "저게 뭐야"가 재생 타이밍에 따라 화면 보고 답하기 / 제목만으로 답하기로 갈리던 것을 한 길로 (영상 정보 카드 답)
  function screenVideo() {
    const s = context.state.s, v = s === 's03' || s === 's10' ? pickVideo(context.state.prog, curTheme(context.state)) : null
    if (!v || !v.id) return null
    const now = currentVideoTitle()
    if (!now && !mpItem(context.state.prog)) return null   // 편성(서버) 칸이 아닌 고정 예시 방송은 전처럼 나오는 중일 때만
    return { v, title: now || tidyTitle(String(v.title || '')).replace(/[“”"]/g, '').trim() }
  }
  // 말로 물었을 때만: 서버의 짧은 대답('찾아 드릴게요')이 먼저 나간 뒤에 진짜 답으로 바꿔 읽음 (0초 뒤 = 그 대답 다음 차례)
  // 곳을 찾은 답은 곳 먼저 읽고 프로그램은 뒤에 (12/16 사용자: 장소 먼저, 부연으로 '○○ 프로그램이에요')
  // 12/17 사용자: 장소가 아니어도 질문에 대한 직접 답이 무조건 먼저, 방송 설명은 뒤 (화면 굵은 줄과 같은 순서)
  const mpSpeakText = e => answerFirst(!e ? '' : (e.places || []).length ? (String(e.say || '').includes(mpProgLine(e)) ? e.say : `${e.say || ''} ${mpProgLine(e)}`.trim())
    : e.status === 'found' ? (e.about ? `${mpHead(e)}${ida(e.about.rerun || e.about.live ? '방송' : e.title)}. ` : '') + e.say : e.say)
  function speakPoint(mp) {
    if (!mp.voice) return
    setTimer(() => { if (context.state.mp !== mp || !mp.ep) return; context.speech.out(mpSpeakText(mp.ep)); if (context.state.s === 's10') { context.state.toast = ''; emit() } }, 0)
  }
  function askPoint(mp, t, th) {
    const it = mpItem(t), where = it && engSrc(it) === 'live' && it.program_id ? `program_id=${enc(it.program_id)}` : `title=${enc(t)}&theme=${th || 'culture'}`
    const u = `ask?q=${enc(mp.ask)}&${where}`
    zf(u).then(a => {
      if (context.state.mp !== mp) return
      const ep = a.episode && a.episode.status === 'found' ? { ...a.episode, say: a.say } : { status: ['found', 'schedule', 'general'].includes(a.status) ? 'answer' : 'none', places: [], dishes: [], about: a.about, title: a.title, say: a.say }
      if (ep.status === 'none') { const v = currentVideoTitle(), sum = it && it.summary ? String(it.summary) : ''; if (v) ep.say += ` 지금 화면엔 ‘${v}’ 영상이 나와요.`; if (sum && !ep.say.includes(sum)) ep.say += ` ${sum}` }
      context.lastApi = `GET …/features/${decodeURIComponent(u)} → ${a.kind} · ${a.status}${(a.names || []).length ? ' · ' + a.names.join(', ') : ''}`
      mp.ep = ep; emit(); speakPoint(mp)
    }).catch(() => { if (context.state.mp === mp) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: isPlaceQ() ? localPlaceAnswer(t) : localProgramAnswer(t) + ' 그건 지금 찾아 드리지 못했어요.' }; emit(); speakPoint(mp) } })
  }
  // 영상(유튜브)이 나오는 중에 말로 물은 화면 질문 → 화면 한 장(없으면 유튜브 장면)을 보고 답함 (서버 scene.py, 옛 mpLook)
  function lookAtScreen(mp, t, th, q) {
    const y = ytNow(), sv = screenVideo(), v = sv && sv.v, it = mpItem(t), live = it && engSrc(it) === 'live' && it.program_id, shot = pendingScreenshot; pendingScreenshot = ''
    const playing = !!(y && v && y.playing && y.cur === v.id), p = (playing && y?.pos?.()) || { t: null, dur: null }
    const body = { q, image: shot || null, video_id: v ? v.id : null, t: p.t ?? null, duration: p.dur || (v && v.duration_sec) || null, video_title: sv ? sv.title : '', ...(live ? { program_id: it.program_id } : { title: t, theme: th || 'culture' }) }
    const epOf = a => {
      const ep = a.episode && a.episode.status === 'found' ? { ...a.episode, say: a.say } : { status: ['found', 'schedule', 'general', 'seen'].includes(a.status) ? 'answer' : 'none', places: [], dishes: [], about: a.about, title: a.title, say: a.say }
      // 화면 보고 찾은 곳도 저장·여행 계획이 그곳으로 (이미지 AI 가 말한 이름 그대로, 지역은 서버가 좌표로 찾음)
      const seenAt = a.status === 'seen' && a.kind === 'place' && (a.names || [])[0]
      if (seenAt && !ep.places.length) ep.places = [{ name: seenAt, region: '', kind: '', note: '', sources: [], sights: [] }]
      if ((a.foods || []).length) ep.foods = a.foods   // 저장한 정보에서 레시피 만들기
      if (!ep.program_id && a.program_id) ep.program_id = a.program_id
      return ep
    }
    // 12/15 사용자 확정: 답은 한 번만 나오고 안 바뀜. 화면 인식(Haiku)과 제목 낱말(fast)을 같이 돌려 1.5초 경주 →
    // 그 안에 화면 답이 오면 그것, 아니면 제목 답으로 확정. 제목에 낱말이 없을 때만 화면 답을 최대 5초 기다림(자막 바 '화면 보는 중…').
    // 확정 뒤 늦게 온 화면 답: 같은 대상이면 사진·설명만 덧붙이고, 다르면 버림. 장소·동물·음식 모두 같은 규칙
    const t0 = Date.now(), WAIT = 1500, MAX = 5000
    let fast = null, fastDone = false, full = null, fullDone = false, locked = null
    const good = a => a && (a.status === 'seen' || a.status === 'found')
    const nameOf = a => ((a && a.names) || [])[0] || ''
    const lock = (a, how) => {
      if (locked || context.state.mp !== mp) return
      locked = a; clearTimer(screenQuestionTimer); if (context.state.hear && context.state.hear.look) context.state.hear = null
      // 12/21: 화면 답·제목 답 다 못 찾음 → 영상 한 줄 소개(fast 의 say)가 있으면 그걸로 바로 (없을 때만 …/ask)
      if (!a && fast && fast.say) a = { ...fast, status: 'general' }
      if (a) { mp.ep = epOf(a); talkAdd(q, a.say || '', nameOf(a), a.kind); speakPoint(mp); context.lastApi = `POST …/features/look → ${how} · ${a.kind} · ${a.status}${nameOf(a) ? ' · ' + nameOf(a) : ''} · ${Date.now() - t0}ms` } else { mp.ask = q; askPoint(mp, t, th) }
      emit()
    }
    const decide = () => {   // 지금 확정할 수 있나
      if (locked) return
      const late = Date.now() - t0 >= WAIT
      // 공유 화면이 없어 서버가 유튜브 썸네일(다른 시점 장면)로 본 답은 제목 답보다 뒤 (12/15: '박서진' 썸네일이 지금 화면 '성리'를 덮음)
      const thumb = full && full.seen_from === 'thumbnail'
      // 12/15 사용자: 영상 정보 카드(제목·설명을 Claude 가 미리 읽어 둔 것) 답이 오면 그게 제일 먼저 (화면 답·제목 낱말보다 정확)
      if (good(fast) && fast.seen_from === 'meta') return lock(fast, '영상 정보 답')
      if (good(full) && full.seen_from === 'meta') return lock(full, '영상 정보 답')
      // 12/17: 제목·영상 정보 답(0.5초 안팎)이 오기 전에 화면 답이 먼저 와도 바로 확정하지 않음 → 같은 장면이면 늘 같은 답
      if (good(full) && !thumb && (fastDone || late)) return lock(full, '화면 답')
      if (good(fast) && (late || (thumb && fullDone))) return lock(fast, thumb ? '제목 답 (화면 답이 썸네일이라 뒤로)' : '제목 답 (1.5초 안에 화면 답 없음)')
      if (good(full) && thumb && fastDone) return lock(full, '썸네일 답 (제목 답 없음)')
      if (fullDone && fastDone) return lock(good(fast) ? fast : full && full.status !== 'none' ? full : null, '둘 다 받음')
      if (late && fastDone && !good(fast) && !(context.state.hear && context.state.hear.look)) { context.state.hear = { text: '', done: true, look: true }; emit() }   // 제목에 낱말 없음 → 화면 답 기다림
    }
    const enrich = a => {   // 확정 뒤 늦게 온 화면 답: 같은 대상일 때 사진·설명만
      if (context.state.mp !== mp || !locked || !good(a) || a === locked) return
      const n = nameOf(locked), m = nameOf(a)
      if (!n || !m || !(n.includes(m) || m.includes(n))) return
      const ep = mp.ep, p0 = ep && ep.places && ep.places[0], p1 = a.episode && a.episode.places && a.episode.places[0]
      if (p0 && p1) { if (!p0.image && p1.image) Object.assign(p0, { image: p1.image, image_credit: p1.image_credit }); if (!p0.note && p1.note) p0.note = p1.note }
      if (a.status === 'seen' && a.say && ep && !ep.say.includes(a.say)) ep.say = `${ep.say} ${a.say}`
      emit()
    }
    zf('look', { method: 'POST', body: { q, video_id: body.video_id, video_title: body.video_title, ...(live ? { program_id: it.program_id } : { title: t, theme: th || 'culture' }), fast: true } })
      .then(a => { fast = a }).catch(() => {}).finally(() => { fastDone = true; if (context.state.mp === mp) decide() })
    zf('look', { method: 'POST', body })
      .then(a => { full = a; if (locked) enrich(a) }).catch(() => {}).finally(() => { fullDone = true; if (context.state.mp === mp) decide() })
    clearTimer(screenQuestionTimer)
    screenQuestionTimer = setTimer(() => { decide(); screenQuestionTimer = setTimer(() => { if (!locked) lock(good(fast) ? fast : null, '5초 넘음') }, MAX - WAIT) }, WAIT)
  }
  function loadPoint() {
    context.state.mp = { ep: null, share: '', preview: false, q: pendingScreenQuestion || pendingQuestion, voice: false, ask: pendingQuestion, sentDone: false }; pendingQuestion = ''; context.state.saved = false   // q = 말한 그대로 보임
    if (!zapi) return
    const t = context.state.prog, mp = context.state.mp, it = mpItem(t), th = THEME_OF[t] || '', k = MP_WANT.includes(th) ? th : ''
    // 어느 길이든 6초 안에 답이 없으면 편성표로 아는 것으로 확정 ('찾는 중이에요…'에 멈추지 않게)
    setTimer(() => { if (context.state.mp === mp && !mp.ep) { mp.ep = { status: 'error', places: [], dishes: [], about: null, say: fallbackAnswer(t) }; context.lastApi = 'My Point: 6초 안에 답 없음 → 편성표 정보로 답'; emit() } }, 6000)
    const lq = pendingScreenQuestion || mp.ask; pendingScreenQuestion = ''
    if (lq && screenVideo()) return lookAtScreen(mp, t, th, lq)
    if (mp.ask) return askPoint(mp, t, th)
    // LG 채널·유튜브 칸은 방송 회차가 아니라 서버에 묻지 않음 (회차 정보로 곳·음식을 찾는 건 편성표 방송만)
    // 영상이 나오는 중이면 그 영상 제목도 같이 (…/point: 회차 정보 → 제목에 쓰인 지명·음식, 사전에 없는 지명도 뽑음)
    const vt = screenVideo()?.title || '', q0 = it && engSrc(it) === 'live' && it.program_id ? `program_id=${enc(it.program_id)}` : !it || vt ? `title=${enc(t)}&theme=${k || th || 'travel'}` : ''
    const u = !q0 ? '' : vt ? `point?${q0}&video=${enc(vt.slice(0, 300))}${q0.includes('theme=') ? '' : '&theme=' + (k || th || 'travel')}` : `where?${q0}`
    // 시연용 대체 영상이 나오는 중이면 화면에 보이는 건 그 영상 → 곳·음식을 못 찾았을 때 영상 제목(사실)으로 덧붙임
    // 12/16: 곳·음식을 못 찾았으면 영상 정보 카드의 한 줄 소개(vidmeta, 제목·설명에 쓰인 것만)를 덧붙여 '모른다'로 끝나지 않게
    const done = e => {
      const v = currentVideoTitle(), bare = !(e.places || []).length && !(e.dishes || []).length, sum = bare && it && it.summary ? String(it.summary) : ''
      // 12/16 2차 점검: 끝 시각은 화면 띠와 같은 칸 기준 / 방송 대신 비슷한 영상을 트는 중이면 그 말을 먼저 (다른 영상 얘기로 헷갈리지 않게)
      const end = engEndSay(t); if (end) e.say = String(e.say || '').replace(/(오전|오후)\s?\d{1,2}시(\s?\d{1,2}분)?(?=까지)/, end)
      if (v && engSrc(it) === 'live' && engLike(t)) e.say = `지금은 이 방송 대신 비슷한 영상을 틀어 드렸어요. ${e.say}`
      else if (bare && isPlaceQ()) e.say = localPlaceAnswer(t)   // 곳을 못 찾은 '어디야': 영상 소개(곳) 먼저, 프로그램은 뒤
      else if (v && bare) e.say = `${e.say} 지금 화면엔 ‘${v}’ 영상이 나와요.`; if (sum && !e.say.includes(sum)) e.say = `${e.say} ${sum}`; mp.ep = e; emit(); speakPoint(mp) }
    if (!u) { context.lastApi = `My Point: ${t} = ${engSrcName(it) || '편성표 밖'} 칸 → 화면 정보로 답 (서버 안 부름)`; done({ status: 'not_topic', places: [], dishes: [], about: null, say: fallbackAnswer(t) }); return }
    zf(u).then(e => {
      if (context.state.mp !== mp) return
      if (!e.about && e.status !== 'found') e.say = localProgramAnswer(t) + (k ? ' 이 회차에 나온 곳·음식 정보는 아직 없어요.' : '')
      context.lastApi = `GET …/features/${decodeURIComponent(u)} → ${e.status}${e.about ? ' · about' : ''}`
      done(e)
    }).catch(() => { if (context.state.mp === mp) done({ status: 'error', places: [], dishes: [], about: null, say: fallbackAnswer(t) }) })   // 서버가 못 찾아도 화면이 아는 건 답함
  }
  async function savePoint(share) {
    const p = mpPlace(context.state), e = context.state.mp && context.state.mp.ep
    if (!zapi) {
      if (share) { Object.assign(context.state.mp, { share: '[가고 싶은 곳]\n· 포지타노 (이탈리아 남부)\n(서버 없이 연 화면의 고정 예시)', preview: true }); context.state.f = 0; buddySend('가고 싶은 곳', context.state.mp.share) }
      else { context.state.saved = true; say('저장했어요. (서버 없이 연 화면이라 실제로 저장되지는 않아요)') }
      return
    }
    if (!p) { if (e && !share) { context.state.saved = true; say('저장한 정보에 담았어요.') } else say(e ? e.say : '방송 정보를 찾는 중이에요.'); return }
    try {
      if (!context.state.saved) {
        const cur = await zf('places'); if (svFull(context.state, cur.places, p.name)) { say(SV_FULL_SAY); return }
        await zf('places', { method: 'POST', body: { name: p.name, program_id: e.program_id } }); context.state.saved = true
      }
      const list = await zf('places')
      if (share) { Object.assign(context.state.mp, { share: list.share_text, preview: true }); context.state.f = 0; buddySend('가고 싶은 곳', context.state.mp.share) } else say(`‘${p.name}’${eul(p.name)} 가고 싶은 곳 지도에 저장했어요.`)
      context.lastApi = `POST …/features/places {name: ${p.name}} → GET …/features/places (저장 ${list.places.length}곳)${share ? ' · share_text 미리 보기' : ''}`
    } catch (err) { say(`저장하지 못했어요: ${err.message}`) }
    emit()
  }
  return {
    load: loadPoint,
    speak: speakPoint,
    save: savePoint,
    prepareLook(question: string, shot: string) { pendingScreenQuestion = question; pendingScreenshot = shot },
    prepareAsk(question: string) { pendingQuestion = question },
  }
}
