import { useTv } from './context.ts'

// 포커스 칸: 고르면 흰 고리. 마우스로 눌러도 리모컨 확인과 같음
export function useFocusable(id) {
  const { tv, focus } = useTv()
  return { on: focus === id, props: { 'data-id': id, onClick: () => tv.click(id) } }
}

