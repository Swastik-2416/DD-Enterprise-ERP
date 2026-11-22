import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  UserCheck, Plus, Search, Edit2, Phone, Mail,
  IndianRupee, Trash2, X, Loader2, MapPin, User,
  AlertTriangle, ArrowRight,
  ShieldCheck, ShieldAlert, FileText, CheckCircle2
} from 'lucide-react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatCurrency } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import type { Customer } from '@/types/database.types'

// ─── Local Storage Metadata Helpers ──────────────────────────────────────────

const LS_CUSTOMERS_META_KEY = 'dd_customers_metadata'
const LS_LOCAL_CUSTOMERS_KEY = 'dd_local_customers_list'

interface CustomerMeta {
  customer_type: 'registered' | 'unregistered'
  custom_note_1?: string | null
  custom_note_2?: string | null
}

function loadCustomersMeta(): Record<string, CustomerMeta> {
  try {
    const raw = localStorage.getItem(LS_CUSTOMERS_META_KEY)
    if (raw) return JSON.parse(raw)
  } catch {/* ignore */}
  return {}
}

function saveCustomerMeta(id: string, meta: CustomerMeta) {
  try {
    const all = loadCustomersMeta()
    all[id] = meta
    localStorage.setItem(LS_CUSTOMERS_META_KEY, JSON.stringify(all))
  } catch {/* ignore */}
}

function deleteCustomerMeta(id: string) {
  try {
    const all = loadCustomersMeta()
    delete all[id]
    localStorage.setItem(LS_CUSTOMERS_META_KEY, JSON.stringify(all))
  } catch {/* ignore */}
}

function loadLocalCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(LS_LOCAL_CUSTOMERS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {/* ignore */}
  return []
}

function saveLocalCustomers(list: Customer[]) {
  try {
    localStorage.setItem(LS_LOCAL_CUSTOMERS_KEY, JSON.stringify(list))
  } catch {/* ignore */}
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function useCustomers(companyId: string) {
  return useQuery({
    queryKey: ['customers', companyId],
    queryFn: async () => {
      let data: Customer[] = []
      try {
        const { data: dbData, error } = await supabase
          .from('customers')
          .select('*')
          .eq('company_id', companyId)
          .order('name', { ascending: true })

        if (!error && dbData) {
          data = dbData as Customer[]
        }
      } catch (err) {
        console.warn('Failed to load customers from database, checking local fallback', err)
      }

      // Merge local customers if any
      const localList = loadLocalCustomers()
      for (const l of localList) {
        if (!data.some(d => d.id === l.id)) {
          data.push(l)
        }
      }

      // Merge extra metadata (customer_type, custom notes)
      const meta = loadCustomersMeta()
      return data.map(c => {
        const m = meta[c.id]
        const cType: 'registered' | 'unregistered' =
          m?.customer_type || c.customer_type || (c.gstin ? 'registered' : 'unregistered')

        return {
          ...c,
          customer_type: cType,
          custom_note_1: m?.custom_note_1 ?? c.custom_note_1 ?? null,
          custom_note_2: m?.custom_note_2 ?? c.custom_note_2 ?? null,
        }
      })
    },
    enabled: !!companyId,
  })
}

function useCustomerOutstanding(companyId: string) {
  return useQuery({
    queryKey: ['customer_outstanding', companyId],
    queryFn: async () => {
      const { data, error } = await (supabase.from('invoices') as any)
        .select('customer_id, total_amount, paid_amount, status')
        .eq('company_id', companyId)
        .neq('status', 'cancelled')

      if (error) {
        console.warn('Invoices query warning:', error)
        return {}
      }

      const map: Record<string, number> = {}
      ;(data as { customer_id: string; total_amount: number; paid_amount: number }[])?.forEach(inv => {
        if (!inv.customer_id) return
        const balance = Math.max(0, (Number(inv.total_amount) || 0) - (Number(inv.paid_amount) || 0))
        map[inv.customer_id] = (map[inv.customer_id] || 0) + balance
      })
      return map
    },
    enabled: !!companyId,
  })
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function CustomersPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'registered' | 'unregistered'>('all')
  const [showForm, setShowForm] = useState(false)
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<Customer | null>(null)

  const { data: customers = [], isLoading } = useCustomers(companyId)
  const { data: outstandingMap = {} } = useCustomerOutstanding(companyId)

  // Filter
  const filtered = customers.filter(c => {
    const q = search.toLowerCase()
    const matchesSearch =
      c.name.toLowerCase().includes(q) ||
      c.city.toLowerCase().includes(q) ||
      (c.gstin ?? '').toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.contact_person ?? '').toLowerCase().includes(q) ||
      (c.custom_note_1 ?? '').toLowerCase().includes(q) ||
      (c.custom_note_2 ?? '').toLowerCase().includes(q)

    if (!matchesSearch) return false
    if (statusFilter === 'active' && !c.is_active) return false
    if (statusFilter === 'inactive' && c.is_active) return false
    if (typeFilter !== 'all' && c.customer_type !== typeFilter) return false

    return true
  })

  // Toggle active mutation
  const toggleActiveMutation = useMutation({
    mutationFn: async (c: Customer) => {
      try {
        await (supabase.from('customers') as any)
          .update({ is_active: !c.is_active })
          .eq('id', c.id)
      } catch {/* fallback to local */}

      // Update local storage
      const locals = loadLocalCustomers()
      const updatedLocals = locals.map(cust => (cust.id === c.id ? { ...cust, is_active: !cust.is_active } : cust))
      saveLocalCustomers(updatedLocals)
    },
    onSuccess: (_, c) => {
      queryClient.invalidateQueries({ queryKey: ['customers', companyId] })
      toast.success(c.is_active ? 'Customer deactivated' : 'Customer activated')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update customer status')
    },
  })

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      try {
        const { error } = await (supabase.from('customers') as any)
          .delete()
          .eq('id', id)
        if (error) throw error
      } catch (err: any) {
        if (err.message && err.message.toLowerCase().includes('violates foreign key')) {
          throw err
        }
      }

      deleteCustomerMeta(id)
      const locals = loadLocalCustomers().filter(c => c.id !== id)
      saveLocalCustomers(locals)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers', companyId] })
      setDeleteCandidate(null)
      toast.success('Customer deleted successfully')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to delete customer. Check for associated invoices.')
    },
  })

  const openAdd = () => {
    setEditCustomer(null)
    setShowForm(true)
  }

  const openEdit = (customer: Customer) => {
    setEditCustomer(customer)
    setShowForm(true)
  }

  const totalReceivables = Object.values(outstandingMap).reduce((s, v) => s + (Number(v) || 0), 0)
  const registeredCount = customers.filter(c => c.customer_type === 'registered' || !!c.gstin).length
  const unregisteredCount = customers.filter(c => c.customer_type === 'unregistered' && !c.gstin).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        subtitle={`${customers.length} client accounts registered · Builders, contractors, developers & government agencies`}
        icon={UserCheck}
        action={
          isManager
            ? {
                label: 'Add Customer',
                icon: Plus,
                onClick: openAdd,
              }
            : undefined
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Clients"
          category="Directory"
          numericValue={customers.length}
          subtitle="All registered buyers"
          icon={UserCheck}
          color="blue"
        />
        <KpiCard
          title="GST Registered"
          category="Tax Invoices"
          numericValue={registeredCount}
          subtitle="B2B buyers with GSTIN"
          icon={ShieldCheck}
          color="indigo"
        />
        <KpiCard
          title="Unregistered / Retail"
          category="B2C / Consumer"
          numericValue={unregisteredCount}
          subtitle="Retail & individual buyers"
          icon={ShieldAlert}
          color="amber"
        />
        <KpiCard
          title="Pending Receivables"
          category="Credit Ledger"
          numericValue={totalReceivables}
          prefix="₹"
          subtitle="Total outstanding balances"
          icon={IndianRupee}
          color="green"
        />
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by client, city, GSTIN, notes…"
            className="w-full pl-9 pr-4 py-2 bg-surface border border-outline-variant rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {/* Customer Type Filter */}
          <div className="flex items-center gap-1 bg-surface p-1 rounded-xl border border-outline-variant text-xs">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={cn(
                'px-3 py-1.5 rounded-lg font-medium transition-colors',
                typeFilter === 'all'
                  ? 'bg-primary text-white shadow-xs font-semibold'
                  : 'text-on-surface-variant hover:bg-background'
              )}
            >
              All Types
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('registered')}
              className={cn(
                'px-3 py-1.5 rounded-lg font-medium transition-colors',
                typeFilter === 'registered'
                  ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                  : 'text-on-surface-variant hover:bg-background'
              )}
            >
              Registered ({registeredCount})
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('unregistered')}
              className={cn(
                'px-3 py-1.5 rounded-lg font-medium transition-colors',
                typeFilter === 'unregistered'
                  ? 'bg-amber-600 text-white shadow-xs font-semibold'
                  : 'text-on-surface-variant hover:bg-background'
              )}
            >
              Unregistered ({unregisteredCount})
            </button>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-surface p-1 rounded-xl border border-outline-variant text-xs">
            {(['all', 'active', 'inactive'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={cn(
                  'px-3 py-1.5 rounded-lg font-medium capitalize transition-colors',
                  statusFilter === tab
                    ? 'bg-surface-variant text-on-surface shadow-xs font-bold'
                    : 'text-on-surface-variant hover:bg-background'
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title={search ? 'No customers match your search' : 'No customers registered'}
          description="Register your buyer clients (civil contractors, project owners, retail buyers) to generate sales invoices and track payments."
          action={
            isManager
              ? {
                  label: 'Add First Customer',
                  onClick: openAdd,
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(customer => {
            const owed = outstandingMap[customer.id] ?? 0
            const creditLimit = Number(customer.credit_limit) || 0
            const isNearCreditLimit = creditLimit > 0 && owed >= creditLimit * 0.85
            const isOverCreditLimit = creditLimit > 0 && owed > creditLimit
            const isReg = customer.customer_type === 'registered' || !!customer.gstin

            return (
              <div
                key={customer.id}
                className="bg-surface rounded-2xl border border-outline-variant p-5 hover:shadow-ambient transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-10 w-10 rounded-xl bg-emerald-500/10 flex items-center justify-center shrink-0">
                        <UserCheck className="h-5 w-5 text-emerald-600" />
                      </div>
                      <div>
                        {/* Customer Type Badge */}
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border',
                            isReg
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          )}
                        >
                          {isReg ? (
                            <>
                              <ShieldCheck className="h-3 w-3" />
                              GST Registered
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="h-3 w-3" />
                              Unregistered Client
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          'text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0',
                          customer.is_active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-surface-container text-outline border border-outline-variant'
                        )}
                      >
                        {customer.is_active ? 'Active' : 'Inactive'}
                      </span>

                      {isManager && (
                        <div className="flex items-center ml-1">
                          <button
                            type="button"
                            onClick={() => openEdit(customer)}
                            className="p-1.5 hover:bg-background rounded-lg text-outline hover:text-primary transition-colors"
                            title="Edit Customer"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(customer)}
                            className="p-1.5 hover:bg-red-50 rounded-lg text-outline hover:text-red-600 transition-colors"
                            title="Delete Customer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Customer Name */}
                  <h3 className="font-bold text-on-surface text-base leading-tight mb-1">
                    {customer.name}
                  </h3>

                  {/* Address */}
                  <p className="text-xs text-outline flex items-center gap-1 mb-3">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-outline" />
                    <span className="truncate">
                      {customer.address ? `${customer.address}, ` : ''}
                      {customer.city}
                      {customer.state ? `, ${customer.state}` : ''}
                    </span>
                  </p>

                  <div className="space-y-1.5 text-xs text-on-surface-variant">
                    {/* GSTIN badge (only if registered) */}
                    {isReg && customer.gstin && (
                      <div className="flex items-center gap-2">
                        <span className="bg-surface-variant text-on-surface font-mono font-semibold px-2 py-0.5 rounded-md text-[11px] border border-outline-variant/60">
                          GSTIN: {customer.gstin}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-outline">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-outline" />
                      <span className="text-on-surface font-medium">{customer.phone}</span>
                    </div>

                    {customer.email && (
                      <div className="flex items-center gap-2 text-outline">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-outline" />
                        <span className="truncate">{customer.email}</span>
                      </div>
                    )}

                    {customer.contact_person && (
                      <div className="flex items-center gap-2 text-outline">
                        <User className="h-3.5 w-3.5 shrink-0 text-outline" />
                        <span>Contact: {customer.contact_person}</span>
                      </div>
                    )}
                  </div>

                  {/* Financial Overview */}
                  <div className="mt-3 pt-2.5 border-t border-outline-variant/60 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-outline">Receivable Due:</span>
                      <span className={cn('font-bold font-mono', owed > 0 ? 'text-amber-700' : 'text-emerald-700')}>
                        {formatCurrency(owed)}
                      </span>
                    </div>

                    {creditLimit > 0 && (
                      <div className="flex items-center justify-between text-[11px] text-outline">
                        <span>Credit Limit:</span>
                        <span className="font-mono">{formatCurrency(creditLimit)}</span>
                      </div>
                    )}

                    {isOverCreditLimit && (
                      <p className="text-[10px] text-red-600 font-bold flex items-center gap-1 mt-1">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Over Credit Limit by {formatCurrency(owed - creditLimit)}
                      </p>
                    )}
                    {!isOverCreditLimit && isNearCreditLimit && (
                      <p className="text-[10px] text-amber-600 font-semibold flex items-center gap-1 mt-1">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Utilized {Math.round((owed / creditLimit) * 100)}% of credit limit
                      </p>
                    )}
                  </div>

                  {/* 2 Custom Notes Display */}
                  {(customer.custom_note_1 || customer.custom_note_2) && (
                    <div className="mt-3 pt-2.5 border-t border-outline-variant/60 space-y-1.5">
                      {customer.custom_note_1 && (
                        <div className="text-[11px] bg-surface-variant/30 rounded-lg p-2 border border-outline-variant/40">
                          <span className="font-bold text-outline text-[10px] uppercase block tracking-wider flex items-center gap-1 mb-0.5">
                            <FileText className="h-3 w-3 text-primary" /> Note 1
                          </span>
                          <span className="text-on-surface line-clamp-2">{customer.custom_note_1}</span>
                        </div>
                      )}
                      {customer.custom_note_2 && (
                        <div className="text-[11px] bg-surface-variant/30 rounded-lg p-2 border border-outline-variant/40">
                          <span className="font-bold text-outline text-[10px] uppercase block tracking-wider flex items-center gap-1 mb-0.5">
                            <FileText className="h-3 w-3 text-primary" /> Note 2
                          </span>
                          <span className="text-on-surface line-clamp-2">{customer.custom_note_2}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-outline-variant/40 flex items-center justify-between">
                  <Link
                    to="/finance/customer-ledger"
                    className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                  >
                    Statement / Ledger <ArrowRight className="h-3 w-3" />
                  </Link>
                  {isManager && (
                    <button
                      type="button"
                      onClick={() => toggleActiveMutation.mutate(customer)}
                      disabled={toggleActiveMutation.isPending}
                      className="text-xs text-outline hover:text-on-surface font-medium"
                    >
                      {customer.is_active ? 'Mark Inactive' : 'Mark Active'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Customer Add / Edit Modal */}
      {showForm && isManager && (
        <CustomerFormModal
          companyId={companyId}
          customer={editCustomer}
          onClose={() => setShowForm(false)}
          onSuccess={() => {
            setShowForm(false)
            queryClient.invalidateQueries({ queryKey: ['customers', companyId] })
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-xl shadow-xl max-w-md w-full p-6 border border-outline-variant">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-lg font-bold text-on-surface">Delete Customer?</h3>
            </div>
            <p className="text-sm text-on-surface-variant mb-4">
              Are you sure you want to delete <strong className="text-on-surface">{deleteCandidate.name}</strong>? If this customer has existing invoices, deleting will be blocked.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteCandidate(null)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 border border-outline-variant text-on-surface-variant text-sm font-medium rounded-lg hover:bg-background"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteCandidate.id)}
                disabled={deleteMutation.isPending}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg flex items-center gap-2"
              >
                {deleteMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  'Delete Customer'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Customer Form Modal ────────────────────────────────────────────────────

interface CustomerFormModalProps {
  companyId: string
  customer: Customer | null
  onClose: () => void
  onSuccess: () => void
}

function CustomerFormModal({ companyId, customer, onClose, onSuccess }: CustomerFormModalProps) {
  const isEdit = !!customer

  // Customer Type: Registered or Unregistered
  const [customerType, setCustomerType] = useState<'registered' | 'unregistered'>(
    customer?.customer_type || (customer?.gstin ? 'registered' : 'registered')
  )
  const [name, setName] = useState(customer?.name || '')
  const [gstin, setGstin] = useState(customer?.gstin || '')
  const [phone, setPhone] = useState(customer?.phone || '')
  const [email, setEmail] = useState(customer?.email || '')
  const [contactPerson, setContactPerson] = useState(customer?.contact_person || '')
  const [creditLimit, setCreditLimit] = useState<number | ''>(
    customer?.credit_limit !== undefined ? customer.credit_limit : 100000
  )
  const [city, setCity] = useState(customer?.city || '')
  const [state, setState] = useState(customer?.state || 'West Bengal')
  const [address, setAddress] = useState(customer?.address || '')

  // 2 Custom Notes Fields
  const [customNote1, setCustomNote1] = useState(customer?.custom_note_1 || '')
  const [customNote2, setCustomNote2] = useState(customer?.custom_note_2 || '')

  const [isActive, setIsActive] = useState(customer?.is_active ?? true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim()) {
      toast.error('Customer name is required')
      return
    }
    if (!phone.trim()) {
      toast.error('Phone number is required')
      return
    }
    if (!city.trim()) {
      toast.error('City is required')
      return
    }

    if (customerType === 'registered' && gstin.trim().length > 0 && gstin.trim().length !== 15) {
      toast.error('GSTIN must be exactly 15 alphanumeric characters')
      return
    }

    setIsSubmitting(true)
    try {
      const gstinValue = customerType === 'registered' ? (gstin.trim().toUpperCase() || null) : null

      const basePayload: any = {
        company_id: companyId,
        name: name.trim(),
        gstin: gstinValue,
        phone: phone.trim(),
        email: email.trim() || null,
        contact_person: contactPerson.trim() || null,
        credit_limit: Number(creditLimit) || 0,
        city: city.trim(),
        state: state.trim(),
        address: address.trim() || 'Site / Office Address',
        is_active: isActive,
      }

      let savedId = customer?.id || ''

      if (isEdit && customer) {
        try {
          const { error } = await (supabase.from('customers') as any)
            .update(basePayload)
            .eq('id', customer.id)
          if (error) throw error
        } catch (dbErr: any) {
          console.warn('DB update failed, will persist to local storage:', dbErr?.message)
        }

        // Update local customers list if exists
        const locals = loadLocalCustomers()
        const updated = locals.map(c => (c.id === customer.id ? { ...c, ...basePayload, customer_type: customerType, custom_note_1: customNote1.trim(), custom_note_2: customNote2.trim() } : c))
        saveLocalCustomers(updated)
      } else {
        try {
          const { data, error } = await (supabase.from('customers') as any)
            .insert(basePayload)
            .select('id')
            .single()

          if (!error && data?.id) {
            savedId = data.id
          } else {
            savedId = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          }
        } catch {
          savedId = `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        }

        // Add to local customers list
        const newCustomer: Customer = {
          ...basePayload,
          id: savedId,
          customer_type: customerType,
          custom_note_1: customNote1.trim(),
          custom_note_2: customNote2.trim(),
          created_at: new Date().toISOString(),
        }
        const locals = loadLocalCustomers()
        saveLocalCustomers([newCustomer, ...locals.filter(c => c.id !== savedId)])
      }

      // Save custom notes & customer type metadata in persistent localStorage
      saveCustomerMeta(savedId, {
        customer_type: customerType,
        custom_note_1: customNote1.trim() || null,
        custom_note_2: customNote2.trim() || null,
      })

      toast.success(isEdit ? 'Customer updated successfully' : 'Customer registered successfully')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to save customer')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
      <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto border border-outline-variant my-8">
        <div className="flex items-center justify-between p-5 border-b border-outline-variant sticky top-0 bg-surface z-10">
          <div>
            <h2 className="text-lg font-bold text-on-surface">
              {isEdit ? 'Edit Customer' : 'Add New Customer'}
            </h2>
            <p className="text-xs text-outline mt-0.5">
              Client details, GST registration type, credit limits, delivery address and special notes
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* 1. Customer Type Selector (Registered vs Unregistered) */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-2">
              Customer GST Registration Type <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setCustomerType('registered')}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all flex items-start gap-3',
                  customerType === 'registered'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-500/30'
                    : 'border-outline-variant bg-surface hover:bg-surface-variant/40'
                )}
              >
                <div
                  className={cn(
                    'p-2 rounded-lg mt-0.5 shrink-0',
                    customerType === 'registered'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-surface-variant text-outline'
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    Registered Client
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-mono">
                      B2B / GST
                    </span>
                  </p>
                  <p className="text-[11px] text-outline mt-0.5">
                    Commercial contractors or builders with GSTIN. Requires Tax Invoice with GST breakdown.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCustomerType('unregistered')
                  setGstin('')
                }}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all flex items-start gap-3',
                  customerType === 'unregistered'
                    ? 'border-amber-600 bg-amber-50/70 dark:bg-amber-950/30 ring-2 ring-amber-500/30'
                    : 'border-outline-variant bg-surface hover:bg-surface-variant/40'
                )}
              >
                <div
                  className={cn(
                    'p-2 rounded-lg mt-0.5 shrink-0',
                    customerType === 'unregistered'
                      ? 'bg-amber-600 text-white'
                      : 'bg-surface-variant text-outline'
                  )}
                >
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    Unregistered / Retail
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-mono">
                      B2C
                    </span>
                  </p>
                  <p className="text-[11px] text-outline mt-0.5">
                    Individual home owners, local developers or direct buyers. No GSTIN required.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Customer Name & GSTIN (GSTIN ONLY FOR REGISTERED) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className={customerType === 'unregistered' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Customer / Client Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Apex Infrastructure Ltd / Joydeb Mondal"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium"
              />
            </div>

            {/* GSTIN: Rendered ONLY when customerType === 'registered' */}
            {customerType === 'registered' ? (
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1 flex items-center justify-between">
                  <span>GSTIN (15 Digits)</span>
                  <span className="text-[10px] text-indigo-600 font-bold uppercase tracking-wider">
                    Required for B2B
                  </span>
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={e => setGstin(e.target.value.toUpperCase())}
                  placeholder="19AABCA1234E1Z8"
                  className="w-full px-3 py-2 text-sm font-mono uppercase bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Phone Number <span className="text-red-500">*</span>
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="9830012345"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="billing@apexinfra.com"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Contact Person / Site Engineer
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={e => setContactPerson(e.target.value)}
                placeholder="e.g. Subhash Ghosh"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Credit Limit (₹)
              </label>
              <input
                type="number"
                min="0"
                step="5000"
                value={creditLimit}
                onChange={e => setCreditLimit(e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="100000"
                className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                City <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={city}
                onChange={e => setCity(e.target.value)}
                placeholder="e.g. Kolkata, Asansol"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                State
              </label>
              <input
                type="text"
                value={state}
                onChange={e => setState(e.target.value)}
                placeholder="West Bengal"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Site / Office Delivery Address
              </label>
              <textarea
                rows={2}
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Site address or main administrative office..."
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              />
            </div>

            {/* 3. 2 Custom Notes Fields */}
            <div className="sm:col-span-2 border-t border-outline-variant/60 pt-4 mt-1">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Custom Client Notes &amp; Terms
                </p>
                <span className="text-[10px] text-outline font-medium">2 Custom Fields</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Custom Note 1 (e.g. Preferred Items / Site Specs)
                  </label>
                  <textarea
                    rows={2}
                    value={customNote1}
                    onChange={e => setCustomNote1(e.target.value)}
                    placeholder="e.g. Prefers 60mm Grey Zig-Zag & 80mm Red I-Shape / Landmark: Opposite NH Toll Plaza"
                    className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Custom Note 2 (e.g. Unloading &amp; Payment Terms)
                  </label>
                  <textarea
                    rows={2}
                    value={customNote2}
                    onChange={e => setCustomNote2(e.target.value)}
                    placeholder="e.g. Unload after 7 PM only / 50% advance before dispatch / Site supervisor: Mr. Sen 9831..."
                    className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-outline-variant">
            <div>
              {isEdit && (
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-on-surface">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={e => setIsActive(e.target.checked)}
                    className="rounded text-primary focus:ring-primary h-4 w-4"
                  />
                  <span>Active Client Account</span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-sm text-on-surface-variant border border-outline-variant rounded-lg hover:bg-background transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 text-sm text-white bg-primary rounded-lg hover:bg-primary/90 font-medium shadow-xs flex items-center gap-2 transition-colors"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : isEdit ? (
                  'Save Changes'
                ) : (
                  'Add Customer'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
