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
const T00 = now(); const cap = text => { console.log((now() - T00).toFixed(1), 'CAP', text); cur.caps.push({ t: now(), text }) }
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
  5: { step: '05', title: '취향 키우기', run: async () => {
      await home(); cap('켜면 나만의 편성표가 바로 이어져요'); await go('watch', 300); await waitFor(playing, 15000); await W(3000)
      cap('볼 게 없으면 채널을 넘기게 되죠'); for (let i = 0; i < 6; i++) await press('chUp', 1300)
      await waitFor(async () => (await st()).screen === 's07', 8000)
      if ((await st()).screen !== 's07') { await p.keyboard.press('Shift+T'); await W(1500) }
      cap('그때 취향 더하기·넓히기를 물어봐요'); await W(3500)
      const g = (await st()).grid.flat(); const pick = g.includes('wider') ? 'wider' : g[0]
      await go(pick, 300); cap('고른 방향으로 바로 틀고, 편성표에도 넣어요'); await W(6000) } },
  6: { step: '06', title: '말로 묻기', run: async () => {
      await home(); cap('리모컨 들고 세계 일주를 틀어요'); await go('z1', 300); await waitFor(playing, 20000)
      cap('방송을 보다가'); await W(5000)
      await ask('저기 어디야?', 'AI가 지금 화면을 보고 어디인지 알려 줘요'); await W(6000) } },
  7: { step: '07', title: '생활로 잇기', run: async () => {
      cap('마음에 든 곳은 담아 두고'); const g = (await st()).grid.flat(); if (g.includes('save')) { await go('save', 2500) } else await W(1500)
      await home(); cap('저장한 곳으로 AI 여행 플래너를 써요'); await go('svgo', 2500); await go('plan', 300)
      await waitFor(async () => { const s = await st(); return s.screen !== 'sv' && (await st()).grid.flat().length > 0 }, 15000); await W(1500)
      if ((await st()).screen === 'ad') { cap('광고 한 편이면 무료로 써 볼 수 있어요'); await waitFor(async () => (await st()).screen !== 'ad', 20000) }
      cap('방송 속 장소로 짠 여행 일정'); await W(5000)
      const g2 = (await st()).grid.flat(); const send = g2.find(x => /send|thinq|phone/.test(x)); if (send) { cap('가족 휴대폰으로 바로 보내요'); await go(send, 4500) } } },
}
// ── 녹화·인코딩
const FONT = process.platform === 'win32' ? 'C\\:/Windows/Fonts/malgunbd.ttf' : '/root/.fonts/Pretendard-Bold.otf'
const FONT2 = process.platform === 'win32' ? 'C\\:/Windows/Fonts/malgun.ttf' : '/root/.fonts/Pretendard-SemiBold.otf'
const tx = s => s.replace(/\\/g, '\\\\').replace(/'/g, '\u2019').replace(/:/g, '\\:').replace(/%/g, '\\%').replace(/,/g, '\\,')
const report = []
// ── 옆에 띄울 리모컨 그림 (누른 버튼만 분홍)
const RK = ['idle', 'up', 'down', 'left', 'right', 'ok', 'back', 'h', 'chUp', 'chDown', 'mic'], RDIR = path.join(OUT, 'remote'); fs.mkdirSync(RDIR, { recursive: true })
{ const rp = await b.newPage({ viewport: { width: 260, height: 640 } })
  for (const k of RK) { const on = x => x === k ? '#ff2e93' : '#3a3a40'
    await rp.setContent(`<body style="margin:0;background:transparent"><div style="position:absolute;left:20px;top:10px;width:220px;height:620px;border-radius:110px 110px 60px 60px;background:#1c1c20;border:2px solid #4a4a52">
    <div style="position:absolute;left:80px;top:40px;width:60px;height:60px;border-radius:30px;background:${on('mic')};display:flex;align-items:center;justify-content:center"><div style="position:relative;width:30px;height:40px"><div style="position:absolute;left:8px;top:0;width:14px;height:24px;border-radius:7px;background:#fff"></div><div style="position:absolute;left:2px;top:12px;width:26px;height:18px;border:3px solid #fff;border-top:none;border-radius:0 0 13px 13px;box-sizing:border-box"></div><div style="position:absolute;left:13px;top:30px;width:4px;height:8px;background:#fff"></div></div></div>
    <div style="position:absolute;left:20px;top:140px;width:180px;height:180px;border-radius:90px;background:#2a2a30"></div>
    <div style="position:absolute;left:90px;top:148px;width:40px;height:40px;clip-path:polygon(50% 20%,85% 80%,15% 80%);background:${k==='up'?'#ff2e93':'#bbb'}"></div>
    <div style="position:absolute;left:90px;top:272px;width:40px;height:40px;clip-path:polygon(15% 20%,85% 20%,50% 80%);background:${k==='down'?'#ff2e93':'#bbb'}"></div>
    <div style="position:absolute;left:28px;top:210px;width:40px;height:40px;clip-path:polygon(20% 50%,80% 15%,80% 85%);background:${k==='left'?'#ff2e93':'#bbb'}"></div>
    <div style="position:absolute;left:152px;top:210px;width:40px;height:40px;clip-path:polygon(80% 50%,20% 15%,20% 85%);background:${k==='right'?'#ff2e93':'#bbb'}"></div>
    <div style="position:absolute;left:70px;top:190px;width:80px;height:80px;border-radius:40px;background:${on('ok')};color:#fff;font:700 24px sans-serif;display:flex;align-items:center;justify-content:center">OK</div>
    <div style="position:absolute;left:28px;top:350px;width:72px;height:56px;border-radius:28px;background:${on('back')};color:#fff;font:700 30px sans-serif;display:flex;align-items:center;justify-content:center">↩</div>
    <div style="position:absolute;left:120px;top:350px;width:72px;height:56px;border-radius:28px;background:${on('h')};color:#fff;font:700 28px sans-serif;display:flex;align-items:center;justify-content:center">⌂</div>
    <div style="position:absolute;left:70px;top:430px;width:80px;height:150px;border-radius:40px;background:#3a3a40;overflow:hidden;color:#fff;font:700 22px sans-serif">
     <div style="height:75px;display:flex;align-items:center;justify-content:center;background:${on('chUp')}">CH ▲</div><div style="height:75px;display:flex;align-items:center;justify-content:center;background:${on('chDown')}">CH ▼</div></div></div></body>`)
    await rp.screenshot({ path: path.join(RDIR, k + '.png'), omitBackground: true }) }
  await rp.close() }
for (const [n, sc] of Object.entries(SCENES)) {
  if (ONLY.length && !ONLY.includes(n)) continue
  const dir = path.join(OUT, 'scene' + n); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir + '/f', { recursive: true })
  cur = { dir, frames: [], caps: [], mics: [], cuts: [], keys: [] }; await W(600)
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
  let vf = `[0:v]fps=30,scale=1600:900:flags=lanczos,pad=1920:1080:0:0:color=0x0b0b0e[tv];[tv][1:v]overlay=x=1630:y=130[r0]`
  used.forEach((k, i) => { const en = c.keys.filter(x => x.k === k).map(x => { const a = Math.max(0, O(x.t)); return `between(t,${a.toFixed(2)},${(a + 0.7).toFixed(2)})` }).join('+')
    vf += `;[r${i}][${i + 2}:v]overlay=x=1630:y=130:enable='${en}'[r${i + 1}]` })
  vf += `;[r${used.length}]format=yuv420p,`
  vf += `drawbox=x=48:y=940:w=1824:h=100:color=0x1c1c20@1:t=fill,drawbox=x=48:y=940:w=8:h=100:color=0xff2e93@1:t=fill,`
  vf += `drawtext=fontfile='${FONT}':text='STEP ${sc.step}':fontsize=28:fontcolor=0xff2e93:x=84:y=960,`
  vf += `drawtext=fontfile='${FONT2}':text='${tx(sc.title)}':fontsize=24:fontcolor=0x9aa3b8:x=84:y=998`
  c.caps.forEach((cp, i) => { const a = Math.max(0, O(cp.t)), z = i + 1 < c.caps.length ? O(c.caps[i + 1].t) : dur
    vf += `,drawtext=fontfile='${FONT}':text='${tx(cp.text)}':fontsize=44:fontcolor=white:x=270:y=966:enable='between(t,${a.toFixed(2)},${z.toFixed(2)})'` })
  c.mics.forEach(m => { const a = Math.max(0, O(m.a)), z = O(m.z || m.a + 2.5); const e = `enable='between(t,${a.toFixed(2)},${z.toFixed(2)})'`
    vf += `,drawbox=x=480:y=740:w=640:h=104:color=0x0b0e18@0.86:t=fill:${e},drawtext=fontfile='${FONT}':text='${tx('“' + m.text + '”')}':fontsize=54:fontcolor=white:x=800-tw/2:y=762:${e}` })
  vf += '[v]'; fs.writeFileSync(dir + '/filter.txt', vf)
  const r = spawnSync(FF, ['-hide_banner', '-y', '-f', 'concat', '-safe', '0', '-i', dir + '/frames.txt', '-i', path.join(RDIR, 'idle.png'), ...used.flatMap(k => ['-i', path.join(RDIR, k + '.png')]), '-filter_complex_script', dir + '/filter.txt', '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(OUT, `scene${n}.mp4`)], { encoding: 'utf8' })
  report.push({ n, ok: !r.status, err: r.status ? r.stderr.slice(-600) : undefined, dur: dur.toFixed(1), fps: (c.frames.length / (c.frames.at(-1).t - t0)).toFixed(0), cuts: c.cuts.length, say: c.say, caps: c.caps.map(x => x.text) })
  await p.screenshot({ path: path.join(OUT, `scene${n}_last.png`) })
}
await b.close(); console.log(JSON.stringify(report, null, 1))
