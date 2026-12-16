// 서버 연결 주소와 기능 조회 캐시. 로컬은 ?senior=demo1, Vercel 배포는 기본 demo1.
export const enc = encodeURIComponent
export type JsonRequest = Omit<RequestInit, 'body'> & { body?: unknown }

export function zapiFrom(loc = typeof location !== 'undefined' ? location : null) {
  if (!loc) return null
  const match = loc.pathname.match(/\/api\/zones\/([^/]+)\/voice\/tv/)
  if (match) return decodeURIComponent(match[1])
  const seniorId = new URLSearchParams(loc.search).get('senior')
  if (seniorId) return seniorId === 'off' ? null : seniorId
  return /\.vercel\.app$/.test(loc.hostname || '') ? 'demo1' : null
}

export async function jfetch(url: string, options: JsonRequest = {}) {
  const { body, ...request } = options
  const headers = new Headers(request.headers)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetch(url, {
    ...request, headers, body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(`${response.status} ${typeof error.detail === 'string' ? error.detail : ''}`.trim())
  }
  return response.status === 204 ? null : response.json()
}

// 화면 칸에 들어갈 제목: 앞의 [머리말]을 빼고 13자로 줄인다.
export function engShort(title: string) {
  const clean = String(title).replace(/^(\[[^\]]*\]\s*)+/, '').trim() || String(title)
  return clean.length > 13 ? clean.slice(0, 12) + '…' : clean
}

export const OFFLINE = '서버 없이 연 화면이라 기능 결과를 못 불러와요. 백엔드를 켜고 http://localhost:8000/api/zones/demo1/voice/tv 로 열어 주세요.'
const GET_TTL = 60000

export function makeZf(seniorId: string | null, fetchJson = jfetch) {
  let resolvedSenior: Promise<string> | null = null
  const cache = new Map<string, { at: number; response: ReturnType<typeof fetchJson> }>()

  function resolveSenior() {
    if (!resolvedSenior) {
      resolvedSenior = fetchJson(`/api/zones/${enc(seniorId)}/features/who`)
        .then(result => String(result.senior_id))
        .catch(error => { resolvedSenior = null; throw error })
    }
    return resolvedSenior
  }

  async function requestFeature(path: string, options?: JsonRequest) {
    if (!seniorId) throw new Error(OFFLINE)
    const resolvedId = await resolveSenior()
    const url = `/api/zones/${enc(resolvedId)}/features/${path}`
    if (options?.method && options.method.toUpperCase() !== 'GET') {
      // 저장(prefs·places)만 기억을 비움. hobby·recipe·trip·look 같은 계산 요청은 미리 받아 둔 답을 지우지 않음 (12/16 '기능 3초 안')
      const saves = /^(prefs|places)\b/.test(path)
      if (saves) cache.clear()
      try { return await fetchJson(url, options) }
      finally { if (saves) cache.clear() } // 저장 도중 읽어 온 이전 값도 다시 읽도록 한다.
    }
    const cached = cache.get(url)
    if (cached && Date.now() - cached.at < GET_TTL) return cached.response
    // 오래된 답이 있으면 그걸 바로 주고 뒤에서 새로 받음 (기다림 없이)
    if (cached) { refresh(url, options); return cached.response }
    return refresh(url, options)
  }
  function refresh(url: string, options?: JsonRequest) {
    const response = fetchJson(url, options)
    cache.set(url, { at: Date.now(), response })
    response.catch(() => {
      if (cache.get(url)?.response === response) cache.delete(url)
    })
    return response
  }

  requestFeature.pre = (paths: string[]) => {
    if (seniorId) paths.forEach(path => { void requestFeature(path).catch(() => {}) })
  }
  return requestFeature
}
