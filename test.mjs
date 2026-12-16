// Spuštění na Node.js 24 příkazem node test.mjs. Test nepoužívá osobní soubory.
import assert from 'node:assert/strict'
import { analyze, schedule, profile } from './engine.js'
import { backup, restore } from './store.js'
const first = analyze(
  'Test\nAlergie: Testin\nMedikace: Vzor 5 mg\nCRP 4 mg/l (0-5)',
  'a',
)
const second = analyze(
  'Kontrola: 15. 9. 2026 v 10:30\nMedikace: Vzor 10 mg\nMedikace: Testin 5 mg\nCRP 10 mg/l (0-5)',
  'b',
  [first],
)
assert.equal(
  second.items.find((i) => i.kind === 'visit').when,
  '2026-09-15T10:30',
)
assert.equal(second.items.filter((i) => i.kind === 'alert').length, 4)
assert.equal(
  analyze('Kontrola: 31. 2. 2026 v 10:30', 'c').items.some(
    (i) => i.kind === 'visit',
  ),
  false,
)
const m = { mode: 'Interval', times: '20:00', start: '2026-12-14', interval: 8 }
assert.deepEqual(schedule(m, '2026-12-15'), ['04:00', '12:00', '20:00'])
assert.deepEqual(
  schedule({ ...m, mode: 'Vybrané dny', days: ['2'] }, '2026-12-15'),
  ['20:00'],
)
assert.deepEqual(schedule({ ...m, end: '2026-12-14' }, '2026-12-15'), [])
assert.deepEqual(schedule({ ...m, mode: 'Podle potřeby' }, '2026-12-15'), [])
const data = {
  schema: 1,
  profiles: [profile({ name: 'Test', docs: [first, second] })],
}
const blob = await backup(data, 'test-archive')
assert.deepEqual(await restore(blob, 'test-archive'), data)
await assert.rejects(restore(blob, 'wrong-password'))
await assert.rejects(restore(blob.slice(0, -1), 'test-archive'))
console.log('OK · kontroly, termíny, rozvrhy a šifrovaná záloha')
