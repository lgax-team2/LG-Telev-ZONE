// 시연 화면 고화질 녹화: 크롬 화면을 프레임마다 JPEG(92)로 받아 장면별로 한 번만 인코딩 + 아래 STEP 띠·한 줄 설명
// 사용: node rec.mjs            (전체)   node rec.mjs 6      (6번만)
import fs from 'fs'; import path from 'path'; import { spawnSync } from 'child_process'
let pw; try { pw = await import('playwright') } catch { pw = await import(process.env.PW) }
let FF = process.env.FFMPEG || 'ffmpeg'; if (!process.env.FFMPEG) { try { FF = (await import('ffmpeg-static')).default } catch {} }
const CLOUD = !!process.env.CLOUD, ONLY = process.argv.slice(2)
const OUT = path.resolve('out'); fs.mkdirSync(OUT, { recursive: true })
const ROOM = 'hq' + (Date.now() % 100000)
const URL = `https://lg-telev-zone.vercel.app/tv/?senior=demo1&op=off&room=${ROOM}`
const b = await pw.chromium.launch({ channel: CLOUD ? undefined : 'chrome', args: ['--autoplay-policy=no-user-gesture-required', '--auto-accept-this-tab-capture'] })
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
const R = (fn, a) => p.evaluate(fn, a), W = ms => p.waitForTimeout(ms), now = () => Date.now() / 1000
const st = () => R(() => { const s = window.TVRemote.state(); return { screen: s.screen, focus: s.focus, grid: s.grid || [], video: s.video || null } })
let cur = null
const cdp = await p.context().newCDPSession(p)
cdp.on('Page.screencastFrame', f => { cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  if (!cur) return; const n = String(cur.frames.length).padStart(6, '0'); fs.writeFileSync(`${cur.dir}/f/${n}.jpg`, Buffer.from(f.data, 'base64')); cur.frames.push({ f: `${n}.jpg`, t: f.metadata.timestamp }) })
await p.goto(URL, { waitUntil: 'load' }); await p.waitForFunction(() => window.TVRemote, null, { timeout: 60000 })
await R(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;z-index:99999;pointer-events:none'; document.body.appendChild(d); let k = 0; setInterval(() => { d.style.background = (k++ % 2) ? 'rgba(0,0,0,.01)' : 'rgba(0,0,0,.02)' }, 33) })
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: CLOUD ? 2 : 1 })
// ── 조작 도구
const panel = name => cur.panels.push({ t: now(), name }); const T00 = now(); const cap = text => { console.log((now() - T00).toFixed(1), 'CAP', text); cur.caps.push({ t: now(), text }) }
async function press(k, gap = 1500) { if (cur) cur.keys.push({ t: now(), k }); await R(k => window.TVRemote.press(k), k); await W(gap) }
async function nav(id) { for (let i = 0; i < 16; i++) { const s = await st(); if (s.focus === id) return true
  const pos = x => { for (let r = 0; r < s.grid.length; r++) { const c = (s.grid[r] || []).indexOf(x); if (c >= 0) return [r, c] } return null }
  const a = pos(id), f = pos(s.focus); if (!a) { console.log('  칸 없음', id, JSON.stringify(s.grid.flat())); return false } if (!f) { await press('down'); continue }
  await press(a[0] < f[0] ? 'up' : a[0] > f[0] ? 'down' : a[1] < f[1] ? 'left' : 'right') } return false }
const go = async (id, gap = 1500) => { if (await nav(id)) { await W(300); await press('ok', gap); return true } return false }
async function home() { for (let i = 0; i < 5 && (await st()).screen !== 's04'; i++) { await R(() => window.TVRemote.goto('s04')); await W(1500) } }
// 기다림: 2.5초 넘게 걸리면 그 가운데를 잘라 냄
async function waitFor(cond, ms = 30000) { const a = now(); while (now() - a < ms / 1000) { if (await cond()) break; await W(100) } const z = now(); if (z - a > 2.5) cur.cuts.push([a + 1.0, z - 0.6]); return z - a }
const panelText = () => R(() => { const own = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()
  const mp = [...document.querySelectorAll('body *')].filter(e => e.offsetParent && e.textContent.trim() === 'My Point').pop(); if (!mp) return null
  let pan = mp; while (pan.parentElement && pan.getBoundingClientRect().height < 500) pan = pan.parentElement
  return [...pan.querySelectorAll('*')].filter(e => own(e) && !mp.contains(e)).map(own).join(' | ') })
const busy = x => /살펴보는|찾는 중|중이에요…|잠시만|확인하고 있|생각/.test(x || '')
async function ask(text, finalCap) {         // 말하기: 가운데 아래 말풍선 + 최종 답까지 기다림
  cur.mics.push({ a: now() - 0.5, text }); cur.keys.push({ t: now() - 0.5, k: 'mic' }); await W(500); await R(x => window.TVRemote.voice(x), text)
  let last = null, since = now(); const a = now()
  while (now() - a < 30) { const x = await panelText(); if (x !== last) { last = x; since = now() } if (x && !busy(x) && now() - since > 0.8) break; await W(100) }
  cur.mics.at(-1).z = Math.min(now(), a + 2.2); if (since - a > 3.5) cur.cuts.push([a + 2.4, since - 0.6])
  if (finalCap) cap(finalCap); cur.say = last; return last }
const playing = async () => { const v = (await st()).video; return !!(v && v.playing) }
// ── 장면 (섹션 5·6·7)
const SCENES = {
  5: { step: '', title: '볼 게 없을 때', run: async () => {
      await home(); cap('켜면 그 시간에 맞는 방송이 이미 나오고 있어요'); await go('watch', 300); await waitFor(playing, 15000); await W(3000)
      cap('볼 게 없어 채널을 몇 번 넘기면'); for (let i = 0; i < 6; i++) await press('chUp', 1300)
      await waitFor(async () => (await st()).screen === 's07', 8000)
      if ((await st()).screen !== 's07') { await p.keyboard.press('Shift+T'); await W(1500) }
      cap('더 볼지, 새로 볼지 한 번만 여쭤봐요'); await W(3500)
      const g = (await st()).grid.flat(); const pick = g.includes('wider') ? 'wider' : g[0]
      await go(pick, 300); cap('고르면 그 방송을 틀고 편성표에도 넣어 둬요'); await W(6000) } },
  6: { step: '', title: '보다가 궁금할 때', run: async () => {
      await home(); cap('여행 ZONE을 보다가'); await go('z1', 300); await waitFor(playing, 20000)
      cap('화면 속 마을이 궁금해지면'); await W(5000)
      await ask('저기 어디야?', 'AI가 지금 화면을 보고 어디인지 알려 줘요'); await W(6000) } },
  7: { step: '', title: '마음에 든 곳이 생기면', run: async () => {
      cap('마음에 드는 곳은 저장해 두었다가'); const g = (await st()).grid.flat(); if (g.includes('save')) { await go('save', 2500) } else await W(1500)
      await home(); cap('여행 일정으로 정리하고'); await go('svgo', 2500); await go('plan', 300)
      await waitFor(async () => { const s = await st(); return s.screen !== 'sv' && (await st()).grid.flat().length > 0 }, 15000); await W(1500)
      { const s0 = await st(); console.log('  화면', s0.screen, s0.focus, JSON.stringify(s0.grid.flat()).slice(0, 200)); if (!/ad|plan|res/.test(s0.screen)) await press('ok', 1500) }
      if ((await st()).screen === 'ad') { cap('광고 한 편을 보면 한 번은 무료예요'); await waitFor(async () => (await st()).screen !== 'ad', 20000) }
      cap('방송 속 장소로 짠 여행 일정'); await W(1200); panel('planner'); await W(6000)
      const g2 = (await st()).grid.flat(); const send = g2.find(x => /send|thinq|phone/.test(x)); if (send) { cap('휴대폰으로 받아 봐요'); await go(send, 4500) } } },
}
// ── 녹화·인코딩
const FONT = process.platform === 'win32' ? 'C\\:/Windows/Fonts/malgunbd.ttf' : '/root/.fonts/Pretendard-Bold.otf'
const FONT2 = process.platform === 'win32' ? 'C\\:/Windows/Fonts/malgun.ttf' : '/root/.fonts/Pretendard-SemiBold.otf'
const tx = s => s.replace(/\\/g, '\\\\').replace(/'/g, '\u2019').replace(/:/g, '\\:').replace(/%/g, '\\%').replace(/,/g, '\\,')
const report = []
fs.mkdirSync(path.join(OUT, 'remote'), { recursive: true })
// ── 결과 순간 리모컨 자리에 뜨는 기술 패널 (서비스 UI 판)
const PANELS = { planner: { k: 'My Point+ 여행 플래너', rows: [['출발점', '저장한 곳', '방송을 보다 저장해 둔 장소'], ['일정', '2일', '장소·이동·먹을 곳을 하루 단위로'], ['이용 방법', '3가지', '광고 보고 무료 · 1회 구매 · ZONE+ 구독']] } }
{ const pp = await b.newPage({ viewport: { width: 371, height: 803 } })
  for (const [k, v] of Object.entries(PANELS)) {
    await pp.setContent(`<body style="margin:0;background:#0b0b0e;font-family:Pretendard,'Malgun Gothic',sans-serif;color:#fff"><div style="height:803px;box-sizing:border-box;border-radius:28px;background:#2c2c2e;padding:40px 32px;display:flex;flex-direction:column;gap:30px">
     <div style="font-size:30px;font-weight:700;line-height:1.3">${v.k}</div>${v.rows.map(([a, n, d]) => `<div style="border-top:2px solid #4a4a4c;padding-top:22px"><div style="font-size:22px;color:#bdbdbd">${a}</div><div style="font-size:52px;font-weight:800;margin-top:6px">${n}</div><div style="font-size:21px;color:#d6d6d6;margin-top:8px;line-height:1.45">${d}</div></div>`).join('')}</div></body>`)
    await pp.screenshot({ path: path.join(OUT, 'remote', 'panel_' + k + '.png') }) }
  await pp.close() }
// ── 옆에 띄울 리모컨 = 우리 폰 리모컨 화면 그대로 (누른 버튼만 분홍 테두리)
fs.mkdirSync(path.join(OUT, 'remote'), { recursive: true }); const RK = ['idle', 'up', 'down', 'left', 'right', 'ok', 'back', 'h', 'chUp', 'chDown', 'mic'], RDIR = path.join(OUT, 'remote'); fs.mkdirSync(RDIR, { recursive: true })
{ const rp = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 803 / 844, locale: 'ko-KR' })
  await rp.goto(`https://lg-telev-zone.vercel.app/preview/phone/index.html?room=${ROOM}x`, { waitUntil: 'load' }); await rp.waitForTimeout(2500)
  for (const k of RK) {
    await rp.evaluate(k => { document.querySelectorAll('[data-hl]').forEach(e => { e.style.outline = ''; e.style.boxShadow = ''; e.removeAttribute('data-hl') })
      const B = [...document.querySelectorAll('button')], talk = B.find(b => /말하기/.test(b.textContent)), ti = B.indexOf(talk)
      const q = s => document.querySelector(s)
      const m = { up: q('button[aria-label="위"]'), down: q('button[aria-label="아래"]'), left: q('button[aria-label="왼쪽"]'), right: q('button[aria-label="오른쪽"]'),
        ok: q('section[aria-label="방향키"] > button'), back: B[ti + 1], h: B[ti + 2], chUp: q('button[aria-label="채널 올리기"]'), chDown: q('button[aria-label="채널 내리기"]'), mic: talk }
      const e = m[k]; if (e) { e.setAttribute('data-hl', 1); e.style.outline = '6px solid #ff2e93'; e.style.outlineOffset = '-3px'; e.style.boxShadow = '0 0 28px 6px rgba(255,46,147,.65)' } }, k)
    await rp.screenshot({ path: path.join(RDIR, k + '.png') }) }
  await rp.close() }
for (const [n, sc] of Object.entries(SCENES)) {
  if (ONLY.length && !ONLY.includes(n)) continue
  const dir = path.join(OUT, 'scene' + n); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir + '/f', { recursive: true })
  cur = { dir, frames: [], caps: [], mics: [], cuts: [], keys: [], panels: [] }; await W(600)
  try { await Promise.race([sc.run(), new Promise((_, j) => setTimeout(() => j(new Error('장면 시간 초과 120초')), 120000))]) } catch (e) { console.log('장면', n, '오류', e.message) }
  await W(800); const c = cur; cur = null; await W(300)
  if (c.frames.length < 30) { report.push({ n, err: '프레임 부족' }); continue }
  const t0 = c.frames[0].t, cutBefore = t => c.cuts.filter(([a, z]) => z <= t).reduce((s, [a, z]) => s + (z - a), 0)
  const O = t => t - t0 - cutBefore(t)
  const kept = c.frames.filter(f => !c.cuts.some(([a, z]) => f.t >= a && f.t < z)).map(f => ({ ...f, o: O(f.t) }))
  let list = ''; kept.forEach((f, i) => { const d = i + 1 < kept.length ? Math.max(0.001, kept[i + 1].o - f.o) : 0.4; list += `file 'f/${f.f}'\nduration ${d.toFixed(4)}\n` }); list += `file 'f/${kept.at(-1).f}'\n`
  fs.writeFileSync(dir + '/frames.txt', list)
  const dur = kept.at(-1).o + 0.4
  const used = RK.filter(k => k !== 'idle' && c.keys.some(x => x.k === k))
  let vf = `[0:v]fps=30,scale=1428:803:flags=lanczos,pad=1920:1080:40:178:color=0x0b0b0e[tv];[tv][1:v]overlay=x=1508:y=178[r0]`
  used.forEach((k, i) => { const en = c.keys.filter(x => x.k === k).map(x => { const a = Math.max(0, O(x.t)); return `between(t,${a.toFixed(2)},${(a + 0.7).toFixed(2)})` }).join('+')
    vf += `;[r${i}][${i + 2}:v]overlay=x=1508:y=178:enable='${en}'[r${i + 1}]` })
  const pn = c.panels; pn.forEach((x, i) => { const a = Math.max(0, O(x.t)), j = used.length + i
    vf += `;[r${j}][${j + 2}:v]overlay=x=1508:y=178:enable='between(t,${a.toFixed(2)},${(a + 6).toFixed(2)})'[r${j + 1}]` })
  vf += `;[r${used.length + pn.length}]format=yuv420p,`
  vf += `drawtext=fontfile='${FONT}':text='${tx(sc.title)}':fontsize=40:fontcolor=white:x=40:y=104`
  const srt = c.caps.map((cp, i) => { const a = Math.max(0, O(cp.t)), z = i + 1 < c.caps.length ? O(c.caps[i + 1].t) : dur
    const f = t => new Date(t * 1000).toISOString().slice(11, 23).replace('.', ','); return `${i + 1}\n${f(a)} --> ${f(z)}\n${cp.text}\n` }).join('\n')
  fs.writeFileSync(path.join(OUT, `scene${n}.srt`), srt)
  c.mics.forEach(m => { const a = Math.max(0, O(m.a)), z = O(m.z || m.a + 2.5); const e = `enable='between(t,${a.toFixed(2)},${z.toFixed(2)})'`
    vf += `,drawbox=x=434:y=820:w=640:h=104:color=0x0b0e18@0.86:t=fill:${e},drawtext=fontfile='${FONT}':text='${tx('“' + m.text + '”')}':fontsize=54:fontcolor=white:x=754-tw/2:y=842:${e}` })
  vf += '[v]'; fs.writeFileSync(dir + '/filter.txt', vf)
  const r = spawnSync(FF, ['-hide_banner', '-y', '-f', 'concat', '-safe', '0', '-i', dir + '/frames.txt', '-i', path.join(RDIR, 'idle.png'), ...used.flatMap(k => ['-i', path.join(RDIR, k + '.png')]), ...c.panels.flatMap(x => ['-i', path.join(RDIR, 'panel_' + x.name + '.png')]), '-filter_complex_script', dir + '/filter.txt', '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(OUT, `scene${n}.mp4`)], { encoding: 'utf8' })
  report.push({ n, ok: !r.status, err: r.status ? r.stderr.slice(-600) : undefined, dur: dur.toFixed(1), fps: (c.frames.length / (c.frames.at(-1).t - t0)).toFixed(0), cuts: c.cuts.length, say: c.say, caps: c.caps.map(x => x.text) })
  await p.screenshot({ path: path.join(OUT, `scene${n}_last.png`) })
}
await b.close(); console.log(JSON.stringify(report, null, 1))
