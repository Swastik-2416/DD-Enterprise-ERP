import { useLocation, useNavigate } from 'react-router-dom'
import type { PurchaseOrderRecord } from '@/components/orders/PurchaseOrderPrintModal'
import type { OrderReturn } from '@/lib/purchaseFlow'
import { amountDue } from '@/lib/receivables'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ShoppingCart, Plus, Search, Eye, Filter,
  Loader2, ArrowRight, CheckCircle2,
  XCircle, Package, Printer, Trash2, Edit2, IndianRupee
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { SimplifiedPurchaseInvoiceForm } from './SimplifiedPurchaseInvoiceForm'
import { PurchaseInvoicePrintModal } from '@/components/invoices/PurchaseInvoicePrintModal'
import type { PurchaseInvoice, PurchaseInvoiceLine, Supplier, Item, DocumentStatus } from '@/types/database.types'

interface PurchaseInvoiceWithSupplier extends PurchaseInvoice {
  supplier: Supplier
}

interface PurchaseInvoiceLineWithItem extends PurchaseInvoiceLine {
  item: Item & { unit?: { symbol: string } }
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function usePurchaseInvoices(companyId: string) {
  return useQuery({
    queryKey: ['purchase_invoices', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('purchase_invoices')
        .select(`
          *,
          supplier:suppliers(id, name, gstin, phone, address, city, state)
        `)
        .eq('company_id', companyId)
        .order('date', { ascending: false })

      if (error) throw error
      return (data || []) as PurchaseInvoiceWithSupplier[]
    },
    enabled: !!companyId,
  })
}

function usePurchaseInvoiceLines(invoiceId: string | null) {
  return useQuery({
    queryKey: ['purchase_invoice_lines', invoiceId],
    queryFn: async () => {
      if (!invoiceId) return []
      const { data, error } = await supabase
        .from('purchase_invoice_lines')
        .select(`
          *,
          item:items(id, name, sku, type, unit:units(id, symbol))
        `)
        .eq('invoice_id', invoiceId)

      if (error) throw error
      return (data || []) as PurchaseInvoiceLineWithItem[]
    },
    enabled: !!invoiceId,
  })
}

function useSuppliers(companyId: string) {
  return useQuery({
    queryKey: ['suppliers_list', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('suppliers')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('name')

      if (error) throw error
      return (data || []) as Supplier[]
    },
    enabled: !!companyId,
  })
}

function useItems(companyId: string) {
  return useQuery({
    queryKey: ['items_for_purchase', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('items')
        .select(`
          *,
          unit:units(id, symbol)
        `)
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('name')

      if (error) throw error
      return (data || []) as (Item & { unit?: { symbol: string } })[]
    },
    enabled: !!companyId,
  })
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function PurchaseInvoicesPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedInvoice, setSelectedInvoice] = useState<PurchaseInvoiceWithSupplier | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const source = location.state as { companyId:string; order:PurchaseOrderRecord; current?:OrderReturn } | null
  const order = isManager && source?.companyId === companyId ? source?.order : undefined
  function closeForm() {
    if (order) navigate(location.pathname,{replace:true,state:null})
    setViewMode('list')
    setEditingInvoice(null)
  }
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list')
  const [editingInvoice, setEditingInvoice] = useState<PurchaseInvoiceWithSupplier | null>(null)
  const [printingInvoice, setPrintingInvoice] = useState<PurchaseInvoiceWithSupplier | null>(null)

  const { data: invoices = [], isLoading: invoicesLoading } = usePurchaseInvoices(companyId)
  const { data: suppliers = [] } = useSuppliers(companyId)
  const { data: items = [] } = useItems(companyId)

  // Selected invoice lines for detail modal
  const { data: selectedLines = [], isLoading: linesLoading } = usePurchaseInvoiceLines(
    selectedInvoice?.id || null
  )

  // Lines for printing
  const { data: printLines = [] } = usePurchaseInvoiceLines(
    printingInvoice?.id || null
  )

  // Lines for editing
  const { data: editingLines, isError: editFailed } = usePurchaseInvoiceLines(
    editingInvoice?.id || null
  )

  const filtered = invoices.filter(inv => {
    const q = search.toLowerCase()
    const matchSearch =
      inv.invoice_number.toLowerCase().includes(q) ||
      (inv.supplier_invoice_number?.toLowerCase() ?? '').includes(q) ||
      (inv.supplier?.name.toLowerCase() ?? '').includes(q) ||
      (inv.notes?.toLowerCase() ?? '').includes(q)
    const matchStatus = statusFilter === 'all' ? inv.status !== 'cancelled' : inv.status === statusFilter
    return matchSearch && matchStatus
  })

  const active = invoices.filter(inv => inv.status !== 'cancelled')
  const totalTaxable = active.reduce((s, i) => s + (Number(i.taxable_amount) || 0), 0)
  const totalTax = active.reduce(
    (s, i) => s + (Number(i.cgst_amount) || 0) + (Number(i.sgst_amount) || 0),
    0
  )
  const totalAmount = active.reduce((s, i) => s + (Number(i.total_amount) || 0), 0)

  // ─── Status Workflow Mutations ─────────────────────────────────────────────

  const updateStatusMutation = useMutation({
    mutationFn: async ({
      invoiceId,
      newStatus,
    }: {
      invoiceId: string
      newStatus: DocumentStatus
    }) => {
      const updateData: any = {
        status: newStatus,
        updated_at: new Date().toISOString(),
      }
      if (newStatus === 'approved') {
        updateData.approved_by = userId
      }

      const { data, error } = await (supabase.from('purchase_invoices') as any)
        .update(updateData)
        .eq('id', invoiceId)
        .eq('status',newStatus === 'approved' ? 'submitted' : 'draft')
        .eq('updated_at',selectedInvoice?.updated_at)
        .select('updated_at').single()

      if (error) throw error
      return data.updated_at
    },
    onSuccess: (version, vars) => {
      queryClient.invalidateQueries({ queryKey: ['purchase_invoices', companyId] })
      if (selectedInvoice && selectedInvoice.id === vars.invoiceId) {
        setSelectedInvoice(prev => (prev ? { ...prev, updated_at:version, status: vars.newStatus } : null))
      }
      toast.success(`Invoice status updated to ${vars.newStatus}`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update invoice status')
    },
  })

  const billAction = useMutation({
      mutationFn: async ({invoice,next}: {invoice:PurchaseInvoiceWithSupplier; next:'posted'|'cancelled'}) => {
        const { error } = await (supabase as any).rpc('change_purchase_invoice_status', {
          target: invoice.id, expected: invoice.status, next_status: next, version: invoice.updated_at,
        })
        if (error) throw error
      },
      onSuccess: (_, {next}) => {
        setSelectedInvoice(null)
        queryClient.invalidateQueries()
        toast.success(next === 'posted' ? 'Bill posted and stock updated' : 'Bill removed from active invoices')
      },
      onError: (err: Error) => {
        toast.error(err.message)
        queryClient.invalidateQueries({queryKey:['purchase_invoices',companyId]})
      },
    })
  function deleteBill(invoice: PurchaseInvoiceWithSupplier) {
    if (invoice.paid_amount) return toast.error('Cancel linked vendor payments first.')
    const reversal = invoice.status === 'posted' ? ' This reverses the stock received.' : ''
    if (confirm(`Delete ${invoice.invoice_number}?${reversal} The bill will remain in Cancelled for your records.`)) {
      billAction.mutate({invoice,next:'cancelled'})
    }
  }

  // If in create or edit form view mode
  if (viewMode === 'form' || order) {
    if ((order && invoicesLoading) || (editingInvoice && !editingLines)) return <p role="status">
      {editFailed ? 'Unable to load the bill.' : 'Loading bill…'} <button className="doc-action" onClick={closeForm}>Back</button>
    </p>
    return (
      <SimplifiedPurchaseInvoiceForm
        companyId={companyId}
        userId={userId}
        existingInvoiceCount={invoices.length}
        suppliers={suppliers}
        items={items}
        editingInvoice={editingInvoice}
        existingLines={editingLines}
        order={order} returned={source?.current}
        onBack={closeForm}
        onSuccess={(savedInv, _, autoPrint) => {
          closeForm()
          queryClient.invalidateQueries({queryKey:['purchase_order_returns',companyId]})
          queryClient.invalidateQueries({ queryKey: ['purchase_invoices', companyId] })
          queryClient.invalidateQueries({ queryKey: ['items', companyId] })
          queryClient.invalidateQueries({ queryKey: ['items_for_purchase', companyId] })
          queryClient.invalidateQueries({ queryKey: ['suppliers_list', companyId] })
          if (autoPrint) {
            setPrintingInvoice(savedInv as PurchaseInvoiceWithSupplier)
          }
        }}
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Invoices"
        subtitle="Manage vendor bills, inward raw material consignments, and GST Input Tax Credit (ITC)"
        action={
          isManager
            ? {
                label: 'New Purchase Invoice',
                icon: Plus,
                onClick: () => {
                  setEditingInvoice(null)
                  setViewMode('form')
                },
              }
            : undefined
        }
      />

      {/* Summary KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Total Taxable Value"
          value={totalTaxable}
          category="Procurement"
          subtitle={`${active.length} Total Bills Inward`}
          prefix="₹"
          icon={ShoppingCart}
          accentColor="primary"
          formatValue={true}
        />
        <KpiCard
          title="Total GST (CGST + SGST)"
          value={totalTax}
          category="Input Tax Credit"
          subtitle="Eligible ITC for Tax Offset"
          prefix="₹"
          icon={Package}
          accentColor="blue"
          formatValue={true}
        />
        <KpiCard
          title="Total Inward Purchase Value"
          value={totalAmount}
          category="Gross Purchases"
          subtitle="All Recorded Material Purchases"
          prefix="₹"
          icon={IndianRupee}
          accentColor="emerald"
          formatValue={true}
        />
      </div>

      {/* Filters bar */}
      <div className="bg-surface border border-outline-variant rounded-xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search by invoice #, vendor, or items..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <Filter className="h-4 w-4 text-outline shrink-0" />
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter purchase invoices by status"
            className="w-full md:w-44 px-3 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="all">Active ({active.length})</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="approved">Approved</option>
            <option value="posted">Posted (Stock In)</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-xs">
        {invoicesLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title={search ? 'No purchase invoices match your search' : 'No purchase bills recorded yet'}
            description="Create your first purchase invoice to record incoming raw material supplies and update factory inventory."
            action={
              isManager
                ? {
                    label: 'Record First Purchase Bill',
                    onClick: () => {
                      setEditingInvoice(null)
                      setViewMode('form')
                    },
                  }
                : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4">Vendor Bill #</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">CGST + SGST</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filtered.map(inv => (
                  <tr key={inv.id} className="hover:bg-background/50 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-primary">
                      {inv.invoice_number}
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                      {formatDate(inv.date)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-on-surface">
                        {inv.supplier?.name ?? 'Unknown Vendor'}
                      </div>
                      <div className="text-xs text-outline font-mono">
                        {inv.supplier?.gstin || 'Unregistered'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-on-surface-variant font-mono text-xs">
                      {inv.supplier_invoice_number || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-on-surface-variant">
                      {formatCurrency(inv.taxable_amount)}
                    </td>
                    <td className="py-3 px-4 text-right text-on-surface-variant">
                      {formatCurrency(inv.cgst_amount + inv.sgst_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-on-surface">
                      {formatCurrency(inv.total_amount)}
                      {!!inv.paid_amount && (
                        <div className="text-xs font-medium text-on-surface-variant">
                          {amountDue(inv) ? `Due ${formatCurrency(amountDue(inv))}` : 'Paid in full'}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex flex-wrap items-center gap-1.5 justify-center">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 px-2.5 py-1.5 rounded-lg transition-colors"
                          title="View Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintingInvoice(inv)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1.5 rounded-lg transition-colors"
                          title="Print Voucher (A4)"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          Print
                        </button>
                        {isManager && inv.status !== 'cancelled' && (
                          <button type="button" onClick={() => deleteBill(inv)}
                            disabled={billAction.isPending}
                            className="inline-flex items-center gap-1 text-xs font-medium text-error px-2 py-1.5 rounded-lg hover:bg-error-container/20">
                            <Trash2 className="h-3.5 w-3.5" />Delete
                          </button>
                        )}
                        {isManager && (inv.status === 'draft' || inv.status === 'submitted') && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInvoice(inv)
                              setViewMode('form')
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-on-surface-variant hover:text-on-surface bg-surface border border-outline-variant hover:bg-background px-2 py-1.5 rounded-lg transition-colors"
                            title="Edit Bill"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoice Detail Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-surface rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto border border-outline-variant my-8">
            <div className="p-6 border-b border-outline-variant flex items-center justify-between sticky top-0 bg-surface z-10">
              <div>
                <h3 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <span>{selectedInvoice.invoice_number}</span>
                  <StatusBadge status={selectedInvoice.status} />
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Dated: {formatDate(selectedInvoice.date)} · Due:{' '}
                  {selectedInvoice.due_date ? formatDate(selectedInvoice.due_date) : 'Immediate'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInvoice(null)}
                className="text-outline hover:text-on-surface text-xl font-bold p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Supplier Info */}
              <div className="bg-background rounded-xl p-4 border border-outline-variant">
                <div className="text-xs uppercase font-bold tracking-wider text-outline mb-2">
                  Vendor Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                  <div>
                    <div className="font-semibold text-on-surface">
                      {selectedInvoice.supplier?.name || 'Unknown'}
                    </div>
                    <div className="text-xs text-outline">
                      {selectedInvoice.supplier?.address ? `${selectedInvoice.supplier.address}, ` : ''}
                      {selectedInvoice.supplier?.city}
                      {selectedInvoice.supplier?.state ? `, ${selectedInvoice.supplier.state}` : ''}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <div className="text-xs text-on-surface-variant font-mono">
                      GSTIN: {selectedInvoice.supplier?.gstin || 'Unregistered'}
                    </div>
                    <div className="text-xs text-outline">
                      Phone: {selectedInvoice.supplier?.phone || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Items Breakdown Table */}
              <div className="space-y-2">
                <div className="text-xs uppercase font-bold tracking-wider text-outline">
                  Purchased Items ({selectedLines.length})
                </div>

                {linesLoading ? (
                  <div className="py-8 flex items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                ) : selectedLines.length === 0 ? (
                  <div className="p-4 text-center text-xs text-outline border border-outline-variant rounded-lg">
                    No line item details found for this bill.
                  </div>
                ) : (
                  <div className="border border-outline-variant rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-background border-b border-outline-variant font-semibold text-on-surface-variant">
                        <tr>
                          <th className="py-2.5 px-3">Item / Description</th>
                          <th className="py-2.5 px-3">SKU</th>
                          <th className="py-2.5 px-3 text-right">Qty</th>
                          <th className="py-2.5 px-3 text-right">Rate</th>
                          <th className="py-2.5 px-3 text-right">Taxable</th>
                          <th className="py-2.5 px-3 text-right">GST %</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/60">
                        {selectedLines.map(line => (
                          <tr key={line.id} className="hover:bg-background/40">
                            <td className="py-2.5 px-3 font-medium text-on-surface">
                              {line.item?.name || 'Raw Material'}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-outline">
                              {line.item?.sku || '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium">
                              {line.qty} {line.item?.unit?.symbol || ''}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              {formatCurrency(line.rate)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-on-surface">
                              {formatCurrency(line.taxable_amount)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-outline">
                              {line.gst_rate}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-on-surface">
                              {formatCurrency(line.line_total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Financial Totals */}
              <div className="bg-surface border border-outline-variant rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between text-on-surface-variant">
                  <span>Vendor Ref Bill No:</span>
                  <span className="font-mono font-medium text-on-surface">
                    {selectedInvoice.supplier_invoice_number || 'N/A'}
                  </span>
                </div>
                {selectedInvoice.notes && (() => {
                  // Parse JSON metadata stored in notes field
                  let meta: Record<string, string> | null = null
                  try {
                    if (selectedInvoice.notes.startsWith('{') && selectedInvoice.notes.endsWith('}'))
                      meta = JSON.parse(selectedInvoice.notes)
                  } catch { /* plain text */ }

                  if (meta) {
                    const rows = [
                      meta.payment_type   ? { label: 'Payment Type',      val: meta.payment_type }   : null,
                      meta.place_of_supply? { label: 'Place of Supply',   val: meta.place_of_supply } : null,
                      meta.delivery_mode  ? { label: 'Delivery Mode',     val: meta.delivery_mode }  : null,
                      meta.vehicle_no     ? { label: 'Vehicle No.',       val: meta.vehicle_no }     : null,
                      meta.ship_to        ? { label: 'Ship To',           val: meta.ship_to }        : null,
                      meta.invoice_type   ? { label: 'Invoice Type',      val: meta.invoice_type }   : null,
                      meta.remarks        ? { label: 'Remarks',           val: meta.remarks }        : null,
                      meta.terms_detail   ? { label: 'Terms',             val: meta.terms_detail }   : null,
                      meta.display_notes  ? { label: 'Notes',             val: meta.display_notes }  : null,
                    ].filter(Boolean) as { label: string; val: string }[]

                    return rows.length > 0 ? (
                      <>
                        {rows.map(r => (
                          <div key={r.label} className="flex justify-between gap-4 text-on-surface-variant">
                            <span className="shrink-0">{r.label}:</span>
                            <span className="text-on-surface font-medium text-right">{r.val}</span>
                          </div>
                        ))}
                      </>
                    ) : null
                  }

                  // Plain text notes — show as-is
                  return (
                    <div className="flex justify-between text-on-surface-variant">
                      <span>Notes:</span>
                      <span className="text-on-surface font-medium text-right">{selectedInvoice.notes}</span>
                    </div>
                  )
                })()}
                <div className="h-px bg-outline-variant/60 my-2" />
                <div className="flex justify-between text-on-surface-variant">
                  <span>Taxable Value:</span>
                  <span className="font-medium text-on-surface">
                    {formatCurrency(selectedInvoice.taxable_amount)}
                  </span>
                </div>
                <div className="flex justify-between text-on-surface-variant">
                  <span>CGST (Intra-state 50%):</span>
                  <span className="text-on-surface">
                    {formatCurrency(selectedInvoice.cgst_amount)}
                  </span>
                </div>
                <div className="flex justify-between text-on-surface-variant">
                  <span>SGST (Intra-state 50%):</span>
                  <span className="text-on-surface">
                    {formatCurrency(selectedInvoice.sgst_amount)}
                  </span>
                </div>
                <div className="h-px bg-outline-variant/60 my-2" />
                <div className="flex justify-between text-base font-bold text-on-surface">
                  <span>Grand Total (Bill Value):</span>
                  <span className="text-primary">
                    {formatCurrency(selectedInvoice.total_amount)}
                  </span>
                </div>
              </div>

              {/* Workflow Actions */}
              {isManager && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant">
                  <div className="flex items-center gap-2">
                    {selectedInvoice.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateStatusMutation.mutate({
                            invoiceId: selectedInvoice.id,
                            newStatus: 'submitted',
                          })
                        }
                        disabled={updateStatusMutation.isPending}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        Submit for Approval
                      </button>
                    )}

                    {selectedInvoice.status === 'submitted' && (
                      <button
                        type="button"
                        onClick={() =>
                          updateStatusMutation.mutate({
                            invoiceId: selectedInvoice.id,
                            newStatus: 'approved',
                          })
                        }
                        disabled={updateStatusMutation.isPending}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Bill
                      </button>
                    )}

                    {selectedInvoice.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => billAction.mutate({invoice:selectedInvoice,next:'posted'})}
                        disabled={billAction.isPending}
                        className="px-4 py-2 bg-primary hover:bg-primary/90 text-white text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5"
                      >
                        {billAction.isPending ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Posting & Updating Stock...
                          </>
                        ) : (
                          <>
                            <Package className="h-3.5 w-3.5" />
                            Post Bill & Update Stock
                          </>
                        )}
                      </button>
                    )}

                    {selectedInvoice.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => deleteBill(selectedInvoice)}
                        disabled={billAction.isPending}
                        className="px-3 py-2 text-xs font-semibold text-red-600 border border-red-200 rounded-lg hover:bg-red-50 flex items-center gap-1.5"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Delete Bill
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPrintingInvoice(selectedInvoice)}
                      className="px-3.5 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg flex items-center gap-1.5 transition-colors"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print Voucher
                    </button>

                    {isManager && (selectedInvoice.status === 'draft' || selectedInvoice.status === 'submitted') && (
                      <button
                        type="button"
                        onClick={() => {
                          const inv = selectedInvoice
                          setSelectedInvoice(null)
                          setEditingInvoice(inv)
                          setViewMode('form')
                        }}
                        className="px-3.5 py-2 text-xs font-semibold text-on-surface-variant bg-surface border border-outline-variant hover:bg-background rounded-lg flex items-center gap-1.5 transition-colors"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        Edit Bill
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedInvoice(null)}
                    className="px-4 py-2 border border-outline-variant text-on-surface-variant text-xs font-semibold rounded-lg hover:bg-background"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Print Voucher Modal */}
      {printingInvoice && (
        <PurchaseInvoicePrintModal
          invoice={printingInvoice}
          lines={printLines}
          onClose={() => setPrintingInvoice(null)}
        />
      )}
    </div>
  )
}
