import test from 'node:test'
import assert from 'node:assert/strict'
import { expenseType, expenseError } from '../src/lib/expenses.ts'

test('older expenses use recorded GST, independently of tax deductibility', () => {
  assert.equal(expenseType({gst_paid:0,is_tax_deductible:true}), 'Unregistered')
  assert.equal(expenseType({gst_paid:18}), 'Registered')
})
test('registered expenses require positive GST below the gross amount', () => {
  for (const gst of [0, -1, 118, 119, 1.111, NaN]) assert.ok(expenseError('Registered',118,gst))
  assert.equal(expenseError('Registered',118.25,18.25), undefined)
  assert.equal(expenseError('Unregistered',100,0), undefined)
  assert.ok(expenseError('Unregistered',0,0))
})
