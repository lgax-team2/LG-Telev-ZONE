import { cpSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// 확인용 목업(preview/)을 빌드 결과에 그대로 복사 → 배포 주소의 /preview/zone-flow/index.html 로 열림.
// Vite 가 가공하지 않게 파일을 손대지 않고 옮긴다. (개발 서버에서는 원래부터 열림)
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
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), copyPreview()],
})
