import { PaymentVoucher } from '@/components/print/PaymentVoucher'
import { netSale, amountDue } from '@/lib/receivables'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownLeft, Plus, Search,
  Loader2, Landmark, CreditCard,
  Printer, XCircle, X
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import type { Payment, Customer, Invoice } from '@/types/database.types'

interface PaymentWithParties extends Payment {
  customer?: Customer
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function useCustomerReceipts(companyId: string) {
  return useQuery({
    queryKey: ['payments', 'customer_receipts', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select(`
          *,
          customer:customers(id, name, gstin, phone, city)
        `)
        .eq('company_id', companyId)
        .eq('type', 'inward')
        .order('date', { ascending: false })

      if (error) throw error
      return (data || []) as PaymentWithParties[]
    },
    enabled: !!companyId,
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

function useCustomerInvoices(companyId: string, customerId: string) {
  return useQuery({
    queryKey: ['customer_unpaid_invoices', companyId, customerId],
    queryFn: async () => {
      if (!customerId) return []
      const { data, error } = await (supabase.from('invoices') as any)
        .select('*')
        .eq('company_id', companyId)
        .eq('customer_id', customerId)
        .neq('status', 'cancelled')
        .order('date', { ascending: true })

      if (error) throw error
      return (data || []) as Invoice[]
    },
    enabled: !!companyId && !!customerId,
  })
}

// ─── Customer Receipts Page ─────────────────────────────────────────────────

export function CustomerReceiptsPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [modeFilter, setModeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedReceipt, setSelectedReceipt] = useState<PaymentWithParties | null>(null)
  const [showModal, setShowModal] = useState(false)

  const { data: receipts = [], isLoading } = useCustomerReceipts(companyId)
  const { data: customers = [] } = useCustomers(companyId)

  // Filtered receipts
  const filtered = receipts.filter(p => {
    const custName = p.customer?.name ?? ''
    const q = search.toLowerCase()
    const matchSearch =
      p.payment_number.toLowerCase().includes(q) ||
      (p.reference?.toLowerCase() ?? '').includes(q) ||
      custName.toLowerCase().includes(q) ||
      (p.customer?.city?.toLowerCase() ?? '').includes(q)

    const matchMode =
      modeFilter === 'all' || p.mode.toLowerCase().includes(modeFilter.toLowerCase())

    const matchStatus = statusFilter === 'all' || p.status === statusFilter

    return matchSearch && matchMode && matchStatus
  })

  // Calculations
  const totalInward = receipts
    .filter(p => p.status === 'posted')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)

  const digitalCollections = receipts
    .filter(p => p.status === 'posted' && ['bank_transfer', 'upi', 'neft', 'rtgs', 'imps'].some(m => p.mode.toLowerCase().includes(m)))
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)

  const cashChequeCollections = receipts
    .filter(p => p.status === 'posted' && ['cash', 'cheque'].some(m => p.mode.toLowerCase().includes(m)))
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)

  // Cancel Voucher Mutation
  const cancelVoucherMutation = useMutation({
    mutationFn: async (p: PaymentWithParties) => {
      const { error } = await (supabase.from('payments') as any)
        .update({ status: 'cancelled' })
        .eq('id', p.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments'] })
      queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
      queryClient.invalidateQueries({ queryKey: ['customer_outstanding', companyId] })
      setSelectedReceipt(null)
      toast.success('Customer receipt voucher cancelled')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to cancel receipt')
    },
  })

  return (
    <div className="space-y-6">
      {selectedReceipt && <PaymentVoucher payment={selectedReceipt} />}
      <PageHeader
        title="Customer Receipts"
        subtitle="Track incoming client payments, bank transfers, cheques & sales invoice reconciliations"
        icon={ArrowDownLeft}
        action={
          isManager
            ? {
                label: 'Record Customer Receipt',
                icon: Plus,
                onClick: () => setShowModal(true),
              }
            : undefined
        }
      />

      {/* KPI Cards (No Net Cash Position) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Total Receipts Collected"
          category="Gross Inflow"
          numericValue={totalInward}
          prefix="₹"
          subtitle="Collections received from customers"
          icon={ArrowDownLeft}
          color="green"
        />

        <KpiCard
          title="Bank & Digital Inflow"
          category="Direct Credit"
          numericValue={digitalCollections}
          prefix="₹"
          subtitle="NEFT, RTGS & UPI settlements"
          icon={Landmark}
          color="blue"
        />

        <KpiCard
          title="Cash & Cheque Inflow"
          category="Counter / Physical"
          numericValue={cashChequeCollections}
          prefix="₹"
          subtitle="Cash & cleared cheques"
          icon={CreditCard}
          color="amber"
        />
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-outline uppercase tracking-wider">
            Total Records:
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            {filtered.length} Receipts
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Search */}
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
            <input
              type="text"
              placeholder="Search receipt#, customer, UTR..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-surface border border-outline-variant rounded-lg text-sm focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          {/* Mode Filter */}
          <select
            value={modeFilter}
            onChange={e => setModeFilter(e.target.value)}
            aria-label="Filter by payment mode"
            className="px-3 py-1.5 bg-surface border border-outline-variant rounded-lg text-sm focus:outline-hidden"
          >
            <option value="all">All Modes</option>
            <option value="bank">NEFT / RTGS / IMPS</option>
            <option value="upi">UPI (GPay/PhonePe)</option>
            <option value="cheque">Cheque</option>
            <option value="cash">Cash</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-3 py-1.5 bg-surface border border-outline-variant rounded-lg text-sm focus:outline-hidden"
          >
            <option value="all">All Status</option>
            <option value="posted">Posted</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ArrowDownLeft}
            title={search ? 'No receipts match your search' : 'No customer receipts recorded yet'}
            description="Record incoming payments from client buyers against sales invoices or on-account advances."
            action={
              isManager
                ? {
                    label: 'Record First Receipt',
                    onClick: () => setShowModal(true),
                  }
                : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Receipt Voucher #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer Name</th>
                  <th className="py-3 px-4">Payment Mode</th>
                  <th className="py-3 px-4">Reference / UTR #</th>
                  <th className="py-3 px-4 text-right">Amount Received</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filtered.map(p => {
                  return (
                    <tr key={p.id} className="hover:bg-background/50 transition-colors">
                      <td className="py-3 px-4 font-mono font-medium text-on-surface">
                        {p.payment_number}
                      </td>
                      <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                        {formatDate(p.date)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-on-surface">
                          {p.customer?.name ?? 'Customer'}
                        </div>
                        {p.customer?.city && (
                          <div className="text-[11px] text-outline">
                            {p.customer.city} {p.customer.phone ? `· ${p.customer.phone}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-surface-variant text-on-surface capitalize">
                          {p.mode.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-outline">
                        {p.reference || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-emerald-600 font-mono text-sm">
                        +{formatCurrency(p.amount)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(p)}
                          className="px-2.5 py-1 text-xs font-semibold text-primary hover:bg-primary/10 rounded-md transition-colors"
                        >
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

      {/* Voucher Detail Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto animate-in fade-in">
          <div className="bg-surface rounded-2xl shadow-2xl max-w-md w-full p-6 border border-outline-variant my-8">
            <div className="flex items-center justify-between pb-4 border-b border-outline-variant mb-4">
              <div>
                <h3 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <span>{selectedReceipt.payment_number}</span>
                  <StatusBadge status={selectedReceipt.status} />
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Receipt Date: {formatDate(selectedReceipt.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-outline hover:text-on-surface text-xl font-bold p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="bg-background rounded-xl p-4 border border-outline-variant space-y-2">
                <div className="flex justify-between text-xs text-outline">
                  <span>Transaction Type:</span>
                  <span className="font-semibold text-emerald-700 uppercase flex items-center gap-1">
                    <ArrowDownLeft className="h-3.5 w-3.5" /> Customer Inward Receipt
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Customer:</span>
                  <span className="font-bold text-on-surface">
                    {selectedReceipt.customer?.name}
                  </span>
                </div>
                {selectedReceipt.customer?.city && (
                  <div className="flex justify-between text-xs text-outline">
                    <span>Location:</span>
                    <span>{selectedReceipt.customer.city}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Payment Mode:</span>
                  <span className="capitalize font-medium text-on-surface">
                    {selectedReceipt.mode.replace(/_/g, ' ')}
                  </span>
                </div>
                {selectedReceipt.reference && (
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Reference / UTR:</span>
                    <span className="font-mono text-xs text-on-surface">
                      {selectedReceipt.reference}
                    </span>
                  </div>
                )}
                <div className="h-px bg-outline-variant/60 my-2" />
                <div className="flex justify-between text-base font-bold">
                  <span>Amount Received:</span>
                  <span className="text-emerald-600 font-mono">
                    {formatCurrency(selectedReceipt.amount)}
                  </span>
                </div>
              </div>

              {selectedReceipt.notes && (
                <div className="p-3 bg-surface border border-outline-variant rounded-lg text-xs text-on-surface-variant">
                  💬 <span className="font-medium">Memo:</span> {selectedReceipt.notes}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-background flex items-center gap-1 text-on-surface-variant"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Receipt
                </button>

                {isManager && selectedReceipt.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Cancel this customer receipt voucher?')) {
                        cancelVoucherMutation.mutate(selectedReceipt)
                      }
                    }}
                    disabled={cancelVoucherMutation.isPending}
                    className="px-3 py-1.5 border border-red-200 text-red-600 text-xs font-semibold rounded-lg hover:bg-red-50 flex items-center gap-1"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Voucher
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Customer Receipt Modal */}
      {showModal && isManager && (
        <RecordCustomerReceiptModal
          companyId={companyId}
          userId={userId}
          existingReceiptCount={receipts.length}
          customers={customers}
          onClose={() => setShowModal(false)}
          onSuccess={() => {
            setShowModal(false)
            queryClient.invalidateQueries({ queryKey: ['payments'] })
            queryClient.invalidateQueries({ queryKey: ['sales_invoices', companyId] })
            queryClient.invalidateQueries({ queryKey: ['customer_outstanding', companyId] })
          }}
        />
      )}
    </div>
  )
}

// ─── Record Customer Receipt Modal Component ─────────────────────────────────

interface RecordCustomerReceiptModalProps {
  companyId: string
  userId: string
  existingReceiptCount: number
  customers: Customer[]
  onClose: () => void
  onSuccess: () => void
}

function RecordCustomerReceiptModal({
  companyId,
  userId,
  existingReceiptCount,
  customers,
  onClose,
  onSuccess,
}: RecordCustomerReceiptModalProps) {
  const [customerId, setCustomerId] = useState(customers[0]?.id || '')
  const [amount, setAmount] = useState<number | ''>('')
  const [mode, setMode] = useState('bank_transfer')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState('')
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Query unpaid invoices for customer
  const { data: customerInvoices = [] } = useCustomerInvoices(companyId, customerId)

  const unpaidInvoices = customerInvoices.filter(
    inv => amountDue(inv) > 0
  )

  const now = new Date()
  const year = now.getFullYear() % 100
  const fy = `${year}${year + 1}`
  const paymentNumber = `REC-${fy}-${String(existingReceiptCount + 1).padStart(4, '0')}`

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!amount || Number(amount) <= 0) {
      toast.error('Please enter a valid receipt amount')
      return
    }

    if (!customerId) {
      toast.error('Please select a customer')
      return
    }

    if (selectedInvoiceId && !unpaidInvoices.some(i => i.id === selectedInvoiceId && amountDue(i) >= Number(amount))) {
      toast.error('Receipt exceeds the outstanding amount after credits.')
      return
    }
    setIsSubmitting(true)
    try {
      const payAmount = Number(amount)

      // 1. Insert payment row
      const { error: payErr } = await (supabase.from('payments') as any).insert({
        company_id: companyId,
        payment_number: paymentNumber,
        type: 'inward',
        party_type: 'customer',
        customer_id: customerId,
        supplier_id: null,
        date: date,
        mode: mode,
        reference: reference.trim() || null,
        amount: payAmount,
        allocated_amount: selectedInvoiceId ? payAmount : 0,
        unallocated_amount: selectedInvoiceId ? 0 : payAmount,
        status: 'posted',
        notes: notes.trim() || null,
        created_by: userId,
      })

      if (payErr) throw payErr

      // 2. If allocated to an invoice, increment invoice's paid_amount
      if (selectedInvoiceId) {
        const inv = customerInvoices.find(i => i.id === selectedInvoiceId)
        if (inv) {
          const currentPaid = Number(inv.paid_amount) || 0
          const total = netSale(inv)
          const newPaid = Math.min(total, currentPaid + payAmount)

          await (supabase.from('invoices') as any)
            .update({
              paid_amount: newPaid,
              updated_at: new Date().toISOString(),
            })
            .eq('id', selectedInvoiceId)
        }
      }

      toast.success('Customer receipt voucher saved & posted successfully!')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to record customer receipt')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto animate-in fade-in">
      <div className="bg-surface rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-outline-variant my-8">
        <div className="flex items-center justify-between pb-3 border-b border-outline-variant mb-4">
          <div>
            <h3 className="text-lg font-bold text-on-surface flex items-center gap-2">
              <ArrowDownLeft className="h-5 w-5 text-emerald-600" />
              <span>Record Customer Receipt</span>
            </h3>
            <p className="text-xs text-outline mt-0.5">
              Record incoming payment from buyer and reconcile against sales invoices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-background"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {/* Voucher # and Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Receipt Voucher #
              </label>
              <input
                type="text"
                disabled
                value={paymentNumber}
                className="w-full px-3 py-2 text-sm font-mono bg-background border border-outline-variant rounded-lg text-outline font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Receipt Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          {/* Customer Selection */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Select Customer <span className="text-red-500">*</span>
            </label>
            <select
              value={customerId}
              onChange={e => {
                setCustomerId(e.target.value)
                setSelectedInvoiceId('')
              }}
              required
              className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
            >
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.city ? `(${c.city})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Amount & Mode */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Amount Received (₹) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="50000"
                value={amount}
                onChange={e => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-bold text-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Payment Mode
              </label>
              <select
                value={mode}
                onChange={e => setMode(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              >
                <option value="bank_transfer">NEFT / RTGS / IMPS</option>
                <option value="upi">UPI (GPay / PhonePe / Paytm)</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>
          </div>

          {/* Reference / UTR # */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              UTR / Reference / Cheque #
            </label>
            <input
              type="text"
              placeholder="e.g. UTR-9821389421 or Cheque #49201"
              value={reference}
              onChange={e => setReference(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          {/* Optional Invoice Allocation */}
          {unpaidInvoices.length > 0 && (
            <div className="p-3 bg-background rounded-xl border border-outline-variant space-y-1.5">
              <label className="block text-xs font-semibold text-on-surface">
                Allocate to Pending Sales Invoice (Optional)
              </label>
              <select
                value={selectedInvoiceId}
                onChange={e => setSelectedInvoiceId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg focus:ring-1 focus:ring-primary"
              >
                <option value="">General On-Account Receipt (No specific invoice)</option>
                {unpaidInvoices.map(inv => {
                  const due =
                    amountDue(inv)
                  return (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoice_number} · Due: {formatCurrency(due)} (Total: {formatCurrency(inv.total_amount)})
                    </option>
                  )
                })}
              </select>
              <p className="text-[11px] text-outline">
                Allocating updates the invoice balance and payment status in the sales register.
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Notes / Remarks
            </label>
            <input
              type="text"
              placeholder="e.g. Advance for 60mm paver delivery / Part payment"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-outline-variant">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm text-on-surface-variant border border-outline-variant rounded-lg hover:bg-background"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-sm text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 font-semibold shadow-xs flex items-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Posting Receipt...
                </>
              ) : (
                'Save Customer Receipt'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
