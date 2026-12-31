import type { QuoteLine, SalesOrderLine } from '@/types/sales.types'
import { formatNumber } from '@/lib/formatters'

type Line = QuoteLine | SalesOrderLine

export function OrderItems({ lines, totalQty, taxableTotal, cgstTotal, sgstTotal, grandTotal }: {
  lines: Line[]; totalQty: number; taxableTotal: number; cgstTotal: number; sgstTotal: number; grandTotal: number
}) {
  return (
    <table data-items="" className="text-right">
      <thead>
        <tr>
          <th className="w-7">No.</th><th>Product Name</th><th className="w-16">HSN Code</th>
          <th className="w-20">Quantity</th><th className="w-12">UOM</th>
          <th className="w-16">Price</th><th className="w-24">Taxable Value</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          <tr key={line.id || index}>
            <td>{index + 1}</td>
            <td className="text-left">
              <b>{line.item_name}</b>
              {line.remarks && <div className="italic">{line.remarks}</div>}
              <div>GST {line.gst_rate}% · Total ₹{formatNumber(line.total_amount)}</div>
            </td>
            <td className="text-center">{line.hsn_code || '—'}</td>
            <td>{'ordered_qty' in line ? line.ordered_qty : line.qty}</td>
            <td className="text-center">{line.item_unit}</td>
            <td>{formatNumber(line.rate)}</td><td>{formatNumber(line.taxable_amount)}</td>
          </tr>
        ))}
        {Object.entries({ Subtotal: taxableTotal, CGST: cgstTotal, SGST: sgstTotal }).map(([key, value]) => (
          <tr key={key}>
            <td /><td><b>{key}</b></td><td /><td /><td /><td /><td>{formatNumber(value)}</td>
          </tr>
        ))}
        <tr className="border-t-2 font-bold">
          <td colSpan={3}>Total</td><td>{totalQty}</td><td /><td /><td>₹ {formatNumber(grandTotal)}</td>
        </tr>
      </tbody>
    </table>
  )
}

export function OrderTaxSummary({ lines }: { lines: Line[] }) {
  const groups = new Map<string, { hsn: string; rate: number; taxable: number; cgst: number; sgst: number }>()
  for (const line of lines) {
    const hsn = line.hsn_code || '—'
    const rate = Number(line.gst_rate) || 0
    const key = hsn + '/' + rate
    const row = groups.get(key) ?? { hsn, rate, taxable: 0, cgst: 0, sgst: 0 }
    row.taxable += Number(line.taxable_amount) || 0
    row.cgst += Number(line.cgst_amount) || 0
    row.sgst += Number(line.sgst_amount) || 0
    groups.set(key, row)
  }
  if (!groups.size) return null
  return (
    <table className="text-right">
      <thead>
        <tr>
          <th rowSpan={2}>HSN Code</th><th rowSpan={2}>Taxable Value</th>
          <th colSpan={2}>CGST</th><th colSpan={2}>SGST</th><th rowSpan={2}>Total Tax</th>
        </tr>
        <tr><th>%</th><th>Amount</th><th>%</th><th>Amount</th></tr>
      </thead>
      <tbody>
        {Array.from(groups, ([key, row]) => (
          <tr key={key}>
            <td className="text-left">{row.hsn}</td><td>{formatNumber(row.taxable)}</td>
            <td>{row.rate / 2}</td><td>{formatNumber(row.cgst)}</td>
            <td>{row.rate / 2}</td><td>{formatNumber(row.sgst)}</td>
            <td>{formatNumber(row.cgst + row.sgst)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
