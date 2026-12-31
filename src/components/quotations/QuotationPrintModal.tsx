import { OrderItems, OrderTaxSummary } from '@/components/print/OrderTables'
import { Issuer } from '@/components/print/PrintBrand'
import { useState, useMemo } from 'react'
import { Printer, Copy, Check, X, Maximize2, Minimize2 } from 'lucide-react'
import { formatDate, amountInWords } from '@/lib/formatters'
import { useCompany } from '@/contexts/CompanyContext'
import type { QuotationRecord } from '@/types/sales.types'

interface QuotationPrintModalProps {
  quotation: QuotationRecord
  onClose: () => void
}

export function QuotationPrintModal({ quotation, onClose }: QuotationPrintModalProps) {
  const { company } = useCompany()
  const [copied, setCopied] = useState(false)
  const [fitToScreen, setFitToScreen] = useState(false)

  const lines = quotation.lines || []
  const totalQty = useMemo(() => lines.reduce((s, l) => s + (Number(l.qty) || 0), 0), [lines])
  const taxableTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0), [lines])
  const cgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.cgst_amount) || 0), 0), [lines])
  const sgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.sgst_amount) || 0), 0), [lines])
  const grandTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0), [lines])

  const handlePrint = () => {
    const orig = document.title
    document.title = `Quotation_${quotation.quote_number}`
    window.print()
    setTimeout(() => { document.title = orig }, 500)
  }

  const handleCopy = () => {
    const text =
      `PRICE QUOTATION: ${quotation.quote_number}\n` +
      `Client: ${quotation.customer_name}\n` +
      `Project: ${quotation.project_name || 'General Supply'}\n` +
      `Date: ${formatDate(quotation.date)} (Valid Until: ${formatDate(quotation.valid_until)})\n` +
      `Total Qty: ${totalQty} Sq.Ft / Pcs\n` +
      `Total Quote: ₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}\n` +
      `Freight: ${quotation.freight_terms}`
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
            <h3 className="text-sm sm:text-base font-bold text-on-surface">Price Quotation Proposal</h3>
            <span className="text-xs font-mono bg-primary/10 text-primary font-semibold px-2 py-0.5 rounded-md">
              {quotation.quote_number}
            </span>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full uppercase bg-primary/10 text-primary">
              {quotation.status}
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

        {/* Scrollable Printable Document */}
        <div className="paper-scroll flex-1 overflow-y-auto p-2 sm:p-5 bg-slate-200/80 dark:bg-slate-950 flex justify-center items-start">
          <div
            data-paper="trade" data-layout="billing" id="printable-quotation"
            className={`bg-white text-black w-full max-w-[760px] shadow-2xl border-2 border-black text-[10px] leading-tight font-sans box-border flex flex-col justify-between transition-transform origin-top ${
              fitToScreen ? 'scale-[0.78] sm:scale-[0.82] -mb-40' : ''
            }`}
          >
            <div className="flex-1 flex flex-col">
              <div className="document-title"><span /><h1>Quotation</h1><b className="text-right"></b></div>
              <div className="document-details billing">
                <div>
                  <Issuer />
                  <div className="grid grid-cols-12 border-b border-black shrink-0">
                    {/* Bill To */}
                    <div className="col-span-6 p-2 border-r border-black">
                      <span className="text-[8px] text-black/70 block uppercase font-black tracking-wider mb-0.5">
                        BILL TO (BUYER DETAILS):
                      </span>
                      <div className="text-[11px] font-black tracking-wide uppercase text-black leading-tight">
                        {quotation.billing_name || quotation.customer_name}
                      </div>
                      <div className="text-[8.5px] text-black leading-tight mt-0.5">
                        {quotation.billing_address || quotation.site_address || 'Address on record'}
                        {quotation.billing_city && `, ${quotation.billing_city}`}
                        {quotation.billing_state && `, ${quotation.billing_state}`}
                        {quotation.billing_pincode && ` - ${quotation.billing_pincode}`}
                      </div>
                      <div className="font-bold text-[8.5px] text-black mt-1">
                        GSTIN : <span className="font-mono">{quotation.billing_gstin || quotation.customer_gstin || 'UNREGISTERED / INDIVIDUAL'}</span>
                      </div>
                      {quotation.customer_phone && (
                        <div className="text-[8px] text-black mt-0.5">
                          Phone: {quotation.customer_phone} {quotation.customer_email && `· ${quotation.customer_email}`}
                        </div>
                      )}
                    </div>

                    {/* Ship To / Project Destination */}
                    <div className="col-span-6 p-2 flex flex-col justify-between">
                      <div>
                        <span className="text-[8px] text-black/70 block uppercase font-black tracking-wider mb-0.5">
                          SHIP TO (SITE DELIVERY / CONSIGNEE):
                        </span>
                        <div className="text-[10px] font-black uppercase text-black leading-tight">
                          {quotation.shipping_name || quotation.project_name || quotation.customer_name}
                        </div>
                        <div className="text-[8.5px] text-black leading-tight mt-0.5">
                          {quotation.shipping_address || quotation.site_address || quotation.billing_address || 'Site Delivery Location as requested'}
                          {quotation.shipping_city && `, ${quotation.shipping_city}`}
                          {quotation.shipping_state && `, ${quotation.shipping_state}`}
                          {quotation.shipping_pincode && ` - ${quotation.shipping_pincode}`}
                        </div>
                        {(quotation.shipping_contact_person || quotation.shipping_contact_phone) && (
                          <div className="text-[8px] text-black mt-0.5 font-semibold">
                            Site In-Charge: {quotation.shipping_contact_person || 'Supervisor'} {quotation.shipping_contact_phone && `(${quotation.shipping_contact_phone})`}
                          </div>
                        )}
                        <div className="text-[8px] text-black mt-0.5">
                          Payment Terms: <span className="font-semibold">{quotation.payment_terms}</span>
                        </div>
                      </div>
                      <div className="text-[7.5px] text-black/70 border-t border-black/30 pt-0.5 mt-1">
                        <span className="font-semibold">Plant Dispatch: </span>Beside NH-34, Amdanga Factory
                      </div>
                    </div>
                  </div>
                </div>
                <div className="document-meta">
                  <div className="grid grid-cols-2 border-b border-black">
                    <div className="p-2 border-r border-black">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Quote Ref No.</span>
                      <strong className="text-xs font-black">{quotation.quote_number}</strong>
                    </div>
                    <div className="p-2">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Quote Date</span>
                      <span className="font-bold text-xs">{formatDate(quotation.date)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 border-b border-black">
                    <div className="p-2 border-r border-black">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Validity Period</span>
                      <span className="font-bold text-xs">{formatDate(quotation.valid_until)}</span>
                    </div>
                    <div className="p-2">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Freight Basis</span>
                      <span className="font-bold text-xs">{quotation.freight_terms}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2">
                    <div className="p-2 border-r border-black">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Laying Scope</span>
                      <span className="font-bold text-xs">{quotation.laying_terms}</span>
                    </div>
                    <div className="p-2">
                      <span className="text-[8.5px] text-black/70 block uppercase font-medium">Unloading</span>
                      <span className="font-bold text-xs">{quotation.unloading_terms}</span>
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
              {/* Total in words */}
              <div className="p-2 border-b border-black bg-white">
                <div className="flex justify-between items-center text-[7.5px] text-black/70 uppercase font-semibold">
                  <span>TOTAL ESTIMATE IN WORDS</span>
                  <span>(E &amp; O.E.)</span>
                </div>
                <p className="font-black text-[9.5px] tracking-wide uppercase mt-0.5">
                  {amountInWords(grandTotal)}
                </p>
              </div>

              <OrderTaxSummary lines={lines} />

              {/* Commercial Terms & Signatures */}
              <div className="grid grid-cols-12 bg-white min-h-[140px]">
                <div className="col-span-7 p-2.5 space-y-1 border-r border-black text-[8px] leading-snug flex flex-col justify-between">
                  <div>
                    <p className="font-bold text-[8.5px] uppercase">COMMERCIAL TERMS &amp; CONDITIONS:</p>
                    <ol className="list-decimal pl-3 space-y-0.5 text-black/90">
                      <li>Paver blocks manufactured as per IS 15658 standards with vibro-hydraulic compaction.</li>
                      <li>Prices quoted are valid for 15 days from issue date.</li>
                      <li>Delivery schedule: Within 3 to 7 working days upon receipt of booking advance.</li>
                      <li>Breakage allowance up to 1.5% is standard during transit and handling.</li>
                      <li>{company.jurisdiction || 'Subject to home jurisdiction.'}</li>
                    </ol>
                    {quotation.notes && (
                      <p className="mt-1 text-black/80"><span className="font-semibold">Special Terms: </span>{quotation.notes}</p>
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
                    <span>Client Confirmation / Order Acceptance:</span>
                    <div className="mt-4 border-b border-black/40 pb-1">Signature &amp; Date: </div>
                  </div>
                  <div className="pt-6 pb-1">
                    <p className="font-bold text-[9px] uppercase tracking-wider text-black border-t border-black pt-1">
                      FOR {company.name}
                    </p>
                    <p className="text-[7.5px] text-black/70">AUTHORISED MARKETING / SALES SIGNATORY</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-surface border-t border-outline-variant flex items-center justify-between no-print">
          <span className="text-xs text-outline">
            Official commercial proposal ready to print, email, or share with prospective clients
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
