// ZONE 기능 화면의 그림 (옛 확인 화면 ART · PIC · picOf 그대로)
// 사진 = API 의 image ('sample:<이름>' = 이 화면에 든 예시 사진, 실제 그곳·그 음식 사진 아님). 없으면 주제 그림.
import { DISH_PICS } from './pics.ts'
const svg = s => 'data:image/svg+xml;utf8,' + encodeURIComponent(s)
const img = n => `${import.meta.env.BASE_URL}img/${n}.webp`
export const ART: Record<string, string> = (() => {
  const w = b => svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">${b}</svg>`);
  const sky = (a, b) => `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="640" height="400" fill="url(#s)"/>`;
  const sun = `<circle cx="520" cy="80" r="44" fill="#ffd36b"/>`;
  return {
    place_fortress: w(sky("#8ec5ef", "#dcefff") + sun + `<path d="M0 300 Q160 200 330 250 T640 230 V400 H0z" fill="#6fa86a"/><path d="M40 330 L40 230 L600 190 L600 300 Z" fill="#b9a688"/>` +
      Array.from({length: 14}, (_, i) => `<rect x="${44 + i * 40}" y="${222 - i * 2.9}" width="22" height="24" fill="#b9a688"/>`).join("") +
      `<path d="M270 320 V262 a40 40 0 0 1 80 0 V316z" fill="#5b4a36"/><path d="M40 260 L600 222" stroke="#9c8a6e" stroke-width="3"/><path d="M40 295 L600 260" stroke="#9c8a6e" stroke-width="3"/><rect x="300" y="150" width="4" height="70" fill="#5b4a36"/><path d="M304 150 h46 l-10 14 10 14 h-46z" fill="#c8102e"/><path d="M0 345 Q320 315 640 345 V400 H0z" fill="#4f8a4c"/>`),
    place_museum: w(sky("#a7cdea", "#eef6fc") + sun + `<rect y="330" width="640" height="70" fill="#9bb48f"/><path d="M150 150 L320 80 L490 150z" fill="#e8e1d2" stroke="#b7ad98" stroke-width="4"/><rect x="150" y="150" width="340" height="18" fill="#d8cfbc"/>` +
      [0, 1, 2, 3, 4].map(i => `<rect x="${172 + i * 66}" y="172" width="28" height="128" fill="#f3eee3" stroke="#c9bfa9" stroke-width="3"/>`).join("") +
      `<rect x="140" y="300" width="360" height="14" fill="#d8cfbc"/><rect x="125" y="314" width="390" height="16" fill="#c9bfa9"/><rect x="304" y="232" width="34" height="68" fill="#7d6b52"/>`),
    hobby_garden: w(sky("#bfe3c4", "#f4fbef") + sun + `<rect x="110" y="250" width="420" height="110" rx="14" fill="#8a5a3b"/><rect x="110" y="250" width="420" height="26" rx="10" fill="#6b4329"/>` +
      [170, 270, 370, 470].map(x => `<g transform="translate(${x} 240)"><ellipse cx="-22" cy="-10" rx="26" ry="40" fill="#6dbb4f" transform="rotate(-30)"/><ellipse cx="22" cy="-10" rx="26" ry="40" fill="#5aa83e" transform="rotate(30)"/><ellipse cx="0" cy="-24" rx="24" ry="44" fill="#7fcf5f"/></g>`).join("") +
      `<path d="M520 300 h70 l-8 70 h-54z" fill="#4c87c9"/><path d="M590 312 l40 -30" stroke="#4c87c9" stroke-width="10" stroke-linecap="round"/>`),
    hobby_music: w(sky("#3b2a5a", "#1a1430") + `<circle cx="200" cy="210" r="140" fill="#111"/><circle cx="200" cy="210" r="130" fill="none" stroke="#2c2c2c" stroke-width="3"/><circle cx="200" cy="210" r="100" fill="none" stroke="#2c2c2c" stroke-width="3"/><circle cx="200" cy="210" r="44" fill="#e0a43a"/><circle cx="200" cy="210" r="6" fill="#111"/>` +
      `<g fill="#f2d48a"><ellipse cx="420" cy="250" rx="22" ry="16"/><rect x="438" y="140" width="6" height="110"/><ellipse cx="520" cy="220" rx="22" ry="16"/><rect x="538" y="110" width="6" height="110"/><path d="M438 140 L544 110 V130 L438 160z"/></g>`),
    hobby_craft: w(sky("#f3dcc6", "#fbf1e6") + `<rect y="300" width="640" height="100" fill="#d7b48f"/><circle cx="250" cy="240" r="110" fill="#d9534f"/>` +
      [0, 1, 2, 3, 4].map(i => `<path d="M${160 + i * 22} 160 Q${250} ${240 + i * 10} ${340 - i * 10} ${200 + i * 20}" fill="none" stroke="#b33a36" stroke-width="6"/>`).join("") +
      `<path d="M360 120 L560 330" stroke="#c9a46a" stroke-width="12" stroke-linecap="round"/><path d="M400 110 L520 340" stroke="#c9a46a" stroke-width="12" stroke-linecap="round"/><rect x="440" y="300" width="150" height="70" rx="12" fill="#7a9e7e"/>`),
    animal: w(sky("#bfe6c8", "#f2fbef") + sun + `<path d="M0 300 Q200 240 400 290 T640 270 V400 H0z" fill="#7fbf6a"/><path d="M0 340 Q240 300 640 340 V400 H0z" fill="#5fa34f"/>` +
      `<g fill="#6b4a2f"><ellipse cx="320" cy="250" rx="62" ry="50"/><circle cx="232" cy="188" r="27"/><circle cx="290" cy="138" r="27"/><circle cx="350" cy="138" r="27"/><circle cx="408" cy="188" r="27"/></g>`),
    sport: w(sky("#2b5ea8", "#0e2350") + `<rect y="230" width="640" height="170" fill="#2f8f46"/><path d="M0 230 H640" stroke="#fff" stroke-width="4"/><ellipse cx="320" cy="320" rx="120" ry="44" fill="none" stroke="#fff" stroke-width="4"/>` +
      [80, 200, 440, 560].map(x => `<rect x="${x - 6}" y="40" width="12" height="190" fill="#ccd"/><circle cx="${x}" cy="40" r="26" fill="#fff8e0"/>`).join("") + `<circle cx="330" cy="300" r="22" fill="#fff"/>`),
    exercise: w(sky("#ffe3c2", "#fff6ea") + sun + `<rect y="320" width="640" height="80" fill="#e7c9a6"/><rect x="120" y="300" width="400" height="26" rx="13" fill="#6fa8dc"/>` +
      `<circle cx="320" cy="120" r="30" fill="#8a5a3b"/><path d="M320 150 V240 M320 175 L250 130 M320 175 L390 130 M320 240 L270 300 M320 240 L370 300" stroke="#8a5a3b" stroke-width="18" stroke-linecap="round"/>`),
    sun: svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="22" fill="#ffc83d"/>${Array.from({length: 8}, (_, i) => `<rect x="47" y="6" width="6" height="16" rx="3" fill="#ffc83d" transform="rotate(${i * 45} 50 50)"/>`).join("")}</svg>`),
    moon: svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M64 14 A38 38 0 1 0 86 70 A30 30 0 1 1 64 14z" fill="#f2e6a8"/></svg>`),
  };
})();
const GEN = ['animal_bird', 'animal_cat', 'animal_dog', 'animal_farm', 'animal_sea', 'animal_wild', 'dish_aehobakjeon', 'dish_andong_jjimdak', 'dish_doenjangjjigae', 'dish_gamja_ongsimi', 'dish_gatkimchi',
  'dish_godeungeo_mujorim', 'dish_gondre_bap', 'dish_jeyuk_baekban', 'dish_mugeunji_jjim', 'dish_siraegi_doenjangguk', 'hobby_calligraphy', 'hobby_craft', 'hobby_garden', 'hobby_music', 'love_bouquet', 'love_teatable', 'love_walk']
export const PIC: Record<string, string> = {
  dish_stew: img('new-food2'), dish_fish: img('img-food'), dish_table: img('img-food2'), dish_kimchi: img('new-stew'),
  place_alley: img('img-alley'), place_lighthouse: img('img-lighthouse'), place_market: img('img-market'), place_market_old: img('img-market_old'), place_coast: img('new-coast_card'),
  place_village: img('new-village'), place_folk: img('img-folk'), place_seaside: img('new-seaside'), mem_singing: img('new-singing'), mem_vinyl: img('new-vinylcard'), mem_show: img('new-show'), mem_radio: img('img-radio'),
  ...ART,
  ...Object.fromEntries(GEN.map(k => [k, img('gen-' + k)])),
  // 12/21: 레시피 실사진(위키미디어, public/img/SOURCES.md). 여기 없던 탓에 서버가 'sample:dish_kimchijjigae' 를 줘도 다 제육 밥상 그림으로 떴음
  ...Object.fromEntries(['kimchijjigae', 'budaejjigae', 'yukgaejang', 'gajibokkeum', 'gyeranmari', 'jeyuk', 'gomtang', 'galchijorim', 'samgyeopsal', 'muneo'].map(k => ['dish_' + k, img('dish-' + k)])),
  ...Object.fromEntries(DISH_PICS.map(k => ['dish_' + k, img('dish-' + k)])),
  ...Object.fromEntries(['doenjang', 'gimjang', 'baekban', 'bibimbap'].map(k => [k, img(k)])),
}
PIC.animal = PIC.animal_farm; PIC.dish_table = PIC.dish_jeyuk_baekban
// ref = API image → {src, ex(예시 사진인지)}. 없거나 모르는 이름이면 주제 그림(fall)
export function picOf(ref, fall) {
  ref = String(ref || ''); const k = ref.startsWith('sample:') ? ref.slice(7) : ''
  return k && PIC[k] ? { src: PIC[k], ex: true } : ref && !k ? { src: ref, ex: false } : { src: PIC[fall], ex: true }
}
