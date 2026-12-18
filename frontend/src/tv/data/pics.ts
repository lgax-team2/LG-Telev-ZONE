// 사진 열쇠 → 파일 (옛 index.html 의 P: 피그마 그림 + 실제 사진 PHOTO + 바꿔 끼우기 + 예시 그림 GEN_PICS 를 다 적용한 결과)
const F: Record<string, string> = {
  subsave: 'sub-save', subplus: 'sub-plus', subnoad: 'sub-noad',   // 12/18 사용자: 구독 화면 사진 (제미나이 생성, 별 표시 지움)
  coast: 'new-coast', coast2: 'new-coast2', coastcard: 'new-coast_card', seaside: 'new-seaside', solo: 'new-solo',
  village: 'fig-village_hd', alley: 'img-alley', cinque: 'img-cinque', homehero: 'fig-hero_hd', sports: 'fig-sports', jog: 'fig-jog', dog: 'fig-dog', table: 'fig-table',
  amalfi: 'fig-amalfi', hanok: 'fig-hanok', mic74: 'fig-mic74', mic62: 'fig-mic62', easyhome: 'p-easyhome3', opening: 'opening',
  concert: 'ph-concert', concert2: 'ph-concert_seat', golfsim: 'ph-screengolf', parkgolf: 'ph-parkgolf', aqua: 'ph-aqua', tiramisu: 'tiramisu',
  // 12/16 레시피 사진 (위키미디어, public/img/SOURCES.md)
  dish_kimchijjigae: 'dish-kimchijjigae', dish_budaejjigae: 'dish-budaejjigae', dish_yukgaejang: 'dish-yukgaejang', dish_gajibokkeum: 'dish-gajibokkeum', dish_gyeranmari: 'dish-gyeranmari', dish_jeyuk: 'dish-jeyuk', dish_gomtang: 'dish-gomtang', dish_galchijorim: 'dish-galchijorim', dish_samgyeopsal: 'dish-samgyeopsal', dish_muneo: 'dish-muneo',   // My Point+ (public/img/SOURCES.md)
}
const PHOTO = ['doenjang', 'baekban', 'bibimbap', 'gimjang', 'seorak', 'seorak2', 'palace', 'hwaseong', 'hanok_st', 'oldseoul', 'yeosu', 'seoul', 'baseball', 'baduk', 'lion', 'orchestra', 'vinyl_r']
PHOTO.forEach(k => { F[k] = k })
Object.assign(F, { singing: F.mic62, show: F.mic74, stew: F.doenjang, mountain: F.seorak, folk: F.hanok_st, vinyl: F.vinyl_r, vinylcard: F.vinyl_r, food2: F.baekban,
  jeju: 'img-jeju_coast', market: 'img-market', studio: 'new-hero_home',
  // 12/16 사용자 '맞는 썸네일': 실제 사진(위키미디어 등)으로 장르 그림 채움
  radio: 'img-radio', lighthouse: 'img-lighthouse', market_old: 'img-market_old', mountain2: 'img-mountain' })
const GEN_PICS = ['animal_bird', 'animal_cat', 'animal_dog', 'animal_farm', 'animal_sea', 'animal_wild', 'dish_aehobakjeon', 'dish_andong_jjimdak', 'dish_doenjangjjigae',
  'dish_gamja_ongsimi', 'dish_gatkimchi', 'dish_godeungeo_mujorim', 'dish_gondre_bap', 'dish_jeyuk_baekban', 'dish_mugeunji_jjim', 'dish_siraegi_doenjangguk',
  'hobby_calligraphy', 'hobby_craft', 'hobby_garden', 'hobby_music', 'love_walk', 'love_bouquet', 'love_teatable']
GEN_PICS.forEach(k => { F[k] = 'gen-' + k })

// 화면이 실행 중에 더하는 그림 (유튜브 썸네일 'yt_ID' 등): 열쇠 → 주소
const EXTRA: Record<string, string> = {}
export const setPic = (key, url) => { EXTRA[key] = url }
export const hasPic = key => key in F || key in EXTRA

// 열쇠(또는 이미 주소)를 그림 주소로
export function pic(key) {
  if (key in EXTRA) return EXTRA[key]
  if (key in F) return `${import.meta.env.BASE_URL}img/${F[key]}.webp`
  return key
}

// 폰에 보낼 때는 폰이 열 수 있는 전체 주소로 (12/16: 폰 레시피·여행 카드 사진)
export const absPic = (key: string) => { try { return new URL(String(pic(key)), location.href).href } catch { return String(pic(key)) } }
