import { OrderItems, OrderTaxSummary } from '@/components/print/OrderTables'
import { Letterhead } from '@/components/print/PrintBrand'
import { useState, useMemo } from 'react'
import { Printer, Copy, Check, X, Maximize2, Minimize2 } from 'lucide-react'
import { formatDate, amountInWords } from '@/lib/formatters'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { useCompany } from '@/contexts/CompanyContext'
import type { Supplier } from '@/types/database.types'

export interface POLine {
  id: string
  item_id: string
  item_name: string
  item_sku: string
  item_unit: string
  hsn_code?: string
  qty: number
  rate: number
  taxable_amount: number
  gst_rate: number
  cgst_amount: number
  sgst_amount: number
  total_amount: number
  remarks?: string
}

export interface PurchaseOrderRecord {
  id: string
  po_number: string
  supplier_id: string
  supplier_name: string
  supplier?: Partial<Supplier>
  date: string
  expected_delivery_date: string
  payment_terms: string
  delivery_location: string
  delivery_mode: string
  notes?: string
  status: 'draft' | 'submitted' | 'approved' | 'posted' | 'cancelled'
  lines: POLine[]
  total_qty: number
  taxable_amount: number
  cgst_amount: number
  sgst_amount: number
  total_amount: number
  created_at: string
}

interface PurchaseOrderPrintModalProps {
  order: PurchaseOrderRecord
  onClose: () => void
}

export function PurchaseOrderPrintModal({ order, onClose }: PurchaseOrderPrintModalProps) {
  const { company } = useCompany()
  const [copied, setCopied] = useState(false)
  const [fitToScreen, setFitToScreen] = useState(false)

  // Calculations
  const lines = order.lines || []
  const totalQty = useMemo(() => lines.reduce((s, l) => s + (Number(l.qty) || 0), 0), [lines])
  const taxableTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0), [lines])
  const cgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.cgst_amount) || 0), 0), [lines])
  const sgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.sgst_amount) || 0), 0), [lines])
  const grandTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0), [lines])

  const handlePrint = () => {
    const orig = document.title
    document.title = `Purchase_Order_${order.po_number}`
    window.print()
    setTimeout(() => { document.title = orig }, 500)
  }

  const handleCopy = () => {
    const text =
      `PURCHASE ORDER: ${order.po_number}\n` +
      `Vendor: ${order.supplier_name}\n` +
      `Date: ${formatDate(order.date)}\n` +
      `Delivery Date: ${formatDate(order.expected_delivery_date)}\n` +
      `Total Qty: ${totalQty}\n` +
      `Total Value: ₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n` +
      `Delivery Site: ${order.delivery_location}`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">

      {/* Modal Shell */}
      <div className="bg-surface rounded-2xl shadow-2xl max-w-4xl w-full h-[94vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Top Controls Bar */}
        <div className="px-5 py-3 bg-surface border-b border-outline-variant flex items-center justify-between shrink-0 no-print">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-bold text-on-surface">Purchase Order Document</h3>
            <span className="text-xs font-mono bg-primary/10 text-primary font-semibold px-2 py-0.5 rounded-md">
              {order.po_number}
            </span>
            <StatusBadge status={order.status} />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setFitToScreen(v => !v)}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1.5 text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
            >
              {fitToScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{fitToScreen ? 'Actual Size' : 'Fit View'}</span>
            </button>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs bg-primary text-white font-medium rounded-lg shadow-xs hover:bg-primary/90 transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print / PDF</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors ml-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Printable Paper Container */}
        <div className="paper-scroll flex-1 overflow-y-auto p-2 sm:p-5 bg-slate-200/80 dark:bg-slate-950 flex justify-center items-start">
          <div
            data-paper="trade" data-layout="dispatch" id="printable-purchase-order"
            className={`bg-white text-black w-full max-w-[760px] shadow-2xl border-2 border-black text-[10px] leading-tight font-sans box-border flex flex-col justify-between transition-transform origin-top ${
              fitToScreen ? 'scale-[0.78] sm:scale-[0.82] -mb-40' : ''
            }`}
          >
            {/* Top Container */}
            <div className="flex-1 flex flex-col">
              <Letterhead title="Purchase Order" copy="Original for supplier" />
              <div className="document-details dispatch">
                <div className="p-2.5">
                  <span className="text-[8.5px] text-black/70 block uppercase font-bold tracking-wider mb-0.5">
                    VENDOR / SUPPLIER (DETAILS):
                  </span>
                  <div className="text-xs font-black tracking-wide uppercase text-black">
                    {order.supplier_name}
                  </div>
                  <div className="text-[9px] text-black leading-tight mt-0.5">
                    {order.supplier?.address || 'Vendor Plant / Office Address'}, {order.supplier?.city || ''} {order.supplier?.state || ''}
                  </div>
                  <div className="font-bold text-[9px] text-black mt-1">
                    GSTIN : <span className="font-mono">{order.supplier?.gstin || 'UNREGISTERED'}</span>
                  </div>
                  {order.supplier?.phone && (
                    <div className="text-[8.5px] text-black mt-0.5">
                      Phone: {order.supplier.phone}
                    </div>
                  )}
                </div>
                <div>
                  <div className="document-meta">
                    <div className="grid grid-cols-2 border-b border-black">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">PO Number</span>
                        <strong className="text-xs font-black">{order.po_number}</strong>
                      </div>
                      <div className="p-2">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">PO Date</span>
                        <span className="font-bold text-xs">{formatDate(order.date)}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 border-b border-black">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Delivery By</span>
                        <span className="font-bold text-xs">{formatDate(order.expected_delivery_date)}</span>
                      </div>
                      <div className="p-2">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Payment Terms</span>
                        <span className="font-bold text-xs">{order.payment_terms || 'As Agreed'}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Delivery Mode</span>
                        <span className="font-bold text-xs">{order.delivery_mode || 'Supplier Arranged'}</span>
                      </div>
                      <div className="p-2">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Financial Year</span>
                        <span className="font-bold text-xs font-mono">{company.active_fy}</span>
                      </div>
                    </div>
                  </div>
                  <div className="p-2.5 flex flex-col justify-between">
                    <div>
                      <span className="text-[8.5px] text-black/70 block uppercase font-bold tracking-wider mb-0.5">
                        DISPATCH &amp; DELIVERY TO:
                      </span>
                      <strong className="text-[10px] uppercase block font-black">
                        {company.name} (PLANT SITE)
                      </strong>
                      <p className="text-[8.5px] leading-tight text-black mt-0.5">
                        {order.delivery_location || company.address}
                      </p>
                    </div>
                    <div className="text-[8px] text-black/70 border-t border-black/40 pt-1 mt-1">
                      <span className="font-semibold">Gate Entry Hours: </span>07:00 AM – 06:00 PM
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Table: Line Items */}
              <div className="item-register">
                <OrderItems lines={lines} totalQty={totalQty} taxableTotal={taxableTotal}
                  cgstTotal={cgstTotal} sgstTotal={sgstTotal} grandTotal={grandTotal} />
              </div>
            </div>

            {/* Bottom Container */}
            <div className="shrink-0">
              {/* 5. Total in Words */}
              <div className="p-2 border-b border-black bg-white">
                <div className="flex justify-between items-center text-[7.5px] text-black/70 uppercase font-semibold">
                  <span>TOTAL ORDER VALUE IN WORDS</span>
                  <span>(E &amp; O.E.)</span>
                </div>
                <p className="font-black text-[9.5px] tracking-wide uppercase mt-0.5">
                  {amountInWords(grandTotal)}
                </p>
              </div>

              <OrderTaxSummary lines={lines} />

              {/* 7. Commercial Terms & Signatures */}
              <div className="grid grid-cols-12 bg-white min-h-[130px]">
                <div className="col-span-7 p-2.5 space-y-1 border-r border-black text-[8px] leading-snug flex flex-col justify-between">
                  <div>
                    <p className="font-bold text-[8.5px] uppercase">INSTRUCTIONS &amp; TERMS FOR SUPPLIER</p>
                    <ol className="list-decimal pl-3 space-y-0.5 text-black/90">
                      <li>Deliveries must be accompanied by original Challan &amp; Weighbridge Slip.</li>
                      <li>Goods subject to plant gate inspection &amp; lab approval before unloading.</li>
                      <li>Substandard / moisture-damaged material will be rejected at vendor's cost.</li>
                      <li>Mention this PO Number on all dispatch bills and invoices.</li>
                      <li>{company.jurisdiction || 'Subject to home jurisdiction.'}</li>
                    </ol>
                    {order.notes && (
                      <p className="mt-1 text-black/80"><span className="font-semibold">Special Instructions: </span>{order.notes}</p>
                    )}
                  </div>
                  <div className="pt-1">
                    <p className="font-bold text-[8px] uppercase text-black">
                      {company.name} — {company.trade_name || 'Paver Block & Tile Factory'}
                    </p>
                  </div>
                </div>

                <div className="col-span-5 p-2.5 flex flex-col justify-between text-right">
                  <div className="text-left text-[7.5px] text-black/70">
                    <span>Accepted &amp; Confirmed by Vendor:</span>
                    <div className="mt-4 border-b border-black/40 pb-1">Sign / Stamp: </div>
                  </div>
                  <div className="pt-6 pb-1">
                    <p className="font-bold text-[9px] uppercase tracking-wider text-black border-t border-black pt-1">
                      FOR {company.name}
                    </p>
                    <p className="text-[7.5px] text-black/70">PURCHASE MANAGER / AUTHORISED SIGNATORY</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="px-6 py-3 bg-surface border-t border-outline-variant flex items-center justify-between no-print">
          <span className="text-xs text-outline">
            Press Print / PDF to save as official signed Purchase Order
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  )
}
