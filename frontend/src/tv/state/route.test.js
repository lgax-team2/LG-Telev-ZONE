import { afterEach, describe, expect, it } from 'vitest'
import { KEYMAP } from '../remote/remote.ts'
import { createTv } from './tv.ts'
import { installRoute, openPath, pathOf } from './route.ts'

const offs = []
afterEach(() => { offs.splice(0).forEach(f => f()); window.history.replaceState(null, '', '#') })
const press = (tv, ...ks) => ks.forEach(k => tv.key(KEYMAP[k]))

describe('화면마다 주소 (12/15)', () => {
  it('화면을 옮기면 주소가 따라 바뀜: 홈 #/main → ZONE 카드 #/zone/{key} → 뒤로 #/main', () => {
    const tv = createTv({ zapi: null }); offs.push(installRoute(tv))
    press(tv, 'home'); expect(location.hash).toBe('#/main')
    press(tv, 'down', 'ok'); expect(location.hash).toMatch(/^#\/zone\/[\w+-]+$/)
    press(tv, 'back', 'back'); expect(location.hash).toBe('#/main')
  })
  it('주소로 바로 들어가기: #/schedule = 편성표, #/zone/food = 음식 ZONE 바로 방송, 모르는 주소는 그대로', () => {
    const tv = createTv({ zapi: null })
    expect(openPath(tv, '#/schedule')).toBe(true); expect(tv.state().screen).toBe('s05')
    expect(openPath(tv, '#/zone/food')).toBe(true); expect(tv.state()).toMatchObject({ screen: 's03', fromZone: true })
    expect(pathOf(tv.view())).toBe('zone/food')
    expect(openPath(tv, '#/없는곳')).toBe(false); expect(tv.state().screen).toBe('s03')
  })
  it('삭제한 ZONE 홈 주소는 방송으로 연결되고 뒤로는 서비스 홈으로', () => {
    const tv = createTv({ zapi: null })
    press(tv, 'home')
    expect(openPath(tv, '#/zone-home')).toBe(true)
    expect(tv.state()).toMatchObject({ screen: 's03', fromZone: true })
    expect(pathOf(tv.view())).toMatch(/^zone\//)
    press(tv, 'back', 'back')
    expect(tv.state().screen).toBe('s04')
  })
  it('처음 열 때 주소가 있으면 그 화면부터', () => {
    window.history.replaceState(null, '', '#/saved')
    const tv = createTv({ zapi: null }); offs.push(installRoute(tv))
    expect(tv.state().screen).toBe('sv'); expect(location.hash).toBe('#/saved')
  })
})
