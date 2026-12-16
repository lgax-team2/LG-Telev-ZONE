import type { TvSnapshot } from '../state/types.ts';

export const buddyLine = (st: TvSnapshot, title: string) => { const b = st.buddy; return !b || b.title !== title ? '' : b.got ? '✓ 내 폰에 도착했어요' : b.sent ? '보냈어요 · 폰에서 확인해 보세요' : '지금 연결된 폰이 없어요 · 폰 리모컨을 열면 바로 도착해요' }
