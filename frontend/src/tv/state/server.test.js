import { afterEach, describe, expect, it, vi } from 'vitest'
import { jfetch, makeZf, zapiFrom } from './server.ts'

afterEach(() => vi.unstubAllGlobals())
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

describe('서버 연결과 기능 조회 캐시', () => {
  it('백엔드 경로·개발용 id·배포 기본값·연결 끄기를 구분한다', () => {
    expect(zapiFrom(new URL('http://localhost:8000/api/zones/s1/voice/tv'))).toBe('s1')
    expect(zapiFrom(new URL('http://localhost:5174/?senior=demo1'))).toBe('demo1')
    expect(zapiFrom(new URL('https://tv.vercel.app/tv/'))).toBe('demo1')
    expect(zapiFrom(new URL('https://tv.vercel.app/tv/?senior=off'))).toBeNull()
    expect(zapiFrom(new URL('http://localhost:5174/'))).toBeNull()
  })
  it('JSON 본문과 기존 헤더를 보존하고 204를 처리한다', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetch)
    expect(await jfetch('/test', { method: 'POST', body: false, headers: { 'X-Test': 'tv' } })).toBeNull()
    const options = fetch.mock.calls[0][1]
    expect(options.body).toBe('false')
    expect(options.headers.get('X-Test')).toBe('tv')
    expect(options.headers.get('content-type')).toBe('application/json')
  })
  it('실패 응답을 성공 데이터로 취급하지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: '없는 방송' }), { status: 404 })))
    await expect(jfetch('/test')).rejects.toThrow('404 없는 방송')
  })
  it('동시에 읽어도 사용자 확인과 같은 GET 요청은 한 번만 한다', async () => {
    const who = deferred()
    const fetch = vi.fn(path => path.endsWith('/who') ? who.promise : Promise.resolve({ places: [] }))
    const feature = makeZf('demo1', fetch)
    const first = feature('places'), second = feature('places')
    who.resolve({ senior_id: 's1' })
    await Promise.all([first, second])
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/zones/demo1/features/who', '/api/zones/s1/features/places'])
  })
  it('실패한 GET은 다음 시도 때 다시 조회한다', async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ senior_id: 's1' }).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ places: [1] })
    const feature = makeZf('demo1', fetch)
    await expect(feature('places')).rejects.toThrow('offline')
    await expect(feature('places')).resolves.toEqual({ places: [1] })
    expect(fetch).toHaveBeenCalledTimes(3)
  })
  it('저장 도중 읽은 이전 목록도 저장 완료 뒤에는 다시 조회한다', async () => {
    const write = deferred()
    let saved = false
    const fetch = vi.fn((path, options) => {
      if (path.endsWith('/who')) return Promise.resolve({ senior_id: 's1' })
      if (options?.method === 'POST') return write.promise
      return Promise.resolve({ places: saved ? [1] : [] })
    })
    const feature = makeZf('demo1', fetch)
    await feature('places')
    const saving = feature('places', { method: 'POST', body: { name: '여수' } })
    await Promise.resolve()
    await feature('places')
    saved = true
    write.resolve({ id: 1 })
    await saving
    await expect(feature('places')).resolves.toEqual({ places: [1] })
  })
})

describe('12/21 서버가 다시 켜지는 몇 초', () => {
  const res = (status, body = {}) => ({ ok: status < 400, status, json: async () => body })
  it('읽기·말 알아듣기는 504 면 한 번 다시 묻고, 저장은 다시 안 보낸다', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockResolvedValueOnce(res(504)).mockResolvedValueOnce(res(200, { ok: 1 }))
    vi.stubGlobal('fetch', fetch)
    const got = jfetch('/api/zones/s1/voice', { method: 'POST', body: { text: '요리' } })
    await vi.advanceTimersByTimeAsync(1300)
    expect(await got).toEqual({ ok: 1 })
    expect(fetch).toHaveBeenCalledTimes(2)
    const save = vi.fn().mockResolvedValue(res(504))
    vi.stubGlobal('fetch', save)
    await expect(jfetch('/api/zones/s1/features/places', { method: 'POST', body: {} })).rejects.toThrow('504')
    expect(save).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })
})
