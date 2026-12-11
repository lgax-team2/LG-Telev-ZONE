import { NAMES } from '../data/setup.js'
import { useTv } from '../tv/context.js'
import { FigHead, FT } from '../tv/figma.jsx'

// 아직 React 로 옮기지 않은 화면: 이름과 '옛 확인 화면에서 보기' 안내만. 뒤로·홈은 그대로 됨
export default function NotPorted() {
  const { st } = useTv()
  return (
    <div className="absolute inset-0 bg-setup">
      <FigHead />
      <FT x={80} base={190} px={40} w={700}>{NAMES[st.s] || st.s}</FT>
      <FT x={80} base={250} px={28} color="#C7CBD3">이 화면은 아직 React 로 옮기지 않았어요. 옛 확인 화면(preview/zone-flow)에서 보세요.</FT>
      <FT x={80} base={300} px={28} color="#C7CBD3">뒤로 = 앞 화면 · 홈 = 서비스 홈</FT>
    </div>
  )
}
