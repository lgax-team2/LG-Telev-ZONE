// 옛 확인 화면(legacy/zone-flow)과 React 화면(src/tv)을 같은 리모컨 순서로 눌러 비교.
//   1) 상태: 화면 id · 포커스 칸 · 안내 글이 매 단계 같아야 함 (다르면 실패)
//   2) 그림: 옮긴 화면(PORTED)은 1920×1080 스크린샷 픽셀 차이가 MAX_DIFF 이하여야 함 (다르면 실패, tools/parity-out/ 에 그림)
// 쓰는 법: pnpm parity   (크롬 경로는 CHROME_PATH, 기본 /usr/bin/google-chrome · CI ubuntu-latest 에 있음)
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import pixelmatch from 'pixelmatch'
import { chromium } from 'playwright-core'
import { PNG } from 'pngjs'
import { createServer } from 'vite'
import { PORTED } from '../src/tv/state/ported.js'

const ROOT = resolve(import.meta.dirname, '..')
const OUT = resolve(ROOT, 'tools/parity-out')
const MAX_DIFF = Number(process.env.PARITY_MAX_DIFF || 0.02)   // 픽셀 2% (사진 압축·글꼴 안티앨리어싱 차이 여유)

// 누를 순서들 (각각 새로 열고 처음부터). 옮긴 화면이 늘면 여기에 더함
const RUNS = {
  '처음 설정 기본': ['ok', 'ok', 'right', 'ok', 'down', 'down', 'ok', 'home'],
  '장르 없이 다음 · 뒤로': ['ok', 'up', 'ok', 'back', 'right', 'right', 'ok', 'down', 'ok'],
  '카드 줄 끝까지 내리기': ['ok', 'down', 'down', 'down', 'right', 'ok', 'up', 'up', 'left', 'left', 'ok', 'up', 'ok'],
  '홈 버튼 바로': ['home', 'back'],
  '01-2 고르기·건너뛰기': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'right', 'ok', 'down', 'down', 'down', 'ok', 'up', 'up', 'up', 'up', 'left', 'ok'],
  '01-2 다음 없이·뒤로': ['ok', 'ok', 'up', 'ok', 'up', 'right', 'ok', 'back', 'right', 'ok', 'up', 'ok', 'ok'],
  '01-2 말로 찾기': ['ok', 'ok', 'right', 'right', 'ok', 'up', 'ok', 'voice:동물농장 찾아줘', 'ok', 'back', 'voice:없는거', 'back', 'voice:다 골랐어'],
  '03 정보 띠 숨기기·보이기': ['home', 'back', 'ok', 'ok', 'right', 'down', 'ok', 'left', 'back', 'back', 'back'],
  '03 정보 띠 뒤로': ['home', 'back', 'back', 'up', 'ok', 'back', 'back'],
  '04 홈 둘러보기': ['home', 'up', 'up', 'down', 'right', 'down', 'down', 'right', 'right', 'right', 'right', 'right', 'left', 'down', 'up', 'up', 'up', 'left'],
  '04 홈 → 05 편성표 → 재생': ['home', 'right', 'ok', 'down', 'down', 'down', 'down', 'down', 'up', 'back', 'right', 'ok', 'down', 'ok', 'back', 'back'],
  '04 홈 바로 보기·지금 시청': ['home', 'down', 'down', 'down', 'ok', 'back', 'back', 'ok', 'back', 'back', 'down', 'down', 'right', 'right', 'ok', 'back'],
  '06 ZONE 둘러보기·07 들어가기': ['home', 'down', 'down', 'ok', 'down', 'right', 'right', 'left', 'up', 'right', 'ok', 'up', 'down', 'right', 'back', 'back', 'down', 'down', 'right', 'ok', 'right', 'right', 'ok', 'back', 'back'],
  '06 ZONE 방송 → 끝 → 07 더하기': ['home', 'down', 'down', 'ok', 'ok', 'end', 'right', 'ok', 'ok', 'back', 'end', 'back', 'back', 'back'],
  '07 건너뛰기 두 번': ['home', 'down', 'down', 'ok', 'ok', 'end', 'up', 'right', 'ok', 'end', 'back', 'end', 'back', 'back'],
  '07 넓히기 기다리기·기존 편성': ['home', 'down', 'down', 'right', 'ok', 'down', 'ok', 'end', 'right', 'ok', 'wait:3700', 'back', 'right', 'ok', 'up', 'ok', 'back'],
  '하루표 방송 끝 → 다음 방송': ['home', 'back', 'end', 'end', 'back', 'back'],
  '10 My Point 말로·저장·보내기': ['home', 'back', 'say:저게 뭐야?', 'right', 'ok', 'left', 'ok', 'down', 'back', 'down', 'up', 'back'],
  '10 My Point → ZONE': ['home', 'back', 'say:저게 뭐야?', 'down', 'ok', 'back', 'back', 'say:담아 줘', 'back', 'say:내 폰으로 보내 줘', 'back', 'back'],
  // 03 정보 띠는 5초 뒤 저절로 숨으니, 방송이 바뀌지 않는 말은 두 개까지만 잇달아 (두 화면 시각 차이로 흔들리지 않게)
  '음성 예시 문장': ['home', 'say:뭐라고 말하면 돼?', 'say:전체 편성표 보여줘', 'say:요리 ZONE 열어줘', 'say:추억 ZONE 열어줘', 'say:홈 화면 보여줘', 'back', 'say:다음 방송 틀어줘', 'say:지금 뭐 해?', 'say:이 방송 빼줘',
    'say:다른 분위기 추천해줘', 'back', 'say:이거 말고 딴 거 볼래', 'say:이거 말고 딴 거 볼래', 'say:이거 말고 딴 거 볼래', 'say:이거 말고 딴 거 볼래', 'say:자막 켜줘', 'say:자막 꺼줘', 'say:담아 줘'],
  'ZONE 기능 (서버 없이) · 레시피 말로': ['home', 'back', 'say:이 레시피 정리해줘', 'down', 'right', 'ok', 'right', 'ok', 'back', 'say:이 레시피 정리해줘', 'ok', 'back'],
  'My Point → ZONE → 기능': ['home', 'back', 'say:저게 뭐야?', 'down', 'ok', 'ok', 'up', 'ok', 'back', 'back', 'back'],
  '11 → 12 → 13 (서버 없이 기본 그림)': ['home', 'goto:s11', 'right', 'left', 'ok', 'right', 'right', 'left', 'ok', 'ok', 'down', 'ok', 'goto:s11', 'right', 'ok'],
  '08 변경된 편성 (옛 화면도 가는 길 없음)': ['home', 'down', 'down', 'ok', 'up', 'right', 'ok', 'down', 'ok', 'wait:3700', 'goto:s08', 'right', 'left', 'ok', 'goto:s08', 'right', 'ok', 'back'],
  '12 광고 보고 13': ['home', 'goto:s12', 'ok', 'wait:3600', 'down', 'back', 'goto:s12', 'back'],
  // 'a|b' = 옛 화면은 a, 새 화면은 b ('b+c' = 차례로 둘) (12/14 사용자: 드로어에서 편집·삭제 = 카드에서 위, 오른쪽 = 옆 카드)
  '04 전체보기 드로어 · 삭제 · 추천': ['home', 'down', 'ok', 'right|up', 'right', 'ok', 'ok', 'down', 'down', 'down', 'down', 'up', 'down', 'ok', 'back', 'down', 'ok', 'back'],
  '드로어 → 새 ZONE 만들기 → 지금 시청': ['home', 'down', 'ok', 'down', 'down', 'down', 'ok', 'down', 'ok', 'wait:1400', 'left', 'right', 'ok', 'wait:4300', 'back', 'back'],
  '새 ZONE 만들기 말로 · 뒤로': ['home', 'say:새 ZONE 만들어 줘', 'ok', 'down', 'right', 'down', 'back', 'say:새 ZONE 만들어 줘', 'voice:동물 방송 보고 싶어', 'wait:1400', 'voice:좋아', 'down', 'back'],
  '드로어 편집 → 07 · 만든 ZONE 다시 만들기': ['home', 'down', 'ok', 'right|up', 'ok', 'back', 'say:새 ZONE 만들어 줘', 'down', 'down', 'right', 'ok', 'wait:1400', 'ok', 'right|up', 'ok', 'back', 'back'],
  '04 말로 찾기': ['home', 'up', 'ok', 'down', 'ok', 'back', 'up', 'ok', 'voice:동네 찾아 줘', 'ok', 'home', 'say:가요무대 찾아 줘', 'voice:닫아'],
  '음량·채널 옆 단추 · 번호로': ['home', 'back', 'volUp', 'volUp', 'volDown', 'chUp', 'chUp', 'chDown', 'wait:2700', 'ch:7', 'ch:250', 'home', 'volDown', 'chUp', 'back', 'ch:19'],
  '말 한 마디 (서버 없이)': ['home', 'back', 'voice:아무 말이나', 'voice:자막켜줘', 'voice:전체 편성표 보여줘', 'back', 'voice:요리 ZONE 열어줘', 'wait:8200'],
  '03 확인 두 번 = 드로어': ['home', 'back', 'ok2', 'right|up', 'down|down+down', 'ok', 'back', 'back', 'ok2', 'back', 'say:나의 ZONE 보여줘', 'home'],
  '01-2 끝까지 내리기': ['ok', 'ok', 'right', 'ok', 'right', 'ok', 'down', 'down', 'ok', 'up', 'ok', 'down', 'down', 'down', 'down', 'down', 'down', 'down', 'down', 'ok', 'home'],
}

// 서버를 켜고 비교 (PARITY_SERVER=http://127.0.0.1:8000, 백엔드 pnpm dev:be + pnpm sample): 하루표 엔진(POST …/tv/plan) 편성으로 두 화면이 같은지.
//   옛 화면 = 백엔드가 내주는 /api/zones/demo/voice/tv-old, 새 화면 = ?senior=demo (vite 가 /api 를 백엔드로 넘김). 시각은 둘 다 ?clock=10:00
const SERVER = process.env.PARITY_SERVER || ''
const SERVER_RUNS = {
  '엔진: 처음 설정 → 하루표 · 홈 · 편성표': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'wait:1500', 'ok', 'up', 'right', 'ok', 'wait:3000', 'ok', 'home', 'wait:300', 'down', 'right', 'ok', 'down', 'down', 'ok', 'home', 'ok'],
  '엔진: 채널 ▲▼ · 번호로 · 다음 방송': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'wait:1500', 'ok', 'up', 'right', 'ok', 'wait:3000', 'chUp', 'chUp', 'chDown', 'ch:7', 'ch:8', 'ch:101', 'wait:4300', 'say:다음 방송 틀어줘', 'say:다음 방송 틀어줘', 'volUp'],
  '엔진: 말 · My Point · 찾기 · 만들기': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'wait:1500', 'ok', 'up', 'right', 'ok', 'wait:3000', 'voice:7번 틀어줘', 'wait:1500', 'voice:요리 ZONE 열어줘', 'wait:1500', 'home', 'say:저게 뭐야?', 'wait:2000', 'home', 'up', 'ok', 'voice:동물농장 찾아 줘', 'wait:2000', 'back', 'say:새 ZONE 만들어 줘', 'voice:옛날 노래랑 여행', 'wait:3000', 'ok', 'wait:500', 'back'],
  '엔진: 빨리 감기': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'wait:1500', 'ok', 'up', 'right', 'ok', 'wait:3000', 'ff', 'wait:3000', 'ok', 'wait:500', 'ff', 'wait:3000', 'back', 'ffundo', 'wait:500'],
  '엔진: ZONE · 07 더하기': ['ok', 'ok', 'right', 'ok', 'up', 'ok', 'wait:1500', 'ok', 'up', 'right', 'ok', 'wait:3000', 'say:요리 ZONE 열어줘', 'down', 'right', 'ok', 'back', 'up', 'ok', 'end', 'wait:500', 'ok', 'wait:4000', 'say:추억 ZONE 열어줘', 'ok'],
}
// 옛 화면의 알려진 버그: 이 순서의 이 단계는 화면 id·안내 글만 맞춤 (포커스는 옛 화면이 틀림)
//   07 고른 뒤 확인(p7) → 옛 화면은 다시 그리지 않아 포커스가 '되돌리기'에 남음 (다음에 그릴 때 아무것도 안 고름으로 바뀜)
//   새 ZONE 만들기 '살펴보고 있어요'(0.9초 뒤 저절로 넘어감) → 두 화면 그림을 찍는 사이에 한쪽이 넘어갈 수 있어 화면 id·안내 글만 맞춤
// 피그마 새 화면 (12/14): 07.1 저장한 정보(sv)는 옛 화면에 없고, 13 여행 결과는 07.3 새 틀(버튼 가로·여행 상품 보기)
//   → 새 화면이 그 화면으로 가면 그 순서는 거기서 비교 끝 (그 화면 동작은 단위 테스트가 봄)
const NEW_ONLY = ['sv', 's13']
// 사용자가 없앤 옛 버튼 (12/14: ZONE 화면 '취향 더하기·넓히기'(fork) 버튼 없앰 → 07 은 방송이 끝나면 저절로) → 옛 화면이 그 칸에 가면 비교 끝
const GONE = ['fork']
// 이름만 바뀐 칸 (12/15 사용자: 홈 아래 띠 '최근 시청 이어보기'(resume) 자리 = '저장한 정보'(svgo), 이어보기는 검색창 왼쪽 resume 으로)
const SAME_ID = { svgo: 'resume' }
const KNOWN = { '06 ZONE 방송 → 끝 → 07 더하기': [9], '드로어 → 새 ZONE 만들기 → 지금 시청': [9], '새 ZONE 만들기 말로 · 뒤로': [9], '드로어 편집 → 07 · 만든 ZONE 다시 만들기': [11] }
// 전체보기(04 'all')·마이크는 옛 화면에서 flows.js 판(드로어·찾기)이 열림 → 그 판을 옮길 때 09 순서를 더함

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, ...(SERVER ? { proxy: { '/api': SERVER } } : {}) } })
await server.listen()
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] })
mkdirSync(OUT, { recursive: true })

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  // 바깥 주소(글꼴 CDN·유튜브·중계)는 막음 → 두 화면 모두 같은 조건 (CI 에서 네트워크에 따라 흔들리지 않게)
  await page.route(u => !u.href.startsWith(base) && !(SERVER && u.href.startsWith(SERVER)), r => r.abort())
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForFunction(() => window.TVRemote)
  await page.evaluate(() => document.fonts.ready)
  await page.addStyleTag({ content: '.zfrelay{display:none!important}' })   // 리모컨 중계 배지 (화면 밖 안내)
  await page.waitForTimeout(300)
  return { page, errors }
}
const stateOf = p => p.evaluate(() => { const s = window.TVRemote.state(); return { screen: s.screen, focus: s.focus, toast: s.toast } })
async function shot(p) { await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); return PNG.sync.read(await p.screenshot()) }

let failed = 0
const report = []
for (const [name, keys] of Object.entries(SERVER ? SERVER_RUNS : RUNS).filter(([n]) => !process.env.PARITY_ONLY || n.includes(process.env.PARITY_ONLY))) {   // PARITY_ONLY=말 = 이름에 그 말이 든 것만
  // ?speech=off: 옛 화면의 TV 말소리 끔. ?zrelay=off: 옛 화면이 중계에 안 붙음
  const old = await open(SERVER ? `${SERVER}/api/zones/demo/voice/tv-old?speech=off&zrelay=off&clock=10:00` : `${base}legacy/index.html?speech=off&zrelay=off&clock=10:00`)
  const neu = await open(`${base}index.html?zrelay=off${SERVER ? '&senior=demo&clock=10:00' : ''}`)
  for (let i = 0; i <= keys.length; i++) {
    const k = keys[i - 1]
    if (k) {
      // 'voice:말' = 폰 리모컨에서 그 말을 한 셈 (TVRemote.voice)
      // 'wait:ms' = 그만큼 기다림 (저절로 넘어가는 화면)
      // 'say:말' = 음성 예시 문장 (TVRemote.say)
      // 'ok2' = 확인 두 번 빠르게 (03 에서 = 나의 ZONE 드로어)
      // 'ch:번호' = 번호로 바로 (TVRemote.channel)
      // 'ff' · 'ffundo' = 진행자 빨리 감기 (Shift+F · Shift+R)
      const run = b => b === 'ff' ? (window.__fastForward || window.TVRemote.fastForward)() : b === 'ffundo' ? (window.__fastForwardUndo || window.TVRemote.fastForwardUndo)() : b.startsWith('ch:') ? window.TVRemote.channel(+b.slice(3)) : b === 'ok2' ? (window.TVRemote.press('ok'), window.TVRemote.press('ok')) : b.startsWith('voice:') ? window.TVRemote.voice(b.slice(6)) : b.startsWith('say:') ? window.TVRemote.say(b.slice(4)) : window.TVRemote.press(b)
      // 'goto:화면' = 서버 없이는 못 가는 화면(11~13·광고)을 바로 엶 (옛 화면은 안쪽 st 를 바꾸고 다시 그림)
      if (k.startsWith('wait:')) await neu.page.waitForTimeout(+k.slice(5))
      else if (k.startsWith('goto:')) {
        const s = k.slice(5)
        await old.page.evaluate(s => window.ZF.X(`st.s = '${s}'; st.f = 0; st.ad = 3; render()`), s); await neu.page.evaluate(s => window.TVRemote.goto(s), s); await neu.page.waitForTimeout(150)
      }
      else { const [ka, kb = ka] = k.split('|'); await old.page.evaluate(run, ka); for (const x of kb.split('+')) await neu.page.evaluate(run, x); await neu.page.waitForTimeout(/^(voice|say):/.test(k) ? 300 : k === 'ok' ? 350 : 120) }   // 확인 두 번 빠르게(0.3초) = 03 사이드바라, 확인 사이는 띄움
    }
    const a = await stateOf(old.page), b = await stateOf(neu.page)
    if (SAME_ID[b.focus]) b.focus = SAME_ID[b.focus]
    if (GONE.includes(a.focus) && b.focus !== a.focus) { report.push(`· [${name}] ${k} → 옛 ${a.screen}/${a.focus} (사용자가 없앤 버튼) · 여기서 비교 끝`); break }
    if (NEW_ONLY.includes(b.screen)) { report.push(`· [${name}] ${k} → 새 ${b.screen} (피그마 새 화면, 옛 화면 없음) · 여기서 비교 끝`); break }
    // 안 옮긴 화면은 화면 id 만 맞춤 (포커스·안내는 옮길 때 맞춤)
    const loose = (KNOWN[name] || []).includes(i)
    const same = PORTED.includes(a.screen) && !loose ? JSON.stringify(a) === JSON.stringify(b) : a.screen === b.screen && (!loose || a.toast === b.toast)
    let px = null
    if (same && PORTED.includes(a.screen) && !loose) {
      const [A, B] = await Promise.all([shot(old.page), shot(neu.page)]), D = new PNG({ width: A.width, height: A.height })
      px = pixelmatch(A.data, B.data, D.data, A.width, A.height, { threshold: 0.15 }) / (A.width * A.height)
      if (px > MAX_DIFF) {
        const tag = `${name.replace(/\s+/g, '_')}-${String(i).padStart(2, '0')}`
        writeFileSync(resolve(OUT, `${tag}-old.png`), PNG.sync.write(A)); writeFileSync(resolve(OUT, `${tag}-new.png`), PNG.sync.write(B)); writeFileSync(resolve(OUT, `${tag}-diff.png`), PNG.sync.write(D))
      }
    }
    const ok = same && (px === null || px <= MAX_DIFF)
    if (!ok) failed++
    report.push(`${ok ? '✓' : '✗'} [${name}] ${i ? k : '(처음)'} → 옛 ${a.screen}/${a.focus}${a.toast ? ` "${a.toast}"` : ''}` +
      (same ? '' : ` · 새 ${b.screen}/${b.focus}${b.toast ? ` "${b.toast}"` : ''}`) + (px === null ? '' : ` · 그림 차이 ${(px * 100).toFixed(2)}%`))
  }
  for (const [who, x] of [['옛', old], ['새', neu]]) { if (x.errors.length) { failed++; report.push(`✗ [${name}] ${who} 화면 오류: ${x.errors.join(' | ')}`) } await x.page.close() }
}
await browser.close()
await server.close()
console.log(report.join('\n'))
console.log(failed ? `\n다른 곳 ${failed}군데 (그림은 tools/parity-out/)` : '\n모두 같음')
process.exit(failed ? 1 : 0)
