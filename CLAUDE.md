# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

메이플랜드(메랜) 세팅 시뮬레이터. 장비·주문서·보석·버프를 조합해 스탯/공격력/데미지/피격데미지/N방컷을
계산하는 클라이언트 전용 SPA다. **앱에는 서버 코드가 없다** — 계정 연동과 문의하기는 브라우저가 Supabase와
직접 통신하고, 격리는 전적으로 RLS가 담당한다. 비로그인 세팅은 브라우저 localStorage에 저장된다.
(예외는 문의 알림·답변용 디스코드 봇 하나다 — `supabase/functions/feedback-discord`, 아래 "배포" 참고)

코드 주석·커밋 메시지·UI는 모두 한국어다. 새 코드도 같은 톤을 유지할 것.
**사용자에게 하는 답변·작업 보고·PR 본문도 한국어로 쓴다** (사용자가 한국어로 묻는다 — 영어로 답하지 말 것).

## 명령어

로컬 패키지 매니저는 **yarn(1.x)** 이다 — `npm run`/`npx` 대신 `yarn <script>`/`yarn <bin>`을 쓴다.
단 `yarn.lock`은 gitignore 대상이고 **커밋되는 잠금 파일은 `package-lock.json`** 이다. 의존성을 바꿀 때는
`yarn add` 뒤에 `npm install --package-lock-only`로 `package-lock.json`도 맞춰서 함께 커밋한다
(안 그러면 npm으로 설치하는 환경에서 잠금 파일과 `package.json`이 어긋난다).

```bash
yarn dev            # Vite 개발 서버
yarn typecheck      # tsc --noEmit (유일한 상시 검증 수단)
yarn build          # tsc --noEmit && vite build
yarn preview        # 빌드 결과 미리보기
```

⚠ **개발 서버(`yarn dev`)는 Claude가 띄우지 않는다.** 세션이 끝나거나 바뀌면 그 백그라운드
작업과의 연결이 끊기는데 프로세스는 살아남아, 이후 세션에서는 목록에도 안 잡히는 고아가 된다
(실제로 5173을 물고 있어 다음 서버가 5174로 밀린 적이 있다). 브라우저로 확인이 필요하면
**사용자가 직접 띄우도록 안내할 것.** Claude가 쓸 검증 수단은 아래 typecheck·build·스모크다.

부득이 띄웠다면 같은 턴 안에서 정리한다. 남은 것을 찾으려면 `ss -ltnp | grep 5173`,
`pgrep -af vite`로 보고 `fuser -k 5173/tcp`로 지운다.

**테스트 프레임워크가 없다.** 검증은 `yarn typecheck` + `scripts/*Smoke.ts` 수동 스모크뿐이다.

```bash
yarn tsx scripts/smoke.ts         # itemRepository(로컬 카탈로그/API 폴백) 확인
yarn tsx scripts/scrollSmoke.ts   # 아이템별 주문서 매칭 확인
yarn tsx scripts/tucSmoke.ts      # postItem 오버라이드(tuc) 확인
yarn tsx scripts/weaponGateSmoke.ts # 무기 마스터리/부스터의 무기 게이팅 확인
yarn tsx scripts/resourceSmoke.ts   # HP/MP 수식·역산을 인게임 실측 4건과 대조
yarn tsx scripts/buffDeriveSmoke.ts # 버프 레벨표가 스킬북에서 파생되는지 + 사본 탐지
yarn tsx scripts/viperStunSmoke.ts  # 바이퍼 스턴 변형 스킬 + 조건부 버프(스턴 마스터리) 배선
yarn tsx scripts/growthSmoke.ts     # 성장(레벨업) 스펙 — 스탯별 + 아이템 단위(리버스/타임리스)
yarn tsx scripts/attackSpeedSmoke.ts # 공속표 커버리지·프레임 정합·분기 스펙
yarn tsx scripts/cloudSmoke.ts      # 클라우드 캡처/복원 왕복 (네트워크·Supabase 키 불필요)
yarn tsx scripts/dopingListSmoke.ts # 도핑 목록 on/off·편집 반영·스냅샷 왕복·구버전 복원
yarn tsx scripts/noticeSmoke.ts     # 공지 id·날짜·참조 아이템·compare 전후·자동 노출 판정
yarn tsx scripts/battleMageSmoke.ts # 배틀메이지 직업 규칙·오라 대체/강화·스태프 숙련도·마법 다타
yarn tsx scripts/elementalStaffSmoke.ts # 속성 스태프 카탈로그 스펙·속성배율 표
yarn tsx scripts/venomSmoke.ts      # 베놈 공식·방어/렙차·독 반응·중첩 변형·HP 1 상한
yarn tsx scripts/physicalElementSmoke.ts # 물리 반감(P) 판정·방어 차감 순서·기존 몹 영향 없음
yarn tsx scripts/summonSmoke.ts     # 소환수 1회 공격(물리/마법) 공식·목록·(1회 공격) 표기
yarn tsx scripts/chargeSkillSmoke.ts # 차징 스킬 풀/반/최소 차징 항목·겹친 변형 id·키다운 배율 위치
yarn tsx scripts/chargeFollowUpSmoke.ts # 다음 차징 확킬(풀차징 후 2방 확킬 최소 차징 %) 판정
yarn tsx scripts/transferSkillSmoke.ts # 전이 스킬(체인 라이트닝·에너지 오브) 70%/49% 항목·배율·스턴 겹침
yarn tsx scripts/capsuleSkillSmoke.ts  # 캡슐 스킬(파이어 버너·쿨링 이펙트) 캡슐/불릿 항목·배율·속성강화 패시브
yarn tsx scripts/healSmoke.ts          # 힐 회복량 공식·대상 수 1~6·저장/복원
yarn tsx scripts/finishAttackSmoke.ts  # 블로우 + 피니쉬 어택 연계·단독 항목·시전 합치기·기본 공격력·실측 대조
yarn tsx scripts/aranSmoke.ts          # 아란 직업 규칙·공격 목록·계수 5.0·폴암 게이팅·콤보 중첩(mulField·buffStacks)·풀/오버 스윙 대체·고정(pins)·하이 디펜스/콤보 배리어
yarn tsx scripts/targetShareSmoke.ts   # 아란 다수 타겟 분산 배율·대상 스킬·상한·저장/복원
yarn tsx scripts/basicAttackSmoke.ts   # 전 직업 기본 공격(아대 일반식·마법사 STR·공속 곡선) + 아란 스윙 연계
yarn tsx scripts/hitRateSmoke.ts       # 물리/마법 명중확률·필요 명중률(메랜 제보 2건 대조)
```

변경 후에는 최소한 `yarn typecheck`를 돌린다.

### 실행 환경

위 명령어가 그대로 듣지 않는 머신이 있다(툴체인 위치, 경로 표기, WSL 경유 여부 등).
**레포 루트에 `LOCAL.md`가 있으면 먼저 읽을 것** — 그 PC에서만 통하는 호출 방법이 적혀 있다.
`LOCAL.md`는 머신마다 다르므로 gitignore 대상이고, 여기(CLAUDE.md)에는 전 환경 공통 사항만 둔다.

## 아키텍처

레이어는 아래로만 의존한다: `components → store → data → domain`.

- **`src/domain/`** — 순수 계산. React·스토어·fetch를 절대 import하지 않는다. 공식은 주석에 출처를 남긴다.
- **`src/data/`** — 번들 JSON + maplestory.io API 접근. 도메인 타입으로 정규화해 노출한다.
- **`src/store/`** — Zustand + `persist`. **스토어끼리 서로 import하지 않는다** — 여러 스토어를 묶는 조립은
  `store/snapshot.ts`에서만 한다(`captureSnapshot`/`applySnapshot`/`resetAll`).
- **`src/components/`** — MUI. `PanelGrid`가 3열 세로 스택으로 패널을 배치하고, 각 패널은
  `common/CollapsiblePanel`로 감싸 접힘 상태를 `uiStore`에 영속화한다.

`domain/index.ts`, `data/index.ts`는 공개 API 배럴이다.

### EffectMap — 전 시스템 공통 화폐

`domain/effects.ts`의 `EffectMap`(= `Partial<Record<EffectId, number>>`) 하나로 장비 옵션·주문서·보석·
버프·패시브를 전부 표현한다. 합치는 방법이 두 가지이고, 이 구분이 버프 규칙의 핵심이다.

- `sumEffects(...)` — 단순 덧셈 (장비, 토글 패시브, 무기 마스터리)
- `maxEffects(...)` — 능력치별 최댓값 (도핑/개인/파티 버프: 같은 종류는 중첩되지 않고 높은 쪽만)

**독립 채널**: 접미사가 붙은 효과 id(`pad_botf`·`pad_burning`·`pad_weather`·`pad_energyCharge`,
`acc_botf`, `speed_burning` 등)는 "무조건 중첩되는" 보너스를 분리하기 위한 별도 채널이다. 이 값들은
자동으로 합산되지 않고 **소비처에서 명시적으로 더해진다**:

- `domain/attackPower.ts`의 `totalAttack()` / `totalMagic()`
- `domain/detailStats.ts`의 `computeDetailStats()`
- `domain/resource.ts`의 `resourceParts()` (HP/MP의 `hpP_botf`·`mpP_botf`)

→ 새 독립 채널을 추가하면 위 두 곳을 반드시 함께 고쳐야 한다. 안 그러면 조용히 무시된다.

### 아이템 파이프라인

```
catalog/<slot>.json ─┐
                     ├→ itemRepository.getItem(id) → postItems 오버라이드 → ItemData
maplestory.io API ───┘   (로컬 카탈로그 우선 → GMS 62 → GMS 200 폴백 + KMS 300 한글명)
                                    ↓
               ItemMakerDialog: 수치조정 + 주문서 + 보석 + 성장 → BuiltItem
                                    ↓
               resolveBuiltItem() → finalEffects + 정옵 대비 delta + 등급(grade.ts)
                                    ↓
               inventoryStore에 인스턴스(id)로 보관 → buildStore.equipped가 그 id를 참조
```

- `postItems.ts`는 **얕은 부분 병합**이다. `tuc`만 교정하는 식으로 쓴다. `effects`를 지정하면 전체 교체.
- 합성 id `9xxxxxx`: 원작에 없는 메랜 오리지널 아이템. `9` + 아이콘을 빌려온 원작 id 뒤 6자리.
- `iconUrl`을 id에서 유도하지 말 것 — 메랜은 아이콘을 엇갈려 재사용한다(퀘스트 훈장 2종).
- **아이템·몬스터 자료의 신뢰 출처는 maplestory.io와 [maplearchive.app](https://maplearchive.app) 둘뿐이다.**
  maplestory.io를 먼저 보고, 없는 버전이나 조회되지 않는 자료는 maplearchive.app에서 찾는다.
  둘 다 상세 조회가 안 되거나 아이콘이 안 나오면 다른 사이트(hidden-street·fandom 등)를 뒤지지 말고
  곧바로 사용자에게 "maplestory.io와 maplearchive.app에서 조회되지 않습니다"라고 알린다 — 외부 검색은
  오래 걸리고, 수치는 사용자가 정하는 편이 빠르다.
  (예: 레드 마르티어 `1082210`은 검색 목록엔 나오지만 상세가 전 버전 `null`이라 수치를 손으로 넣었다.)
- maplearchive.app은 maplestory.io에 없는 옛 버전까지 보관한다. maplestory.io의 JMS는 368부터지만 여기엔
  JMS 152가 있어, 대격변 전 네오도쿄 수치(`9400255` 등)를 이쪽에서만 확인할 수 있었다.
  읽기는 공개 API로 한다: `GET /api/mobs?region=jms`(목록), `GET /api/mobs/<id>`(지역·버전별 이력),
  `GET /api/mobs/<id>/revisions/<release_id>`(그 버전의 `info` 전체). `release_id`는 이력 응답에 있고,
  items·maps·npcs·quests도 같은 구조다. `/api/admin/*`은 건드리지 않는다.

### 버프 파이프라인

`data/buff/` JSON(`common`/`enhancement`/`jobSpecific`) → `resolveBuffs()` → `getBuff(id)` →
`store/aggregate.ts`의 `activeBuffEffects()` → `useBuffEffects()` 훅.

**레벨별 수치는 스킬북이 단일 출처(SSOT)다.** 버프 JSON에는 값 대신 변환 규칙만 둔다.

```jsonc
{ "id": "2110001", "derive": { "amplifiedMagicDamageP": { "field": "y", "offset": -100 } } }
```

`data/buff/derive.ts`가 `findSkillById(id)`로 스킬북 `levelProperties`를 읽어
`효과값 = WZ필드값 × scale + offset`(scale 기본 1, offset 기본 0)으로 표를 만든다. 결과가 0이거나
해당 레벨에 필드가 없으면 키를 넣지 않는다. 값을 두 벌 유지하던 시절 스킬북만 갱신돼 엘리먼트
엠플리피케이션이 몇 주간 140%로 계산된 적이 있어 이렇게 바꿨다.

**WZ 필드는 날것이라 표시값과 다를 수 있다.** 변환식의 근거는 상류의
`src/components/SkillTree/SkillToolTipPostfix.tsx`다 — 블로킹 `prop÷10`, 아킬레스 `(1000-x)/10`,
숙련도 `mastery×5`, 버서크 `damage+100` 등이 거기 정리돼 있다. 새 규칙을 만들 때 먼저 볼 것.
(단 샤프아이즈와 바이퍼 스턴 마스터리는 예외다. 툴팁대로면 `-100`이지만 메랜 실적용이 표기값
그대로라 `offset`을 쓰지 않는다 — 둘 다 docs/plan.md §크리티컬에 실측 근거가 있다. 같은 툴팁 문구를
쓰는 크리티컬 샷/스로우/펀치는 `-100`이 맞으니 한꺼번에 고치지 말 것.)

- 스킬북에 없는 버프(영웅의 메아리·정령의 축복·기상효과·버닝)만 `effectsByLevel`에 값을 직접 적는다.
- 일부 능력치만 스킬북에 근거가 없으면 둘을 함께 쓴다 — `effectsByLevel` 쪽이 파생값을 덮는다
  (현재는 메소 가드 `damageReduce` 하나뿐. 데미지 감소 50%는 인게임 고정값이고 WZ `x`는 다른 뜻이다).
- 스킬북이 상류(`ms-skill-simulator`)보다 낡아 파생이 막히는 경우가 있다. 위협이 그랬다 —
  스킬이 리워크됐는데 우리 쪽은 옛 정의(`x`)라 값을 손으로 적어둘 수밖에 없었다.
  **파생할 필드가 없어 보이면 먼저 `scripts/skillbookUpstreamDiff.mjs`로 상류와 대조할 것.**
  상류는 신뢰도가 높으니 특별한 근거가 없으면 그쪽을 따른다.
- 콤보/차지/엘리멘탈 리셋은 효과표가 비어 있다. 수치를 `EffectMap`이 아니라 도메인에서 스킬북으로
  직접 계산하기 때문(`comboFinalDamageP`/`chargeCombinedCoef`/`skillNumAt`).
- 새 사본이 생기면 `scripts/buffDeriveSmoke.ts`가 잡는다. **스킬 수치를 고칠 때는 스킬북만 고친다.**

- `activeBuffs` (토글: 공용 버프·직업 패시브) → sum
- `appliedBuffs` (도핑/개인/파티) → max 풀
- `nonStacking` 토글 버프는 특화 섹션에 있어도 max 풀로 들어간다
- 무기 마스터리/엑스퍼트는 **장착 주무기 타입이 일치할 때만** 자동 적용 (`masteryOff`로 개별 해제)
- `weaponTypes`가 붙은 버프(마스터리/엑스퍼트 + 무기 부스터)는 `weaponGateOk()`로 게이팅된다.
  인게임 스킬 설명이 근거이고, 검/도끼/둔기 계열은 한손·두손 양쪽을 모두 넣어야 한다.
  무기를 가리지 않는 윈드 부스터만 `weaponTypes`를 비워 둔다.
- `requiresShield` 버프(블로킹)는 보조무기에 방패가 있어야 적용
- `conditional` 버프(스턴 마스터리)는 **상시 합산에서 빠진다.** 그 상황을 가정하는 계산에서만
  `conditionalBuffEffects(ctx, 'stun')`으로 따로 더한다 → 아래 "스킬 변형" 참고
- 토글(`activeBuffs`) 사이의 관계 넷: `requires`(선행 토글이 꺼지면 합산에서도 빠짐) ·
  `supersedes`(상위 스킬이 하위 값을 이어받을 때 하위 효과를 뺌 — 어드밴스드 오라 → 기본 오라) ·
  `boostedBy`(다른 토글이 함께 켜지면 같은 항목에 강화분을 얹음 — 슈퍼바디 → 켜진 오라) ·
  `pins`(켜면 하위 토글을 지정 레벨로 켜고 잠금 — 오버 스윙 → 풀 스윙 20, 선행 조건이 하위 마스터일 때)

주의점 두 가지가 실제로 버그를 낸 적 있다:

1. **id 중복** — `ALL_BUFFS` 순서상 `PERSONAL_BUFFS`가 `JOB_BUFFS`보다 앞이라, 같은 id가 양쪽에 있으면
   `getBuff()`가 personal 쪽을 돌려주고 `exclusiveGroup`(변신류 배타)이 조용히 무력화된다.
   변신류는 `jobSpecific/skills.json`에 passive로 둘 것.
2. **종료된 이벤트 버프**는 JSON에서 지우지 말고 `data/buff/index.ts`의 `DISABLED_BUFF_IDS`로 가린다
   (JSON에 주석을 달 수 없어서 쓰는 방식). 저장된 빌드에 id가 남아 있어도 조용히 건너뛴다.

### 스킬 변형(variant)

`data/skills/variants.ts` — 스킬북에 없는 "운용 상황"을 별도 스킬 항목으로 파생한다.
바이퍼 스턴 마스터리(스턴 상태인 적에게만 크리가 터지는 패시브)와 베놈 중첩(1~3중첩, docs/nhit-dpm.md §4),
역속성 소환수 약점 적용(불독 엘퀴네스·썬콜 이프리트 — 데몬 연계, docs/plan.md §특수 스킬 공식),
차징 스킬(빅뱅·피어싱·스크류 펀치)의 풀차징/반차징/최소 차징(docs/nhit-dpm.md §4 차징 스킬),
전이 스킬(체인 라이트닝·에너지 오브)의 1전이 70%/2전이 49%(전이마다 ×0.7, 인게임 규칙),
캡슐 스킬(파이어 버너·쿨링 이펙트)의 `(캡슐)`/`(불릿)` — 불릿이면 ×0.5, 캡슐은 공격력 16(docs/nhit-dpm.md §4 캡슐 스킬),
배틀메이지 `블로우 + 피니쉬 어택` 연계 항목 — 피니쉬 어택은 블로우 뒤에만 나가서 블로우 시전과 묶어 한 시전으로 계산하고,
다음 대상에 피니쉬 어택만 먼저 맞은 경우용으로 `피니쉬 어택(트리플 블로우)` 같은 단독 항목(1타만)도 둔다.
트리플/쿼드/데스/피니쉬 블로우 뒤 기본 공격력은 70/120/230/490(메랜 실측, docs/nhit-dpm.md §4 피니쉬 어택)이고,
피니쉬 블로우 뒤만 블로우 레벨을 따른다(블로우 mad 1당 10 — 연계·단독 항목 모두 블로우 레벨을 받는다).
`(불릿)`(20억)과 피니쉬 어택 변형(연계 17·18·19억, 단독 14·15·16·21억)은 오프셋이 커서 다른 변형과 겹칠 수 없다(int32).

- **기본 공격(id 1)과 아란 스윙 연계(id 2·3)는 오프셋 변형이 아니라 합성 id다.** 스킬북에 없어 `findSkillById`로 찾을 수 없고,
  아이콘·스윙 강화는 `mainSkillId()`(연계의 마지막 타)로 조회한다. 근거는 docs/nhit-dpm.md §4 기본 공격.

- **변형은 겹칠 수 있다** — 바이퍼 스크류 펀치 `(최소 차징) (스턴)`은 두 오프셋이 함께 더해진다.
  "어떤 변형인가"는 `variantKindOf`(가장 바깥 하나)가 아니라 `variantKindsOf`(전부)로 판정할 것.

- 공격 스킬마다 `피스트` / `피스트 (스턴)` 두 항목을 만들고, 스턴 마스터리 크리는 (스턴)에만 얹는다.
- 자체 스턴 확률(`prop`)이 있는 스킬은 **기본 항목이 곧 단독 운용**이라 기본 쪽에 그 확률을 반영한다
  (현재 에너지 버스터뿐). 스턴/비스턴 두 시전 분포를 `prop` 비율로 섞는다
  (`domain/skillCombat.ts`의 `mixCasts`).
- 없앤 변형 id는 `RETIRED_SKILL_IDS`로 되돌린다 — 저장슬롯에 남은 선택이 사라지지 않게
  `nhitStore`가 읽을 때 `migrateSkillId()`를 태운다.
- **변형 스킬 id = 기본 id + 오프셋(9자리, 1억의 배수)다.** 오프셋끼리는 1억 이상 떨어뜨린다
  (`variants.ts`를 import할 수 없는 `skills/index.ts`는 `id % 1억`으로 기본 id를 되돌린다). 아이콘(`/skill-icons/<id>.png`)·모션 규칙
  (`SKILL_MOTION`)·공속표(`SKILL_APM`)·예외식(럭세/피스트)은 전부 `baseSkillId()`로 되돌려 조회할 것.
  안 그러면 조용히 기본값으로 떨어진다.
- 근거·수식은 [docs/nhit-dpm.md](docs/nhit-dpm.md) §6 "스턴 마스터리".

### 활성화(activation) 판정

`store/activation.ts` — 장착 **후** 각 장비가 요구조건(레벨/직업/요구스탯)을 만족하는지 fixpoint로 판정한다.
요구스탯은 "자기 자신을 제외한 다른 활성 장비 + 버프"만 반영한다(인게임과 동일). 비활성 장비는 스탯
계산에서 빠지고, 그 결과 다른 장비가 연쇄 비활성될 수 있어 변화가 없을 때까지 반복한다.
스탯 계산에는 `useActiveEquippedBuilts()`를 쓸 것 — 단순 장착 목록을 쓰면 비활성 장비가 섞인다.

### 영속화 / 저장 슬롯

localStorage 키는 전부 `mlsv2:` 접두사(`build`/`inventory`/`slots`/`ui`/`monster`/`nhit`).
`buildStore`·`inventoryStore`는 `version` + `migrate`를 쓰므로, 영속 상태 구조를 바꾸면 버전을 올리고
마이그레이션을 추가해야 한다(기존 사용자 데이터가 날아간다).

인벤토리는 두 종류다:
- `shared`(공용) — 전 저장슬롯이 함께 쓰는 창고. 슬롯 불러오기/초기화에도 남는다.
- `personal`(개인) — 저장슬롯을 따라다닌다. 슬롯을 불러오면 통째로 교체된다.

저장 슬롯(24칸 = 6칸 × 4묶음, 한 계정당 캐릭터 6개 기준)에 실리는 것: 빌드 + 대상 몬스터 + n타 선택 +
개인 인벤토리. `applySnapshot`은 **개인 인벤토리를 장비 복원보다 먼저** 넣는다 — `equipped`가 참조하는
id가 먼저 존재해야 하기 때문.

### 공지사항

`src/data/notices/` 번들 데이터다(서버 없음 — 배포해야 반영). 공지 하나 = 파일 하나, `index.ts`의
`NOTICES`에 등록한다. 본문은 블록 배열(`types.ts`)이고 text/list/callout 안에서 `[[item:id]]`로 아이템 칩을
넣을 수 있다. `items` 블록은 `icons`(아이콘만)·`chips`(아이콘+이름)·`cards`(툴팁 펼침) 중 고르고, 앞의 둘은
호버 시 툴팁이 뜬다. `compare` 블록은 `before`에 바뀌기 전 값만 적으면 현재 카탈로그와 비교해
"아이콘 | DEX 50 → DEX 40" 표로 보여준다. `skills` 블록은 스킬 아이콘 줄이다(`ids`에 기본 스킬 id, 호버 시 이름).
`image` 블록은 `public/notice-images/`에 둔 이미지를 띄운다(2배 캡처는 `width`를 원본 절반으로).

- 시작 시 자동 노출은 `autoOpen` 공지 중 **최신 1건만**. `expiresAt`이 지나면 안 뜬다(목록엔 남음).
  그 1건을 '다시 열지 않음' 하거나 만료돼도 **그 아래 과거 공지로 내려가지 않는다**(아무것도 안 뜸).
- **모바일(sm 미만 폭 또는 터치 주입력)에서는 자동 노출하지 않는다** — 광고에 밀려 닫기 버튼이 화면 밖으로
  잘리는 일이 반복돼서다(`NoticeAutoOpen.tsx`). 목록에서 직접 여는 건 그대로 된다.
- '다시 열지 않음'/열람 여부는 `uiStore`(`mlsv2:ui`)에 공지 id로 기기별 저장 — **id를 바꾸면 다시 뜬다.**
- 제작된 아이템은 베이스를 스냅샷으로 들고 있어 카탈로그 수정이 소급되지 않는다. 그런 변경은 공지로 재제작을 안내한다.

### 데이터 생성 스크립트 (`scripts/`)

전부 일회성/수동 실행이며 CI에 없다. 일부(`buildBuffs`·`fetchBalrogItems`·`patchMissingTuc`·
`migrateBuffDerive`)는 `--write` 없이는 드라이런이지만 나머지는 실행 즉시 파일을 덮어쓴다 —
돌리기 전에 해당 스크립트 상단 주석을 확인할 것.

- `convertV1.mjs` — v1 레포 아이템 → `src/data/catalog/<slot>.json`
- `buildScrolls.mjs` — maplestory.io → `src/data/scrolls.json`
- `importSkills.mjs` — ms-skill-simulator → `src/data/skills/skillbooks/`, 아이콘은 `public/skill-icons/`로 분리
- `importSkillbooksFromApi.mjs` — 상류에 아직 없는 직업의 스킬북을 maplestory.io에서 직접 받는다
  (`<region> <version> <code...> --write`, 없으면 드라이런). 아란(2100~2112)도 처음엔 이걸로 GMS v77에서 받았다가 상류에 들어와 갈아탔다.
  ⚠ 지금 아란 수치는 상류(v77)가 아니라 GMS v83 기준이다 — `importSkills.mjs`로 다시 받으면 되돌아간다(docs/aran.md §2)
  상류에 들어오면 `importSkills.mjs`로 갈아탄다
- `skillbookUpstreamDiff.mjs` — 스킬북이 상류(ms-skill-simulator)와 어긋난 곳 탐지. 읽기 전용이고
  형제 디렉토리에 상류 레포가 있어야 한다. 상류를 일부러 안 따르는 건 스크립트 안
  `EXPECTED_DIVERGENCE`에 사유와 함께 적는다(파이어 샷 설명 문구, 에너지 버스터 `prop`, 아란 8종)
- `refreshReq.mjs` / `patchMissingTuc.mjs` / `fetch*.mjs` — 카탈로그 요구치·업횟·신규 아이템 보강
- `migrateBuffDerive.mjs` — 버프 `effectsByLevel` → `derive` 전환. 이미 끝난 마이그레이션이라
  다시 돌릴 일은 없지만, 파생 규칙을 어떻게 뽑았는지 근거가 남아 있다.

⚠ **`buildBuffs.mjs --write`는 실행하지 말 것.** 최초 부트스트랩 이후 손으로 관리해온 JSON을 따라오지
못해 시그너스 전 직업·부스터 등 46건이 유실된다. 버프 데이터는 JSON을 직접 편집한다
(레벨별 수치는 스킬북 쪽을 고친다 — 위 "버프 파이프라인" 참고).

## 문서 (공식의 출처)

계산식을 건드리기 전에 먼저 읽을 것. 코드 주석은 이 문서들을 §번호로 참조한다.

- [docs/nhit-dpm.md](docs/nhit-dpm.md) — N방컷/DPM 기획서. 모션 규칙, 난수 순환(7슬롯), 차지, 콤보까지
  실측 근거와 함께 확정본. §12의 공속표는 **1차 raw 기록**이라 아래 문서로 대체됐다.
- [docs/attack-speed.md](docs/attack-speed.md) — **공속표 확정본.** 곡선 카탈로그(모션 단위) ·
  추정 절차와 검증 · 후딜(spamming/delay) 분리 목록 · DPM 미산출 목록 · 결정 이력.
  `src/data/attackSpeed.ts`가 이 문서를 §번호로 참조한다.
- [docs/plan.md](docs/plan.md) — 세부스탯/몬스터/공격력/성장템/시그너스/피격데미지/방컷 기획 확정본.
- [docs/aran.md](docs/aran.md) — 아란 스킬의 메랜 변경점과 원작 버전 대조, 스킬북 기준 버전(GMS v83)의 근거. 메랜 변경점은 하이 디펜스·콤보 크리티컬만 스킬북 반영.
- [docs/feedback.md](docs/feedback.md) — 문의하기(계정 기반) 확정본. 문의/답변 스키마·RLS,
  대문 공개 규칙, 어드민 화면, 디스코드 봇(접수 DM · 디스코드에서 답변). `src/data/cloud/feedback.ts`가 이 문서를 §번호로 참조한다.
- [docs/cloud-sync.md](docs/cloud-sync.md) — 디스코드 로그인/계정 동기화 확정본. Supabase 스키마·RLS,
  동기화·이관 정책, 콘솔 세팅 절차, 어드민 디버그(제보자 세팅 불러오기, §9). `src/data/cloud/`가 이 문서를 §번호로 참조한다.

## 배포

Vite SPA 정적 배포. 앱 빌드에 서버리스 함수는 없다.

단 **Supabase Edge Function 하나**가 앱과 별개로 배포된다 — `supabase/functions/feedback-discord`
(문의 접수 DM + 디스코드에서 답변 등록 + Claude 처리 연결). Deno 코드라 `yarn typecheck` 대상이 아니고(tsconfig는
`src`만 본다), 고친 뒤에는 `supabase functions deploy feedback-discord --no-verify-jwt --use-api`로 따로
배포해야 반영된다. 봇 토큰 등 비밀값은 `supabase secrets`에만 있다. 절차는
[docs/feedback.md](docs/feedback.md) §6.

문의를 Claude가 이슈 → PR로 처리하는 **GitHub Actions 워크플로**(`.github/workflows/feedback-claude.yml`)도
있다. 레포가 공개라 원문은 이슈·로그에 올리지 않고 정제본만 올린다 — 고치기 전에 [docs/feedback.md](docs/feedback.md) §8을 볼 것.

앱 환경변수는 `VITE_SUPABASE_URL` · `VITE_SUPABASE_ANON_KEY` · `VITE_APP_ID` 셋뿐이고 전부 브라우저에
노출되는 값이다 — **격리는 RLS가 하므로 테이블을 추가할 때 RLS 활성화를 빠뜨리면 안 된다.**
`.env.example` 참고.

배포 도메인은 `https://item.mapleland.st`. 계정 연동은 `*.mapleland.st`의 다른 서비스와 Supabase
프로젝트 하나를 공유하므로, 관련 값을 바꾸기 전에 [docs/cloud-sync.md](docs/cloud-sync.md) §2를 볼 것.
**Supabase 키가 없으면 로그인 UI가 숨겨지고 기존 localStorage 전용으로 동작한다** — 키 없이도 빌드된다.

## 작업 흐름

기본 브랜치는 `master`. 작업은 항상 브랜치를 따로 파서 하고 PR로 머지한다.

1. **시작** — 작업을 새로 시작할 때만 `master`로 돌아간다. `git pull`로 최신을 받은 뒤,
   그 시점을 기준으로 새 브랜치를 만든다. (오래된 로컬 `master` 위에서 브랜치를 파지 않는다.)
2. **작업** — 구현 → 검수(`yarn typecheck`, 필요 시 스모크 스크립트) → 커밋.
3. **마무리** — PR을 올리는 것으로 해당 작업을 끝낸다. **PR 생성 후 `master`로 되돌아가지 않는다** —
   로컬은 작업 브랜치에 그대로 둔다. (검수가 끝나기도 전에 브랜치를 떠나 작업이 붕 뜨는 일을 막기 위함.)
   master 복귀는 다음 작업을 시작하는 1번 단계에서 일어난다.

```bash
git checkout master && git pull    # 시작할 때만
git checkout -b <type>/<slug>
# ... 작업 · 검수 · 커밋 ...
git push -u origin <type>/<slug> && gh pr create
# 끝. 로컬은 작업 브랜치에 그대로 둔다.
```

### 어느 브랜치에서 작업해야 하는지 판단하는 법

로컬이 `master`가 아닌 브랜치에 있고 거기서 계속해도 되는지 애매하면, 로컬 상태만 보지 말고
**(1) remote의 PR 머지 여부와 (2) 지금 할 작업이 그 브랜치의 작업 내용과 이어지는지**를 종합해
판단한 뒤 올바른 브랜치로 이동한다.

```bash
gh pr status                             # 현재 브랜치의 PR 상태
gh pr list --state all --head <branch>   # 머지/열림 여부 확인
```

- PR이 **머지됨** → 끝난 작업. 이어서 커밋하지 말고 `master`로 돌아가 pull한 뒤 새 브랜치를 판다.
- PR이 **열려 있음 / 없음**이고 지금 할 작업이 **그 브랜치의 연장선** → 그 브랜치에서 계속한다.
- PR이 **열려 있음 / 없음**이지만 지금 할 작업이 **무관한 주제** → 그 브랜치는 건드리지 말고
  `master`에서 pull한 뒤 새 브랜치를 판다. (열린 PR에 관계없는 커밋을 얹지 않는다.)

### 커밋 메시지

`type(scope): 한국어 요약` 형태(예: `feat(buff):`, `fix(catalog):`, `chore(buff):`, `revert(catalog):`).
