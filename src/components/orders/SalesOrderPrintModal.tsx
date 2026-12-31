import { OrderItems, OrderTaxSummary } from '@/components/print/OrderTables'
import { Letterhead } from '@/components/print/PrintBrand'
import { useState, useMemo } from 'react'
import { Printer, Copy, Check, X, Maximize2, Minimize2 } from 'lucide-react'
import { formatDate, amountInWords, formatCurrency } from '@/lib/formatters'
import { useCompany } from '@/contexts/CompanyContext'
import type { SalesOrderRecord } from '@/types/sales.types'

interface SalesOrderPrintModalProps {
  order: SalesOrderRecord
  onClose: () => void
}

export function SalesOrderPrintModal({ order, onClose }: SalesOrderPrintModalProps) {
  const { company } = useCompany()
  const [copied, setCopied] = useState(false)
  const [fitToScreen, setFitToScreen] = useState(false)

  const lines = order.lines || []
  const totalQty = useMemo(() => lines.reduce((s, l) => s + (Number(l.ordered_qty) || 0), 0), [lines])
  const taxableTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0), [lines])
  const cgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.cgst_amount) || 0), 0), [lines])
  const sgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.sgst_amount) || 0), 0), [lines])
  const grandTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0), [lines])

  const handlePrint = () => {
    const orig = document.title
    document.title = `Sales_Order_${order.order_number}`
    window.print()
    setTimeout(() => { document.title = orig }, 500)
  }

  const handleCopy = () => {
    const text =
      `SALES ORDER: ${order.order_number}\n` +
      `Customer: ${order.customer_name}\n` +
      `Site: ${order.site_address}\n` +
      `Date: ${formatDate(order.date)} (Delivery: ${formatDate(order.promised_delivery_date)})\n` +
      `Total Qty: ${totalQty} Sq.Ft / Pcs\n` +
      `Total Order: ₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n` +
      `Advance Paid: ₹${order.advance_received.toLocaleString('en-IN')}\n` +
      `Balance: ₹${order.balance_receivable.toLocaleString('en-IN')}`
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">

      <div className="bg-surface rounded-2xl shadow-2xl max-w-4xl w-full h-[94vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Top Controls */}
        <div className="px-5 py-3 bg-surface border-b border-outline-variant flex items-center justify-between shrink-0 no-print">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-bold text-on-surface">Sales Order Document</h3>
            <span className="text-xs font-mono bg-primary/10 text-primary font-semibold px-2 py-0.5 rounded-md">
              {order.order_number}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full uppercase bg-primary/10 text-primary">
              {order.status.replace('_', ' ')}
            </span>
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
              <span>{copied ? 'Copied!' : 'Copy'}</span>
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

        {/* Scrollable Document */}
        <div className="paper-scroll flex-1 overflow-y-auto p-2 sm:p-5 bg-slate-200/80 dark:bg-slate-950 flex justify-center items-start">
          <div
            data-paper="trade" data-layout="dispatch" id="printable-sales-order"
            className={`bg-white text-black w-full max-w-[760px] shadow-2xl border-2 border-black text-[10px] leading-tight font-sans box-border flex flex-col justify-between transition-transform origin-top ${
              fitToScreen ? 'scale-[0.78] sm:scale-[0.82] -mb-40' : ''
            }`}
          >
            <div className="flex-1 flex flex-col">
              <Letterhead title="Sale Order" copy={order.status.replaceAll("_", " ")} />
              <div className="document-details dispatch">
                <div className="p-2.5">
                  <span className="text-[8.5px] text-black/70 block uppercase font-bold tracking-wider mb-0.5">
                    CUSTOMER / BUYER (ORDER BY):
                  </span>
                  <div className="text-xs font-black tracking-wide uppercase text-black">
                    {order.customer_name}
                  </div>
                  <div className="text-[9px] text-black leading-tight mt-0.5">
                    {order.site_address}
                  </div>
                  <div className="font-bold text-[9px] text-black mt-1">
                    GSTIN : <span className="font-mono">{order.customer_gstin || 'UNREGISTERED'}</span>
                  </div>
                  {order.customer_phone && (
                    <div className="text-[8.5px] text-black mt-0.5">
                      Phone: {order.customer_phone}
                    </div>
                  )}
                </div>
                <div>
                  <div className="document-meta">
                    <div className="grid grid-cols-2 border-b border-black">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Order Number</span>
                        <strong className="text-xs font-black">{order.order_number}</strong>
                      </div>
                      <div className="p-2">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Order Date</span>
                        <span className="font-bold text-xs">{formatDate(order.date)}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 border-b border-black">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Promised By</span>
                        <span className="font-bold text-xs">{formatDate(order.promised_delivery_date)}</span>
                      </div>
                      <div className="p-2">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Customer PO Ref</span>
                        <span className="font-bold text-xs font-mono">{order.customer_po_ref || 'VERBAL'}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2">
                      <div className="p-2 border-r border-black">
                        <span className="text-[8.5px] text-black/70 block uppercase font-medium">Quote Ref</span>
                        <span className="font-bold text-xs font-mono">{order.quote_ref || 'DIRECT'}</span>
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
                        COMMERCIAL TERMS &amp; DISPATCH:
                      </span>
                      <div className="text-[9px] text-black">
                        <span className="font-semibold">Payment Terms: </span>{order.payment_terms}
                      </div>
                      <div className="text-[9px] text-black mt-0.5">
                        <span className="font-semibold">Dispatch Mode: </span>{order.dispatch_mode}
                      </div>
                    </div>
                    <div className="text-[8px] text-black/70 border-t border-black/40 pt-1 mt-1">
                      <span className="font-semibold">Loading Yard: </span>DD Enterprise Factory, NH-34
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

            {/* Bottom Container: Advance, Balance & Terms */}
            <div className="shrink-0">
              {/* Advance & Balance Ribbon */}
              <div className="grid grid-cols-3 border-b border-black bg-slate-50 p-2 text-xs">
                <div>
                  <span className="text-[10px] text-black/70 block uppercase font-semibold">Total Order Amount</span>
                  <span className="font-mono font-bold text-sm">₹{grandTotal.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-[10px] text-green-700 block uppercase font-semibold">Booking Advance Received</span>
                  <span className="font-mono font-bold text-green-700 text-sm">₹{order.advance_received.toLocaleString('en-IN')}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-amber-700 block uppercase font-semibold">Balance on Dispatch</span>
                  <span className="font-mono font-bold text-amber-700 text-sm">₹{order.balance_receivable.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Total in words */}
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

              {/* Terms & Signatures */}
              <div className="grid grid-cols-12 bg-white min-h-[140px]">
                <div className="col-span-7 p-2.5 space-y-1 border-r border-black text-[8px] leading-snug flex flex-col justify-between">
                  <div>
                    <p className="font-bold text-[8.5px] uppercase">PRODUCTION &amp; DISPATCH TERMS:</p>
                    <ol className="list-decimal pl-3 space-y-0.5 text-black/90">
                      <li>Manufacturing scheduled in factory batches as per approved mould specifications.</li>
                      <li>Delivery challans and e-way bills generated with each transit dispatch.</li>
                      <li>Balance payment must be cleared prior to or at the time of final dispatch.</li>
                      <li>Goods once manufactured against confirmed PO cannot be cancelled.</li>
                      <li>{company.jurisdiction || 'Subject to home jurisdiction.'}</li>
                    </ol>
                    {order.notes && (
                      <p className="mt-1 text-black/80"><span className="font-semibold">Special Notes: </span>{order.notes}</p>
                    )}
                  </div>
                  <div className="pt-1">
                    <p className="font-bold text-[8px] uppercase text-black">
                      {company.name} — {company.trade_name || 'Paver Block & Concrete Products'}
                    </p>
                  </div>
                </div>

                <div className="col-span-5 p-2.5 flex flex-col justify-between text-right">
                  <div className="text-left text-[7.5px] text-black/70">
                    <span>Customer Acceptance &amp; Confirmation:</span>
                    <div className="mt-4 border-b border-black/40 pb-1">Signature &amp; Stamp: </div>
                  </div>
                  <div className="pt-6 pb-1">
                    <p className="font-bold text-[9px] uppercase tracking-wider text-black border-t border-black pt-1">
                      FOR {company.name}
                    </p>
                    <p className="text-[7.5px] text-black/70">FACTORY MANAGER / AUTHORISED SIGNATORY</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-surface border-t border-outline-variant flex items-center justify-between no-print">
          <span className="text-xs text-outline">
            Official confirmed sales order document ready for printing or customer sign-off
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
