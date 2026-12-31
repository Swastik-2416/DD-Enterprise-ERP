import type { PurchaseOrderRecord } from '../components/orders/PurchaseOrderPrintModal'

export type OrderReturn = {
  order_id: string
  source_order: PurchaseOrderRecord
  quantities: Record<string,number>
  reason: string
  date: string
  revision: string
}

export function acceptedLines(order: PurchaseOrderRecord, quantities: Record<string,number> = {}) {
  return order.lines.map(line => ({
    ...line, qty: Number((line.qty - (quantities[line.id] || 0)).toFixed(8)),
  })).filter(line => line.qty > 0)
}
