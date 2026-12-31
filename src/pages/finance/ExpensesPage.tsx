import { useState, useMemo } from 'react'
import {
  TrendingDown, Plus, Search, Filter,
  Calendar, CheckCircle2, Clock,
  Printer, Trash2, Edit3, Download,
  X, Zap, Fuel, Wrench, Building2, ShieldCheck, FileSpreadsheet, IndianRupee
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatDate, formatCurrency } from '@/lib/formatters'
import { expenseError, expenseType } from '@/lib/expenses'
import { downloadCsv } from '@/lib/reports'
import { format } from 'date-fns/format'
import { ExpenseVoucherModal } from '@/components/finance/ExpenseVoucherModal'
import {
  type ExpenseRecord,
  type ExpenseType,
  type ExpenseCategory,
  SEED_EXPENSES
} from '@/types/finance.types'

const LS_KEY = 'dd_expenses_list'

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Electricity & Power',
  'Diesel & DG Fuel',
  'Factory Rent & Land Lease',
  'Plant & Machinery Maintenance',
  'Mould Repairs & Hardfacing',
  'Wooden Pallets & Racks',
  'Testing & Lab Certifications',
  'Labour Welfare & Safety Gear',
  'Admin, Printing & Stationery',
  'Bank Charges & Interest',
  'Miscellaneous Expenses'
]

function generateVoucherNumber(existing: ExpenseRecord[]): string {
  const seq = existing.length + 1
  const now = new Date()
  const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  const fyStr = `${String(fy).slice(-2)}${String(fy + 1).slice(-2)}`
  return `EXP-${fyStr}-${String(seq).padStart(4, '0')}`
}

function loadStoredExpenses(): ExpenseRecord[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) {
      localStorage.setItem(LS_KEY, JSON.stringify(SEED_EXPENSES))
      return SEED_EXPENSES
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : SEED_EXPENSES
  } catch {
    return SEED_EXPENSES
  }
}

function saveStoredExpenses(expenses: ExpenseRecord[]) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(expenses))
    return true
  } catch {
    toast.error('Expense changes could not be saved. Check browser storage.')
    return false
  }
}

export function ExpensesPage() {
  const [typeFilter, setTypeFilter] = useState<ExpenseType | 'all'>('all')
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(loadStoredExpenses)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [modeFilter, setModeFilter] = useState<string>('all')

  // Print voucher modal state
  const [activePrintExpense, setActivePrintExpense] = useState<ExpenseRecord | null>(null)

  // Drawer / Form state
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null)

  const [formType, setFormType] = useState<ExpenseType>('Unregistered')
  const [vendorGstin, setVendorGstin] = useState('')
  const registered = formType === 'Registered'

  // Form Fields
  const [formDate, setFormDate] = useState(format(new Date(), 'yyyy-MM-dd'))
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('Electricity & Power')
  const [formPayee, setFormPayee] = useState('')
  const [formPayeePhone, setFormPayeePhone] = useState('')
  const [formPaymentMode, setFormPaymentMode] = useState<ExpenseRecord['payment_mode']>('Bank Transfer')
  const [formAccountRef, setFormAccountRef] = useState('HDFC Bank (Current A/c)')
  const [formAmount, setFormAmount] = useState<number>(0)
  const [formGstPaid, setFormGstPaid] = useState<number>(0)
  const [formInvoiceRef, setFormInvoiceRef] = useState('')
  const [formStatus, setFormStatus] = useState<ExpenseRecord['status']>('paid')
  const [formNotes, setFormNotes] = useState('')

  // Open Form for New Expense
  const handleOpenNewExpense = () => {
    setEditingExpense(null)
    setFormDate(format(new Date(), 'yyyy-MM-dd'))
    setFormType(typeFilter === 'Registered' ? 'Registered' : 'Unregistered')
    setVendorGstin('')
    setFormCategory(typeFilter === 'Registered' ? 'Electricity & Power' : 'Miscellaneous Expenses')
    setFormPayee('')
    setFormPayeePhone('')
    setFormPaymentMode('Bank Transfer')
    setFormAccountRef('HDFC Bank (Current A/c)')
    setFormAmount(0)
    setFormGstPaid(0)
    setFormInvoiceRef('')
    setFormStatus('paid')
    setFormNotes('')
    setIsFormOpen(true)
  }

  // Open Form to Edit Expense
  const handleEditExpense = (exp: ExpenseRecord) => {
    setEditingExpense(exp)
    setFormType(expenseType(exp))
    setVendorGstin(exp.vendor_gstin || '')
    setFormDate(exp.date)
    setFormCategory(exp.category)
    setFormPayee(exp.payee_name)
    setFormPayeePhone(exp.payee_phone || '')
    setFormPaymentMode(exp.payment_mode)
    setFormAccountRef(exp.account_ref)
    setFormAmount(exp.amount)
    setFormGstPaid(exp.gst_paid || 0)
    setFormInvoiceRef(exp.invoice_ref || '')
    setFormStatus(exp.status)
    setFormNotes(exp.notes || '')
    setIsFormOpen(true)
  }

  // Save Expense
  const handleSaveExpense = () => {
    if (!formPayee.trim()) {
      toast.error('Payee or vendor name is required')
      return
    }
    const error = expenseError(formType, formAmount, formGstPaid)
    if (error) return toast.error(error)
    if (!formDate) return toast.error('Select the expense date.')
    if (registered && vendorGstin && !/^[0-9A-Z]{15}$/.test(vendorGstin)) {
      return toast.error('Enter a 15-character vendor GSTIN or leave it blank.')
    }

    const voucher: ExpenseRecord = {
      ...editingExpense,
      id: editingExpense?.id ?? crypto.randomUUID(),
      voucher_number: editingExpense?.voucher_number ?? generateVoucherNumber(expenses),
      created_at: editingExpense?.created_at ?? new Date().toISOString(),
      expense_type: formType,
      date: formDate,
      category: formCategory,
      payee_name: formPayee.trim(),
      payee_phone: formPayeePhone.trim() || undefined,
      payment_mode: formPaymentMode,
      account_ref: formAccountRef,
      amount: formAmount,
      gst_paid: registered ? formGstPaid : 0,
      vendor_gstin: registered && vendorGstin ? vendorGstin : undefined,
      is_tax_deductible: editingExpense?.is_tax_deductible ?? true,
      invoice_ref: formInvoiceRef.trim() || undefined,
      status: formStatus,
      notes: formNotes.trim() || undefined,
    }
    const next = editingExpense
      ? expenses.map(e => e.id === voucher.id ? voucher : e)
      : [voucher, ...expenses]
    if (!saveStoredExpenses(next)) return
    setExpenses(next)
    if (typeFilter !== 'all' && typeFilter !== formType) setTypeFilter('all')
    toast.success(`Expense voucher ${voucher.voucher_number} ${editingExpense ? 'updated' : 'saved'}`)

    setIsFormOpen(false)
    setEditingExpense(null)
  }

  // Delete Expense
  const handleDeleteExpense = (id: string, num: string) => {
    if (!confirm(`Are you sure you want to delete Expense Voucher ${num}?`)) return
    const remaining = expenses.filter(e => e.id !== id)
    if (!saveStoredExpenses(remaining)) return
    setExpenses(remaining)
    toast.success(`Expense ${num} deleted`)
  }

  // Filtered expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      const q = search.toLowerCase()
      const matchesSearch =
        e.voucher_number.toLowerCase().includes(q) ||
        e.payee_name.toLowerCase().includes(q) ||
        e.vendor_gstin?.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.invoice_ref && e.invoice_ref.toLowerCase().includes(q)) ||
        (e.notes && e.notes.toLowerCase().includes(q))

      const matchesCat = categoryFilter === 'all' || e.category === categoryFilter
      const matchesMode = modeFilter === 'all' || e.payment_mode === modeFilter

      return matchesSearch && matchesCat && matchesMode && (typeFilter === 'all' || expenseType(e) === typeFilter)
    })
  }, [expenses, search, categoryFilter, modeFilter, typeFilter])

  // Aggregate Metrics
  const metrics = useMemo(() => {
    const totalAmount = filteredExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0)
    const electricity = filteredExpenses.filter(e => e.category === 'Electricity & Power').reduce((s, e) => s + (Number(e.amount) || 0), 0)
    const dieselFuel = filteredExpenses.filter(e => e.category === 'Diesel & DG Fuel').reduce((s, e) => s + (Number(e.amount) || 0), 0)
    const repairs = filteredExpenses.filter(e => e.category.includes('Maintenance') || e.category.includes('Repairs')).reduce((s, e) => s + (Number(e.amount) || 0), 0)

    return {
      totalCount: filteredExpenses.length,
      totalAmount,
      electricity,
      dieselFuel,
      repairs
    }
  }, [filteredExpenses])

  // CSV Export
  const handleExportCSV = () => {
    downloadCsv(`dd_enterprise_expenses_${format(new Date(), 'yyyy-MM-dd')}.csv`, [
      ['Voucher No', 'Date', 'Expense Type', 'Category', 'Payee Name', 'Vendor GSTIN', 'Payment Mode',
        'Account', 'Amount', 'GST Paid', 'Bill Ref', 'Status', 'Notes'],
      ...filteredExpenses.map(e => [e.voucher_number, e.date, expenseType(e), e.category,
        e.payee_name, e.vendor_gstin, e.payment_mode, e.account_ref, e.amount, e.gst_paid,
        e.invoice_ref, e.status, e.notes]),
    ])
    toast.success('Expense ledger downloaded as CSV')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Indirect & Factory Expenses"
        subtitle="Track factory overheads, electricity, generator diesel, machinery repairs, and operational outlays"
        icon={TrendingDown}
        action={{
          label: 'Record Expense',
          icon: Plus,
          onClick: handleOpenNewExpense,
        }}
      />

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Indirect Expenses"
          value={metrics.totalAmount}
          category="Total Overheads"
          subtitle="Operating Indirect Vouchers"
          prefix="₹"
          icon={IndianRupee}
          accentColor="rose"
          formatValue={true}
        />
        <KpiCard
          title="Electricity & Power"
          value={metrics.electricity}
          category="Utilities"
          subtitle="HT Transformer & Energy Bills"
          prefix="₹"
          icon={Zap}
          accentColor="amber"
          formatValue={true}
        />
        <KpiCard
          title="Diesel & DG Sets Fuel"
          value={metrics.dieselFuel}
          category="Fuel Cost"
          subtitle="Back-up GenSet & Machine Fuel"
          prefix="₹"
          icon={Fuel}
          accentColor="blue"
          formatValue={true}
        />
        <KpiCard
          title="Repairs & Maintenance"
          value={metrics.repairs}
          category="Asset Upkeep"
          subtitle="Mould & Hydraulic Maintenance"
          prefix="₹"
          icon={Wrench}
          accentColor="purple"
          formatValue={true}
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface rounded-xl p-4 border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-outline" />
            <input
              type="text"
              placeholder="Search voucher#, payee, bill ref..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>

          <button
            onClick={handleExportCSV}
            title="Download CSV"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-outline-variant rounded-lg text-outline hover:text-on-surface hover:bg-surface-variant transition-colors shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            aria-label="Filter by expense type"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value as ExpenseType | 'all')}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-outline-variant bg-surface"
          >
            <option value="all">All expense types</option>
            <option>Registered</option>
            <option>Unregistered</option>
          </select>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-outline-variant bg-surface text-on-surface focus:outline-hidden"
          >
            <option value="all">All Categories</option>
            {EXPENSE_CATEGORIES.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            aria-label="Filter by payment mode"
            value={modeFilter}
            onChange={e => setModeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-outline-variant bg-surface text-on-surface focus:outline-hidden"
          >
            <option value="all">All Modes</option>
            <option value="Bank Transfer">Bank Transfer</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Cheque">Cheque</option>
          </select>
        </div>
      </div>

      {/* Table */}
      {filteredExpenses.length === 0 ? (
        <EmptyState
          title="No Expenses Recorded"
          description={
            search || typeFilter !== 'all' || categoryFilter !== 'all' || modeFilter !== 'all'
              ? 'No expense vouchers match your search and filter criteria.'
              : 'Record factory overheads like electricity, DG fuel, repairs, and land lease.'
          }
          icon={TrendingDown}
          action={{
            label: 'Record First Expense',
            onClick: handleOpenNewExpense,
          }}
        />
      ) : (
        <div className="bg-surface rounded-xl border border-outline-variant shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-variant/40 text-xs uppercase font-semibold text-outline border-b border-outline-variant">
                <tr>
                  <th className="px-4 py-3">Voucher &amp; Date</th>
                  <th className="px-4 py-3">Expense Head</th>
                  <th className="px-4 py-3">Payee / Vendor</th>
                  <th className="px-4 py-3">Payment Mode &amp; Account</th>
                  <th className="px-4 py-3 text-right">Amount (INR)</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredExpenses.map(expense => (
                  <tr key={expense.id} className="hover:bg-surface-variant/20 transition-colors">
                    {/* Voucher & Date */}
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-primary font-mono text-xs sm:text-sm">
                        {expense.voucher_number}
                      </div>
                      <div className="text-xs text-outline flex items-center gap-1 mt-0.5">
                        <Calendar className="h-3 w-3" />
                        {formatDate(expense.date)}
                      </div>
                      {expense.invoice_ref && (
                        <div className="text-[11px] text-slate-600 bg-slate-100 rounded px-1.5 py-0.5 mt-1 inline-block font-mono">
                          Bill: {expense.invoice_ref}
                        </div>
                      )}
                    </td>

                    {/* Expense Head */}
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-on-surface text-xs sm:text-sm">
                        {expense.category}
                      </div>
                      <span className="text-xs font-medium text-primary">{expenseType(expense)}</span>
                      {expense.notes && (
                        <p className="text-xs text-outline line-clamp-2 mt-0.5 max-w-sm">
                          {expense.notes}
                        </p>
                      )}
                    </td>

                    {/* Payee / Vendor */}
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-on-surface">
                        {expense.payee_name}
                      </div>
                      {expense.vendor_gstin && <div className="text-xs font-mono">{expense.vendor_gstin}</div>}
                      {expense.payee_phone && (
                        <div className="text-xs text-outline font-mono">
                          {expense.payee_phone}
                        </div>
                      )}
                    </td>

                    {/* Mode & Account */}
                    <td className="px-4 py-3 align-top">
                      <div className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-surface-variant text-on-surface">
                        {expense.payment_mode}
                      </div>
                      <div className="text-xs text-outline mt-0.5">
                        {expense.account_ref}
                      </div>
                    </td>

                    {/* Amount */}
                    <td className="px-4 py-3 align-top text-right font-mono">
                      <div className="font-bold text-on-surface text-sm">
                        ₹{expense.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </div>
                      {expense.gst_paid > 0 && (
                        <div className="text-[11px] text-outline">
                          Incl. GST: ₹{expense.gst_paid.toLocaleString('en-IN')}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3 align-top text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700 border border-emerald-300">
                        Paid
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3 align-top text-right">
                      <div className="flex items-center justify-end gap-1">
                        {/* Print Voucher */}
                        <button
                          onClick={() => setActivePrintExpense(expense)}
                          title="Print Payment Voucher"
                          className="p-1.5 text-outline hover:text-primary hover:bg-primary/10 rounded-md transition-colors"
                        >
                          <Printer className="h-4 w-4" />
                        </button>

                        {/* Edit */}
                        <button
                          onClick={() => handleEditExpense(expense)}
                          title="Edit Expense"
                          className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-variant rounded-md transition-colors"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>

                        {/* Delete */}
                        <button
                          onClick={() => handleDeleteExpense(expense.id, expense.voucher_number)}
                          title="Delete Expense"
                          className="p-1.5 text-outline hover:text-error hover:bg-error/10 rounded-md transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expense Form Drawer */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-end z-50">
          <div className="bg-surface w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden border-l border-outline-variant animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <div>
                <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <TrendingDown className="h-5 w-5 text-red-600" />
                  {editingExpense ? `Edit Expense: ${editingExpense.voucher_number}` : 'Record Factory / Indirect Expense'}
                </h2>
                <p className="text-xs text-outline mt-0.5">
                  Log operational disbursements for power, diesel, plant repairs, and overheads
                </p>
              </div>
              <button
                onClick={() => {
                  setIsFormOpen(false)
                  setEditingExpense(null)
                }}
                className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-variant rounded-lg transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              <fieldset>
                <legend className="text-xs font-medium mb-2">Expense type</legend>
                <div className="grid grid-cols-2 gap-2">
                  {(['Registered', 'Unregistered'] as const).map(type => (
                    <label key={type} className={`flex items-start gap-2 rounded-lg border p-3 cursor-pointer ${formType === type
                      ? 'border-primary bg-primary/5 text-primary' : 'border-outline-variant'}`}>
                      <input type="radio" name="expense-type" value={type} checked={formType === type}
                        onChange={() => setFormType(type)} className="mt-1 accent-primary" />
                      <span className="text-sm font-semibold">{type}
                        <span className="block text-xs font-normal mt-0.5">
                          {type === 'Registered' ? 'GST included' : 'No GST'}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Disbursement Date *
                  </label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Expense Head / Category *
                  </label>
                  <select
                    value={formCategory}
                    onChange={e => setFormCategory(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-medium"
                  >
                    {EXPENSE_CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-on-surface mb-1">
                  Payee / Vendor / Party Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. WBSEDCL / Maa Tara Filling Station / Ghosh Engineering"
                  value={formPayee}
                  onChange={e => setFormPayee(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Payee Phone (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 9830022441"
                    value={formPayeePhone}
                    onChange={e => setFormPayeePhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    {registered ? 'Invoice number' : 'Bill / cash memo reference'}
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. WBSEDCL/SEP/9912"
                    value={formInvoiceRef}
                    onChange={e => setFormInvoiceRef(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-mono"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Payment Mode *
                  </label>
                  <select
                    value={formPaymentMode}
                    onChange={e => setFormPaymentMode(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                  >
                    <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Debited Account / Petty Cash *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HDFC Bank / Factory Petty Cash"
                    value={formAccountRef}
                    onChange={e => setFormAccountRef(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {registered && (
                <label className="block text-xs font-medium">
                  Vendor GSTIN (optional)
                  <input type="text" maxLength={15} value={vendorGstin}
                    onChange={e => setVendorGstin(e.target.value.trim().toUpperCase())}
                    placeholder="15-character GSTIN"
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-outline-variant rounded-lg bg-surface focus:ring-2 focus:ring-primary" />
                </label>
              )}

              <div className={`grid gap-4 p-4 bg-surface-variant/30 rounded-xl border border-outline-variant/60 ${registered ? 'sm:grid-cols-2' : ''}`}>
                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1">
                    Total Amount Paid (₹) *
                  </label>
                  <input
                    type="number"
                    aria-label="Total amount paid"
                    min="0.01"
                    step="0.01"
                    placeholder="0"
                    value={formAmount || ''}
                    onChange={e => setFormAmount(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-base font-bold font-mono border border-outline-variant rounded-lg bg-surface text-red-600 focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                </div>

                {registered && (
                  <label className="text-xs font-medium">
                    GST included (₹) *
                    <input type="number" min="0.01" step="0.01" required placeholder="0"
                      value={formGstPaid || ''}
                      onChange={e => setFormGstPaid(Number(e.target.value))}
                      className="mt-1 w-full px-3 py-2 text-base font-mono border border-outline-variant rounded-lg bg-surface focus:ring-2 focus:ring-primary" />
                  </label>
                )}
                {registered && formAmount > 0 && formGstPaid > 0 && (
                  <p className="sm:col-span-2 text-xs font-medium" role="status">
                    {formGstPaid >= formAmount ? 'GST must be less than the total paid.'
                      : `Amount before GST  ${formatCurrency(formAmount - formGstPaid)}`}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-on-surface mb-1">
                  Particulars / Description / Machine Log Notes
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. 350 Litres high speed diesel for Kirloskar 125 kVA generator during 14 hour power disruption."
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false)
                  setEditingExpense(null)
                }}
                className="px-4 py-2 border border-outline-variant rounded-lg text-sm font-medium text-outline hover:text-on-surface transition-colors"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveExpense}
                className="flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors shadow-xs"
              >
                <CheckCircle2 className="h-4 w-4" />
                {editingExpense ? 'Update Expense' : 'Save Expense Voucher'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expense Voucher Print Modal */}
      {activePrintExpense && (
        <ExpenseVoucherModal
          expense={activePrintExpense}
          onClose={() => setActivePrintExpense(null)}
        />
      )}
    </div>
  )
}
