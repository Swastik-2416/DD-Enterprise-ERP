type Sale = { total_amount: number; credited_amount?: number; paid_amount?: number }

export function netSale(invoice: Sale) {
  return Number(invoice.total_amount) - Number(invoice.credited_amount || 0)
}

export function amountDue(invoice: Sale) {
  return Math.max(0, Math.round((netSale(invoice) - Number(invoice.paid_amount || 0)) * 100) / 100)
}
