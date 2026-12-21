// 동식물 도감 샘플 (12/21 사용자: "평소에 돌아다니시다가 찍어서 올려서 나만의 도감을 만드는 거지. 꽃이든 식물이든 동물이든")
// 그림 = 사용자가 제미나이로 만든 예시 그림(생성 도구 표시만 잘라 냄, public/img/dex-*.webp). 화면엔 '샘플'로 표시
// 한 줄 = 널리 알려진 사실만 (어디서 찍었는지·날짜는 지어내지 않음)
export type DexKind = 'animal' | 'flower' | 'plant' | 'other'
export type DexCard = { key?: string; src: string; name: string; kind: DexKind; line: string; sample?: boolean; from?: string; at?: string; look?: 'wait' | 'done'; note?: string }
const img = (n: string) => `${import.meta.env.BASE_URL}img/dex-${n}.webp`
const S: [string, string, DexKind, string][] = [
  // 12/21 사용자: 굿즈 책갈피 동물 = 사모예드 → 책갈피를 찍으면 이 칸이 채워짐 (그림 = 찍어 보낸 사진)
  ['samoyed', '사모예드', 'animal', '입꼬리가 올라가 늘 웃는 얼굴 같아요. 추운 시베리아에서 썰매를 끌던 개예요.'],
  ['jindo', '진돗개', 'animal', '전남 진도가 고향인 우리 토종개예요. 천연기념물이에요.'],
  ['azalea', '진달래', 'flower', '봄에 잎보다 꽃이 먼저 피어요. 꽃잎으로 화전을 부쳐 먹었어요.'],
  ['cat', '고양이', 'animal', '눈이 밝아서 어두운 곳에서도 잘 봐요.'],
  ['forsythia', '개나리', 'flower', '이른 봄 가지마다 노란 꽃이 줄지어 피어요.'],
  ['hen', '닭', 'animal', '수탉이 새벽에 울어 아침을 알려요.'],
  ['cherry', '벚꽃', 'flower', '봄바람에 꽃잎이 눈처럼 흩날려요.'],
  ['cow', '소', 'animal', '먹은 풀을 되새김질해서 다시 씹어요.'],
  ['rose', '장미', 'flower', '줄기에 가시가 있고 5~6월에 많이 피어요.'],
  ['horse', '제주 말', 'animal', '키는 작아도 튼튼한 제주 토종말이에요. 천연기념물이에요.'],
  ['hydrangea', '수국', 'flower', '흙에 따라 꽃 색이 파랑·분홍으로 달라져요.'],
  ['deer', '고라니', 'animal', '뿔 대신 수컷에게 긴 송곳니가 있어요.'],
  ['cosmos', '코스모스', 'flower', '가을 길가에 하늘하늘 피는 꽃이에요.'],
  ['turtle', '거북이', 'animal', '오래 살아서 예부터 장수를 뜻했어요.'],
  ['mum', '국화', 'flower', '서리 내리는 늦가을까지 피는 가을꽃이에요.'],
  ['portulaca', '채송화', 'flower', '해가 쨍할 때 꽃이 활짝 펴요.'],
]
export const DEX_SAMPLE: DexCard[] = S.map(([k, name, kind, line]) => ({ key: k, src: k === 'samoyed' ? '' : img(k), name, kind, line, sample: true, from: '샘플' }))
export const DEX_KIND: Record<DexKind, string> = { animal: '동물', flower: '꽃', plant: '나무·풀', other: '그 밖' }
