import { listScrollsForItem, listScrollsForSlot } from '../src/data/scrolls'
import { getItem } from '../src/data/itemRepository'

async function main() {
  const horntail = await getItem(1122000) // 혼테일의 목걸이
  const horus = await getItem(1122010) // 호루스의 눈
  const spiegel = await getItem(1122007) // 슈피겔만의 목걸이
  for (const [label, it] of [['혼테일', horntail], ['호루스', horus], ['슈피겔만', spiegel]] as const) {
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${label}(${it?.id}) 적용가능 주문서:`, scrolls.map((s) => s.name))
  }
  console.log('pendant 슬롯 일반 주문서:', listScrollsForSlot('pendant').map((s) => s.name))
  // 메이플 리프 4종 → 종류와 무관하게 메이플 시럽 4종 모두
  for (const id of [1012098, 1012101, 1012102, 1012103]) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${it?.name}(${id}) 적용가능 주문서:`, scrolls.map((s) => `${s.name} ${JSON.stringify(s.options[0].effects)}`))
  }
  // 루돌프의 빨간코 6종 → 6스탯 × (+1/+2) 빨간코 반창고 12종을 모두 (업횟 5)
  for (const id of [91012015, 92012015, 93012015, 94012015, 95012015, 96012015]) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${it?.name}(${id}) ${JSON.stringify(it?.effects)} 업횟 ${it?.tuc} 반창고 ${scrolls.length}종:`, scrolls.map((s) => JSON.stringify(s.options[0].effects)).join(' '))
  }
  // 크리스마스 견장 6종 → 자기 능력치에만 +0/+1/+2 전용 혼돈의 주문서 3종 (업횟 4)
  for (const id of [91152085, 92152085, 93152085, 94152085, 95152085, 96152085]) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${it?.name}(${id}) ${JSON.stringify(it?.effects)} 업횟 ${it?.tuc} 혼돈 ${scrolls.length}종:`, scrolls.map((s) => JSON.stringify(s.options[0].effects)).join(' '))
  }
  // 메이플 모자 전 단계 → 투구 주문서 + 메이플 투구 주문서, 일반 모자 → 메이플 투구 주문서 없음
  for (const id of [1002508, 1002509, 1002510, 1002511, 1002758, 1002357]) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${it?.name}(${id}) 메이플 투구 주문서:`, scrolls.some((s) => s.name === '메이플 투구 주문서'), `(총 ${scrolls.length}종)`)
  }
  // 메이플 가네샤 → 장갑 주문서 + 가네샤 공격력 주문서 2종, 일반 장갑 → 가네샤 주문서 없음
  for (const id of [1082252, 1082210]) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    console.log(`${it?.name}(${id}) 가네샤 주문서:`, scrolls.filter((s) => s.maple).map((s) => `${s.name} ${JSON.stringify(s.options[0].effects)}`), `(총 ${scrolls.length}종)`)
  }
  // 발록 신발 2종 → 신발 주문서 3종 + 발록 주문서 11종(30%, GMS 83), 다른 신발에는 발록 주문서 없음. 석양의 발록은 미구현
  let fail = 0
  for (const [id, balrog, total] of [[1072375, 11, 14], [1072376, 11, 14], [1072136, 0, 3]] as const) {
    const it = await getItem(id)
    const scrolls = it ? listScrollsForItem(it) : []
    const mine = scrolls.filter((s) => s.name.includes('발록'))
    const ok = mine.length === balrog && scrolls.length === total && mine.every((s) => s.options.length === 1 && s.options[0].rate === 30) && !mine.some((s) => s.name.includes('석양'))
    if (!ok) fail++
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${it?.name}(${id}) 발록 주문서 ${mine.length}종 / 총 ${scrolls.length}종:`, mine.map((s) => `${s.name} ${JSON.stringify(s.options[0].effects)}`).join(' · '))
  }
  if (fail) process.exit(1)
}
main()
