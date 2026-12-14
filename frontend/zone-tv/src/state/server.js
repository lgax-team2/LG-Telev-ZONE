// 서버(백엔드) 연결. 옛 화면과 같은 규칙: 백엔드가 이 화면을 /api/zones/{id}/voice/tv 로 내줄 때만 진짜로 부르고,
// 파일·Vercel·개발 서버로 열면 고정 예시 그대로. 개발 서버에서 백엔드를 붙이려면 주소에 ?senior=demo1 (vite 가 /api 를 8000 으로 넘김)
export const enc = encodeURIComponent

export function zapiFrom(loc = typeof location !== 'undefined' ? location : null) {
  if (!loc) return null
  const m = loc.pathname.match(/\/api\/zones\/([^/]+)\/voice\/tv/)
  if (m) return decodeURIComponent(m[1])
  const q = new URLSearchParams(loc.search).get('senior')
  if (q) return q === 'off' ? null : q
  // 12/14 사용자: 배포 주소(Vercel /tv/)는 기본으로 백엔드에 붙음 (vercel.json 이 /api 를 AWS 로 넘김). ?senior=off 면 예시만
  return /\.vercel\.app$/.test(loc.hostname || '') ? 'demo1' : null
}

export async function jfetch(u, opt) {
  const r = await fetch(u, opt && opt.body ? { ...opt, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opt.body) } : opt)
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(`${r.status} ${typeof d.detail === 'string' ? d.detail : ''}`.trim()) }
  return r.status === 204 ? null : r.json()
}

// 제목을 화면 칸에 들어가게 ([머리말] 빼고 13자) — 이 짧은 제목이 화면 안에서 방송 이름(열쇠)
export const engShort = t => { const c = String(t).replace(/^(\[[^\]]*\]\s*)+/, '').trim() || String(t); return c.length > 13 ? c.slice(0, 12) + '…' : c }

// ZONE 기능 API (backend/app/zone/features_api.py). 어르신 id 는 …/features/who 로 받음 (DB 에 없는 id 면 DB 첫 어르신)
export const OFFLINE = '서버 없이 연 화면이라 기능 결과를 못 불러와요. 백엔드를 켜고 http://localhost:8000/api/zones/demo1/voice/tv 로 열어 주세요.'
export function makeZf(zapi, fetchJson = jfetch) {
  let who = null
  return async (path, opt) => {
    if (!zapi) throw new Error(OFFLINE)
    if (!who) who = (await fetchJson(`/api/zones/${enc(zapi)}/features/who`)).senior_id
    return fetchJson(`/api/zones/${enc(who)}/features/${path}`, opt)
  }
}
