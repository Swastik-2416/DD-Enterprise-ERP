import { PrintBrand } from '@/components/print/PrintBrand'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3, Printer, FileText, ShieldCheck,
  FileSpreadsheet
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { downloadCsv, fiscalRange } from '@/lib/reports'
import { currentFYYear, formatCurrency, formatDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import type { Invoice, PurchaseInvoice, Customer, Supplier } from '@/types/database.types'

interface SalesWithCustomer extends Invoice {
  customer?: Customer
}

interface PurchaseWithSupplier extends PurchaseInvoice {
  supplier?: Supplier
}

async function postedInvoices<T>(
  table: 'invoices' | 'purchase_invoices', companyId: string, from: string, to: string
) {
  const fields = table === 'invoices'
    ? '*, customer:customers(id, name, gstin)'
    : '*, supplier:suppliers(id, name, gstin)'
  const rows: T[] = []
  // Yearly reports can exceed the Supabase response limit.
  for (;;) {
    const { data, error } = await supabase.from(table).select(fields)
      .eq('company_id', companyId)
      .eq('status', 'posted')
      .gte('date', from)
      .lte('date', to)
      .order('date', { ascending: false })
      .order('id')
      .range(rows.length, rows.length + 499)
    if (error) throw error
    rows.push(...data as T[])
    if (data.length < 500) return rows
  }
}

export function GstReportPage() {
  const { user } = useAuth()
  const companyId = user?.company_id || ''

  const [period, setPeriod] = useState('Monthly')
  const currentYear = currentFYYear()
  const [year, setYear] = useState(currentYear)
  const [month, setMonth] = useState(() => (new Date().getMonth() + 9) % 12)
  const quarter = Math.floor(month / 3)
  const [custom, setCustom] = useState(() => fiscalRange(year, month, 1))
  const [from, to] = period === 'Date range' ? custom
    : period === 'Yearly' ? fiscalRange(year, 0, 12)
    : period === 'Quarterly' ? fiscalRange(year, quarter * 3, 3)
    : fiscalRange(year, month, 1)
  const valid = !!from && !!to && from <= to
  const field = 'block mt-1 w-full min-w-0 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface focus:ring-2 focus:ring-primary'

  // ─── Live Queries ─────────────────────────────────────────────────────────

  const { data: postedSales = [], isLoading: salesLoading, isError: salesError } = useQuery({
    queryKey: ['gst_sales', companyId, from, to],
    queryFn: () => postedInvoices<SalesWithCustomer>('invoices', companyId, from, to),
    enabled: !!companyId && valid,
  })

  const { data: postedPurchases = [], isLoading: purchasesLoading, isError: purchasesError } = useQuery({
    queryKey: ['gst_purchases', companyId, from, to],
    queryFn: () => postedInvoices<PurchaseWithSupplier>('purchase_invoices', companyId, from, to),
    enabled: !!companyId && valid,
  })

  // Sales (Outward)
  const totalSalesTaxable = postedSales.reduce((s, i) => s + (Number(i.taxable_amount) || 0), 0)
  const outputCgst = postedSales.reduce((s, i) => s + (Number(i.cgst_amount) || 0), 0)
  const outputSgst = postedSales.reduce((s, i) => s + (Number(i.sgst_amount) || 0), 0)
  const totalOutputGst = outputCgst + outputSgst

  // Purchases (Inward ITC)
  const totalPurchaseTaxable = postedPurchases.reduce(
    (s, i) => s + (Number(i.taxable_amount) || 0),
    0
  )
  const inputCgst = postedPurchases.reduce((s, i) => s + (Number(i.cgst_amount) || 0), 0)
  const inputSgst = postedPurchases.reduce((s, i) => s + (Number(i.sgst_amount) || 0), 0)
  const totalInputItc = inputCgst + inputSgst

  // Net Payable
  const netCgstPayable = Math.max(0, outputCgst - inputCgst)
  const netSgstPayable = Math.max(0, outputSgst - inputSgst)
  const netTotalPayable = netCgstPayable + netSgstPayable

  const failed = salesError || purchasesError
  const ready = valid && !!companyId && !failed && !salesLoading && !purchasesLoading
  const exportCsv = () => {
    downloadCsv(`GST_${from}_to_${to}.csv`, [
      ['GSTR-1 OUTWARD SUPPLIES (SALES)'],
      ['Invoice Number', 'Date', 'Customer', 'GSTIN', 'Type', 'Taxable Value', 'CGST', 'SGST', 'Total'],
      ...postedSales.map(s => [s.invoice_number, s.date, s.customer?.name, s.customer?.gstin,
        s.type, s.taxable_amount, s.cgst_amount, s.sgst_amount, s.total_amount]),
      [],
      ['GSTR-3B INWARD SUPPLIES (PURCHASES / ITC)'],
      ['Bill Number', 'Date', 'Vendor', 'Vendor GSTIN', 'Vendor Ref Bill', 'Taxable Value', 'Input CGST', 'Input SGST', 'Total'],
      ...postedPurchases.map(p => [p.invoice_number, p.date, p.supplier?.name, p.supplier?.gstin,
        p.supplier_invoice_number, p.taxable_amount, p.cgst_amount, p.sgst_amount, p.total_amount]),
    ])
    toast.success('GST report downloaded as CSV')
  }

  return (
    <div data-report="GstReport" className="space-y-6">
      <div className="hidden print:block"><PrintBrand title="GST summary" detail={`${formatDate(from)} to ${formatDate(to)}`} /></div>
      <div className="print:hidden"><PageHeader
        title="GST Summary & Returns (GSTR-1 / 3B)"
        subtitle="Intra-state CGST & SGST reconciliation, Input Tax Credit (ITC) ledger & net tax liability"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              disabled={!ready}
              onClick={exportCsv}
              className="disabled:opacity-50 inline-flex items-center gap-1.5 px-3 py-2 border border-outline-variant bg-surface text-on-surface-variant text-xs font-semibold rounded-lg hover:bg-background transition-colors"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              Export CSV
            </button>
            <button
              type="button"
              disabled={!ready}
              onClick={() => window.print()}
              className="disabled:opacity-50 inline-flex items-center gap-1.5 px-3 py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors shadow-2xs"
            >
              <Printer className="h-4 w-4" />
              Print summary
            </button>
          </div>
        }
      /></div>

      <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-outline-variant bg-surface p-4 text-xs font-medium print:hidden">
        <label>Period
          <select className={field} value={period} onChange={e => setPeriod(e.target.value)}>
            {['Monthly', 'Quarterly', 'Yearly', 'Date range'].map(p => <option key={p}>{p}</option>)}
          </select>
        </label>
        {period === 'Date range' ? (
          <>
            <label className="min-w-0">From
              <input type="date" className={field} value={from} max={to} onChange={e => setCustom([e.target.value, to])} />
            </label>
            <label className="min-w-0">To
              <input type="date" className={field} value={to} min={from} onChange={e => setCustom([from, e.target.value])} />
            </label>
          </>
        ) : (
          <label>Financial year
            <select className={field} value={year} onChange={e => setYear(Number(e.target.value))}>
              {Array.from({ length: currentYear - 2017 + 1 }, (_, i) => currentYear - i).map(y =>
                <option key={y} value={y}>{y}–{y + 1}</option>)}
            </select>
          </label>
        )}
        {period === 'Monthly' && (
          <label>Month
            <select className={field} value={month} onChange={e => setMonth(Number(e.target.value))}>
              {['April','May','June','July','August','September','October','November','December','January','February','March']
                .map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>
        )}
        {period === 'Quarterly' && (
          <label>Quarter
            <select className={field} value={quarter} onChange={e => setMonth(Number(e.target.value) * 3)}>
              {['Q1 · Apr–Jun', 'Q2 · Jul–Sep', 'Q3 · Oct–Dec', 'Q4 · Jan–Mar']
                .map((name, i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>
        )}
      </div>

      {!ready ? (
        <p role="status" className="text-sm text-on-surface-variant">
          {!from || !to ? 'Select both dates.' : !valid ? 'The end date must be on or after the start date.'
            : failed ? 'Could not load the GST report. Please retry.' : 'Loading GST report…'}
        </p>
      ) : <>
      {/* Tax Position Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-slate-900 rounded-2xl p-6 text-white shadow-ambient">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-blue-200 text-xs font-semibold uppercase tracking-wider">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              {formatDate(from)} – {formatDate(to)}
            </div>
            <div className="text-3xl font-extrabold mt-1 tracking-tight">
              {formatCurrency(netTotalPayable)}
            </div>
            <p className="text-sm text-blue-100/80 mt-1">
              Net Tax Payable after full Input Tax Credit (ITC) set-off
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t md:border-t-0 md:border-l border-white/20 pt-4 md:pt-0 md:pl-6 text-sm">
            <div>
              <div className="text-xs text-blue-200">Net CGST Payable</div>
              <div className="text-lg font-bold">{formatCurrency(netCgstPayable)}</div>
            </div>
            <div>
              <div className="text-xs text-blue-200">Net SGST Payable</div>
              <div className="text-lg font-bold">{formatCurrency(netSgstPayable)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Step Reconciliation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Output Tax */}
        <KpiCard
          title="Output Tax Liability"
          category="1. Tax Collected"
          badge="GSTR-1"
          numericValue={totalOutputGst}
          prefix="₹"
          subtitle={`On taxable sales of ${formatCurrency(totalSalesTaxable)} (${postedSales.length} bills)`}
          icon={FileText}
          color="indigo"
        >
          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>CGST (9%):</span>
              <span className="font-semibold text-slate-900">{formatCurrency(outputCgst)}</span>
            </div>
            <div className="flex justify-between">
              <span>SGST (9%):</span>
              <span className="font-semibold text-slate-900">{formatCurrency(outputSgst)}</span>
            </div>
          </div>
        </KpiCard>

        {/* Input Tax Credit */}
        <KpiCard
          title="Input Tax Credit (ITC)"
          category="2. Tax Credit"
          badge="GSTR-2B / 3B"
          numericValue={totalInputItc}
          prefix="₹"
          subtitle={`On taxable inward of ${formatCurrency(totalPurchaseTaxable)} (${postedPurchases.length} bills)`}
          icon={ShieldCheck}
          color="green"
        >
          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Input CGST:</span>
              <span className="font-semibold text-slate-900">{formatCurrency(inputCgst)}</span>
            </div>
            <div className="flex justify-between">
              <span>Input SGST:</span>
              <span className="font-semibold text-slate-900">{formatCurrency(inputSgst)}</span>
            </div>
          </div>
        </KpiCard>

        {/* Net Tax to Pay */}
        <KpiCard
          title="Net Cash Ledger Balance"
          category="3. Payable Due"
          badge="Form PMT-06"
          numericValue={netTotalPayable}
          prefix="₹"
          subtitle="For the selected period"
          icon={BarChart3}
          color="amber"
        >
          <div className="mt-2 pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Tax saved via ITC:</span>
              <span className="font-semibold text-emerald-600">{formatCurrency(totalInputItc)}</span>
            </div>
            <div className="flex justify-between">
              <span>Actual cash outflow:</span>
              <span className="font-semibold text-slate-900">{formatCurrency(netTotalPayable)}</span>
            </div>
          </div>
        </KpiCard>
      </div>

      {/* GSTR-1 Outward Supplies Table */}
      <div className="bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-outline-variant bg-background/50 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              Outward Supplies Register (Sales / GSTR-1)
            </h3>
            <p className="text-xs text-outline">
              All posted tax invoices and registered recipients ({postedSales.length} records)
            </p>
          </div>
          <span className="text-xs font-medium text-on-surface-variant font-mono">
            HSN: 6810 (18% GST)
          </span>
        </div>

        {postedSales.length === 0 ? (
          <div className="p-8 text-center text-outline text-xs">
            No posted sales invoices found in this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer & GSTIN</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-right">Taxable Value</th>
                  <th className="py-3 px-4 text-right">CGST (9%)</th>
                  <th className="py-3 px-4 text-right">SGST (9%)</th>
                  <th className="py-3 px-4 text-right">Invoice Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {postedSales.map(inv => (
                  <tr key={inv.id} className="hover:bg-background/50">
                    <td className="py-3 px-4 font-mono font-medium text-primary">
                      {inv.invoice_number}
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                      {formatDate(inv.date)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-on-surface">{inv.customer?.name}</div>
                      <div className="text-xs text-outline font-mono">
                        {inv.customer?.gstin || 'Unregistered'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={cn(
                          'text-xs font-semibold px-2 py-0.5 rounded-full uppercase',
                          inv.type === 'gst'
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-surface-container text-on-surface-variant'
                        )}
                      >
                        {inv.type === 'gst' ? 'B2B GST' : inv.type}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-medium">
                      {formatCurrency(inv.taxable_amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-on-surface-variant">
                      {formatCurrency(inv.cgst_amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-on-surface-variant">
                      {formatCurrency(inv.sgst_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-on-surface">
                      {formatCurrency(inv.total_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* GSTR-3B Inward Supplies Table */}
      <div className="bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-xs">
        <div className="px-6 py-4 border-b border-outline-variant bg-background/50 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-on-surface">
              Inward Supplies Eligible for ITC (Purchases / GSTR-3B)
            </h3>
            <p className="text-xs text-outline">
              Eligible input tax credit on raw materials ({postedPurchases.length} records)
            </p>
          </div>
          <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2 py-1 rounded">
            100% Eligible ITC
          </span>
        </div>

        {postedPurchases.length === 0 ? (
          <div className="p-8 text-center text-outline text-xs">
            No posted purchase bills found in this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Purchase Bill #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Vendor & GSTIN</th>
                  <th className="py-3 px-4">Vendor Bill Ref</th>
                  <th className="py-3 px-4 text-right">Taxable Value</th>
                  <th className="py-3 px-4 text-right">Input CGST</th>
                  <th className="py-3 px-4 text-right">Input SGST</th>
                  <th className="py-3 px-4 text-right">Bill Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {postedPurchases.map(inv => (
                  <tr key={inv.id} className="hover:bg-background/50">
                    <td className="py-3 px-4 font-mono font-medium text-primary">
                      {inv.invoice_number}
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                      {formatDate(inv.date)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-on-surface">{inv.supplier?.name}</div>
                      <div className="text-xs text-outline font-mono">
                        {inv.supplier?.gstin || 'Unregistered'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-outline">
                      {inv.supplier_invoice_number || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-medium">
                      {formatCurrency(inv.taxable_amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-600 font-medium">
                      {formatCurrency(inv.cgst_amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-600 font-medium">
                      {formatCurrency(inv.sgst_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-on-surface">
                      {formatCurrency(inv.total_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>}
    </div>
  )
}
