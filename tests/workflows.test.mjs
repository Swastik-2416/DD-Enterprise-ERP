import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcile, available, batchUsage } from '../src/lib/workflows.ts'

const line = {id:'a',item_id:'block',ordered_qty:10,qty:10,rate:25,gst_rate:12}
const order = {id:'so',order_number:'SO1',customer_id:'c',status:'confirmed', lines:[line,{...line,id:'b'}]}
const dc = {id:'dc',order_ref:'SO1',status:'dispatched',customer_id:'c',lines:[{...line,source_line_id:'b',dispatch_qty:6,unit_rate:25,tax_rate:12}]}
test('only dispatched quantities count, even for repeated products',()=>{
  const result = reconcile(order,[dc,{...dc,status:'draft'},{...dc,status:'cancelled'},{...dc,customer_id:'other'}])
  assert.deepEqual(result.lines.map(l=>l.pending_qty),[10,4])
  assert.equal(result.status,'partially_dispatched')
})
test('legacy quantities apply once across duplicate products',()=>{
  const result = reconcile(order,[{...dc,lines:[{item_id:'block',dispatched_qty:13}]}])
  assert.deepEqual(result.lines.map(l=>l.pending_qty),[0,7])
})
test('partial billing reserves only the invoiced amount and cancellation releases it',()=>{
  const bill = {status:'draft',allocations:[{key:'dc:a',qty:2}]}
  assert.equal(available(dc,[bill])[0].qty,4)
  assert.equal(available(dc,[{...bill,status:'cancelled'}])[0].qty,6)
  assert.equal(available(dc,[bill,bill,bill]).length,0)
  assert.equal(available({...dc,status:'draft'},[]).length,0)
})
test('custom usage stays fixed while suggested quantities scale with output',()=>{
  assert.deepEqual(batchUsage([{id:'sand',ratio:1.25},{id:'cement',qty:3}],10),[{id:'sand',qty:12.5},{id:'cement',qty:3}])
})

test('a quotation can split between dispatch and direct invoice without double billing', async () => {
  const {dispatchLines} = await import('../src/lib/workflows.ts')
  const quote = {id:'quote', quote_number:'Q1', customer_id:'c', lines:[line]}
  const delivery = {...dc,source_id:quote.id,lines:[{...dc.lines[0],source_line_id:'a'}]}
  const bill = {status:'posted',allocations:[{key:'quote:a',qty:3},{key:'dc:a',qty:2}]}
  assert.equal(available(quote,[bill],[delivery])[0].qty,1)
  assert.equal(available(delivery,[bill])[0].qty,4)
  const [last] = dispatchLines(quote,[delivery],[bill])
  assert.equal(last.dispatch_qty,1)
  assert.equal(last.unit_rate,25)
  assert.equal(last.tax_rate,12)
  assert.equal(last.total_amount,28)
})
test('fulfilled lines never default back to ordered quantities', async () => {
  const {dispatchLines} = await import('../src/lib/workflows.ts')
  const full = {...dc, lines:[{item_id:'block',dispatch_qty:20}]}
  assert.equal(reconcile(order,[full]).status,'fulfilled')
  assert.deepEqual(dispatchLines(order,[full],[]),[])
})

test('challan returns reduce invoice capacity before reservations and cancelled bills unlock edits', async () => {
  const {invoiceDependency} = await import('../src/lib/workflows.ts')
  const returned = {...dc,prebill_return:{quantities:{a:2}}}
  const bill = {invoice_number:'INV-5',status:'draft',allocations:[{key:'dc:a',qty:3}]}
  assert.equal(available(returned,[bill])[0].qty,1)
  assert.equal(invoiceDependency(dc.id,[bill]),'INV-5')
  assert.equal(invoiceDependency(dc.id,[{...bill,status:'cancelled'}]),undefined)
  assert.deepEqual(available({...dc,prebill_return:{quantities:{a:6}}},[]),[])
})

test('a typed invoice reference stays locked until its cancellation is confirmed',()=>{
  const linked = {...dc,invoice_ref:'INV-A'}
  assert.equal(available(linked,[]).length,0)
  assert.equal(available(linked,[{invoice_number:'INV-A',status:'posted'}]).length,0)
  assert.equal(available(linked,[{invoice_number:'INV-A',status:'cancelled'}])[0].qty,6)
})
