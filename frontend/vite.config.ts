import { cpSync, existsSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 확인용 목업(preview/)을 빌드 결과에 그대로 복사 → 배포 주소의 /preview/zone-flow/index.html 로 열림.
// Vite 가 가공하지 않게 파일을 손대지 않고 옮긴다. (개발 서버에서는 원래부터 열림)
// 12/14: TV 화면 React 판(zone-tv/dist, pnpm build 가 먼저 빌드)이 있으면 그 자리(/preview/zone-flow/index.html)에 넣고,
// 옛 한 파일 화면은 /preview/zone-flow/old.html 로 남긴다. 사진(img/)은 두 판이 같은 폴더를 씀.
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
      const flow = resolve(outDir, 'preview/zone-flow')
      if (!existsSync(resolve(tv, 'index.html'))) return
      renameSync(resolve(flow, 'index.html'), resolve(flow, 'old.html'))
      cpSync(resolve(tv, 'index.html'), resolve(flow, 'index.html'))
      cpSync(resolve(tv, 'assets'), resolve(flow, 'assets'), { recursive: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), copyPreview()],
})
