import test from 'node:test'
import assert from 'node:assert/strict'
import { updateWages, pieceCount, validRate } from '../src/lib/wages.ts'

const craft = {labour_type:'craftsmen', daily_wage_rate:850, hourly_ot_rate:100, piece_rates:{60:1.15,80:2,100:3.25}}
const record = {status:'present', labour_type:'craftsmen', daily_wage:0, ot_hours:0, ot_amount:0, total_earned:0, pieces:{}}
test('piece pay uses whole blocks at each thickness, with neither day rate nor OT', () => {
  const row = updateWages(record, craft, {pieces:{60:7,80:2,100:1},ot_hours:3})
  assert.equal(row.total_earned,15.3)
  assert.equal(pieceCount(row),10)
  assert.equal(row.ot_hours,0)
  assert.equal(updateWages(row,craft,{status:'half_day'}).total_earned,15.3)
  const absent = updateWages(row,craft,{status:'absent'})
  assert.equal(absent.total_earned,0)
  assert.equal(pieceCount(absent),0)
  assert.equal(updateWages(absent,craft,{status:'present'}).total_earned,15.3)
})
test('recorded rates survive profile edits and old daily earnings survive note edits', () => {
  const row = updateWages(record,craft,{pieces:{60:100}})
  assert.equal(updateWages(row,{...craft,piece_rates:{60:22}},{pieces:{60:101}}).total_earned,116.15)
  const legacy = {...record, pieces:undefined, daily_wage:850,total_earned:850}
  assert.equal(updateWages(legacy,craft,{notes:'saved'}).total_earned,850)
  assert.equal(updateWages(legacy,craft,{pieces:{}}).total_earned,0)
})
test('rejects missing rates, fractional and negative counts and sub-paise rates', () => {
  assert(!validRate(0.001))
  assert(!validRate(-1))
  assert(validRate(1.15))
  for (const qty of [-1,1.5,Infinity]) assert.throws(()=>updateWages(record,craft,{pieces:{60:qty}}))
  assert.throws(()=>updateWages(record,{...craft,piece_rates:undefined},{pieces:{60:1}}))
})
test('other workers retain daily, half day and overtime pay',()=>{
  const worker = {...craft,labour_type:'general'}
  const day = {...record,pieces:undefined,labour_type:'general',daily_wage:850}
  assert.equal(updateWages(day,worker,{status:'half_day',ot_hours:2}).total_earned,625)
  assert.equal(updateWages(day,worker,{status:'present'}).total_earned,850)
})
