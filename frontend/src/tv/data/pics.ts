// 사진 열쇠 → 파일 (옛 index.html 의 P: 피그마 그림 + 실제 사진 PHOTO + 바꿔 끼우기 + 예시 그림 GEN_PICS 를 다 적용한 결과)
const F: Record<string, string> = {
  subsave: 'sub-save', subplus: 'sub-plus', subnoad: 'sub-noad',   // 12/18 사용자: 구독 화면 사진 (제미나이 생성, 별 표시 지움)
  positano: 'positano',   // 12/21 실제 포지타노 사진 (위키미디어, SOURCES.md)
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
// 12/21 사용자: 어떤 음식이든 맞는 사진 → 음식 종류별 실사진 (위키미디어, public/img/SOURCES.md)
export const DISH_PICS = ['kalguksu', 'makguksu', 'naengmyeon', 'jjajang', 'jjamppong', 'pho', 'jeon', 'tteok', 'tteokbokki', 'bread', 'cake', 'jjageuli', 'samgyetang', 'dakgalbi', 'jokbal', 'bossam', 'chicken', 'fishgui', 'gejang', 'crab', 'jogae', 'mandu', 'gimbap', 'coffee', 'tea', 'makgeolli', 'citrus', 'salad', 'tofu', 'japchae', 'eel', 'bulgogi', 'bibimguksu', 'maeuntang', 'icecream', 'pizza', 'namul', 'donkatsu', 'hansik', 'kongguksu', 'tangsuyuk', 'haejangguk', 'sushi', 'hoe', 'hotteok', 'bingsu', 'jeonbok', 'pasta', 'juk', 'ramyeon', 'mushroom', 'fruit', 'sweetpotato', 'tomato', 'vegetable', 'eomuk',
  // 12/21 사용자 제미나이 그림 (한식 상차림 공용 사진 대신)
  'cheese', 'wholefish', 'honey', 'nuts', 'bugak', 'sausage', 'eggtart', 'croquette', 'drink', 'skewer', 'rice', 'herbroot', 'steak', 'gegukji']
DISH_PICS.forEach(k => { F['dish_' + k] = 'dish-' + k })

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
export const absPic = (key: string) => { const yt = /^yt_([\w-]{11})$/.exec(key); if (yt && /^data:/.test(String(pic(key)))) return `https://i.ytimg.com/vi/${yt[1]}/sddefault.jpg`; try { return new URL(String(pic(key)), location.href).href } catch { return String(pic(key)) } }

// 그 영상 공식 썸네일 → 그림 'yt_ID'. 처음엔 mqdefault(늘 있음, 16:9), 1280 짜리가 있으면 바꿔 끼움 (없는 영상은 120px 회색이라 너비로 거름)
let picHook = () => {}
export const onPic = fn => { picHook = fn }
export function ytPic(id: string) {
  const k = 'yt_' + id, at = (n: string) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/${n}.jpg`
  if (hasPic(k)) return k
  setPic(k, at('mqdefault'))
  if (typeof Image !== 'undefined') {
    const im = new Image()
    im.onload = () => { if (im.naturalWidth > 320) { setPic(k, im.src); picHook() } else sdPic(k, at('sddefault')) }
    im.onerror = () => sdPic(k, at('sddefault'))
    im.src = at('maxresdefault')
  }
  return k
}
// 12/21 전수 점검: 1280 짜리가 없는 영상 38개는 320px(mqdefault)가 큰 칸에 늘어나 흐렸음 →
// 640×480(sddefault)의 위아래 검은 띠(각 60px)를 잘라 낸 640×360 으로 (i.ytimg.com 은 CORS 허용이라 캔버스로 자름)
function sdPic(k: string, src: string) {
  if (typeof document === 'undefined') return
  const im = new Image(); im.crossOrigin = 'anonymous'
  im.onload = () => {
    if (im.naturalWidth < 640) return
    try {
      const c = document.createElement('canvas'); c.width = 640; c.height = 360
      const g = c.getContext('2d'); if (!g) return
      g.drawImage(im, 0, 60, 640, 360, 0, 0, 640, 360)
      setPic(k, c.toDataURL('image/jpeg', 0.92)); picHook()
    } catch { /* 못 자르면 mqdefault 그대로 */ }
  }
  im.src = src
}
// 썸네일 주소로 온 그림도 같은 열쇠로 (hqdefault 는 위아래 검은 띠 + 저화질)
export const stillKey = (k: string) => { const m = /ytimg\.com\/vi\/([\w-]{11})\//.exec(String(k || '')); return m ? ytPic(m[1]) : k }
// 12/21 사용자: 썸네일은 자막 글자가 들어 있어 칸에 맞춰 자르면 글자가 잘려 보임 → 자르지 않고 통째로. 실사진은 지금처럼 칸을 채움
export const fitOf = (k: string, pos = 'center') => /^yt_|ytimg\.com/.test(String(k || '')) ? { backgroundSize: 'contain', backgroundPosition: pos, backgroundColor: '#14161B' } : {}
