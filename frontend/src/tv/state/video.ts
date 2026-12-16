// 시연용 대체 영상 고르기 (옛 화면 dvNext · videoFor, 백엔드 demo_video.assign 과 같은 규칙).
// ① 칸 제목에 프로그램 이름이 있으면 그 영상 ② 아니면 그 장르에서 안 쓴 영상을 차례로 (시작 자리는 날마다 다름) ③ 다 쓰면 처음부터.
// 목록 원본 = backend/app/zone/demo_videos.json (방송사·기관 공식 채널)
import DV_RAW from '../../../../backend/app/zone/demo_videos.json';
import { THEME_OF } from '../data/demo.ts';

type DemoVideo = typeof DV_RAW.videos[number] & { bad?: number }
export const DV: { notice: string; videos: DemoVideo[] } = { notice: '시연용 대체 영상 · 실제 방송 아님', videos: DV_RAW.videos || [] }
const pool = k => DV.videos.filter(v => v.zone === k && v.checked && !v.bad)
const used = new Set(), cursor = {}, by = {}
const norm = t => String(t).replace(/\s/g, '').toLowerCase()

// 엔진이 '영상 없음'이라고 한 칸은 대체 영상을 고르지 않음 (state/eng.js 가 바꿔 끼움)
let veto: (title: string) => boolean = () => false
export const setVeto = fn => { veto = fn }
export function dvNext(theme, title = '', now = Date.now()) {
  if (veto(title)) return null
  const vs = pool(theme); if (!vs.length) return null
  let v = title && vs.find(x => x.program && norm(title).includes(norm(x.program)) && !used.has(x.id))
  if (!v) {
    const n = vs.length, c = (cursor[theme] ?? Math.floor(now / 864e5) * 5) % n, order = vs.map((_, i) => vs[(c + i) % n])
    // 다른 칸의 프로그램 영상은 맨 뒤로 ('요리 대결' 칸에 다음 방송인 한국인의 밥상 영상이 나오지 않게)
    const held = x => x.program && !norm(title).includes(norm(x.program)) && Object.keys(THEME_OF).some(t => norm(t).includes(norm(x.program)))
    const free = order.filter(x => !used.has(x.id))
    v = (title ? free.find(x => !held(x)) : null) || free[0]
    if (!v) { vs.forEach(x => used.delete(x.id)); v = order[0] }
    cursor[theme] = (vs.indexOf(v) + 1) % n
  }
  used.add(v.id); return v
}
export function curVideo(title, theme) { const k = title + '|' + theme; return by[k] && !by[k].bad ? by[k] : (by[k] = dvNext(theme, title)) }
export function markBad(id, code) { const v = DV.videos.find(x => x.id === id); if (v) v.bad = code; return v }
export function setVideo(title, theme, v) { by[title + '|' + theme] = v }
export function delVideo(title, theme) { delete by[title + '|' + theme] }
