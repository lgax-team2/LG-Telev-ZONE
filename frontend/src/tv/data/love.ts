// 사랑 ZONE '인물 관계도' 샘플 (12/21 사용자: 시니어가 아는 옛 로맨스로, 출연자·관계는 확인된 것만)
// 출처: 위키백과 Winter Sonata (KBS2 2002, 20부작) 인물 소개. 두 주인공은 작품 소개 첫 줄의 '첫사랑'만 쓰고 사연은 쓰지 않음.
// 얼굴 = 사용자가 제미나이로 만든 가상 인물 그림(배우 닮게 그리지 않음, public/img/love-*.webp)
const pic = (n: string) => `${import.meta.env.BASE_URL}img/love-${n}.webp`
export const LOVE_SAMPLE = {
  title: '겨울연가',
  meta: 'KBS2 · 2002년',
  leads: [
    { role: '주인공', name: '강준상 / 이민형', pic: pic('junsang'), actor: '배용준' },
    { role: '주인공', name: '정유진', pic: pic('yujin'), actor: '최지우' },
  ],
  around: [
    { name: '김상혁', pic: pic('sanghyuk'), actor: '박용하', rel: '유진의 어릴 적 친구, 약혼했던 사이' },
    { name: '오채린', pic: pic('chaerin'), actor: '박솔미', rel: '민형의 여자친구, 유진의 옛 라이벌' },
  ],
  // 관계도 화살표 글 (12/21 사용자: '최애의 사원' 관계도처럼). 위 rel 과 같은 사실만 짧게
  links: { leads: '첫사랑', left: ['어릴 적 친구', '약혼했던 사이'], right: '여자친구', rival: '옛 라이벌' },
  family: [
    { name: '강미희', pic: pic('mihee'), actor: '송옥숙', rel: '준상의 어머니' },
    { name: '이영희', pic: pic('younghee'), actor: '김해숙', rel: '유진의 어머니' },
    { name: '정현수', pic: pic('hyunsoo'), actor: '하재영', rel: '유진의 아버지' },
  ],
  source: '샘플 · 위키백과 인물 소개 기준',
}
