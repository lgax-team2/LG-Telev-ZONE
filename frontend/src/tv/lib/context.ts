import { createContext,useContext } from 'react';
import type { TvController,TvSnapshot } from '../state/types.ts';

export const TvContext = createContext<{ tv: TvController; st: TvSnapshot; focus: string | null } | null>(null)
// { tv, st, focus } — tv = createTv() 가게, st = 지금 상태, focus = 포커스 칸 id
export function useTv() {
  const context = useContext(TvContext)
  if (!context) throw new Error('TV 화면은 TvContext 안에서 사용해야 합니다.')
  return context
}
