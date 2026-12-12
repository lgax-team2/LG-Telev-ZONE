// 화면 위에 얹는 판 그림: 나의 ZONE 드로어(피그마 04 · 04.4) · 새 ZONE 만들기(04.1~04.3) · 말로 찾기.
// 옛 확인 화면 index.html 의 skinDrawer · skinMake · skinSearch 를 옮긴 것 (동작은 state/panel.js)
import { pic } from '../data/pics.js'
import { BACK, IC } from '../data/panelIcons.js'
import { useTv } from '../tv/context.js'
import { FB, FT } from '../tv/figma.jsx'
import { FE, FW, Img } from '../tv/parts.jsx'
import { FC } from '../tv/draw.jsx'

// 아이콘 (피그마 좌표 viewBox 그대로)
const SVA = ({ x, y, w, h, inner, dx = 0, dy = 0, style }) => (
  <svg className="el" style={{ left: x + dx, top: y + dy, overflow: 'visible', ...style }} width={w} height={h} viewBox={`${x} ${y} ${w} ${h}`} dangerouslySetInnerHTML={{ __html: inner }} />
)
const Dots = ({ a, c = '#DADADA' }) => (a || []).map((t, i) => <span key={i}>{i > 0 && <i style={{ display: 'inline-block', width: 4, height: 4, borderRadius: '50%', background: c, verticalAlign: 'middle', margin: '0 6px' }} />}{t}</span>)
// 포커스 칸 (피그마처럼 흰 1.5px 테두리). id 가 없으면 그림만
function FBox({ id, x, y, w, h, r, bg, style, children }) {
  const { tv, focus } = useTv(), on = !!id && focus === id
  return (
    <div className={`el${id ? ' f fz' : ''}${on ? ' on' : ''}`} {...(id ? { 'data-id': id, onClick: () => tv.click(id) } : {})}
      style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: bg, overflow: 'hidden', ...(id ? { cursor: 'pointer' } : {}), ...style }}>
      {children}
      {on && <i style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 1.5px #fff', pointerEvents: 'none' }} />}
    </div>
  )
}
const Bg = () => (
  <>
    <div className="el" style={{ left: 0, top: 0, width: 1920, height: 1080, background: 'rgba(5,7,11,.75)' }} />
    <div className="el zfpanel" style={{ left: 1060, top: 0, width: 860, height: 1080, borderRadius: '56px 0 0 56px', background: 'linear-gradient(180deg,rgba(34,36,40,.194),rgba(19,21,24,.198)),rgba(168,168,168,.2)', boxShadow: 'inset 0 0 0 2px #505258', WebkitBackdropFilter: 'blur(40px)', backdropFilter: 'blur(40px)' }} />
  </>
)
const BackArrow = () => <SVA x={1146} y={84} w={18} h={28} inner={BACK} />
const RB = ({ x, y, w, h, r = 0, bg }) => <div className="el" style={{ left: x, top: y, width: w, height: h, borderRadius: r, background: bg }} />

function Drawer({ vm }) {
  const { focus } = useTv()
  const cells = [...(vm.zones || []), ...(vm.add !== undefined ? [{ add: vm.add }] : [])], top = Math.max(0, vm.top || 0), rows = vm.rows || 2
  const s = vm.suggest
  return (
    <>
      <Bg />
      <FT x={1140} base={112} px={40} w={700}>{vm.title || '나의 ZONE'}</FT>
      <FE x={1140} base={155} wd={700} px={24} color="#C7CBD3">{vm.sub || '취향에 맞춰 만든 나만의 방송국'}</FE>
      {vm.toast && (
        <div className="el" style={{ left: 1345.5, top: 80, height: 36, padding: '0 14px 0 12px', borderRadius: 7.5, background: '#494949', boxShadow: 'inset 0 0 0 1px #B1B1B1', display: 'flex', alignItems: 'center', gap: 6, fontSize: 16, color: '#DADADA' }}>
          <svg width="10" height="16" viewBox="1365 91 10 16" dangerouslySetInnerHTML={{ __html: IC.pin }} />{vm.toast}
        </div>
      )}
      {/* 2칸씩 줄, 두 줄 보임 (193 · 443). 줄이 더 있으면 top 부터 */}
      <div className="el" style={{ left: 1130, top: 185, width: 720, height: rows * 250 - 8, overflow: 'hidden' }}>
        {cells.map((z, i) => {
          const r = Math.floor(i / 2) - top, x = (i % 2 ? 1502 : 1140) - 1130, y = 193 + r * 250 - 185
          if (r < 0 || r >= rows) return null
          if (z.add !== undefined) return (
            <span key="add">
              <FBox id={z.add} x={x + 0.5} y={y + 0.5} w={337} h={225} r={15.5} bg="#3D3D3D" style={{ outline: '1px dashed #888888', outlineOffset: -1 }} />
              <SVA x={1638} y={482} w={68} h={68} inner={IC.plusc + IC.plus} dx={x - 1502} dy={y - 443} />
              <FC cx={x + 170} base={y + 148} px={24} w={600}>새 ZONE 만들기</FC>
              <FC cx={x + 170} base={y + 181} px={20} color="#DADADA">원하는 취향을 말해보세요.</FC>
            </span>
          )
          const on = [z.id, z.edit, z.del].includes(focus)
          return (
            <span key={z.id}>
              <FBox id={z.id} x={x} y={y} w={338} h={226} r={16} bg={`#2A2D34 url('${String(pic(z.img) || z.img || '').replace(/'/g, '%27')}') center/cover`}>
                <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,rgba(6,7,10,.12),rgba(8,10,13,.02) 49%,rgba(8,10,13,.82) 76%,rgba(8,10,13,.98))' }} />
                <div style={{ position: 'absolute', left: 24, top: 168 - 24 * 0.95, width: 290, fontSize: 24, fontWeight: 600, lineHeight: 1.19, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{z.name}</div>
                <div style={{ position: 'absolute', left: 24, top: 201 - 20 * 0.95, fontSize: 20, lineHeight: 1.19, color: '#DADADA', whiteSpace: 'nowrap' }}><Dots a={z.tags} /></div>
              </FBox>
              {z.badge && <div className="pill" style={{ left: x + 20, top: y + 20, height: 34, padding: '0 14px', fontSize: 16 }}>{z.badge}</div>}
              {on && (z.edit || z.del) && (
                <>
                  <div className="el" style={{ left: x + 177.5, top: y + 20.5, width: 136, height: 39, borderRadius: 7.5, background: '#303237', boxShadow: 'inset 0 0 0 1px #646464' }} />
                  <FBox id={z.edit} x={x + 178} y={y + 21} w={66} h={38} r={7} bg="transparent">
                    <svg style={{ position: 'absolute', left: 12, top: 7 }} width="10" height="13" viewBox="1332 226 10 13" dangerouslySetInnerHTML={{ __html: IC.pencil }} />
                    <span style={{ position: 'absolute', left: 32, top: 16 - 12 * 0.95, fontSize: 12, lineHeight: 1.19, color: '#fff' }}>편집</span>
                  </FBox>
                  <RB x={x + 245} y={y + 32} w={1} h={16} bg="#646464" />
                  <FBox id={z.del} x={x + 247} y={y + 21} w={66} h={38} r={7} bg="transparent">
                    <svg style={{ position: 'absolute', left: 14, top: 5 }} width="12" height="14" viewBox="1401 224 12 14" dangerouslySetInnerHTML={{ __html: IC.trash }} />
                    <span style={{ position: 'absolute', left: 33, top: 16 - 12 * 0.95, fontSize: 12, lineHeight: 1.19, color: '#fff' }}>삭제</span>
                  </FBox>
                </>
              )}
            </span>
          )
        })}
      </div>
      {vm.suggest !== false && (
        <>
          <FT x={1140} base={761} px={40} w={700}>이런 ZONE도 좋아하실 것 같아요</FT>
          <FT x={1140} base={804} px={24} color="#C7CBD3">취향에 맞춰 만든 나만의 방송국</FT>
          {s && (
            <>
              <FBox id={s.id} x={1140} y={842} w={700} h={166} r={16} bg="#3D3D3D" />
              <Img x={1172} y={868} w={177} h={111} r={14} k={s.img} />
              <FE x={1377} base={891} wd={400} px={24} w={600}>{s.name}</FE>
              <div className="el" style={{ left: 1377, top: +(922 - 20 * 0.95).toFixed(1), fontSize: 20, lineHeight: 1.19, color: '#DADADA', whiteSpace: 'nowrap' }}><Dots a={s.tags} /></div>
              <FW x={1377} base={952} wd={400} px={16} color="#DADADA" lines={2} lh={22}>{s.desc || ''}</FW>
              <SVA x={1792} y={908} w={20} h={31} inner={IC.chev} />
            </>
          )}
        </>
      )}
    </>
  )
}

const MidDot = () => <i style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: '#D9D9D9', verticalAlign: 'middle', margin: '0 16px 0 17px' }} />
const Spinner = () => <><SVA x={1420} y={508} w={141} h={141} inner={IC.ring} /><SVA x={1420} y={508} w={141} h={141} inner={IC.arc} style={{ animation: 'zfspin 1.1s linear infinite', transformOrigin: '70.5px 70px' }} /></>

function Make({ vm }) {
  const { focus } = useTv()
  return (
    <>
      <Bg /><BackArrow />
      <FE x={1192} base={112} wd={640} px={40} w={700}>{vm.step === 3 ? 'ZONE 편성 미리보기' : vm.remake ? `‘${vm.remake}’ 다시 만들기` : '새 ZONE 만들기'}</FE>
      {vm.step === 1 && (
        <>
          <FBox id={vm.mic} x={1140.5} y={164.5} w={699} h={395} r={23.5} bg="#3D3D3D" style={focus === vm.mic ? {} : { boxShadow: 'inset 0 0 0 1px #fff' }} />
          <div className="el" style={{ left: 1442, top: 229, width: 96, height: 96, borderRadius: 48, background: '#5A5A5A' }} />
          <SVA x={1474} y={256} w={32} h={42} inner={IC.mic1} />
          <FC cx={1490} base={393} px={40} w={600}>어떤 방송을 보고 싶으세요?</FC>
          <FC cx={1490} base={446} px={26} color="#C8C8C8">리모컨의 마이크를 누르고</FC>
          <FC cx={1490} base={485} px={26} color="#C8C8C8">원하는 분위기나 주제를 말씀해주세요.</FC>
          {vm.note && <FC cx={1490} base={596} px={22} w={500}>{vm.note}</FC>}
          <RB x={1140} y={616} w={700} h={1} bg="#919191" />
          <FT x={1140} base={705} px={32} w={600}>이렇게 말씀해보세요.</FT>
          {(vm.examples || []).slice(0, 4).map((e, i) => {
            const x = i % 2 ? 1498 : 1140, y = i < 2 ? 747 : 871
            return (
              <span key={e.id}>
                <FBox id={e.id} x={x} y={y} w={342} h={108} r={16} bg="#454545" />
                {String(e.text).includes('\n') ? String(e.text).split('\n').slice(0, 2).map((t, j) => <FT key={j} x={x + 36} base={y + 46 + j * 30} px={20}>{t}</FT>)
                  : <FW x={x + 36} base={y + 46} wd={290} px={20} lines={2} lh={30}>{e.text}</FW>}
              </span>
            )
          })}
        </>
      )}
      {vm.step === 2 && (
        <>
          <RB x={1140} y={188} w={700} h={180} r={24} bg="#454545" />
          <FT x={1192} base={260} px={32} color="#B6B6B6">인식한 요청</FT>
          <FW x={1192} base={317} wd={610} px={28} lines={2} lh={36}>{vm.heard || ''}</FW>
          <Spinner />
          <FC cx={1490} base={736} px={40} w={600}>프로그램을 살펴보고 있어요.</FC>
          <FC cx={1490} base={789} px={26} color="#C8C8C8">말씀하신 내용을 기준으로 ZONE을 만들고 있어요.</FC>
          <FC cx={1490} base={828} px={26} color="#C8C8C8">편성이 완료되면 자동으로 보여드려요.</FC>
        </>
      )}
      {vm.step === 3 && (
        <>
          <FE x={1140} base={212} wd={700} px={40} w={600}>{vm.name || ''}</FE>
          <FE x={1140} base={265} wd={700} px={26} color="#C8C8C8">{vm.intro || ''}</FE>
          <RB x={1140} y={307} w={700} h={1} bg="#919191" />
          <FT x={1140} base={379} px={32} w={600}>이런 방송이 들어 있어요</FT>
          {vm.edit && <FB id={vm.edit} x={1537.5} y={340.5} w={112} h={55} kind="gs">수정하기</FB>}
          {vm.watch && <FB id={vm.watch} x={1674} y={340} w={166} h={56} kind="pri"><svg width="11" height="14" viewBox="1698 361 11 14"><path d="M1698 361V375L1709 368L1698 361Z" fill="#2F2F2F" /></svg>지금 시청하기</FB>}
          {(vm.items || []).slice(0, 3).map((it, i) => {
            const y = 420 + i * 208, bits = [it.genre, it.min ? `약 ${it.min}분` : ''].filter(Boolean)
            return (
              <span key={i}>
                <RB x={1140} y={y} w={700} h={188} r={24} bg="#454545" />
                <FE x={1192} base={y + 76} wd={390} px={32} w={600}>{it.title}</FE>
                <div className="el" style={{ left: 1192, top: +(y + 133 - 28 * 0.95).toFixed(1), fontSize: 28, lineHeight: 1.19, color: '#fff', whiteSpace: 'nowrap' }}>{bits.map((b, k) => <span key={k}>{k > 0 && <MidDot />}{b}</span>)}</div>
                <Img x={1600} y={y + 28} w={188} h={132} r={16} k={it.img} />
              </span>
            )
          })}
        </>
      )}
    </>
  )
}

function Search({ vm }) {
  const rs = vm.results || [], hint = rs.length && rs.every(r => /^zf:q/.test(r.id))   // 예시 문장 줄만 있으면 = 못 찾았거나 아직 안 물음
  return (
    <>
      <Bg /><BackArrow />
      <FT x={1192} base={112} px={40} w={700}>말로 찾기</FT>
      <FBox id={vm.mic} x={1140} y={164} w={700} h={120} r={24} bg="#454545" />
      <div className="el" style={{ left: 1172, top: 188, width: 72, height: 72, borderRadius: 36, background: '#5A5A5A' }} />
      <SVA x={1474} y={256} w={32} h={42} inner={IC.mic1} dx={-282} dy={-54} />
      <FT x={1272} base={220} px={24} color="#B6B6B6">{vm.q ? '말씀하신 내용' : '리모컨의 마이크를 누르고 말씀해주세요.'}</FT>
      <FE x={1272} base={258} wd={540} px={28} color={vm.q ? '#fff' : '#8A8F99'} w={vm.q ? 600 : 400}>{vm.q || '예) 옛날 노래 나오는 방송 찾아줘'}</FE>
      {vm.loading ? <><FT x={1140} base={356} px={32} w={600}>찾고 있어요…</FT><Spinner /></>
        : (vm.q || rs.length) ? <FT x={1140} base={356} px={32} w={600}>{hint ? (vm.q ? '찾는 방송이 없어요. 이렇게 말씀해 보세요' : '이렇게 말씀해 보세요') : rs.length ? '이런 방송을 찾았어요' : '찾는 방송이 없어요'}</FT> : null}
      {!vm.loading && rs.slice(0, 4).map((r, i) => {
        const y = 388 + i * 168
        return (
          <span key={r.id}>
            <FBox id={r.id} x={1140} y={y} w={700} h={152} r={24} bg="#454545" />
            <Img x={1172} y={y + 22} w={172} h={108} r={14} k={r.img} />
            <FE x={1372} base={y + 66} wd={430} px={30} w={600}>{r.title}</FE>
            <FE x={1372} base={y + 108} wd={430} px={24} color="#C8C8C8">{r.sub || ''}</FE>
          </span>
        )
      })}
    </>
  )
}

export default function Panel() {
  const { tv } = useTv(), vm = tv.panel.vm()
  if (!vm) return null
  return vm.kind === 'drawer' ? <Drawer vm={vm} /> : vm.kind === 'make' ? <Make vm={vm} /> : <Search vm={vm} />
}
