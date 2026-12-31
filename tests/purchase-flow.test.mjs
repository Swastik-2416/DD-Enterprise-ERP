import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptedLines } from '../src/lib/purchaseFlow.ts'

const order = { lines:[{id:'a',item_id:'sand',qty:10},{id:'b',item_id:'sand',qty:1.1}] }
test('order returns reduce the selected line only and preserve original quantities',()=>{
  assert.deepEqual(acceptedLines(order,{a:10,b:0.2}),[{id:'b',item_id:'sand',qty:0.9}])
  assert.deepEqual(acceptedLines(order),order.lines)
  assert.deepEqual(acceptedLines(order,{a:10,b:1.1}),[])
})
