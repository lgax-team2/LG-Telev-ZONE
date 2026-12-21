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

// 12/21 심사 대비: 배포 직후 서버가 다시 켜지는 몇 초(502·503·504·연결 끊김)에 빈 답이 나던 것 → 1.2초 뒤 한 번만 다시.
// 504 는 서버가 이미 일을 했을 수 있어 읽기(GET)와 말 알아듣기(/voice)만 다시 (저장 같은 건 두 번 안 함)
const RETRY_MS = 1200
const retryable = (url: string, method: string, status: number) =>
  status === 502 || status === 503 || (status === 504 && (method === 'GET' || /\/voice(\/web)?$/.test(url.split('?')[0])))

export async function jfetch(url: string, options: JsonRequest = {}, retried = false): Promise<any> {
  const { body, ...request } = options
  const headers = new Headers(request.headers)
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const method = String(request.method || 'GET').toUpperCase()
  const again = () => new Promise(res => setTimeout(res, RETRY_MS)).then(() => jfetch(url, options, true))
  let response: Response
  try {
    response = await fetch(url, {
      ...request, headers, body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (err) {
    if (!retried && !request.signal?.aborted) return again()
    throw err
  }
  if (!response.ok && !retried && retryable(url, method, response.status)) return again()
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(`${response.status} ${typeof error.detail === 'string' ? error.detail : ''}`.trim())
  }
  return response.status === 204 ? null : response.json()
}

// 화면 칸에 들어갈 제목: 앞의 [머리말]을 빼고 13자로 줄인다.
// 12/16 2차 점검: 유튜브 제목 그대로('｜#골라듄다큐'·이모지·'| KBS 20201226 방송')를 화면·My Point 가 읽던 것 → 사람이 읽는 제목만
const BCAST = '(?:KBS\\d?|MBC|SBS|EBS|MBN|JTBC|TV조선|채널A|tvN|OBS)'
export function tidyTitle(title: string) {
  const raw = String(title || '')
  let t = raw.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}]/gu, '').replace(/\uFE0F|\u200D/g, '')
  t = t.replace(/#[^\s#|｜]+/g, ' ')
  const parts = t.split(/\s*[|｜]\s*/).map(x => x.trim()).filter(Boolean)
  t = parts.length > 1 && parts[0].length >= 4 ? parts[0] : parts.join(' ')
  t = t.replace(/^(\[[^\]]*\]\s*)+/, '')
  t = t.replace(new RegExp(`(\\s*\\[[^\\]]*\\])*\\s*${BCAST}?\\s*\\d{4,8}\\s*방송\\s*$`), '')
  t = t.replace(/(\s*\[[^\]]*\])+\s*$/, '').replace(/\s{2,}/g, ' ').replace(/[\s~·,-]+$/, '').trim()
  return t || raw.trim()
}

export function engShort(title: string) {
  const clean = tidyTitle(title)
  return clean.length > 13 ? clean.slice(0, 12) + '…' : clean
}

export const OFFLINE = '서버 없이 연 화면이라 기능 결과를 못 불러와요. 백엔드를 켜고 http://localhost:8000/api/zones/demo1/voice/tv 로 열어 주세요.'
const GET_TTL = 60000

// 12/18: 저장한 곳은 부스(방)마다 따로 (?room=). 시연 가구 하나를 모든 방이 같이 쓰면 남이 저장한 곳이 내 목록에 끼어들었음. 기본 방(demo)은 그대로
const ROOM = (typeof location !== 'undefined' ? new URLSearchParams(location.search).get('room') || '' : '').replace(/[^\w-]/g, '').slice(0, 32)
export const roomScoped = (id: string, path: string) => (ROOM && ROOM !== 'demo' && /^(places|outing)\b/.test(path) ? `${id}@${ROOM}` : id)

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
    const url = `/api/zones/${enc(roomScoped(resolvedId, path))}/features/${path}`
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
