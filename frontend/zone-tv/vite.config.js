import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// 사진은 public/img (빌드하면 dist/img). 옛 확인 화면(../legacy/zone-flow)도 같은 사진을 씀 → 두 벌로 두지 않음.
// 개발 서버: /legacy/* = 옛 확인 화면 (나란히 비교 compare.html · pnpm parity). 옛 화면이 부르는 img/ 는 public/img,
// demo-videos.js(시연용 대체 영상 목록, 백엔드가 만듦)는 ../preview/zone-flow 에서 내줌.
const LEGACY = resolve(import.meta.dirname, '../legacy/zone-flow')
const IMG = resolve(import.meta.dirname, 'public/img')
const VIDEOS = resolve(import.meta.dirname, '../preview/zone-flow')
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
  const legacy = s => {
    s.middlewares.use(serve('/legacy/img/', IMG))
    s.middlewares.use(serve('/legacy/', LEGACY))
    s.middlewares.use(serve('/legacy/', VIDEOS))   // 옛 폴더에 없는 것(demo-videos.js)만 여기까지 옴
  }
  return { name: 'zone-legacy-files', configureServer: legacy, configurePreviewServer: legacy }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), legacyFiles()],
  build: { rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), compare: resolve(import.meta.dirname, 'compare.html') } } },
  test: { environment: 'jsdom', globals: false, include: ['src/**/*.test.{js,jsx}'] },
})
