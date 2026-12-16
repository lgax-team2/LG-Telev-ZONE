// 나의 ZONE · 새 ZONE 만들기 · 말로 찾기. 행동과 포커스 순서는 state/panel.js에서 관리한다.
import type { CSSProperties,ReactNode } from 'react'
import { B } from '../components/kit.tsx'
import { FE,FW,Img } from '../components/media.tsx'
import { BACK,IC } from '../data/panelIcons.ts'
import { pic } from '../data/pics.ts'
import { useTv } from '../lib/context.ts'
import { useFocusable } from '../lib/focus.ts'

// SVG 내부 경로만 원본 viewBox를 사용하고, 화면 배치는 flex/grid로 한다.
const Icon = ({ box, inner, className = '' }) => <svg className={`shrink-0 ${className}`} width={box[2]} height={box[3]} viewBox={box.join(' ')} aria-hidden="true" dangerouslySetInnerHTML={{ __html: inner }} />
const Dots = ({ a }) => <>{(a || []).join(' · ')}</>
function FBox({ id, className = '', style, children }: { id?: string; className?: string; style?: CSSProperties; children?: ReactNode }) {
  const { on, props } = useFocusable(id)
  return <div {...(id ? props : {})} className={`relative rounded-2xl ${id ? 'cursor-pointer' : ''} ${on ? 'tv-focus' : ''} ${className}`} style={style}>{children}</div>
}
function Frame({ title, sub, back = false, children }: { title: string; sub?: string; back?: boolean; children?: ReactNode }) {
  return (
    <div className="absolute inset-0 flex justify-end bg-[#05070bbf]">
      <section className="flex h-full w-[860px] shrink-0 flex-col rounded-l-[56px] bg-[#303237e6] px-20 pb-12 pt-[74px] text-white shadow-[inset_0_0_0_2px_#505258] backdrop-blur-[40px]">
        <header className="flex shrink-0 items-center gap-7">
          {back && <Icon box={[1146, 84, 18, 28]} inner={BACK} />}
          <h1 className="text-[40px] font-bold leading-tight">{title}</h1>
        </header>
        {sub && <p className="mt-3 text-[28px] leading-tight text-dim">{sub}</p>}
        {children}
      </section>
    </div>
  )
}
const Spinner = () => <div role="status" aria-label="불러오는 중" className="h-[140px] w-[140px] shrink-0 rounded-full border-8 border-[#5A5A5A] border-t-white motion-safe:animate-spin" />

function Drawer({ vm }) {
  const { focus } = useTv()
  const cells = [...(vm.zones || []), ...(vm.add !== undefined ? [{ add: vm.add }] : [])]
  const top = Math.max(0, vm.top || 0), rows = vm.rows || 2, s = vm.suggest
  return (
    <Frame title={vm.title || '나의 ZONE'} sub={vm.sub || '취향에 맞춰 만든 나만의 방송국'}>
      {vm.toast && <div className="mt-3 self-start rounded-lg bg-[#494949] px-3 py-1 text-[28px]">{vm.toast}</div>}
      <div className="mt-8 grid grid-cols-2 gap-6">
        {cells.slice(top * 2, (top + rows) * 2).map(z => {
          if (z.add !== undefined) return (
            <FBox key="add" id={z.add} className="flex h-[226px] flex-col items-center justify-center border border-dashed border-[#888] bg-[#3D3D3D]">
              <Icon box={[1638, 482, 68, 68]} inner={IC.plusc + IC.plus} />
              <p className="mt-3 text-[28px] font-semibold">새 ZONE 만들기</p>
              <p className="mt-1 text-[28px] text-[#DADADA]">취향을 말해보세요.</p>
            </FBox>
          )
          const on = [z.id, z.edit, z.del].includes(focus)
          return (
            <div key={z.id} className="relative">
              <FBox id={z.id} className="flex h-[226px] flex-col justify-end overflow-hidden bg-card bg-cover bg-center p-6" style={{ backgroundImage: `linear-gradient(180deg,#06070a20,#080a0d00 40%,#080a0df5),url('${String(pic(z.img) || z.img || '').replace(/'/g, '%27')}')` }}>
                {z.badge
                  ? <div className="rounded-xl bg-[#A50034] px-3 py-2 text-[28px] leading-tight">{z.badge}</div>
                  : <><FE wd="100%" px={28} w={600}>{z.name}</FE><div className="mt-2 truncate text-[28px] text-[#DADADA]"><Dots a={z.tags} /></div></>}
              </FBox>
              {on && (z.edit || z.del) && <div className="absolute right-4 top-4 flex gap-2 rounded-lg bg-[#303237] p-1">
                {z.edit && <FBox id={z.edit} className="px-3 py-1 text-[28px]">편집</FBox>}
                {z.del && <FBox id={z.del} className="px-3 py-1 text-[28px]">삭제</FBox>}
              </div>}
            </div>
          )
        })}
      </div>
      {vm.suggest !== false && <div className="mt-auto pt-7">
        <h2 className="text-[36px] font-bold">이런 ZONE도 좋아하실 것 같아요</h2>
        <p className="mt-2 text-[28px] text-dim">취향에 맞춰 만든 나만의 방송국</p>
        {s && <FBox id={s.id} className="mt-6 flex min-h-[166px] items-center gap-7 bg-[#3D3D3D] p-6">
          <Img w={160} h={111} r={14} k={s.img} />
          <div className="min-w-0 flex-1">
            <FE wd="100%" px={28} w={600}>{s.name}</FE>
            <div className="mt-1 truncate text-[28px] text-[#DADADA]"><Dots a={s.tags} /></div>
            <FW wd="100%" px={28} color="#DADADA" lines={2}>{s.desc || ''}</FW>
          </div>
          <Icon box={[1792, 908, 20, 31]} inner={IC.chev} />
        </FBox>}
      </div>}
    </Frame>
  )
}

function Make({ vm }) {
  return (
    <Frame back title={vm.step === 3 ? 'ZONE 편성 미리보기' : vm.remake ? `‘${vm.remake}’ 다시 만들기` : '새 ZONE 만들기'}>
      {vm.step === 1 && <>
        <FBox id={vm.mic} className="mt-10 flex h-[395px] shrink-0 flex-col items-center justify-center border border-white bg-[#3D3D3D]">
          <div className="mb-12 flex h-24 w-24 items-center justify-center rounded-full bg-[#5A5A5A]"><Icon box={[1474, 256, 32, 42]} inner={IC.mic1} /></div>
          <h2 className="text-[40px] font-semibold">어떤 방송을 보고 싶으세요?</h2>
          <p className="mt-6 text-center text-[28px] leading-[1.5] text-[#C8C8C8]">리모컨의 마이크를 누르고<br />원하는 분위기나 주제를 말씀해주세요.</p>
        </FBox>
        {vm.note && <p className="mt-4 text-center text-[28px]">{vm.note}</p>}
        <div className="my-8 h-px shrink-0 bg-[#919191]" />
        <h2 className="text-[32px] font-semibold">이렇게 말씀해보세요.</h2>
        <div className="mt-8 grid grid-cols-2 gap-4">
          {(vm.examples || []).slice(0, 4).map(e => <FBox key={e.id} id={e.id} className="flex min-h-[108px] items-center bg-[#454545] px-7 py-4"><FW wd="100%" px={28} lines={2}>{e.text}</FW></FBox>)}
        </div>
      </>}
      {vm.step === 2 && <>
        <div className="mt-16 rounded-3xl bg-[#454545] px-[52px] py-9">
          <p className="text-[32px] text-[#B6B6B6]">인식한 요청</p>
          <div className="mt-5"><FW wd="100%" px={28} lines={2}>{vm.heard || ''}</FW></div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center">
          <Spinner />
          <h2 className="mt-20 text-[40px] font-semibold">프로그램을 살펴보고 있어요.</h2>
          <p className="mt-6 text-center text-[28px] leading-[1.5] text-[#C8C8C8]">말씀하신 내용을 기준으로 ZONE을 만들고 있어요.<br />편성이 완료되면 자동으로 보여드려요.</p>
        </div>
      </>}
      {vm.step === 3 && <>
        <div className="mt-12"><FE wd="100%" px={40} w={600}>{vm.name || ''}</FE></div>
        <div className="mt-4"><FE wd="100%" px={28} color="#C8C8C8">{vm.intro || ''}</FE></div>
        <div className="my-7 h-px bg-[#919191]" />
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-[30px] font-semibold">이런 방송이 들어 있어요</h2>
          {vm.edit && <B id={vm.edit} h={56} px={28} kind="gs" className="px-4">수정하기</B>}
          {vm.watch && <B id={vm.watch} h={56} px={28} pri className="px-4">지금 시청하기</B>}
        </div>
        <div className="mt-6 flex flex-col gap-5">
          {(vm.items || []).slice(0, 3).map((it, i) => <div key={i} className="flex h-[188px] items-center gap-7 rounded-3xl bg-[#454545] px-10">
            <div className="min-w-0 flex-1"><FE wd="100%" px={32} w={600}>{it.title}</FE><p className="mt-6 text-[28px]"><Dots a={[it.genre, it.min ? `약 ${it.min}분` : ''].filter(Boolean)} /></p></div>
            <Img w={188} h={132} r={16} k={it.img} />
          </div>)}
        </div>
      </>}
    </Frame>
  )
}

function Search({ vm }) {
  const rs = vm.results || [], hint = rs.length && rs.every(r => /^zf:q/.test(r.id))
  return (
    <Frame back title="말로 찾기">
      <FBox id={vm.mic} className="mt-10 flex min-h-[120px] items-center gap-7 bg-[#454545] px-8 py-5">
        <div className="flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full bg-[#5A5A5A]"><Icon box={[1474, 256, 32, 42]} inner={IC.mic1} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-[28px] text-[#B6B6B6]">{vm.q ? '말씀하신 내용' : '리모컨의 마이크를 누르고 말씀해주세요.'}</p>
          <div className="mt-2"><FE wd="100%" px={28} color={vm.q ? '#fff' : '#B6B6B6'} w={vm.q ? 600 : 400}>{vm.q || '예) 옛날 노래 나오는 방송 찾아줘'}</FE></div>
        </div>
      </FBox>
      {vm.loading ? <><h2 className="mt-10 text-[32px] font-semibold">찾고 있어요…</h2><div className="flex flex-1 items-center justify-center"><Spinner /></div></>
        : <>
          {!!(vm.q || rs.length) && <h2 className="mt-10 text-[32px] font-semibold">{hint ? (vm.q ? '찾는 방송이 없어요. 이렇게 말씀해 보세요' : '이렇게 말씀해 보세요') : rs.length ? '이런 방송을 찾았어요' : '찾는 방송이 없어요'}</h2>}
          <div className="mt-6 flex flex-col gap-4">
            {rs.slice(0, 4).map(r => <FBox key={r.id} id={r.id} className="flex h-[152px] items-center gap-7 bg-[#454545] px-8">
              <Img w={172} h={108} r={14} k={r.img} />
              <div className="min-w-0 flex-1"><FE wd="100%" px={30} w={600}>{r.title}</FE><div className="mt-3"><FE wd="100%" px={28} color="#C8C8C8">{r.sub || ''}</FE></div></div>
            </FBox>)}
          </div>
        </>}
    </Frame>
  )
}

export default function Panel() {
  const { tv } = useTv(), vm = tv.panel.vm()
  if (!vm) return null
  return vm.kind === 'drawer' ? <Drawer vm={vm} /> : vm.kind === 'make' ? <Make vm={vm} /> : <Search vm={vm} />
}
