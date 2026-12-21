// TV 상태의 초기값. 새로 시작할 때마다 독립된 객체를 만든다.
export const createInitialState = () => ({
  off: false,
  op: 0,        // 12/16 오프닝(레트로 TV 켜짐) 시안 번호, 0 = 안 보임. 아무 버튼·말 = 건너뜀   // 12/16 "꺼 줘" = 화면 암전 (아무 버튼·말이면 다시 켜짐)
  hear: null as { text: string; done: boolean; look?: boolean } | null,
  svPlaces: undefined, svOld: false, svTag: undefined, svMenu: false, svMenuI: 0, trip: false, svi: 0, wsug: undefined, bi: -1, rsv: null as null | { title: string; hm: string; n: number }, rsvDone: [] as string[],
  s: 's00', f: 0, genres: [], picked: [], hist: [], toast: '', gTop: 0, q: null, pTop: 0,
  prog: '걸어서 세계속으로', waitPlay: false, seen: false, playAt: 0, zone: null, fromZone: false, info: true, zi: 0, applied: {}, hl: false, demo: null, vol: 30, cap: null,
  pinned: [], dropped: [], added: false, homeOff: 0,
  auto: false, cd: 30, s07p: null, skips: 0, askDone: null, browsed: false, askOff: false, change: null, fx: null, mp: null, saved: false, other: null,
  pass: { free: 0, sub: false }, called: [], fresh: false, ff: null, engOsd: null, gate: null, panel: null, osd: null, tuned: null, prem: null, plus: null, ad: 0, saved13: false, buddy: null, shot: null,
})

