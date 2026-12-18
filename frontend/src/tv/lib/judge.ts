import { ENG,engKey } from '../state/eng.ts'

export const THEME_KO = { food: '음식', travel: '여행', memory: '추억', culture: '교양', drama: '드라마', variety: '예능', animal: '동물', love: '연애', sports: '스포츠', exercise: '운동', news: '뉴스' }
export const themeOf = (n: string) => { const x = ENG.item[n]; return x ? THEME_KO[engKey(x)] || '' : '' }

