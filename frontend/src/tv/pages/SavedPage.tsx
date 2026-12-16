import icChev from '../assets/figma/ic_chev.svg'
import icLock from '../assets/figma/ic_lock.svg'
import icTv from '../assets/figma/ic_tv.svg'
import planIll from '../assets/figma/plan_ill.svg'
import { FBox } from '../components/kit.tsx'
import { FB,FT,Page } from '../components/layout.tsx'
import { FE,FW,Img } from '../components/media.tsx'
import { useEffect,useRef } from 'react'
import { useTv } from '../lib/context.ts'
import { svQuota,svView } from '../state/saved.ts'
import { mpHead,mpPlace } from '../state/tv.ts'

// 피그마 07.1 MyPoint 정보 저장 (저장한 정보). 좌표·색·크기는 SVG 값 그대로 (글자 기준선 = 위 + 0.79×크기). 목록·칩 = state/saved.js
const Dot = () => <span className="mx-[14px]">•</span>

// 12/15 반응형: 왼쪽 목록 칸(725 고정) · 오른쪽 자세히 판(남는 너비·높이). 판 안의 칸은 판 기준으로 붙음
export default function Saved() {
  const { st, focus } = useTv()
  const { tags, tag, list, cur } = svView(st, focus, mpPlace, mpHead), quota = svQuota(st, mpPlace, mpHead)
  // 12/16 사용자: 토글 대신 주제 탭 (← → 로 바로 바뀜) + 아래 목록 주르륵 (고른 칸이 보이게 스크롤)
  const tabsRef = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null), at = /^i\d+$/.test(String(focus || '')) ? +String(focus).slice(1) : st.svi || 0
  useEffect(() => { const el = tabsRef.current && tabsRef.current.querySelector('[data-on="1"]') as HTMLElement | null; if (el && tabsRef.current) tabsRef.current.scrollLeft = Math.max(0, el.offsetLeft - 160) }, [tag])
  useEffect(() => { const box = listRef.current, el = box && box.children[at] as HTMLElement | undefined; if (box && el) box.scrollTop = Math.max(0, el.offsetTop - box.offsetTop - (box.clientHeight - el.offsetHeight) / 2) }, [at, tag])
  return (
    <Page bg="bg-[#08090B]">
      <div className="mt-[42px] flex min-h-0 flex-1 gap-11">
        <div className="flex w-[725px] shrink-0 flex-col">
          <div className="flex h-[61px] items-center justify-between">
            <FT px={53} w={600}>저장한 정보</FT>
            <FB id="more" w={311} h={61} kind="pri" px={24}>{st.pass && st.pass.sub ? 'ZONE+ 이용 중' : '저장 한도 늘리기'}</FB>
          </div>
          {/* 12/15 팀원: ZONE 이름 토글 (확인 = 다음 ZONE, 마지막에 본 ZONE 기억). 정렬 칸과 같은 높이·둥글기 */}
          <div className="mt-[47px] flex gap-4">
            <FBox id="tz" w={575} h={56} r={14} className="flex items-center">
              <div ref={tabsRef} className="flex h-full min-w-0 flex-1 items-center gap-2 overflow-hidden px-1">
                {tags.map(t => (
                  <div key={t} data-on={t === tag ? '1' : ''} className={`flex h-[46px] shrink-0 items-center rounded-[23px] px-5 text-[28px] font-semibold ${t === tag ? 'bg-[#C5D6F2] text-[#253043]' : 'text-[#C7CBD3]'}`}>{t}</div>
                ))}
              </div>
            </FBox>
            <FBox id="sort" w={st.svOld ? 175 : 140} h={46} r={12} className="flex items-center gap-2 px-4">
              <FT px={31} w={600}>{st.svOld ? '오래된순' : '최신순'}</FT>
              <img src={icChev} alt="" className="select-none" draggable={false} />
            </FBox>
          </div>
          <div ref={listRef} className="mb-6 mt-[22px] flex min-h-0 flex-1 flex-col gap-[20px] overflow-hidden p-[10px] -mx-[10px]">
            {list.map((it, i) => (
              <FBox key={i} id={'i' + i} h={190} r={23.5} bg="#373737" className="flex items-center gap-[36px] px-[44px]">
                <Img w={160} h={130} r={16} k={it.img} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <FE wd="100%" px={36} w={600}>{it.q}</FE>
                  <div className="mt-[15px] flex items-center gap-3"><img src={icTv} alt="" draggable={false} /><FE wd="100%" px={28}>{it.prog}</FE></div>
                  <div className="mt-[14px]"><FT px={27} color="#CBCBCB">{it.tag}<Dot />{it.fx ? '바로 열기' : it.ex ? '예시' : it.when ? `${it.when} 저장` : '저장함'}</FT></div>
                </div>
              </FBox>
            ))}
          </div>
          <div className="flex h-[170px] shrink-0 items-center gap-[22px] rounded-[23.5px] border border-dashed border-[#A4A4A4] bg-[#2A2A2A] px-14">
            <div className="flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-full bg-[#5F5F5F]"><img src={icLock} alt="" draggable={false} /></div>
            <div className="flex flex-col gap-[14px]">
              <FT px={32} w={600}>{quota[0]}</FT>
              <FT px={28} color="#C7CBD3">{quota[1]}</FT>
            </div>
          </div>
        </div>

        <div className="relative min-w-0 flex-1 overflow-hidden rounded-[24px] bg-[rgba(147,147,147,0.2)]">
          <div className="relative h-[241px]">
            <Img className="absolute inset-0" w="100%" h={241} r={24} k={cur.img} />
            <div className="absolute inset-0 rounded-[24px]" style={{ background: 'linear-gradient(90deg, #151728 15.8%, rgba(102,102,102,0) 100%)' }} />
            <div className="absolute left-[87px] right-10 top-[55px] flex flex-col gap-[25px]">
              <FE wd="100%" px={47} w={700}>{cur.head}</FE>
              <FT px={36} color="#E2E2E2">{cur.prog}<Dot />{cur.tag}</FT>
            </div>
          </div>
          <div className="ml-[81px] mr-10 mt-[68px] flex items-center gap-[31px]">
            <div className="flex h-[59px] w-[59px] shrink-0 items-center justify-center rounded-[7.4px] bg-[#373737] text-[26px] font-semibold text-[#E2E2E2]">Q</div>
            <FE wd="100%" px={31} w={600}>{cur.ask}</FE>
          </div>
          <div className="ml-[81px] mr-10 mt-[38px] flex items-start gap-[31px]">
            <div className="flex h-[59px] w-[59px] shrink-0 items-center justify-center rounded-[7.4px] bg-[#373737] text-[26px] font-semibold text-[#E2E2E2]">A</div>
            <div className="pt-2"><FW wd={780} px={28} color="#DADADA" lines={3} lh={44}>{cur.ans}</FW></div>
          </div>
          <FBox id="plan" h={231} r={22} bg="#393A44" className="!absolute bottom-[71px] left-[59px] right-[56px] flex items-center px-[68px]">
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              <FT px={31} w={600}>{cur.plan[0]}</FT>
              <FW wd={560} px={24} color="#DADADA" lines={2} lh={40}>{cur.plan[1]}</FW>
            </div>
            <img src={planIll} alt="" className="shrink-0 select-none" draggable={false} />
          </FBox>
        </div>
      </div>
    </Page>
  )
}
