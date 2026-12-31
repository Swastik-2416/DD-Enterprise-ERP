export type MaterialUsage = {
  id: string
  name: string
  unit: string
  qty: number
  rate: number
  amount: number
}

type Product = {id:string; name:string; sku:string}
type Batch = {
  product?: Product
  bom?: {finished_good?: Product}
  actual_qty: number | null
  planned_qty?: number
  output_date?: string | null
  material_usage?: MaterialUsage[] | null
}

export const productionToday = () => new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})

// Match PostgreSQL round(numeric, 2) for positive material costs.
export function materialAmount(qty: number, rate: number) {
  const amount = qty * rate
  return Math.round((amount + Number.EPSILON * amount) * 100) / 100
}

export function batchCost(batch: Batch) {
  if (!batch.material_usage?.length) return null
  return batch.material_usage.reduce((sum,line) => sum + Math.round(line.amount*100),0)/100
}

export function productionCosts(orders: Batch[]) {
  const days = new Map<string, {
    date:string; product?:Product; batches:number; planned:number; pieces:number; paise:number|null
  }>()
  const materials = new Map<string, MaterialUsage>()
  let missing = 0
  let totalPaise = 0
  for (const order of orders) {
    const product = order.product ?? order.bom?.finished_good
    const date = order.output_date || ''
    const key = date + ':' + product?.id
    const day = days.get(key) ?? {date,product,batches:0,planned:0,pieces:0,paise:0}
    day.batches++
    day.planned += Number(order.planned_qty || 0)
    day.pieces += Number(order.actual_qty || 0)
    const cost = batchCost(order)
    if (cost == null) {
      missing++
      day.paise = null
    } else {
      totalPaise += Math.round(cost*100)
      if (day.paise != null) day.paise += Math.round(cost*100)
    }
    days.set(key,day)
    for (const line of order.material_usage || []) {
      const lineKey = JSON.stringify([line.id,line.unit,line.rate])
      const prior = materials.get(lineKey)
      materials.set(lineKey, {...line,
        qty:Number(((prior?.qty || 0)+line.qty).toFixed(8)),
        amount:Math.round(((prior?.amount || 0)+line.amount)*100)/100,
      })
    }
  }
  const daily = Array.from(days.values(), day => ({
    ...day,
    cost:day.paise == null ? null : day.paise/100,
    unitCost:day.paise == null || !day.pieces ? null : day.paise/100/day.pieces,
  })).sort((a,b) => b.date.localeCompare(a.date))
  return {daily,materials:Array.from(materials.values()),missing,total:missing ? null : totalPaise/100}
}
