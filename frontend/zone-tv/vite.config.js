import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 사진은 옛 확인 화면과 같은 파일을 씀 (preview/zone-flow/img, tools/extract_images.py 가 만든 webp) → 두 벌로 두지 않음.
// 개발 서버: /img/* 와 /legacy/* (옛 확인 화면, 나란히 비교용 compare.html) 를 그 폴더에서 바로 내줌. 빌드: img/ 만 dist 로 복사.
const LEGACY = resolve(import.meta.dirname, '../preview/zone-flow')
const TYPES = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.md': 'text/plain; charset=utf-8' }

function legacyFiles() {
  const serve = (prefix, dir) => (req, res, next) => {
    const path = decodeURIComponent(req.url.split('?')[0])
    if (!path.startsWith(prefix)) return next()
    const file = resolve(dir, '.' + path.slice(prefix.length - 1))
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return next()
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream')
    createReadStream(file).pipe(res)
  }
  let outDir = ''
  return {
    name: 'zone-legacy-files',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir) },
    configureServer(s) { s.middlewares.use(serve('/img/', resolve(LEGACY, 'img'))); s.middlewares.use(serve('/legacy/', LEGACY)) },
    configurePreviewServer(s) { s.middlewares.use(serve('/legacy/', LEGACY)) },
    closeBundle() { cpSync(resolve(LEGACY, 'img'), resolve(outDir, 'img'), { recursive: true, filter: f => !f.endsWith('.md') }) },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), legacyFiles()],
  // 개발 서버에서 ?senior=demo1 로 열면 /api 를 로컬 백엔드(8000)로 넘김 (없으면 고정 예시 그대로)
  server: { proxy: { '/api': { target: process.env.ZONE_API || 'http://localhost:8000', changeOrigin: true } } },
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), compare: resolve(import.meta.dirname, 'compare.html') } } },
  test: { environment: 'jsdom', globals: false, include: ['src/**/*.test.{js,jsx}'] },
})
