// 피그마 '텔레비ZONE 화면' SVG 디자인 토큰 (12/10·12/14 사용자가 준 SVG 에서 뽑은 값).
// 12/14 사용자: ZONE 안 화면·앞으로 만들 화면은 이 값(레이아웃·색·글자·둥글기·간격)에 최대한 맞춤. 새 값이 필요하면 여기에 더하고 화면에서 씀.
// 글자 기준선 = 위 + 0.79×크기(SVG) · 화면 그리기는 figma.jsx 의 FT(기준선)·FB(버튼)·FigHead(머리줄)

export const SCREEN = { w: 1920, h: 1080, side: 80, head: 56 }   // 좌우 여백 80, 머리줄 위 56

export const COLOR = {
  bgHome: 'linear-gradient(180deg,#0B1120 0%,#111827 100%)',   // 홈 바탕
  bg: '#14161B',          // 다른 화면 바탕
  bgDeep: '#08090B',      // 07.1·07.3 바탕
  card: '#313131', card2: '#2E2E2E', row: '#454545', panel: '#373737', planCard: '#393A44',
  line: '#505258',        // 칸 테두리
  band: '#253043', search: '#222D3D',
  text: '#FFFFFF', title: '#D6DBE8', sub: '#C7CBD3', desc: '#ABB0BC', dim: '#CBCBCB', ans: '#DADADA',
  tag: '#A50034',         // LG 레드 태그
  btnPri: '#FFFFFF', btnPriText: '#2F2F2F', btn: '#282828', btnG: '#352D2F', btnD4: '#4D4D4D',
  platform: { lg: '#0C23D4', youtube: '#FF0000', wavve: '#DD00FF', iptv: '#4BA100' },
}

// ZONE 칸 그라데이션 (왼쪽 → 오른쪽)
export const ZONE_GRAD = {
  blue: ['#0E2752', '#487DD5'], purple: ['#300860', '#6E3EA8'], teal: ['#042F48', '#1B6D89'], orange: ['#B33300', '#E47549'],
}

export const RADIUS = { btn: 16, card: 24, tile: 28, hero: 40, chip: 21.5, box: 7.4 }

export const BUTTON = { h: 55, px: 24, gap: 20 }   // 버튼 높이 55 · 글자 24 · 버튼 사이 20

// 글자 크기 (피그마 그대로, 28px 규칙 풂 12/10)
export const TYPE = { h1: 53, h2: 47, h3: 36, body: 31, sub: 28, small: 24, tiny: 20, head: 23 }

export const zoneGrad = k => { const [a, b] = ZONE_GRAD[k] || ZONE_GRAD.blue; return `linear-gradient(90deg,${a} 0%,${b} 100%)` }
