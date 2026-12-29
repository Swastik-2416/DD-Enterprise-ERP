import test from 'node:test'
import assert from 'node:assert/strict'
import { amountDue, netSale } from '../src/lib/receivables.ts'

test('credit reduces the balance without rewriting gross sales or receipts', () => {
  const sale = { total_amount: 118, paid_amount: 30, credited_amount: 47.2 }
  assert.equal(netSale(sale), 70.8)
  assert.equal(amountDue(sale), 40.8)
  assert.equal(sale.paid_amount, 30)
  assert.equal(sale.total_amount, 118)
})

test('legacy balances and credits above the due amount', () => {
  assert.equal(amountDue({ total_amount: 118, paid_amount: 10 }), 108)
  assert.equal(amountDue({ total_amount: 118, paid_amount: 100, credited_amount: 47.2 }), 0)
})
