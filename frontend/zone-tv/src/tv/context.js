import { createContext, useContext } from 'react'

export const TvContext = createContext(null)
// { tv, st, focus } — tv = createTv() 가게, st = 지금 상태, focus = 포커스 칸 id
export const useTv = () => useContext(TvContext)
export const img = file => `${import.meta.env.BASE_URL}img/${file}`
