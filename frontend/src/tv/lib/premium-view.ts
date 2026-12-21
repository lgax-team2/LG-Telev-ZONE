import { PG } from '../data/demo.ts';
import { eul } from '../state/selectors.ts';
import { buddyLine } from './share-status.ts';

// 그 곳 실제 사진이 있으면 그것, 없으면 보던 방송 그림 (다른 곳 사진이 그 장소처럼 보이지 않게)
export const photoOf = p => (p && /^(\/api\/|https?:)/.test(p.image || '') ? p.image : '')
export function premVm(st, s) {
  const m = st.prem; if (!m) return null
  const t = m.kind === 'travel', nm = t ? m.place.name : m.dish.name
  if (s === 's11') return { head: 'My Point+', img: (t && photoOf(m.place)) || (PG[st.prog] || {}).img || (t ? 'village' : 'food2'),
    title: t ? '방송 속 장소로 나들이 계획을 짜 볼까요?' : '방송 속 요리, 우리 집에 맞게 만들어 볼까요?',
    lines: t ? [`‘${nm}’${eul(nm)} 포함해 담아 두신 곳을`, '가까운 순서로 묶어 계획표로 정리해 드려요.'] : [`‘${nm}’ 재료와 만드는 순서를 식구 수에 맞춰 정리해 드려요.`, 'LG 스마트 가전이 있으면 조리할 때도 도와드려요.'],
    card: t ? { title: 'AI 여행 플래너', sub: '갈 곳 · 도는 순서 · 가기 전에 확인할 것' } : { title: 'AI 요리 도우미', sub: '우리 식구 수 · 싱겁게 · 부드럽게 맞춘 재료와 순서' },
    make: { id: 'make', label: t ? '나들이 계획 만들기' : '요리 준비 정리하기' }, skip: { id: 'skip', label: '다음에 할게요' },
    foot: '기본 장소·음식 안내는 무료예요. 계획표·정리 만들기는 선택형 고급 기능이에요.' }
  if (s !== 's13') return null
  const r = m.result || {}, sent = m.sent ? buddyLine(st, m.sent) : '', arrived = /^✓/.test(sent)
  const save = { id: 'thinq', label: arrived ? '내 폰에 도착했어요' : m.sent ? '다시 보내기' : t ? 'ThinQ에 저장' : 'ThinQ로 레시피 보내기' }
  const side = t ? { title: '저장해서 이어보기', lines: ['TV에서 찾은 내용을', '내 폰에서도', '확인할 수 있어요.'], save, back: { id: 'tv', label: '방송으로 돌아가기' }, status: sent, note: '※ ThinQ 직접 저장은 LG 연동 자리 · 지금은 LG 버디로 내 폰에 보내요' }
    : { title: 'LG 스마트 가전이 있으면', lines: ['ThinQ로 레시피를 보내 두면', '불 세기와 시간을 가전이 맞춰 줘요.', '없으면 이 순서대로 따라 하세요.'], save, back: { id: 'tv', label: '방송으로 돌아가기' },
      status: sent, note: '※ 가전 연동은 LG ThinQ 연결 제안 자리 · 지금은 LG 버디로 내 폰에 보내요' }
  return { head: t ? 'My Point+ · AI 여행 플래너' : 'My Point+ · AI 레시피 정리', loading: !m.result, error: r.error || '',
    title: !m.result ? '만들고 있어요…' : r.error ? '만들지 못했어요.' : r.title, sub: !m.result ? '잠시만 기다려 주세요.' : r.error || r.sub,
    name: r.name || '', note: r.note || '', days: r.days || [], side,
    foot: t ? '여는 날·시간·값은 자료가 없어 넣지 않았어요. 가기 전에 꼭 확인해 주세요.' : /기본 요리법/.test(r.sub || '') ? '음식 이름에 맞춘 기본 요리법이에요. 방송 레시피와 다를 수 있어요.' : '방송 레시피 그대로가 아니라, 같은 음식의 일반 요리법을 우리 집 조건에 맞춘 거예요.' }
}

