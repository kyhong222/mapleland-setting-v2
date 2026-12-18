import type { Notice } from './types'

/**
 * 리버스 무기 4종 공격속도 상향 — 디에스이라에·벨로체 느림→보통, 알라르간도·버디슈 보통→빠름
 * (벨로체는 3종 공지 뒤에 추가 패치돼 합치면서 id에 -v2를 붙여 다시 뜨게 했다)
 */
const notice: Notice = {
  id: '2026-12-reverse-attack-speed-v2',
  title: '261218 리버스 무기 4종 공격속도 변경',
  date: '2026-12-18',
  autoOpen: true,
  expiresAt: '2027-01-18',
  blocks: [
    { type: 'text', text: '인게임 패치에 맞춰 리버스 무기 4종의 공격속도를 바꿨습니다. N방컷 · DPM 계산에도 바로 반영됩니다.' },
    {
      type: 'compare',
      items: [
        { id: 1442067, before: { effects: { attackSpeed: 8 } } }, // 리버스 디에스이라에
        { id: 1422038, before: { effects: { attackSpeed: 7 } } }, // 리버스 벨로체
        { id: 1322061, before: { effects: { attackSpeed: 6 } } }, // 리버스 알라르간도
        { id: 1312038, before: { effects: { attackSpeed: 6 } } }, // 리버스 버디슈
      ],
    },
    {
      type: 'callout',
      tone: 'warning',
      text: '이미 만들어 둔 아이템에는 바뀐 공격속도가 반영되지 않습니다. 위 무기는 인벤토리에서 삭제한 뒤 다시 제작해 주세요. (주문서 · 보석도 다시 적용해야 합니다)',
    },
  ],
}

export default notice
