import type { QuotationRecord, SalesOrderRecord } from '../types/sales.types'
import type { DeliveryChallanRecord } from '../types/transport.types'

export type Source = QuotationRecord | SalesOrderRecord
export function quotationAddress(q: QuotationRecord, side: 'billing' | 'shipping') {
  const street = q[`${side}_address`]
  if (!street) return undefined
  return [street, q[`${side}_city`], q[`${side}_state`], q[`${side}_pincode`]].filter(Boolean).join(', ')
}

export const reference = (s: Source) => 'quote_number' in s ? s.quote_number : s.order_number
export const issued = (c: DeliveryChallanRecord) => ['dispatched','delivered','signed_pod'].includes(c.status)
export const roundQuantity = (n: number) => Number(n.toFixed(8))

export function outstanding(source: Source, challans: DeliveryChallanRecord[]) {
  const lines = source.lines.map(l => ({...l, remaining: 'qty' in l ? l.qty : l.ordered_qty}))
  for (const c of challans) {
    if (!issued(c) || (source.customer_id && c.customer_id !== source.customer_id) ||
        (c.source_id ? c.source_id !== source.id : c.order_ref !== reference(source))) continue
    for (const item of c.lines) {
      // Older order-generated challans used dispatched_qty and had no source line ID.
      let qty = item.dispatch_qty ?? (item as { dispatched_qty?: number }).dispatched_qty ?? 0
      for (const l of lines) {
        if (l.item_id !== item.item_id || (item.source_line_id && item.source_line_id !== l.id)) continue
        const used = Math.min(qty, l.remaining)
        l.remaining = roundQuantity(l.remaining - used)
        qty = roundQuantity(qty - used)
        if (!qty) break
      }
    }
  }
  return lines
}

export function reconcile(order: SalesOrderRecord, challans: DeliveryChallanRecord[]): SalesOrderRecord {
  const balances = outstanding(order, challans)
  const lines = order.lines.map((l,i) => ({
    ...l, pending_qty: balances[i].remaining, dispatched_qty: roundQuantity(l.ordered_qty - balances[i].remaining),
  }))
  const total = lines.reduce((sum,l) => sum + l.dispatched_qty,0)
  const status = !total || order.status === 'cancelled' ? order.status :
    lines.some(l => l.pending_qty > 0) ? 'partially_dispatched' : 'fulfilled'
  return {...order, lines, status, total_dispatched_qty: total}
}

export type Bill = { status: string; invoice_number: string; allocations?: {key:string;qty:number}[] }
export function invoiceDependency(id: string, bills: Bill[]) {
  return bills.find(b => b.status !== 'cancelled' && b.allocations?.some(a => a.key.startsWith(id + ':')))?.invoice_number
}

// A typed legacy reference may point to an external invoice. Only release it
// automatically if the register confirms that invoice was cancelled.
export function linkedInvoiceRef(doc: DeliveryChallanRecord, bills: Bill[]) {
  const ref = doc.invoice_ref?.trim()
  const matches = bills.filter(b => b.invoice_number === ref)
  return matches.length && matches.every(b => b.status === 'cancelled') ? undefined : ref
}

export function available(doc: DeliveryChallanRecord | QuotationRecord, bills: Bill[], challans: DeliveryChallanRecord[] = []) {
  const entries = 'quote_number' in doc
    ? outstanding(doc,challans).map(l => ({...l,qty:l.remaining}))
    : issued(doc) && !linkedInvoiceRef(doc,bills) ? doc.lines.map(l => ({
        ...l, qty:roundQuantity(l.dispatch_qty - (doc.prebill_return?.quantities[l.id] ?? 0)), rate:l.unit_rate ?? 0, gst_rate:l.tax_rate ?? 18,
      })) : []
  return entries.map(l => {
    const id = doc.id + ':' + l.id
    const used = roundQuantity(bills.reduce((sum,b) => b.status === 'cancelled' ? sum :
      sum + (b.allocations?.find(a => a.key === id)?.qty ?? 0),0))
    return {
      id, used, unit: l.item_unit, item_id: l.item_id, description: l.item_name,
      ref: 'quote_number' in doc ? doc.quote_number : doc.challan_number,
      qty: roundQuantity(l.qty - used), rate: l.rate, gst_rate: l.gst_rate,
    }
  }).filter(l => l.qty > 0)
}

export type Material = {id:string; ratio?:number; qty?:number}
export function batchUsage(rows: Material[], output:number) {
  return rows.map(row => ({id:row.id, qty:row.qty ?? roundQuantity((row.ratio ?? 0)*output)}))
}

export function dispatchAmounts(qty: number, rate: number, tax: number) {
  const taxable = qty * rate
  return {
    taxable_amount: Number(taxable.toFixed(2)),
    total_amount: Number((taxable + taxable * tax / 100).toFixed(2)),
  }
}

export function dispatchLines(source: Source, challans: DeliveryChallanRecord[], bills: Bill[]) {
  const quoted = 'quote_number' in source ? available(source,bills,challans) : null
  return outstanding(source,challans).map(l => {
    const qty = quoted ? quoted.find(row => row.id === source.id + ':' + l.id)?.qty ?? 0 : l.remaining
    return {id:crypto.randomUUID(),source_line_id:l.id,item_id:l.item_id,item_name:l.item_name,
      item_sku:l.item_sku,item_unit:l.item_unit,hsn_code:l.hsn_code,dispatch_qty:qty,
      unit_rate:l.rate,tax_rate:l.gst_rate, ...dispatchAmounts(qty,l.rate,l.gst_rate)}
  }).filter(l => l.dispatch_qty > 0)
}
