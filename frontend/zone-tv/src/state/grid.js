// 포커스 칸 이동 (옛 화면 move() 그대로): 줄 끝에서 멈춤, 위·아래 줄로 가면 같은 칸 번호(그 줄이 짧으면 마지막 칸)
// grid = 줄 목록 [[id, …], …], f = 한 줄로 폈을 때 순번. 새 f 를 돌려줌
export function moveFocus(grid, f, key) {
  let r = 0, c = 0, n = 0
  outer: for (; r < grid.length; r++) for (c = 0; c < grid[r].length; c++) if (n++ === f) break outer
  if (r >= grid.length) { r = grid.length - 1; c = grid[r].length - 1 }   // f 가 칸 수를 넘으면 마지막 칸 (옛 화면은 그 경우 r=len 이라 깨짐 → 막음)
  if (key === 'ArrowLeft') c = Math.max(0, c - 1)
  if (key === 'ArrowRight') c = Math.min(grid[r].length - 1, c + 1)
  if (key === 'ArrowUp' && r > 0) { r--; c = Math.min(c, grid[r].length - 1) }
  if (key === 'ArrowDown' && r < grid.length - 1) { r++; c = Math.min(c, grid[r].length - 1) }
  return grid.slice(0, r).reduce((a, x) => a + x.length, 0) + c
}

export const focusId = (grid, f) => grid.flat()[f]
