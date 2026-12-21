import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { PIC } from './art.ts'
import { pic } from './pics.ts'

// 12/21 사용자: 어떤 음식이든 맞는 사진이 나오게 → 서버가 줄 수 있는 음식 사진 이름이 두 화면 목록에 다 있고 파일도 있는지
it('서버의 음식 사진 이름은 전부 화면에 실제 파일로 있음', () => {
  const py = readFileSync('../backend/app/zone/features.py', 'utf8')
  const block = py.slice(py.indexOf('DISH_KIND_PHOTO:'), py.indexOf('def dish_image'))
  const keys = [...new Set([...block.matchAll(/"((?:dish_)?[a-z_]+)"/g)].map(m => m[1]))]
  expect(keys.length).toBeGreaterThan(50)
  const bad = keys.filter(k => { const f = String(pic(k)).replace(/^.*img\//, ''); return !PIC[k] || !existsSync(`public/img/${f}`) })
  expect(bad).toEqual([])
})
