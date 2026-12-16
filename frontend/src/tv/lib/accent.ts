// 12/16 사용자: 결과 화면 강조색 = 그 음식 사진 색 따라. 사진을 작게 줄여 채도 높은 픽셀 위주로 평균 색 → 밝은 파스텔로
import { useEffect, useState } from 'react'

const cache = new Map<string, string>()

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, s, l]
}

/** 사진의 대표 색 → 어두운 바탕에서 잘 읽히는 밝은 색 (명도 대비 4.5 이상이 되게 밝게). 못 읽으면 fallback */
export function accentOf(src: string, fallback = '#FFD9A8'): Promise<string> {
  if (cache.has(src)) return Promise.resolve(cache.get(src)!)
  return new Promise(res => {
    const im = new Image()
    im.crossOrigin = 'anonymous'
    im.onload = () => {
      try {
        const n = 24, c = document.createElement('canvas'); c.width = c.height = n
        const x = c.getContext('2d'); if (!x) return res(fallback)
        x.drawImage(im, 0, 0, n, n)
        const px = x.getImageData(0, 0, n, n).data
        let sx = 0, sy = 0, w = 0
        for (let i = 0; i < px.length; i += 4) {
          const [h, s, l] = toHsl(px[i], px[i + 1], px[i + 2])
          const k = s * (1 - Math.abs(2 * l - 1))   // 흰 접시·검은 바탕은 거의 안 셈
          sx += Math.cos(h * Math.PI / 180) * k; sy += Math.sin(h * Math.PI / 180) * k; w += k
        }
        const out = w < 1 ? fallback : `hsl(${Math.round((Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360)}, 75%, 78%)`
        cache.set(src, out); res(out)
      } catch { res(fallback) }
    }
    im.onerror = () => res(fallback)
    im.src = src
  })
}

export function useAccent(src: string | null | undefined, fallback = '#FFD9A8') {
  const [c, setC] = useState(() => (src && cache.get(src)) || fallback)
  useEffect(() => { let on = true; if (src) accentOf(src, fallback).then(v => { if (on) setC(v) }); return () => { on = false } }, [src, fallback])
  return c
}
