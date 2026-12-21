import type { ZoneCard } from '../state/types.ts'
// 옛 확인 화면(legacy/zone-flow/index.html)의 고정 예시 데이터를 그대로 옮김 (서버 없이 열 때 쓰는 값. 서버가 있으면 엔진 결과로 바뀜).
// 고칠 땐 옛 화면과 같이 고치거나, 다 옮긴 뒤엔 여기만.

export const PG = {
  "걸어서 세계속으로": {sub: "이탈리아 남부 여행", img: "amalfi"}, "동네 한 바퀴": {sub: "전남 여수 편 · LG Channels", img: "seaside"},
  "한국인의 밥상": {sub: "LG Channels", img: "table"}, "불후의 명곡": {sub: "음악 · IPTV", img: "mic74"}, "나 혼자 산다": {sub: "예능 · IPTV", img: "solo"},
  "미스터트롯3": {sub: "음악 · IPTV", img: "singing"}, "추억의 콘서트": {sub: "음악 · LG Channels", img: "singing"},
  "옛 서울 이야기": {sub: "시대문화 · LG Channels", img: "oldseoul"}, "그때 그 거리": {sub: "시대문화 · LG Channels", img: "oldseoul"},
  "추억의 음악 여행": {sub: "음악 · LG Channels", img: "singing"},
  "요리 대결 서바이벌": {sub: "요리 · IPTV", img: "bibimbap"}, "백반기행": {sub: "요리 · 여행 · IPTV", img: "baekban"},
  "역사저널 그날": {sub: "역사 · IPTV", img: "palace"}, "동물의 왕국": {sub: "자연 · LG Channels", img: "lion"},
  "나는 SOLO": {sub: "연애 리얼리티 · IPTV", img: "love_teatable"}, "신랑수업": {sub: "인연 예능 · IPTV", img: "love_bouquet"}, "솔로라서": {sub: "인연 예능 · IPTV", img: "love_walk"},
  "TV 동물농장": {sub: "동물 · IPTV", img: "animal_farm"}, "개는 훌륭하다": {sub: "반려동물 · IPTV", img: "animal_dog"},
  "주말 텃밭 교실": {sub: "원예 · LG Channels", img: "hobby_garden"}, "클래식 산책": {sub: "문화예술 · IPTV", img: "orchestra"},
  "손으로 만드는 하루": {sub: "취미 · LG Channels", img: "hobby_craft"},
}

export const ZONES: ZoneCard[] = [
  {name: "추억의 테레비 극장 ZONE", tile: "추억", img: "singing", hero: "vinyl", theme: "그 시절 노래 · 드라마 · 예능",
   personal: "선호 시대 · 가수 · 배우 · 프로그램", key: "memory",
   line: "좋아하던 가수의 무대에서 그 시절 드라마까지 이어져요.", items: [["불후의 명곡", "지금 방송 · 10:00"], ["추억의 콘서트", "다음 방송 · 11:00"], ["미스터트롯3", "이어서 · 12:00"]]},
  {name: "리모컨 들고 세계 일주 ZONE", tile: "여행", img: "mountain", hero: "coast", theme: "여행 · 자연 · 지역 이야기",
   personal: "선호 지역 · 여행 방식 · 관심 주제", key: "travel",
   line: "가 보고 싶은 곳의 풍경과 사람 이야기를 모았어요.", items: [["걸어서 세계속으로", "지금 방송 · 10:00"], ["역사저널 그날", "다음 방송 · 11:00"], ["동네 한 바퀴", "이어서 · 13:00"]], sample: 1},
  {name: "금강산도 식후경 ZONE", tile: "음식", img: "doenjang", hero: "baekban", theme: "요리 · 맛집 · 음식 여행",
   personal: "선호 음식 · 요리 방식 · 지역 · 출연자", key: "food",
   line: "오늘 상에 올릴 음식이 고민될 때 볼 방송이에요.", items: [["요리 대결 서바이벌", "지금 방송 · 10:00"], ["한국인의 밥상", "다음 방송 · 11:00"], ["백반기행", "이어서 · 12:00"]], sample: 1},
  {name: "어디 나도 한번 해볼까! ZONE", tile: "배움", img: "village", hero: "hobby_music", theme: "교양 · 원예 · 취미 · 문화예술",
   personal: "학습 · 취미 관심사", key: "culture",
   line: "새로 배워 보고 싶은 것을 천천히 따라 할 수 있어요.", items: [["주말 텃밭 교실", "다음 방송 · 11:00"], ["클래식 산책", "이어서 · 12:00"], ["손으로 만드는 하루", "이어서 · 13:00"]], sample: 1},
  // 12/10 사용자: 기본 장르 = 음식·여행·추억·배움·동물 (타일의 짧은 말 = 사용자 표 첫 칸, 아래 줄 = theme)
  {name: "말은 못 해도 다 아는 녀석들 ZONE", tile: "동물", img: "animal_dog", hero: "animal_farm", theme: "동물 이야기 · 반려동물 · 훈련",
   personal: "좋아하는 동물 · 반려동물 · 자연 다큐", key: "animal",
   line: "말은 못 해도 눈빛으로 다 아는 동물 친구들 이야기예요.", items: [["TV 동물농장", "지금 방송 · 10:00"], ["개는 훌륭하다", "다음 방송 · 11:00"], ["동물의 왕국", "이어서 · 12:00"]], sample: 1},
]

export const HIDDEN_SUB = {love: "연애 리얼리티 · 인연 예능", drama: "요즘 드라마 · 연속극 · 사극", variety: "예능 · 토크쇼 · 웃음", news: "뉴스 · 시사 · 세상 소식",
  sports: "야구 · 축구 · 배구 · 농구 · 경기 소식", exercise: "체조 · 요가 · 걷기 · 생활 운동"}

export const NEWZONE: ZoneCard = {name: "주말에 옛 동네로 떠나는 날", tile: "추억 + 여행", img: "village", hero: "village", theme: "추억의 음악 · 지역문화 · 여행",
  personal: "자주 보고 오래 머무신 추억·여행 방송", key: "memory+travel",
  line: "추억의 노래와 오래된 골목 이야기, 지역 전통시장 방송을 모았어요.", what: "음악 + 지역문화 + 여행", items: [["추억의 음악 여행", "다음 방송 · 11:00"], ["그때 그 거리", "이어서 · 12:00"], ["동네 한 바퀴", "이어서 · 13:00"]], sample: 1}

export const PART_IMG = {food: "baekban", travel: "coast", memory: "vinyl", culture: "village", exercise: "jog", sports: "sports", drama: "palace", variety: "mic74", news: "seoul", animal: "animal_farm", love: "love_walk"}

export const PART_ITEMS = {food: [["한국인의 밥상", ""], ["백반기행", ""]], travel: [["동네 한 바퀴", ""], ["걸어서 세계속으로", ""]],
  memory: [["추억의 콘서트", ""], ["그때 그 거리", ""]], culture: [["주말 텃밭 교실", ""], ["클래식 산책", ""]],
  exercise: [["동네 한 바퀴", ""]], sports: [["불후의 명곡", ""]], drama: [["옛 서울 이야기", ""]], variety: [["나 혼자 산다", ""]],
  animal: [["동물의 왕국", ""]], love: [["나는 SOLO", ""], ["신랑수업", ""], ["솔로라서", ""]]}

export const CHANGE = {
  wider: {label: "취향 넓히기", why: "추억의 음악을 좋아하셔서 그 시절 거리와 문화를 다룬 방송을 더했어요.",
    items: [["불후의 명곡", "그대로 유지"], ["그때 그 거리", "새롭게 추가"], ["추억의 음악 여행", "새롭게 추가"]]},
  deeper: {label: "취향 더하기", why: "추억의 음악을 좋아하셔서 비슷한 음악 방송을 더 넣었어요.",
    items: [["불후의 명곡", "그대로 유지"], ["추억의 콘서트", "새롭게 추가"], ["미스터트롯3", "새롭게 추가"]], sample: 1},
}

export const DAY = [["10:00", "걸어서 세계속으로"], ["11:00", "한국인의 밥상"], ["12:00", "불후의 명곡"], ["13:00", "동네 한 바퀴"]]

export const LIST = [["10:00", "동네 한 바퀴"], ["11:00", "한국인의 밥상"], ["12:00", "불후의 명곡"], ["13:00", "걸어서 세계속으로"], ["14:00", "나 혼자 산다"]]

export const CH = [[7, "KBS2", "불후의 명곡"], [9, "KBS1", "역사저널 그날"], [11, "MBC", "나 혼자 산다"], [19, "TV조선", "미스터트롯3"],
  [101, "LG Channels", "추억의 콘서트"], [102, "LG Channels", "동물의 왕국"], [103, "LG Channels", "주말 텃밭 교실"], [104, "LG Channels", "그때 그 거리"], [105, "LG Channels", "손으로 만드는 하루"]]

export const SIDE_ZONE = {food: "food", travel: "travel", memory: "memory", culture: "culture", animal: "animal", drama: "memory", variety: "memory", love: "memory"}

export const THEME_OF = {"걸어서 세계속으로": "travel", "동네 한 바퀴": "travel", "한국인의 밥상": "food", "불후의 명곡": "memory", "나 혼자 산다": "variety", "동물의 왕국": "animal"}

export const ZN = {food: "요리", travel: "여행", memory: "추억", culture: "배움", news: "뉴스", drama: "드라마", variety: "예능", sports: "응원", exercise: "운동", animal: "동물"}

export const TILE = {0: ["#6E3EA8", "#300860", "note", "#6E3EA8"], 1: ["#1B6D89", "#042F48", "plane", "#427D90"], 2: ["#487DD5", "#0E2752", "pot", "#3562B0"], 3: ["#E47549", "#B33300", "book", "#E48A67"], 4: ["#3E9A6B", "#0C3B26", "paw", "#4F9F78"], new: ["#C2457A", "#5A0F33", "spark", "#D2638F"]}

export const TILE_KEY = {love: ["#E8508F", "#7A1B4A", "heart", "#F27FB0"], animal: ["#3E9A5C", "#0F3D20", "paw", "#5BAF76"], drama: ["#9A6A4A", "#3E2212", "spark", "#B08466"], variety: ["#C9A12A", "#5E4306", "spark", "#D6B456"],
  news: ["#6A7C92", "#202A38", "book", "#8495AA"], sports: ["#3B7BDA", "#0F2E66", "spark", "#5B90E0"], exercise: ["#5FA344", "#1F4A10", "spark", "#7DB866"]}

export const LIVE = ["food", "travel", "memory", "culture", "animal"]

// 옛 화면 addHidden + THEME_OF 채우기 (숨은 장르 ZONE · ZONE 편성 · 취향 바꾸기 편성의 장르)
// 이름만 가져옴 (copy.json 전체를 묶지 않게)
import { themes } from '../../../../backend/app/zone/copy.json'
export const COPY = { themes }
Object.keys(HIDDEN_SUB).forEach(k => {
  const c = COPY.themes[k]; if (!c || ZONES.some(z => z.key === k)) return
  ZONES.push({ name: c.name, tile: c.short, img: PART_IMG[k] || 'village', hero: PART_IMG[k] || 'village', theme: HIDDEN_SUB[k], personal: '자주 보신 방송 · 좋아한다고 말씀하신 것',
    key: k, line: c.intro, items: (PART_ITEMS[k] || []).map(([t], i) => [t, ['지금 방송 · 10:00', '다음 방송 · 11:00', '이어서 · 12:00'][i] || '이어서']), sample: 1, hidden: true })
})
ZONES.forEach(z => z.items.forEach(([t]) => { THEME_OF[t] ??= z.key }))
Object.values(CHANGE).forEach(c => c.items.forEach(([t]) => { THEME_OF[t] ??= 'memory' }))
// 두 카드(더하기·넓히기)의 첫 칸이 같은 방송이면 넓히기는 다른 칸을 앞으로 (12/11 사용자, 옛 화면 flows.js engSync 가 누를 때마다 하던 것)
{ const dp = CHANGE.deeper.items[0], wd = CHANGE.wider.items
  if (dp && wd[0] && wd[0][0] === dp[0]) { const k = wd.findIndex(x => x[0] !== dp[0]); if (k > 0) wd.unshift(...wd.splice(k, 1)) } }
