import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight, Plus, Search,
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
import type { Payment, Supplier } from '@/types/database.types'

interface PaymentWithParties extends Payment {
  supplier?: Supplier
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function useVendorPayments(companyId: string) {
  return useQuery({
    queryKey: ['payments', 'vendor_payments', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select(`
          *,
          supplier:suppliers(id, name, gstin, phone, city)
        `)
        .eq('company_id', companyId)
        .eq('type', 'outward')
        .order('date', { ascending: false })

      if (error) throw error
      return (data || []) as PaymentWithParties[]
    },
    enabled: !!companyId,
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

// ─── Vendor Payments Page ───────────────────────────────────────────────────

export function VendorPaymentsPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [modeFilter, setModeFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedPayment, setSelectedPayment] = useState<PaymentWithParties | null>(null)
  const [showModal, setShowModal] = useState(false)

  const { data: payments = [], isLoading } = useVendorPayments(companyId)
  const { data: suppliers = [] } = useSuppliers(companyId)

  // Filtered vendor payments
  const filtered = payments.filter(p => {
    const suppName = p.supplier?.name ?? ''
    const q = search.toLowerCase()
    const matchSearch =
      p.payment_number.toLowerCase().includes(q) ||
      (p.reference?.toLowerCase() ?? '').includes(q) ||
      suppName.toLowerCase().includes(q) ||
      (p.supplier?.city?.toLowerCase() ?? '').includes(q)

    const matchMode =
      modeFilter === 'all' || p.mode.toLowerCase().includes(modeFilter.toLowerCase())

    const matchStatus = statusFilter === 'all' || p.status === statusFilter

    return matchSearch && matchMode && matchStatus
  })

  // Calculations
  const totalOutward = payments
    .filter(p => p.status === 'posted')
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)

  const digitalDisbursements = payments
    .filter(p => p.status === 'posted' && ['bank_transfer', 'upi', 'neft', 'rtgs', 'imps'].some(m => p.mode.toLowerCase().includes(m)))
    .reduce((s, p) => s + (Number(p.amount) || 0), 0)

  const cashChequeDisbursements = payments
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
      setSelectedPayment(null)
      toast.success('Vendor payment voucher cancelled')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to cancel payment')
    },
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendor Payments"
        subtitle="Manage disbursements to raw material suppliers, vendor settlements & banking transactions"
        icon={ArrowUpRight}
        action={
          isManager
            ? {
                label: 'Record Vendor Payment',
                icon: Plus,
                onClick: () => setShowModal(true),
              }
            : undefined
        }
      />

      {/* KPI Cards (No Net Cash Position) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Total Vendor Disbursements"
          category="Gross Outflow"
          numericValue={totalOutward}
          prefix="₹"
          subtitle="Total paid for materials & operational supplies"
          icon={ArrowUpRight}
          color="red"
        />

        <KpiCard
          title="Bank & RTGS Transfers"
          category="Digital Settlements"
          numericValue={digitalDisbursements}
          prefix="₹"
          subtitle="NEFT, RTGS & direct bank transfers"
          icon={Landmark}
          color="blue"
        />

        <KpiCard
          title="Cash & Cheque Outflows"
          category="Counter / Physical"
          numericValue={cashChequeDisbursements}
          prefix="₹"
          subtitle="Cash settlements & issued cheques"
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
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
            {filtered.length} Disbursements
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Search */}
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
            <input
              type="text"
              placeholder="Search voucher#, vendor, UTR..."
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
            icon={ArrowUpRight}
            title={search ? 'No payments match your search' : 'No vendor payments recorded yet'}
            description="Record outgoing payment vouchers to cement, sand, stone chip, or chemical additive suppliers."
            action={
              isManager
                ? {
                    label: 'Record First Payment',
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
                  <th className="py-3 px-4">Payment Voucher #</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Vendor / Supplier Name</th>
                  <th className="py-3 px-4">Payment Mode</th>
                  <th className="py-3 px-4">Reference / UTR #</th>
                  <th className="py-3 px-4 text-right">Amount Paid</th>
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
                          {p.supplier?.name ?? 'Vendor'}
                        </div>
                        {p.supplier?.city && (
                          <div className="text-[11px] text-outline">
                            {p.supplier.city} {p.supplier.phone ? `· ${p.supplier.phone}` : ''}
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
                      <td className="py-3 px-4 text-right font-bold text-rose-600 font-mono text-sm">
                        -{formatCurrency(p.amount)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedPayment(p)}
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
      {selectedPayment && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto animate-in fade-in">
          <div className="bg-surface rounded-2xl shadow-2xl max-w-md w-full p-6 border border-outline-variant my-8">
            <div className="flex items-center justify-between pb-4 border-b border-outline-variant mb-4">
              <div>
                <h3 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <span>{selectedPayment.payment_number}</span>
                  <StatusBadge status={selectedPayment.status} />
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Payment Date: {formatDate(selectedPayment.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPayment(null)}
                className="text-outline hover:text-on-surface text-xl font-bold p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="bg-background rounded-xl p-4 border border-outline-variant space-y-2">
                <div className="flex justify-between text-xs text-outline">
                  <span>Transaction Type:</span>
                  <span className="font-semibold text-rose-700 uppercase flex items-center gap-1">
                    <ArrowUpRight className="h-3.5 w-3.5" /> Vendor Outward Disbursement
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Vendor / Supplier:</span>
                  <span className="font-bold text-on-surface">
                    {selectedPayment.supplier?.name}
                  </span>
                </div>
                {selectedPayment.supplier?.city && (
                  <div className="flex justify-between text-xs text-outline">
                    <span>Location:</span>
                    <span>{selectedPayment.supplier.city}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Payment Mode:</span>
                  <span className="capitalize font-medium text-on-surface">
                    {selectedPayment.mode.replace(/_/g, ' ')}
                  </span>
                </div>
                {selectedPayment.reference && (
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Reference / UTR:</span>
                    <span className="font-mono text-xs text-on-surface">
                      {selectedPayment.reference}
                    </span>
                  </div>
                )}
                <div className="h-px bg-outline-variant/60 my-2" />
                <div className="flex justify-between text-base font-bold">
                  <span>Amount Paid:</span>
                  <span className="text-rose-600 font-mono">
                    {formatCurrency(selectedPayment.amount)}
                  </span>
                </div>
              </div>

              {selectedPayment.notes && (
                <div className="p-3 bg-surface border border-outline-variant rounded-lg text-xs text-on-surface-variant">
                  💬 <span className="font-medium">Memo / PO Ref:</span> {selectedPayment.notes}
                </div>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 border border-outline-variant text-xs font-semibold rounded-lg hover:bg-background flex items-center gap-1 text-on-surface-variant"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print Voucher
                </button>

                {isManager && selectedPayment.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm('Cancel this vendor payment voucher?')) {
                        cancelVoucherMutation.mutate(selectedPayment)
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

      {/* Record Vendor Payment Modal */}
      {showModal && isManager && (
        <RecordVendorPaymentModal
          companyId={companyId}
          userId={userId}
          existingPaymentCount={payments.length}
          suppliers={suppliers}
          onClose={() => setShowModal(false)}
          onSuccess={() => {
            setShowModal(false)
            queryClient.invalidateQueries({ queryKey: ['payments'] })
          }}
        />
      )}
    </div>
  )
}

// ─── Record Vendor Payment Modal Component ───────────────────────────────────

interface RecordVendorPaymentModalProps {
  companyId: string
  userId: string
  existingPaymentCount: number
  suppliers: Supplier[]
  onClose: () => void
  onSuccess: () => void
}

function RecordVendorPaymentModal({
  companyId,
  userId,
  existingPaymentCount,
  suppliers,
  onClose,
  onSuccess,
}: RecordVendorPaymentModalProps) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id || '')
  const [amount, setAmount] = useState<number | ''>('')
  const [mode, setMode] = useState('bank_transfer')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [notes, setNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const now = new Date()
  const year = now.getFullYear() % 100
  const fy = `${year}${year + 1}`
  const paymentNumber = `PAY-${fy}-${String(existingPaymentCount + 1).padStart(4, '0')}`

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!amount || Number(amount) <= 0) {
      toast.error('Please enter a valid disbursement amount')
      return
    }

    if (!supplierId) {
      toast.error('Please select a vendor / supplier')
      return
    }

    setIsSubmitting(true)
    try {
      const payAmount = Number(amount)

      const { error: payErr } = await (supabase.from('payments') as any).insert({
        company_id: companyId,
        payment_number: paymentNumber,
        type: 'outward',
        party_type: 'supplier',
        customer_id: null,
        supplier_id: supplierId,
        date: date,
        mode: mode,
        reference: reference.trim() || null,
        amount: payAmount,
        allocated_amount: 0,
        unallocated_amount: payAmount,
        status: 'posted',
        notes: notes.trim() || null,
        created_by: userId,
      })

      if (payErr) throw payErr

      toast.success('Vendor payment voucher recorded & posted successfully!')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to record vendor payment')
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
              <ArrowUpRight className="h-5 w-5 text-rose-600" />
              <span>Record Vendor Payment</span>
            </h3>
            <p className="text-xs text-outline mt-0.5">
              Record outgoing payment to raw material vendor or service provider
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
                Payment Voucher #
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
                Disbursement Date <span className="text-red-500">*</span>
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

          {/* Supplier Selection */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Select Vendor / Supplier <span className="text-red-500">*</span>
            </label>
            <select
              value={supplierId}
              onChange={e => setSupplierId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
            >
              {suppliers.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.city ? `(${s.city})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Amount & Mode */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Amount Paid (₹) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="50000"
                value={amount}
                onChange={e => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-bold text-rose-700"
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
              placeholder="e.g. UTR-5519284729 or Cheque #10294"
              value={reference}
              onChange={e => setReference(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Notes / Purchase Bill Reference
            </label>
            <input
              type="text"
              placeholder="e.g. Against Cement consignment PO-2425-012 / Advance"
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
              className="px-5 py-2 text-sm text-white bg-rose-600 rounded-lg hover:bg-rose-700 font-semibold shadow-xs flex items-center gap-2 transition-colors"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Posting Payment...
                </>
              ) : (
                'Save Vendor Payment'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
