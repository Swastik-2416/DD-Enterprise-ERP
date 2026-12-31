import test from 'node:test'
import assert from 'node:assert/strict'
import { materialAmount, productionCosts } from '../src/lib/productionCost.ts'

const batch = {output_date:'2026-12-31', product:{id:'a',name:'Paver',sku:'60'},actual_qty:100,
  material_usage:[{id:'c',name:'Cement',unit:'kg',rate:5,qty:20,amount:100}]}
test('rounds each line to paise, including half-paise ties',()=>{
  assert.equal(materialAmount(0.3,3.35),1.01)
  assert.equal(materialAmount(2.25,120.50),271.13)
})
test('weights by good output and separates products, days and purchase rates',()=>{
  const costs=productionCosts([batch,{...batch,actual_qty:300,material_usage:[{...batch.material_usage[0],rate:7,amount:140}]},
    {...batch,output_date:'2026-12-30'}, {...batch,product:{id:'b',name:'Paver',sku:'80'}}])
  assert.equal(costs.total,440)
  assert.equal(costs.daily.length,3)
  assert.equal(costs.daily.find(d=>d.pieces===400).unitCost,0.6)
  assert.equal(costs.materials.length,2)
  assert.equal(costs.materials.find(m=>m.rate===5).qty,60)
})
test('unknown historical costs cannot lower a daily average',()=>{
  const costs=productionCosts([batch,{...batch,material_usage:null}])
  assert.equal(costs.total,null)
  assert.equal(costs.daily[0].unitCost,null)
  assert.equal(costs.daily[0].pieces,200)
})
