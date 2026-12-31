import { formatDate, formatNumber } from '@/lib/formatters'
import { batchCost } from '@/lib/productionCost'
import type { ProductionOrder } from '@/types/database.types'

type PrintedLine = {name:string; qty:number; unit:string; rate?:number; amount?:number}

export async function downloadProductionPdf(company:string, order:ProductionOrder, product:string, lines:PrintedLine[]) {
  const [{jsPDF},{autoTable}] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({format:'a4',compress:true})
  const navy = '#103453'
  const margin = {left:15,right:15,top:37,bottom:35}
  const money = (n?:number | null) => n == null ? 'Unavailable' : formatNumber(n)
  const cost = batchCost(order)
  const title = 'Production output - '+order.order_number
  doc.setProperties({title})
  autoTable(doc,{
    startY:37,margin,theme:'plain',
    styles:{fontSize:10,cellPadding:3,textColor:navy},
    columnStyles:{0:{fontStyle:'bold',cellWidth:37},2:{fontStyle:'bold',cellWidth:36}},
    alternateRowStyles:{fillColor:'#F1F3F4'},
    body:[
      ['Finished product',{content:product,colSpan:3}],
      ['Production date',order.output_date ? formatDate(order.output_date) : '-', 'Planned date', formatDate(order.planned_date)],
      ['Good pieces',formatNumber(order.actual_qty,0),'Planned pieces',formatNumber(order.planned_qty,0)],
      ['Machine',order.machine_used || '-', 'Mould',order.mould_used || '-'],
      ['Shift',{content:order.shift || '-',colSpan:3}],
    ],
  })
  const bottom = () => (doc as typeof doc & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY
  autoTable(doc,{
    startY:bottom()+8,margin,theme:'striped',rowPageBreak:'avoid',
    styles:{cellPadding:3.5,fontSize:10,textColor:navy,halign:'right'},
    headStyles:{fillColor:navy,textColor:'#FFFFFF'},
    alternateRowStyles:{fillColor:'#F4F6F7'},
    columnStyles:{0:{halign:'left',cellWidth:63}},
    head:[[{content:'Material used',styles:{halign:'left'}},'Quantity','Unit','Rate (INR)','Amount (INR)']],
    body:lines.map(line=>[line.name,line.qty.toLocaleString('en-IN',{maximumFractionDigits:8}),line.unit || '-',
      line.rate==null ? '-' : line.rate.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:8}),
      line.amount==null ? '-' : money(line.amount)]),
    showFoot:'lastPage',footStyles:{fillColor:'#DFEAF1',textColor:navy,fontStyle:'bold'},
    foot:[
      [{content:'Total material cost (INR)',colSpan:4},money(cost)],
      [{content:'Material cost per good piece (INR)',colSpan:4},money(cost!=null && order.actual_qty ? cost/order.actual_qty : null)],
    ],
  })
  autoTable(doc,{
    startY:bottom()+5,margin,theme:'plain',styles:{fontSize:9,cellPadding:2,textColor:navy},
    body:[
      [cost==null ? 'Historical purchase rates were not recorded.' : 'Material costs exclude labour and overheads.'],
      ['Remarks   /   '+(order.notes || '-')],
    ],
  })
  const count=doc.getNumberOfPages()
  for (let page=1;page<=count;page++) {
    doc.setPage(page)
    doc.setFont('helvetica','bold').setTextColor(navy).setFontSize(14)
    doc.text(company.toUpperCase(),15,17,{maxWidth:110})
    doc.setFontSize(11).text('PRODUCTION OUTPUT',195,17,{align:'right'})
    doc.setFont('helvetica','normal').setFontSize(10).text(order.order_number,195,25,{align:'right'})
    doc.setDrawColor(navy).setLineWidth(0.5).line(15,30,195,30)
    doc.setFontSize(9).setLineWidth(0.2)
    if (page===count) {
      doc.line(15,275,73,275).line(137,275,195,275)
      doc.text('Production supervisor',15,280).text('Verified by',137,280)
    }
    doc.text(`Page ${page} of ${count}`,105,289,{align:'center'})
  }
  doc.save(order.order_number.replace(/[^a-zA-Z0-9_-]/g,'_')+'_output.pdf')
}
