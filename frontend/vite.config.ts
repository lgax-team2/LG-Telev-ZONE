/// <reference types="vitest/config" />
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { extname, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin, type PreviewServer, type ViteDevServer } from 'vite'

// TV 화면 (src/tv, React + Tailwind + JS). 1920×1080, 리모컨 키만으로 조작.
// base './': 백엔드가 /api/zones/{id}/voice/tv 로 내줄 때도 옆 파일(assets/ · img/)을 상대 주소로 찾게.

const ROOT = import.meta.dirname
const LEGACY = resolve(ROOT, 'legacy/zone-flow') // 옛 한 파일 TV 화면 (비상용 · pnpm parity 비교 기준)
const IMG = resolve(ROOT, 'public/img') // TV 사진 (새 화면·옛 화면이 같이 씀)
const VIDEOS = resolve(ROOT, 'preview/zone-flow') // demo-videos.js (시연용 대체 영상 목록, 백엔드가 만듦)
const TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
}

// 개발 서버: /legacy/* = 옛 확인 화면 (나란히 비교 compare.html · pnpm parity). 옛 화면이 부르는 img/ 는 public/img,
// demo-videos.js 는 preview/zone-flow 에서 내줌.
function legacyFiles(): Plugin {
  const serve = (prefix: string, dir: string) => (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = decodeURIComponent((req.url || '').split('?')[0])
    if (!path.startsWith(prefix)) return next()
    const file = resolve(dir, '.' + path.slice(prefix.length - 1))
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) return next()
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream')
    createReadStream(file).pipe(res)
  }
  const legacy = (s: ViteDevServer | PreviewServer) => {
    s.middlewares.use(serve('/legacy/img/', IMG))
    s.middlewares.use(serve('/legacy/', LEGACY))
    s.middlewares.use(serve('/legacy/', VIDEOS)) // 옛 폴더에 없는 것(demo-videos.js)만 여기까지 옴
  }
  return { name: 'zone-legacy-files', configureServer: legacy, configurePreviewServer: legacy }
}

// 확인용 목업(preview/)을 빌드 결과에 그대로 복사. Vite 가 가공하지 않게 파일을 손대지 않고 옮긴다.
// 예전 Vercel 링크가 계속 되게:
//   /tv/                          = TV 화면 (12/14 release 에서 쓰던 주소. 이 빌드의 index.html · assets/ · img/)
//   /preview/phone/index.html     = 폰 리모컨 (이 빌드의 remote.html · assets/)
//   /preview/zone-flow/index.html = TV 화면 (이 빌드의 index.html · assets/ · img/)
//   old.html   = 옛 한 파일 화면 (legacy/zone-flow: index.html · flows.js · pics.js). img/ 와 demo-videos.js 는 같은 폴더의 것을 씀
function copyPreview(): Plugin {
  let outDir = ''
  return {
    name: 'copy-preview',
    apply: 'build',
    configResolved(c) {
      outDir = resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      cpSync(resolve(ROOT, 'preview'), resolve(outDir, 'preview'), { recursive: true })
      const phone = resolve(outDir, 'preview/phone')
      cpSync(resolve(outDir, 'remote.html'), resolve(phone, 'index.html'))
      cpSync(resolve(outDir, 'assets'), resolve(phone, 'assets'), { recursive: true })
      for (const to of ['tv', 'preview/zone-flow'])
        for (const f of ['index.html', 'assets', 'img', 'favicon.svg']) cpSync(resolve(outDir, f), resolve(outDir, to, f), { recursive: true })
      const flow = resolve(outDir, 'preview/zone-flow')
      cpSync(resolve(LEGACY, 'index.html'), resolve(flow, 'old.html'))
      for (const f of ['flows.js', 'pics.js']) cpSync(resolve(LEGACY, f), resolve(flow, f))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), legacyFiles(), copyPreview()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(ROOT, 'index.html'), // TV 화면 (src/tv)
        remote: resolve(ROOT, 'remote.html'), // 폰 리모컨 (src/remote)
        compare: resolve(ROOT, 'compare.html'), // 옛 화면과 나란히 비교
      },
    },
  },
  // 폰 리모컨을 같은 와이파이의 폰에서 열 수 있게 (http://노트북IP:5173/remote.html).
  // 폰 마이크는 https 에서만 켜짐 → cloudflared 터널(https://….trycloudflare.com)로도 열 수 있게 허용
  // ?senior=demo1 로 열면 /api 를 로컬 백엔드(8000, ZONE_API 로 바꿈)로 넘김 (없으면 고정 예시). 중계 WebSocket 도 같이
  server: {
    host: true,
    allowedHosts: ['.trycloudflare.com'],
    proxy: { '/api': { target: process.env.ZONE_API || 'http://localhost:8000', changeOrigin: true, ws: true } },
  },
  test: { environment: 'jsdom', globals: false, include: ['src/**/*.test.{js,jsx}'] },
})
