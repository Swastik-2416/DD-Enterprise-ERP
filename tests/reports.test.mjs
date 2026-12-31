import test from 'node:test'
import assert from 'node:assert/strict'
import { fiscalRange, csvText } from '../src/lib/reports.ts'

test('GST periods run April to March and include the last day', () => {
  assert.deepEqual(fiscalRange(2023, 0, 12), ['2023-04-01', '2024-03-31'])
  assert.deepEqual(fiscalRange(2023, 0, 3), ['2023-04-01', '2023-06-30'])
  assert.deepEqual(fiscalRange(2023, 9, 3), ['2024-01-01', '2024-03-31'])
  assert.deepEqual(fiscalRange(2023, 10, 1), ['2024-02-01', '2024-02-29'])
})

test('CSV preserves punctuation, Unicode and negative numbers and escapes formula text', () => {
  assert.equal(csvText([['Paver, "A"', 'm²', -5], ['=1+1', null, 'a\nb']]),
    `"Paver, ""A""","m²",-5\r\n"'=1+1","","a\nb"`)
})
