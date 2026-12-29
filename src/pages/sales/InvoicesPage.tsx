import { amountDue, netSale } from '@/lib/receivables'
import { Link } from 'react-router-dom'
import { available, type Bill } from '@/lib/workflows'
import type { DeliveryChallanRecord } from '@/types/transport.types'
import type { QuotationRecord } from '@/types/sales.types'
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ShoppingBag, Plus, Search, Eye, Filter, Printer,
  FileText, Trash2, X, Check, Loader2, ArrowRight,
  CheckCircle2, XCircle, Package, Sparkles, Building2, MapPin,
  TrendingUp, IndianRupee, CreditCard, Edit3
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { DDInvoicePrintModal } from '@/components/invoices/DDInvoicePrintModal'
import { formatCurrency, formatDate, amountInWords } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import { DEFAULT_WAREHOUSE_ID, GST_RATES } from '@/lib/constants'
import type { Invoice, InvoiceLine, Customer, Item, DocumentStatus, InvoiceType } from '@/types/database.types'

interface InvoiceWithCustomer extends Invoice {
  allocations?: Bill['allocations']
  customer: Customer
}

interface InvoiceLineWithItem extends InvoiceLine {
  item: Item & { unit?: { symbol: string } }
}

interface SalesInvoiceFormLine {
  id: string
  item_id: string
  description: string
  qty: number | ''
  rate: number | ''
  gst_rate: number
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

export function useInvoices(companyId: string) {
  return useQuery({
    queryKey: ['sales_invoices', companyId],
    staleTime: 0,
    refetchInterval: 12000,
    queryFn: async () => {
      const invoices: InvoiceWithCustomer[] = []
      for (;;) {
        const { data, error } = await supabase.from('invoices')
          .select('*,customer:customers(id, name, gstin, phone, address, city, state)')
          .eq('company_id', companyId)
          .order('date', { ascending: false }).order('id')
          .range(invoices.length,invoices.length + 499)
        if (error) throw error
        invoices.push(...data as InvoiceWithCustomer[])
        if (data.length < 500) return invoices
      }
    },
    enabled: !!companyId,
  })
}

export function useInvoiceLines(invoiceId: string | null) {
  return useQuery({
    queryKey: ['invoice_lines', invoiceId],
    queryFn: async () => {
      if (!invoiceId) return []
      const { data, error } = await supabase
        .from('invoice_lines')
        .select(`
          *,
          item:items(id, name, sku, type, unit:units(id, symbol))
        `)
        .eq('invoice_id', invoiceId)

      if (error) throw error
      return (data || []) as InvoiceLineWithItem[]
    },
    enabled: !!invoiceId,
  })
}

function useCustomers(companyId: string) {
  return useQuery({
    queryKey: ['customers_list', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('name')

      if (error) throw error
      return (data || []) as Customer[]
    },
    enabled: !!companyId,
  })
}

function useItems(companyId: string) {
  return useQuery({
    queryKey: ['items_for_sales', companyId],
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

export function InvoicesPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceWithCustomer | null>(null)
  const [editingInvoice, setEditingInvoice] = useState<InvoiceWithCustomer | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)

  const { data: invoices = [], isLoading: invoicesLoading } = useInvoices(companyId)
  const { data: customers = [] } = useCustomers(companyId)
  const { data: items = [] } = useItems(companyId)

  const { data: selectedLines = [], isLoading: linesLoading } = useInvoiceLines(
    selectedInvoice?.id || null
  )

  // Regular sales/tax invoices only (Proforma invoices are now handled in dedicated section)
  const taxInvoices = invoices.filter(inv => inv.type !== 'proforma')

  const filtered = taxInvoices.filter(inv => {
    const q = search.toLowerCase()
    const matchSearch =
      inv.invoice_number.toLowerCase().includes(q) ||
      (inv.customer?.name.toLowerCase() ?? '').includes(q) ||
      (inv.notes?.toLowerCase() ?? '').includes(q)
    const matchType = typeFilter === 'all' || inv.type === typeFilter
    const matchStatus = statusFilter === 'all' || inv.status === statusFilter
    return matchSearch && matchType && matchStatus
  })

  // Aggregates for genuine tax invoices
  const totalSales = taxInvoices.reduce((s, i) => s + (Number(i.total_amount) || 0), 0)
  const totalCollected = taxInvoices.reduce((s, i) => s + (Number(i.paid_amount) || 0), 0)
  const totalOutstanding = taxInvoices.reduce((sum, i) => sum + amountDue(i), 0)
  const totalOutputGst = taxInvoices.reduce(
    (s, i) => s + (Number(i.cgst_amount) || 0) + (Number(i.sgst_amount) || 0),
    0
  )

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

      const { error } = await (supabase.from('invoices') as any)
        .update(updateData)
        .eq('id', invoiceId)

      if (error) throw error
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
      if (selectedInvoice && selectedInvoice.id === vars.invoiceId) {
        setSelectedInvoice(prev => (prev ? { ...prev, status: vars.newStatus } : null))
      }
      toast.success(`Invoice status updated to ${vars.newStatus}`)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update invoice status')
    },
  })

  // Post Invoice: updates status to 'posted' AND deducts finished goods from warehouse
  const postInvoiceMutation = useMutation({
    mutationFn: async (invoice: InvoiceWithCustomer) => {
      const { data: lines, error: lineErr } = await (supabase
        .from('invoice_lines') as any)
        .select('*')
        .eq('invoice_id', invoice.id)

      if (lineErr) throw lineErr
      if (!lines || lines.length === 0) {
        throw new Error('Cannot post invoice with no items')
      }

      // Mark posted
      const { error: postErr } = await (supabase.from('invoices') as any)
        .update({
          status: 'posted',
          updated_at: new Date().toISOString(),
        })
        .eq('id', invoice.id)

      if (postErr) throw postErr

      // Deduct stock for each item line
      for (const line of lines) {
        const qtyToDeduct = Number(line.qty) || 0
        if (qtyToDeduct <= 0) continue

        // Record stock movement (sale)
        await (supabase.from('stock_movements') as any).insert({
          company_id: companyId,
          item_id: line.item_id,
          warehouse_id: DEFAULT_WAREHOUSE_ID,
          movement_type: 'sale',
          qty: -qtyToDeduct,
          ref_doc_type: 'invoice',
          ref_doc_id: invoice.id,
          ref_doc_number: invoice.invoice_number,
          date: invoice.date,
          notes: `Sales invoice dispatch to ${invoice.customer?.name || 'Customer'} (${invoice.invoice_number})`,
          created_by: userId,
        })

        // Deduct from stock_balances
        const { data: curBal } = await (supabase.from('stock_balances') as any)
          .select('qty_on_hand')
          .eq('item_id', line.item_id)
          .eq('warehouse_id', DEFAULT_WAREHOUSE_ID)
          .single()

        if (curBal) {
          const newQty = Math.max(0, (Number(curBal.qty_on_hand) || 0) - qtyToDeduct)
          await (supabase.from('stock_balances') as any)
            .update({
              qty_on_hand: newQty,
              updated_at: new Date().toISOString(),
            })
            .eq('item_id', line.item_id)
            .eq('warehouse_id', DEFAULT_WAREHOUSE_ID)
        }
      }
    },
    onSuccess: (_, invoice) => {
      queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
      queryClient.invalidateQueries({ queryKey: ['stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['items', companyId] })
      queryClient.invalidateQueries({ queryKey: ['customer_outstanding', companyId] })
      if (selectedInvoice?.id === invoice.id) {
        setSelectedInvoice(prev => (prev ? { ...prev, status: 'posted' } : null))
      }
      toast.success('Invoice posted! Finished goods deducted from warehouse stock.')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to post sales invoice')
    },
  })

  // Cancel posted invoice: reverses stock deduction
  const cancelInvoiceMutation = useMutation({
    mutationFn: async (invoice: InvoiceWithCustomer) => {
      const wasPosted = invoice.status === 'posted'

      const { error: cancelErr } = await (supabase.from('invoices') as any)
        .update({
          status: 'cancelled',
          updated_at: new Date().toISOString(),
        })
        .eq('id', invoice.id)

      if (cancelErr) throw cancelErr

      if (wasPosted) {
        const { data: lines } = await (supabase
          .from('invoice_lines') as any)
          .select('*')
          .eq('invoice_id', invoice.id)

        if (lines) {
          for (const line of lines) {
            const qtyToAdd = Number(line.qty) || 0

            // Reversing stock movement
            await (supabase.from('stock_movements') as any).insert({
              company_id: companyId,
              item_id: line.item_id,
              warehouse_id: DEFAULT_WAREHOUSE_ID,
              movement_type: 'adjustment',
              qty: qtyToAdd,
              ref_doc_type: 'invoice',
              ref_doc_id: invoice.id,
              ref_doc_number: invoice.invoice_number,
              date: new Date().toISOString().split('T')[0],
              notes: `Cancelled sales invoice ${invoice.invoice_number} - stock restored`,
              created_by: userId,
            })

            const { data: curBal } = await (supabase.from('stock_balances') as any)
              .select('qty_on_hand')
              .eq('item_id', line.item_id)
              .eq('warehouse_id', DEFAULT_WAREHOUSE_ID)
              .single()

            if (curBal) {
              const newQty = (Number(curBal.qty_on_hand) || 0) + qtyToAdd
              await (supabase.from('stock_balances') as any)
                .update({
                  qty_on_hand: newQty,
                  updated_at: new Date().toISOString(),
                })
                .eq('item_id', line.item_id)
                .eq('warehouse_id', DEFAULT_WAREHOUSE_ID)
            }
          }
        }
      }
    },
    onSuccess: (_, invoice) => {
      queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
      queryClient.invalidateQueries({ queryKey: ['stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['customer_outstanding', companyId] })
      if (selectedInvoice?.id === invoice.id) {
        setSelectedInvoice(prev => (prev ? { ...prev, status: 'cancelled' } : null))
      }
      toast.success('Invoice cancelled' + (invoice.status === 'posted' ? ' and inventory restored' : ''))
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to cancel invoice')
    },
  })

  return (
    <div className="space-y-6">
      <PageHeader
        actions={<><Link className="doc-action" to="/sales/delivery-challans">Invoice from challans</Link><Link className="doc-action" to="/sales/credit-notes">Sales returns</Link></>}
        title="Sales Invoices"
        subtitle="Manage GST tax invoices, paver block dispatches, customer billing, and receivables"
        action={
          isManager
            ? {
                label: 'Create Invoice',
                icon: Plus,
                onClick: () => {
                  setEditingInvoice(null)
                  setShowCreateModal(true)
                },
              }
            : undefined
        }
      />

      {/* Summary KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
        <KpiCard
          title="Total Sales Invoiced"
          category="Gross Turnover"
          numericValue={totalSales}
          prefix="₹"
          value={formatCurrency(totalSales)}
          subtitle={`${invoices.length} invoices generated`}
          icon={TrendingUp}
          color="green"
        />
        <KpiCard
          title="Payment Received"
          category="Settled Collections"
          numericValue={totalCollected}
          prefix="₹"
          value={formatCurrency(totalCollected)}
          subtitle="Cleared via Bank/Cheque"
          icon={CreditCard}
          color="cyan"
        />
        <KpiCard
          title="Pending Receivables"
          category="Credit Outstanding"
          numericValue={totalOutstanding}
          prefix="₹"
          value={formatCurrency(totalOutstanding)}
          subtitle="Customer balance due"
          icon={IndianRupee}
          color="amber"
        />
        <KpiCard
          title="GST Output Liability"
          category="Tax Compliance"
          numericValue={totalOutputGst}
          prefix="₹"
          value={formatCurrency(totalOutputGst)}
          subtitle="Eligible GST Output Tax"
          icon={FileText}
          color="blue"
        />
      </div>

      {/* Filters bar */}
      <div className="bg-surface border border-outline-variant rounded-xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search invoice #, customer name, notes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <Filter className="h-4 w-4 text-outline shrink-0" />
          <select
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            aria-label="Filter sales invoices by type"
            className="px-3 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="all">All Tax Bills</option>
            <option value="gst">GST Tax Invoice</option>
            <option value="non_gst">Non-GST Bill of Supply</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter sales invoices by status"
            className="px-3 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="all">All Statuses ({taxInvoices.length})</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="approved">Approved</option>
            <option value="posted">Posted (Stock Deducted)</option>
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
            icon={ShoppingBag}
            title={search ? 'No sales invoices match your search' : 'No sales invoices created yet'}
            description="Generate your first sales invoice to bill customers for delivered paver blocks and kerb stones."
            action={
              isManager
                ? {
                    label: 'Create First Invoice',
                    onClick: () => setShowCreateModal(true),
                  }
                : undefined
            }
          />
        ) : (
          <div className="register-scroll overflow-x-auto">
            <table className="sales-register w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4 text-right">Taxable (₹)</th>
                  <th className="py-3 px-4 text-right">GST (₹)</th>
                  <th className="py-3 px-4 text-right">Total (₹)</th>
                  <th className="py-3 px-4 text-right">Balance Due</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filtered.map(inv => {
                  const balance = amountDue(inv)
                  return (
                    <tr key={inv.id} className="hover:bg-background/50 transition-colors">
                      <td data-label="Invoice" className="py-3 px-4 font-mono font-semibold text-primary">
                        {inv.invoice_number}
                      </td>
                      <td data-label="Type" className="py-3 px-4">
                        <span
                          className={cn(
                            'text-xs font-semibold px-2 py-0.5 rounded-full uppercase',
                            inv.type === 'gst'
                              ? 'bg-indigo-100 text-indigo-700'
                              : inv.type === 'proforma'
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-amber-100 text-amber-700'
                          )}
                        >
                          {inv.type === 'gst' ? 'GST' : inv.type}
                        </span>
                      </td>
                      <td data-label="Date" className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                        {formatDate(inv.date)}
                      </td>
                      <td data-label="Customer" className="py-3 px-4">
                        <div className="font-semibold text-on-surface">
                          {inv.customer?.name ?? 'Unknown Customer'}
                        </div>
                        <div className="text-xs text-outline font-mono">
                          {inv.customer?.gstin || 'Unregistered Buyer'}
                        </div>
                      </td>
                      <td data-label="Taxable" className="py-3 px-4 text-right font-medium text-on-surface-variant">
                        {formatCurrency(inv.taxable_amount)}
                      </td>
                      <td data-label="GST" className="py-3 px-4 text-right text-on-surface-variant">
                        {formatCurrency(inv.cgst_amount + inv.sgst_amount)}
                      </td>
                      <td data-label="Total" className="py-3 px-4 text-right font-bold text-on-surface">
                        {formatCurrency(inv.total_amount)}
                        {!!inv.credited_amount && <p className="text-xs font-normal">Credit {formatCurrency(inv.credited_amount)}</p>}
                      </td>
                      <td data-label="Balance due" className="py-3 px-4 text-right">
                        {balance === 0 ? (
                          <span className="text-xs text-emerald-600 font-semibold">{netSale(inv) < inv.paid_amount ? 'Credit ' + formatCurrency(inv.paid_amount - netSale(inv)) : inv.credited_amount ? 'Settled' : 'Fully Paid'}</span>
                        ) : (
                          <span className="font-bold text-amber-600">{formatCurrency(balance)}</span>
                        )}
                      </td>
                      <td data-label="Status" className="py-3 px-4 text-center">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td data-label="" className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedInvoice(inv)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/20 px-2.5 py-1.5 rounded-md transition-colors"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official DD Enterprise Tax Invoice Modal */}
      {selectedInvoice && (
        <DDInvoicePrintModal
          invoice={selectedInvoice}
          lines={selectedLines}
          onClose={() => setSelectedInvoice(null)}
          isManager={isManager}
          isUpdating={updateStatusMutation.isPending}
          isPosting={postInvoiceMutation.isPending}
          onSubmitForApproval={() =>
            updateStatusMutation.mutate({
              invoiceId: selectedInvoice.id,
              newStatus: 'submitted',
            })
          }
          onApproveInvoice={() =>
            updateStatusMutation.mutate({
              invoiceId: selectedInvoice.id,
              newStatus: 'approved',
            })
          }
          onPostInvoice={() => postInvoiceMutation.mutate(selectedInvoice)}
          onCancelInvoice={() => {
            if (
              confirm(
                selectedInvoice.status === 'posted'
                  ? 'Are you sure you want to cancel this posted invoice? This will restore the deducted finished goods to stock.'
                  : 'Are you sure you want to cancel this invoice?'
              )
            ) {
              cancelInvoiceMutation.mutate(selectedInvoice)
            }
          }}
        />
      )}

      {/* Multi-line Create Invoice Modal */}
      {showCreateModal && isManager && (
        <CreateSalesInvoiceModal
          companyId={companyId}
          userId={userId}
          existingInvoiceCount={invoices.length}
          customers={customers}
          items={items}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false)
            queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
          }}
        />
      )}
    </div>
  )
}

// ─── Create Sales Invoice Modal ─────────────────────────────────────────────

type InvoiceSource = {
  customer: string
  name: string
  site?: string
  ref: string
  lines: ReturnType<typeof available>
  vehicle?: string
}

export function LinkedInvoice({ docs, bills, challans = [], onClose }: {
  docs: (DeliveryChallanRecord | QuotationRecord)[]
  bills: Bill[]
  challans?: DeliveryChallanRecord[]
  onClose: () => void
}) {
  const { user } = useAuth()
  const companyId = user?.company_id || ''
  const queryClient = useQueryClient()
  const customers = useCustomers(companyId)
  const items = useItems(companyId)
  const [source] = useState(() => ({
    customer: docs[0].customer_id || '',
    name: docs[0].customer_name,
    site: [...new Set(docs.map(d => d.site_address).filter(Boolean))].join(', '),
    ref: docs.map(d => 'quote_number' in d ? d.quote_number : d.challan_number).join(', '),
    vehicle: docs.map(d => 'vehicle_number' in d ? d.vehicle_number : '').filter(Boolean).join(', '),
    lines: docs.flatMap(d => available(d,bills,challans)),
  }))
  return <CreateSalesInvoiceModal companyId={companyId} userId={user?.id || ''}
    existingInvoiceCount={bills.length} source={source} customers={customers.data || []}
    items={items.data || []} onClose={onClose} onSuccess={() => {
      queryClient.invalidateQueries({queryKey:['sales_invoices',companyId]})
      onClose()
    }} />
}

interface CreateSalesInvoiceModalProps {
  source?: InvoiceSource
  companyId: string
  userId: string
  existingInvoiceCount: number
  customers: Customer[]
  items: (Item & { unit?: { symbol: string } })[]
  onClose: () => void
  onSuccess: () => void
}

function CreateSalesInvoiceModal({
  source,
  companyId,
  userId,
  existingInvoiceCount,
  customers,
  items,
  onClose,
  onSuccess,
}: CreateSalesInvoiceModalProps) {
  const [customerId, setCustomerId] = useState(source?.customer ?? customers[0]?.id ?? '')
  const [type, setType] = useState<InvoiceType>('gst')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [dueDate, setDueDate] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState(source?.vehicle || '')
  const [lrNumber, setLrNumber] = useState('')
  const [ewayNumber, setEwayNumber] = useState('')
  const [notes, setNotes] = useState(source?.site || '')

  // Sequence generator
  const now = new Date()
  const year = now.getFullYear() % 100
  const nextYear = year + 1
  const fy = `${year}${nextYear}`
  const prefix = type === 'proforma' ? 'PRO' : 'INV'
  const generatedNumber = `${prefix}-${fy}-${String(existingInvoiceCount + 1).padStart(4, '0')}`
  const [invoiceNumber, setInvoiceNumber] = useState(generatedNumber)

  // Filter finished goods primarily
  const finishedGoods = items.filter(i => i.type === 'finished_good')
  const defaultItem = finishedGoods[0] || items[0]

  const [lines, setLines] = useState<SalesInvoiceFormLine[]>(source?.lines ?? [
    {
      id: 'l-1',
      item_id: defaultItem?.id || '',
      description: defaultItem?.name || '',
      qty: 500,
      rate: defaultItem?.selling_rate || 28,
      gst_rate: type === 'gst' ? (defaultItem?.gst_rate || 18) : 0,
    },
  ])

  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleAddLine = () => {
    const item = finishedGoods[0] || items[0]
    setLines(prev => [
      ...prev,
      {
        id: `line-${Date.now()}-${Math.random()}`,
        item_id: item?.id || '',
        description: item?.name || '',
        qty: 500,
        rate: item?.selling_rate || 28,
        gst_rate: type === 'gst' ? (item?.gst_rate ?? 18) : 0,
      },
    ])
  }

  const handleRemoveLine = (idx: number) => {
    setLines(prev => prev.filter((_, i) => i !== idx))
  }

  const handleLineChange = (idx: number, field: keyof SalesInvoiceFormLine, val: any) => {
    setLines(prev => {
      const copy = [...prev]
      copy[idx] = { ...copy[idx], [field]: val }
      if (field === 'item_id') {
        const item = items.find(i => i.id === val)
        if (item) {
          copy[idx].rate = item.selling_rate
          copy[idx].description = item.name
          copy[idx].gst_rate = type === 'gst' ? item.gst_rate : 0
        }
      }
      return copy
    })
  }

  // Calculate totals
  let totalTaxable = 0
  let totalCgst = 0
  let totalSgst = 0

  lines.forEach(l => {
    const q = Number(l.qty) || 0
    const r = Number(l.rate) || 0
    const taxable = q * r
    const tax = type === 'gst' ? taxable * (l.gst_rate / 100) : 0
    totalTaxable += taxable
    totalCgst += tax / 2
    totalSgst += tax / 2
  })

  const grandTotal = totalTaxable + totalCgst + totalSgst

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (source && (!customers.some(c => c.id === customerId) || lines.some(l => !items.some(i => i.id === l.item_id)))) {
      toast.error('Use a registered customer and active products to create an invoice.')
      return
    }
    if (!customerId) {
      toast.error('Please select a customer')
      return
    }

    if (lines.length === 0) {
      toast.error('Please add at least one line item')
      return
    }

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]
      if (source && Number(l.qty) > (source.lines.find(row => row.id === l.id)?.qty ?? 0)) {
        toast.error('Quantity exceeds the remaining balance')
        return
      }
      if (!l.item_id) {
        toast.error(`Please select an item on line ${i + 1}`)
        return
      }
      if (l.qty === '' || Number(l.qty) <= 0) {
        toast.error(`Please enter a valid quantity on line ${i + 1}`)
        return
      }
      if (l.rate === '' || Number(l.rate) < 0) {
        toast.error(`Please enter a valid rate on line ${i + 1}`)
        return
      }
    }

    setIsSubmitting(true)
    try {
      // 1. Insert invoice header
      const combinedNotes = [
        source ? 'From ' + source.ref : null,
        vehicleNumber.trim() ? `Vehicle: ${vehicleNumber.trim()}` : null,
        lrNumber.trim() ? `LR: ${lrNumber.trim()}` : null,
        ewayNumber.trim() ? `Eway: ${ewayNumber.trim()}` : null,
        notes.trim() || null,
      ].filter(Boolean).join(' | ')

      const header = {
          company_id: companyId,
          invoice_number: invoiceNumber.trim(),
          type: type,
          customer_id: customerId,
          date: date,
          due_date: dueDate || null,
          taxable_amount: totalTaxable,
          cgst_amount: totalCgst,
          sgst_amount: totalSgst,
          total_amount: grandTotal,
          paid_amount: 0,
          status: 'draft',
          notes: combinedNotes || null,
          created_by: userId,
      }

      // 2. Insert lines
      const linesToInsert = lines.map(l => {
        const q = Number(l.qty) || 0
        const r = Number(l.rate) || 0
        const taxable = q * r
        const tax = type === 'gst' ? taxable * (l.gst_rate / 100) : 0
        return {
          ...(source && {source_key:l.id, available_qty:source.lines.find(row => row.id === l.id)?.qty}),
          item_id: l.item_id,
          description: l.description.trim() || null,
          qty: q,
          rate: r,
          taxable_amount: taxable,
          gst_rate: type === 'gst' ? l.gst_rate : 0,
          cgst_amount: tax / 2,
          sgst_amount: tax / 2,
          line_total: taxable + tax,
        }
      })

      if (source) {
        const { error } = await (supabase as any).rpc('convert_sales_document', {
          header, entries: linesToInsert,
          previous: source.lines.map(l => ({key:l.id, used: l.used})),
        })
        if (error) throw error
      } else {
        const { data, error } = await (supabase.from('invoices') as any).insert(header).select().single()
        if (error) throw error
        const { error: lineError } = await (supabase.from('invoice_lines') as any)
          .insert(linesToInsert.map(l => ({...l, invoice_id:data.id})))
        if (lineError) throw lineError
      }

      toast.success('Sales invoice draft created successfully')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to create sales invoice')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-surface rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto border border-outline-variant my-8">
        <div className="flex items-center justify-between p-5 border-b border-outline-variant sticky top-0 bg-surface z-10">
          <div>
            <h2 className="text-lg font-bold text-on-surface">Create Sales Invoice</h2>
            <p className="text-xs text-outline mt-0.5">
              {source ? 'From ' + source.ref + ' · Review remaining quantities before saving.' : 'Stock is deducted when the invoice is posted.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose} aria-label="Close invoice"
            className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-background"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Select Customer <span className="text-red-500">*</span>
              </label>
              <select
                disabled={!!source?.customer}
                value={customerId}
                onChange={e => setCustomerId(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              >
                {!source?.customer && <option value="">Choose customer</option>}
                {source?.customer && !customers.some(c => c.id === source.customer) &&
                  <option value={source.customer}>{source.name}</option>}
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Invoice Type
              </label>
              <select
                value={type}
                onChange={e => {
                  const newType = e.target.value as InvoiceType
                  setType(newType)
                }}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              >
                <option value="gst">GST Tax Invoice</option>
                <option value="non_gst">Non-GST Bill of Supply (0%)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Invoice Number
              </label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={e => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Invoice Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Vehicle Number <span className="text-outline font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. WB 25F 8077"
                value={vehicleNumber}
                onChange={e => setVehicleNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm uppercase font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                L.R. Number <span className="text-outline font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. LR-10492"
                value={lrNumber}
                onChange={e => setLrNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                E-Way Bill Number <span className="text-outline font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. 231456789012"
                value={ewayNumber}
                onChange={e => setEwayNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Delivery Site / Dispatch Memo <span className="text-outline font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Site: Amdanga Bypass, Gate 2"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-outline">
                Products & Line Items ({lines.length})
              </label>
              <button
                type="button"
                disabled={!!source} hidden={!!source} onClick={handleAddLine}
                className="text-xs font-semibold text-primary hover:text-primary/80 flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Line
              </button>
            </div>

            <div className="border border-outline-variant rounded-xl register-scroll overflow-x-auto bg-background/50">
              <table className="sales-register entry-lines w-full text-left text-xs">
                <thead className="bg-background border-b border-outline-variant font-semibold text-on-surface-variant">
                  <tr>
                    <th className="py-2.5 px-3">Product (Finished Good)</th>
                    <th className="py-2.5 px-2 w-24 text-right">Quantity</th>
                    <th className="py-2.5 px-2 w-28 text-right">Rate (₹)</th>
                    {type === 'gst' && <th className="py-2.5 px-2 w-24 text-right">GST %</th>}
                    <th className="py-2.5 px-3 w-32 text-right">Line Total</th>
                    <th className="py-2.5 px-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60 bg-surface">
                  {lines.map((line, idx) => {
                    const q = Number(line.qty) || 0
                    const r = Number(line.rate) || 0
                    const taxable = q * r
                    const tax = type === 'gst' ? taxable * (line.gst_rate / 100) : 0
                    const total = taxable + tax

                    const origin = source?.lines.find(l => l.id === line.id)
                    return (
                      <tr key={line.id} className="hover:bg-background/40">
                        <td data-label="Product (Finished Good)" className="p-2">
                          <select aria-label="Product (Finished Good)"
                            disabled={!!source} value={line.item_id}
                            onChange={e => handleLineChange(idx, 'item_id', e.target.value)}
                            required
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-md focus:ring-1 focus:ring-primary"
                          >
                            {source && !items.some(it => it.id === line.item_id) && <option value={line.item_id}>{line.description}</option>}
                            {items.map(it => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.sku})
                              </option>
                            ))}
                          </select>
                          {origin && <div className="text-xs text-outline mt-1">{origin.ref} · Remaining {origin.qty} {origin.unit}</div>}
                        </td>
                        <td data-label="Quantity" className="p-2">
                          <input
                            type="number"
                            aria-label={'Invoice quantity for ' + line.description}
                            step="any"
                            min="0" max={origin?.qty}
                            value={line.qty}
                            onChange={e =>
                              handleLineChange(
                                idx,
                                'qty',
                                e.target.value === '' ? '' : Number(e.target.value)
                              )
                            }
                            required
                            className="w-full px-2 py-1.5 text-xs text-right bg-surface border border-outline-variant rounded-md focus:ring-1 focus:ring-primary"
                          />
                        </td>
                        <td data-label="Rate (₹)" className="p-2">
                          <input aria-label="Rate (₹)"
                            type="number"
                            step="0.01"
                            min="0"
                            value={line.rate}
                            onChange={e =>
                              handleLineChange(
                                idx,
                                'rate',
                                e.target.value === '' ? '' : Number(e.target.value)
                              )
                            }
                            required
                            className="w-full px-2 py-1.5 text-xs text-right bg-surface border border-outline-variant rounded-md focus:ring-1 focus:ring-primary"
                          />
                        </td>
                        {type === 'gst' && (
                          <td data-label="GST %" className="p-2">
                            <select aria-label="GST %"
                              value={line.gst_rate}
                              onChange={e =>
                                handleLineChange(idx, 'gst_rate', Number(e.target.value))
                              }
                              className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-md focus:ring-1 focus:ring-primary text-right"
                            >
                              {GST_RATES.map(rate => (
                                <option key={rate} value={rate}>
                                  {rate}%
                                </option>
                              ))}
                            </select>
                          </td>
                        )}
                        <td data-label="Line Total" className="p-2 text-right font-bold text-on-surface">
                          {formatCurrency(total)}
                        </td>
                        <td data-label="" className="p-2 text-center">
                          <button aria-label="Remove line"
                            type="button"
                            onClick={() => handleRemoveLine(idx)}
                            disabled={lines.length === 1}
                            className="p-1 text-outline hover:text-red-600 disabled:opacity-30 disabled:cursor-not-allowed rounded"
                            title="Remove line"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Calculations Summary Box */}
          <div className="bg-background rounded-xl p-4 border border-outline-variant flex flex-col sm:flex-row justify-between gap-4 text-xs">
            <div className="space-y-1 text-outline">
              <p>Intra-state GST is split equally between CGST and SGST.</p>
              <p>Posting this bill will automatically reduce finished goods stock in your warehouse.</p>
            </div>
            <div className="space-y-1.5 sm:w-64">
              <div className="flex justify-between text-on-surface-variant">
                <span>Taxable Amount:</span>
                <span className="font-semibold text-on-surface">
                  {formatCurrency(totalTaxable)}
                </span>
              </div>
              {type === 'gst' && (
                <div className="flex justify-between text-on-surface-variant">
                  <span>Total Output GST:</span>
                  <span className="font-semibold text-on-surface">
                    {formatCurrency(totalCgst + totalSgst)}
                  </span>
                </div>
              )}
              <div className="h-px bg-outline-variant/60 my-1" />
              <div className="flex justify-between text-sm font-bold text-on-surface">
                <span>Invoice Total:</span>
                <span className="text-primary">{formatCurrency(grandTotal)}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-outline-variant">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-outline-variant text-on-surface-variant text-sm font-medium rounded-lg hover:bg-background"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg shadow-xs flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving Invoice...
                </>
              ) : (
                'Save as Draft'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
