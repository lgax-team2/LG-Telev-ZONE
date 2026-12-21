// 01 장르 고르기 (피그마 02.1, 필수) · 01-2 최근 본 프로그램 (피그마 02.2, 건너뛰기 가능)
// 4열 카드 420×266, 고르면 흰 테두리 + 체크. 화면에 두 줄씩 보이고 아래로 내리면 줄이 올라감 (움직임 없이 바로: 애니메이션 최소)
import { Dotted,FB,FCHK,Page,Title } from '../components/layout.tsx'
import { fitOf,pic } from '../data/pics.ts'
import { GLAB } from '../data/setup.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'
import { ONB_COLS,ONB_ROWS } from '../state/tv.ts'

const ONB_PITCH = 298   // 줄 높이 266 + 줄 사이 32 (12/15 반응형: 칸 너비는 4칸이 나눠 가짐)

function FigCard({ id, title, k, on, sub }: any) {
  const f = useFocusable(id)
  return (
    <div {...f.props} className={`relative h-[266px] min-w-0 cursor-pointer overflow-hidden rounded-[18px] bg-card bg-cover bg-center ${f.on ? 'tv-focus' : ''}`}
      style={{ backgroundImage: `url('${pic(k)}')`, ...fitOf(k, 'top'), boxShadow: on ? 'inset 0 0 0 1.5px #fff' : undefined }}>
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_45.2%,rgba(0,0,0,.82))]" />
      {sub && <div className="absolute inset-x-9 truncate text-[28px] leading-[1.19] text-[#E3E6EC]" style={{ top: 190 - 28 * 0.95 }}>{sub}</div>}
      <div className="absolute inset-x-9 truncate text-[32px] font-semibold leading-[1.19] text-white" style={{ top: 234 - 32 * 0.95 }}><Dotted text={title} /></div>
      {on && <div className="absolute right-[35.5px] top-[27.5px]"><FCHK /></div>}
    </div>
  )
}

function CardGrid({ list, pre, top, isOn, subOf = (_it: any) => '' }: any) {
  const { tv } = useTv()
  const rows = Math.ceil(list.length / ONB_COLS), th = Math.max(8, (100 * ONB_ROWS) / rows)
  return (
    <div className="relative -mx-20 mt-[54px] min-h-0 flex-1">
      <div className="absolute inset-y-0 left-0 right-[60px] overflow-hidden" onWheel={e => tv.wheel(e.deltaY > 0)}>
        <div className="absolute inset-x-20 top-[14px] grid grid-cols-4 gap-x-[26px] gap-y-8" style={{ transform: `translateY(${-top * ONB_PITCH}px)` }}>
          {list.map((it, i) => {
            const r = Math.floor(i / ONB_COLS)
            if (r < top - 1 || r > top + ONB_ROWS + 2) return <div key={pre + i} className="h-[266px]" />   // 안 보이는 줄은 빈 칸
            return <FigCard key={pre + i} id={pre + i} title={it[0]} k={it[1]} on={isOn(it, i)} sub={subOf(it)} />
          })}
        </div>
      </div>
      {rows > ONB_ROWS && (
        <div className="absolute bottom-10 right-[46px] top-[14px] w-2 rounded bg-[#3a3f49]">
          <i className="absolute left-0 w-2 rounded bg-white" style={{ top: `${((100 - th) * top) / (rows - ONB_ROWS)}%`, height: `${th}%` }} />
        </div>
      )}
    </div>
  )
}

// 12/15 반응형: 제목 줄(오른쪽 버튼) + 남는 높이 전부 카드 칸
export default function SetupCards() {
  const { tv, st } = useTv()
  const one = st.s === 's01', q = st.q
  const list = one ? tv.cards().map(([t, k], i) => [GLAB[i] || t, k]) : tv.cards()
  return (
    <Page bg="bg-setup" className="!pb-0">
      <Title small className="mt-[44px]"
        a={one ? '좋아하는 방송을 골라 주세요' : '요즘 즐겨 보시는 방송이 있나요?'}
        b={one ? '1개만 골라도 돼요. 나중에 언제든 바꿀 수 있어요.' : q ? q.say : '최근 시청한 방송 중 재밌었거나 보고 싶었던 프로그램을 골라 나만의 방송을 편성해 보세요.'}
        right={<>
          {!one && q && <FB id="sall" w={180} h={54}>전체 목록</FB>}
          {!one && <FB id="skip" w={180} h={54}>나중에 할게요</FB>}
          {/* 12/17 사용자(워딩표 C): '다음' 대신 몇 개 골랐는지 + 다 골랐어요 */}
          <FB id="next" w={300} h={53} kind="pri" off={one ? st.genres.length < 1 : st.picked.length < 1}>{(one ? st.genres.length : st.picked.length) ? `${one ? st.genres.length : st.picked.length}개 골랐어요 · 다음` : '다 골랐어요'}</FB>
        </>} />
      {one
        ? <CardGrid list={list} pre="g" top={st.gTop || 0} isOn={(_, i) => st.genres.includes(i)} />
        : <CardGrid list={list} pre="p" top={st.pTop || 0} isOn={([t]) => st.picked.includes(t)} subOf={([, , g]) => (/^출연/.test(g || '') ? g : '')} />}
      {!one && q && !q.busy && !list.length && (
        <div className="absolute inset-x-20 top-[420px] text-center text-[30px] leading-[1.19] text-white">찾은 프로그램이 없어요. 다시 말씀하시거나 ‘전체 목록’을 눌러 주세요.</div>
      )}
    </Page>
  )
}
