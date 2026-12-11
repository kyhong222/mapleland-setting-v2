import type { Notice } from './types'

/** 크리스마스 이벤트 — 크리스마스 견장 · 전용 혼돈의 주문서 · 농축 특제 제로 소다 알약 · 이벤트 장비 */
const notice: Notice = {
  id: '2026-12-christmas',
  title: '261210 크리스마스 이벤트 아이템 · 도핑 추가',
  date: '2026-12-10',
  autoOpen: true,
  expiresAt: '2027-01-07',
  blocks: [
    { type: 'text', text: '크리스마스 이벤트로 추가된 아이템과 도핑을 반영했습니다.' },

    { type: 'heading', text: '1. 크리스마스 견장' },
    {
      type: 'items',
      view: 'icons',
      items: [{ id: 91152085 }, { id: 92152085 }, { id: 93152085 }, { id: 94152085 }, { id: 95152085 }, { id: 96152085 }],
    },
    {
      type: 'list',
      items: [
        '공격력 · 마력 · STR · DEX · INT · LUK 6종입니다. STR · DEX · INT · LUK는 +5, 공격력 · 마력은 +1이고 업그레이드 가능 횟수는 4회입니다.',
        '전용 주문서 크리스마스 견장 전용 혼돈의 주문서(60%, 기존 능력치 +0~2)를 바를 수 있습니다. 확률 강화는 구현하지 않아 +0 · +1 · +2를 따로 고르는 방식입니다. +0은 업그레이드 횟수만 소모합니다.',
      ],
    },

    { type: 'heading', text: '2. 소다 도핑 3종' },
    { type: 'text', text: '도핑 목록에 추가했습니다. 추가 공격력 · 추가 마력이 아니라 일반 도핑과 겹치지 않습니다(가장 높은 하나만 적용).' },
    { type: 'image', src: '/notice-images/2026-12-soda-8.png', alt: '특제 소다 툴팁', width: 290, caption: '특제 소다: 공격력 · 마력 +8' },
    { type: 'image', src: '/notice-images/2026-12-soda-12.png', alt: '특제 제로 소다 알약 툴팁', width: 292, caption: '특제 제로 소다 알약: 공격력 · 마력 · 방어력 +12' },
    { type: 'image', src: '/notice-images/2026-12-soda-15.png', alt: '농축 특제 제로 소다 알약 툴팁', width: 294, caption: '농축 특제 제로 소다 알약: 공격력 · 마력 · 방어력 +15' },

    { type: 'heading', text: '3. 이벤트 장비' },
    { type: 'items', view: 'cards', items: [{ id: 94152085 }, { id: 1442046 }, { id: 9032233 }, { id: 9032234 }, { id: 1092040 }, { id: 1002225 }] },

    { type: 'heading', text: '4. 행복한 마을 몬스터 추가' },
    { type: 'text', text: '몬스터 선택의 지역 목록에 행복한 마을을 추가했습니다. 아래 12종이며 메-리 슬라임 · 메-리 버섯 · 메-리 돼지는 무속성, 나머지 아이스 몬스터는 불 약점 · 얼음 반감입니다.' },
    {
      type: 'list',
      items: [
        '(Lv. 32) 아이스 달팽이',
        '(Lv. 35) 메-리 슬라임',
        '(Lv. 38) 메-리 버섯',
        '(Lv. 38) 메-리 돼지',
        '(Lv. 68) 아이스 스파커',
        '(Lv. 72) 아이스 프리져',
        '(Lv. 73) 아이스 페페',
        '(Lv. 75) 아이스 엄티',
        '(Lv. 78) 아이스 다크페페',
        '(Lv. 82) 아이스 골렘',
        '(Lv. 87) 아이스 다크골렘',
        '(Lv. 94) 아이스 예티와 페페',
      ],
    },
    {
      type: 'callout',
      tone: 'warning',
      text: '수치는 경험치가 같은 기존 몬스터(마가티아 · 말레이시아 · 크림슨우드)의 값을 가져왔습니다.',
    },

    {
      type: 'callout',
      tone: 'info',
      text: '수치가 인게임과 다르거나 오류를 발견하시면 상단의 "문의하기"로 알려주세요.',
    },
  ],
}

export default notice
