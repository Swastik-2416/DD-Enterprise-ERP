import { pdfLogo } from '@/components/print/pdfLogo'
import type { CompanySettings } from '@/contexts/CompanyContext'
import { amountInWords, formatDate, formatNumber } from '@/lib/formatters'
import { batchCost } from '@/lib/productionCost'
import type { ProductionOrder } from '@/types/database.types'

type PrintedLine = {name:string; qty:number; unit:string; rate?:number; amount?:number}

export async function downloadProductionPdf(company: CompanySettings, order: ProductionOrder, product: string, lines: PrintedLine[]) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ format: 'a4', compress: true })
  const logo = await pdfLogo(company.logo_url)
  const cost = batchCost(order)
  const money = (n?: number | null) => n == null ? 'Unavailable' : formatNumber(n)
  const ink = '#111111'
  const margin = { left: 11, right: 11, top: 51, bottom: 16 }
  const styles = { fontSize: 9, cellPadding: 1.5, textColor: ink, lineColor: ink, lineWidth: 0.2 }
  const bottom = () => (doc as typeof doc & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY
  doc.setProperties({ title: 'Manufacture - ' + order.order_number })

  autoTable(doc, {
    startY: margin.top, margin, theme: 'grid', styles,
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 28 }, 2: { fontStyle: 'bold', cellWidth: 31 } },
    body: [
      ['Product', product, 'Mfg. no.', order.order_number],
      ['Good pieces', formatNumber(order.actual_qty, 0), 'Mfg. date', order.output_date ? formatDate(order.output_date) : '-'],
      ['Planned pieces', formatNumber(order.planned_qty, 0), 'Planned date', formatDate(order.planned_date)],
      ['Machine', order.machine_used || '-', 'Mould', order.mould_used || '-'],
      ['Shift', { content: order.shift || '-', colSpan: 3 }],
    ],
  })

  const widths = [10, 92, 22, 14, 23, 27]
  autoTable(doc, {
    startY: bottom(), margin, theme: 'plain', rowPageBreak: 'avoid',
    styles: { ...styles, halign: 'right' },
    headStyles: { fillColor: '#ffffff', textColor: ink, halign: 'center', lineWidth: 0.2 },
    bodyStyles: { lineWidth: { left: 0.2, right: 0.2 } },
    columnStyles: Object.fromEntries(widths.map((cellWidth, i) => [i, {
      cellWidth, halign: i === 1 ? 'left' : i === 3 ? 'center' : 'right',
    }])),
    head: [['No.', 'Particulars', 'Quantity', 'UOM', 'Rate (INR)', 'Total (INR)']],
    body: lines.map((line, i) => [i + 1, line.name, line.qty.toLocaleString('en-IN', { maximumFractionDigits: 8 }),
      line.unit || '-', line.rate == null ? '-' : line.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 8 }),
      line.amount == null ? '-' : money(line.amount)]),
    didDrawPage: ({ cursor }) => {
      if (cursor) doc.setDrawColor(ink).setLineWidth(0.2).line(11, cursor.y, 199, cursor.y)
    },
  })

  // Extend the item columns to the closing block without reserving blank rows on subsequent pages.
  let y = bottom()
  if (y > 233) {
    doc.addPage()
    y = margin.top
  } else if (y < 221) {
    let x = margin.left
    doc.setDrawColor(ink).setLineWidth(0.2)
    for (const width of [0, ...widths]) {
      x += width
      doc.line(x, y, x, 221)
    }
    y = 221
  }
  autoTable(doc, {
    startY: y, margin, theme: 'grid', styles,
    columnStyles: { 0: { cellWidth: 101 }, 1: { fontStyle: 'bold' }, 2: { halign: 'right', cellWidth: 30, fontStyle: 'bold' } },
    body: [
      [{ content: cost == null ? 'Historical purchase rates were not recorded.' : 'Total in words\n' + amountInWords(cost).toUpperCase(), rowSpan: 2 },
        'Total material cost (INR)', money(cost)],
      ['Material cost per piece (INR)', money(cost != null && order.actual_qty ? cost / order.actual_qty : null)],
      [{ content: 'Material costs exclude labour and overheads.' + (order.notes ? '\nRemarks: ' + order.notes : ''), colSpan: 3 }],
      [{ content: 'Production supervisor', styles: { minCellHeight: 21, valign: 'bottom', halign: 'center' } },
        { content: 'For ' + company.name.toUpperCase() + '\n\n\nAuthorised signatory', colSpan: 2, styles: { halign: 'center' } }],
    ],
  })

  const count = doc.getNumberOfPages()
  for (let page = 1; page <= count; page++) {
    doc.setPage(page)
    doc.addImage(logo, 'PNG', 12, 13, 23, 15, 'brand')
    doc.setFont('helvetica', 'bold').setTextColor(ink).setFontSize(14)
    doc.text(company.name.toUpperCase(), 39, 14, { maxWidth: 94 })
    doc.setFont('helvetica', 'normal').setFontSize(8)
    doc.text([company.address, [company.city, company.state, company.pincode].filter(Boolean).join(', '),
      company.udyam_reg && 'UDYAM ' + company.udyam_reg, company.bis_license && 'BIS Licence No. ' + company.bis_license,
    ].filter((value): value is string => !!value), 39, 20, { maxWidth: 90 })
    doc.text([company.contact_person, company.phone, company.email, company.website?.replace(/^https?:\/\//, '')]
      .filter((value): value is string => !!value), 198, 14, { align: 'right', maxWidth: 62 })
    doc.setDrawColor(ink).setLineWidth(0.25).rect(11, 43, 188, 8)
    doc.setFontSize(10).text('GSTIN  ' + company.gstin, 13, 48.5)
    doc.text(order.order_number, 197, 48.5, { align: 'right' })
    doc.setFont('helvetica', 'bold').setFontSize(13).text('MANUFACTURE', 105, 48.5, { align: 'center' })
    doc.setFont('helvetica', 'normal').setFontSize(8).text(`Page ${page} of ${count}`, 199, 290, { align: 'right' })
  }
  doc.save(order.order_number.replace(/[^a-zA-Z0-9_-]/g,'_')+'_output.pdf')
}
