import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 확인용 목업(preview/)을 빌드 결과에 그대로 복사. Vite 가 가공하지 않게 파일을 손대지 않고 옮긴다. (개발 서버에서는 원래부터 열림)
// 12/14: 배포 주소 /preview/zone-flow/ 에 TV 화면을 모음 (pnpm build 가 zone-tv 를 먼저 빌드)
//   index.html = React 판 (zone-tv/dist: index.html · assets/ · img/)
//   old.html   = 옛 한 파일 화면 (legacy/zone-flow: index.html · flows.js · pics.js). 사진 img/ 와 demo-videos.js 는 같은 폴더의 것을 씀
function copyPreview(): Plugin {
  let root = ''
  let outDir = ''
  return {
    name: 'copy-preview',
    apply: 'build',
    configResolved(c) {
      root = c.root
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      cpSync(resolve(root, 'preview'), resolve(outDir, 'preview'), { recursive: true })
      const tv = resolve(root, 'zone-tv/dist')
      const old = resolve(root, 'legacy/zone-flow')
      const flow = resolve(outDir, 'preview/zone-flow')
      for (const f of ['index.html', 'assets', 'img']) cpSync(resolve(tv, f), resolve(flow, f), { recursive: true })
      cpSync(resolve(old, 'index.html'), resolve(flow, 'old.html'))
      for (const f of ['flows.js', 'pics.js']) cpSync(resolve(old, f), resolve(flow, f))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), copyPreview()],
})
