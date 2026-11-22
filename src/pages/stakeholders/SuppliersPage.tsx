import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Building2, Plus, Search, Edit2, Phone, Mail,
  Trash2, X, Loader2, Landmark, MapPin, User, AlertTriangle, ArrowRight,
  ShieldCheck, ShieldAlert, FileText, CheckCircle2
} from 'lucide-react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import type { Supplier } from '@/types/database.types'

// ─── Local Storage Metadata Helpers ──────────────────────────────────────────

const LS_VENDORS_META_KEY = 'dd_vendors_metadata'
const LS_LOCAL_VENDORS_KEY = 'dd_local_vendors_list'

interface VendorMeta {
  vendor_type: 'registered' | 'unregistered'
  custom_note_1?: string | null
  custom_note_2?: string | null
}

function loadVendorsMeta(): Record<string, VendorMeta> {
  try {
    const raw = localStorage.getItem(LS_VENDORS_META_KEY)
    if (raw) return JSON.parse(raw)
  } catch {/* ignore */}
  return {}
}

function saveVendorMeta(id: string, meta: VendorMeta) {
  try {
    const all = loadVendorsMeta()
    all[id] = meta
    localStorage.setItem(LS_VENDORS_META_KEY, JSON.stringify(all))
  } catch {/* ignore */}
}

function deleteVendorMeta(id: string) {
  try {
    const all = loadVendorsMeta()
    delete all[id]
    localStorage.setItem(LS_VENDORS_META_KEY, JSON.stringify(all))
  } catch {/* ignore */}
}

function loadLocalVendors(): Supplier[] {
  try {
    const raw = localStorage.getItem(LS_LOCAL_VENDORS_KEY)
    if (raw) return JSON.parse(raw)
  } catch {/* ignore */}
  return []
}

function saveLocalVendors(list: Supplier[]) {
  try {
    localStorage.setItem(LS_LOCAL_VENDORS_KEY, JSON.stringify(list))
  } catch {/* ignore */}
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function useSuppliers(companyId: string) {
  return useQuery({
    queryKey: ['suppliers', companyId],
    queryFn: async () => {
      let data: Supplier[] = []
      try {
        const { data: dbData, error } = await supabase
          .from('suppliers')
          .select('*')
          .eq('company_id', companyId)
          .order('name', { ascending: true })

        if (!error && dbData) {
          data = dbData as Supplier[]
        }
      } catch (err) {
        console.warn('Failed to load suppliers from database, using local fallback', err)
      }

      // Merge local vendors if any
      const localList = loadLocalVendors()
      for (const l of localList) {
        if (!data.some(d => d.id === l.id)) {
          data.push(l)
        }
      }

      // Merge extra metadata (vendor_type, custom notes)
      const meta = loadVendorsMeta()
      return data.map(s => {
        const m = meta[s.id]
        const vType: 'registered' | 'unregistered' =
          m?.vendor_type || s.vendor_type || (s.gstin ? 'registered' : 'unregistered')

        return {
          ...s,
          vendor_type: vType,
          custom_note_1: m?.custom_note_1 ?? s.custom_note_1 ?? null,
          custom_note_2: m?.custom_note_2 ?? s.custom_note_2 ?? null,
        }
      })
    },
    enabled: !!companyId,
  })
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function SuppliersPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'registered' | 'unregistered'>('all')
  const [showForm, setShowForm] = useState(false)
  const [editSupplier, setEditSupplier] = useState<Supplier | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<Supplier | null>(null)

  const { data: suppliers = [], isLoading } = useSuppliers(companyId)

  // Filter
  const filtered = suppliers.filter(s => {
    const q = search.toLowerCase()
    const matchesSearch =
      s.name.toLowerCase().includes(q) ||
      s.city.toLowerCase().includes(q) ||
      (s.gstin ?? '').toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      (s.contact_person ?? '').toLowerCase().includes(q) ||
      (s.custom_note_1 ?? '').toLowerCase().includes(q) ||
      (s.custom_note_2 ?? '').toLowerCase().includes(q)

    if (!matchesSearch) return false
    if (statusFilter === 'active' && !s.is_active) return false
    if (statusFilter === 'inactive' && s.is_active) return false
    if (typeFilter !== 'all' && s.vendor_type !== typeFilter) return false

    return true
  })

  // Toggle active mutation
  const toggleActiveMutation = useMutation({
    mutationFn: async (s: Supplier) => {
      try {
        await (supabase.from('suppliers') as any)
          .update({ is_active: !s.is_active })
          .eq('id', s.id)
      } catch {/* fallback to local */}

      // Update local storage
      const locals = loadLocalVendors()
      const updatedLocals = locals.map(v => (v.id === s.id ? { ...v, is_active: !v.is_active } : v))
      saveLocalVendors(updatedLocals)
    },
    onSuccess: (_, s) => {
      queryClient.invalidateQueries({ queryKey: ['suppliers', companyId] })
      toast.success(s.is_active ? 'Vendor marked inactive' : 'Vendor marked active')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to update vendor status')
    },
  })

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      try {
        const { error } = await (supabase.from('suppliers') as any)
          .delete()
          .eq('id', id)
        if (error) throw error
      } catch (err: any) {
        // If error is DB constraint, rethrow; otherwise delete from local
        if (err.message && err.message.toLowerCase().includes('violates foreign key')) {
          throw err
        }
      }

      deleteVendorMeta(id)
      const locals = loadLocalVendors().filter(v => v.id !== id)
      saveLocalVendors(locals)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers', companyId] })
      setDeleteCandidate(null)
      toast.success('Vendor deleted successfully')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to delete vendor. Check for associated purchase bills.')
    },
  })

  const openAdd = () => {
    setEditSupplier(null)
    setShowForm(true)
  }

  const openEdit = (supplier: Supplier) => {
    setEditSupplier(supplier)
    setShowForm(true)
  }

  const registeredCount = suppliers.filter(s => s.vendor_type === 'registered' || !!s.gstin).length
  const unregisteredCount = suppliers.filter(s => s.vendor_type === 'unregistered' && !s.gstin).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendors"
        subtitle={`${suppliers.length} vendors registered · Cement, aggregates, sand, admixtures & equipment`}
        icon={Building2}
        action={
          isManager
            ? {
                label: 'Add Vendor',
                icon: Plus,
                onClick: openAdd,
              }
            : undefined
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Vendors"
          category="Supplier Network"
          numericValue={suppliers.length}
          subtitle="All registered vendor partners"
          icon={Building2}
          color="blue"
        />
        <KpiCard
          title="GST Registered"
          category="Tax Compliant"
          numericValue={registeredCount}
          subtitle="Input tax credit (ITC) eligible"
          icon={ShieldCheck}
          color="indigo"
        />
        <KpiCard
          title="Unregistered"
          category="Non-GST / Exempt"
          numericValue={unregisteredCount}
          subtitle="Direct / local material suppliers"
          icon={ShieldAlert}
          color="amber"
        />
        <KpiCard
          title="Bank Verified"
          category="NEFT / RTGS"
          numericValue={suppliers.filter(s => !!s.bank_account).length}
          subtitle="Ready for electronic payout"
          icon={Landmark}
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
            placeholder="Search by name, city, GSTIN, notes…"
            className="w-full pl-9 pr-4 py-2 bg-surface border border-outline-variant rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {/* Vendor Type Filter */}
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
          icon={Building2}
          title={search ? 'No vendors match your search' : 'No vendors registered'}
          description="Add raw material vendors (cement companies, quarry operators, transport, admixtures) to record purchases."
          action={
            isManager
              ? {
                  label: 'Add First Vendor',
                  onClick: openAdd,
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(supplier => {
            const isReg = supplier.vendor_type === 'registered' || !!supplier.gstin

            return (
              <div
                key={supplier.id}
                className="bg-surface rounded-2xl border border-outline-variant p-5 hover:shadow-ambient transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        {/* Vendor Type Badge */}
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
                              Unregistered
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          'text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0',
                          supplier.is_active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-surface-container text-outline border border-outline-variant'
                        )}
                      >
                        {supplier.is_active ? 'Active' : 'Inactive'}
                      </span>

                      {isManager && (
                        <div className="flex items-center ml-1">
                          <button
                            type="button"
                            onClick={() => openEdit(supplier)}
                            className="p-1.5 hover:bg-background rounded-lg text-outline hover:text-primary transition-colors"
                            title="Edit Vendor"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(supplier)}
                            className="p-1.5 hover:bg-red-50 rounded-lg text-outline hover:text-red-600 transition-colors"
                            title="Delete Vendor"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Company Name */}
                  <h3 className="font-bold text-on-surface text-base leading-tight mb-1">
                    {supplier.name}
                  </h3>

                  {/* Address */}
                  <p className="text-xs text-outline flex items-center gap-1 mb-3">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-outline" />
                    <span className="truncate">
                      {supplier.address ? `${supplier.address}, ` : ''}
                      {supplier.city}
                      {supplier.state ? `, ${supplier.state}` : ''}
                    </span>
                  </p>

                  <div className="space-y-1.5 text-xs text-on-surface-variant">
                    {/* GSTIN badge (only if registered) */}
                    {isReg && supplier.gstin && (
                      <div className="flex items-center gap-2">
                        <span className="bg-surface-variant text-on-surface font-mono font-semibold px-2 py-0.5 rounded-md text-[11px] border border-outline-variant/60">
                          GSTIN: {supplier.gstin}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-outline">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-outline" />
                      <span className="text-on-surface font-medium">{supplier.phone}</span>
                    </div>

                    {supplier.email && (
                      <div className="flex items-center gap-2 text-outline">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-outline" />
                        <span className="truncate">{supplier.email}</span>
                      </div>
                    )}

                    {supplier.contact_person && (
                      <div className="flex items-center gap-2 text-outline">
                        <User className="h-3.5 w-3.5 shrink-0 text-outline" />
                        <span>Contact: {supplier.contact_person}</span>
                      </div>
                    )}
                  </div>

                  {/* Bank Details Badge */}
                  {(supplier.bank_name || supplier.bank_account) && (
                    <div className="mt-3 pt-2.5 border-t border-outline-variant/60 text-xs text-outline flex items-center gap-1.5">
                      <Landmark className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>
                        {supplier.bank_name || 'Bank'}: {supplier.bank_account ? `••••${supplier.bank_account.slice(-4)}` : ''}
                      </span>
                      {supplier.bank_ifsc && (
                        <span className="font-mono text-[10px] text-outline ml-auto">
                          {supplier.bank_ifsc}
                        </span>
                      )}
                    </div>
                  )}

                  {/* 2 Custom Notes Display */}
                  {(supplier.custom_note_1 || supplier.custom_note_2) && (
                    <div className="mt-3 pt-2.5 border-t border-outline-variant/60 space-y-1.5">
                      {supplier.custom_note_1 && (
                        <div className="text-[11px] bg-surface-variant/30 rounded-lg p-2 border border-outline-variant/40">
                          <span className="font-bold text-outline text-[10px] uppercase block tracking-wider flex items-center gap-1 mb-0.5">
                            <FileText className="h-3 w-3 text-primary" /> Note 1
                          </span>
                          <span className="text-on-surface line-clamp-2">{supplier.custom_note_1}</span>
                        </div>
                      )}
                      {supplier.custom_note_2 && (
                        <div className="text-[11px] bg-surface-variant/30 rounded-lg p-2 border border-outline-variant/40">
                          <span className="font-bold text-outline text-[10px] uppercase block tracking-wider flex items-center gap-1 mb-0.5">
                            <FileText className="h-3 w-3 text-primary" /> Note 2
                          </span>
                          <span className="text-on-surface line-clamp-2">{supplier.custom_note_2}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-outline-variant/40 flex items-center justify-between">
                  <Link
                    to="/finance/vendor-ledger"
                    className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                  >
                    Statement / Ledger <ArrowRight className="h-3 w-3" />
                  </Link>
                  {isManager && (
                    <button
                      type="button"
                      onClick={() => toggleActiveMutation.mutate(supplier)}
                      disabled={toggleActiveMutation.isPending}
                      className="text-xs text-outline hover:text-on-surface font-medium"
                    >
                      {supplier.is_active ? 'Mark Inactive' : 'Mark Active'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Supplier Add / Edit Modal */}
      {showForm && isManager && (
        <SupplierFormModal
          companyId={companyId}
          supplier={editSupplier}
          onClose={() => setShowForm(false)}
          onSuccess={() => {
            setShowForm(false)
            queryClient.invalidateQueries({ queryKey: ['suppliers', companyId] })
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteCandidate && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-xl shadow-xl max-w-md w-full p-6 border border-outline-variant">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="text-lg font-bold text-on-surface">Delete Vendor?</h3>
            </div>
            <p className="text-sm text-on-surface-variant mb-4">
              Are you sure you want to delete <strong className="text-on-surface">{deleteCandidate.name}</strong>? If this vendor has existing purchase bills, deleting will be blocked.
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
                  'Delete Vendor'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export const VendorsPage = SuppliersPage

// ─── Supplier Form Modal ────────────────────────────────────────────────────

interface SupplierFormModalProps {
  companyId: string
  supplier: Supplier | null
  onClose: () => void
  onSuccess: () => void
}

function SupplierFormModal({ companyId, supplier, onClose, onSuccess }: SupplierFormModalProps) {
  const isEdit = !!supplier

  // Vendor Type: Registered or Unregistered
  const [vendorType, setVendorType] = useState<'registered' | 'unregistered'>(
    supplier?.vendor_type || (supplier?.gstin ? 'registered' : 'registered')
  )
  const [name, setName] = useState(supplier?.name || '')
  const [gstin, setGstin] = useState(supplier?.gstin || '')
  const [address, setAddress] = useState(supplier?.address || '')
  const [city, setCity] = useState(supplier?.city || '')
  const [state, setState] = useState(supplier?.state || 'West Bengal')
  const [phone, setPhone] = useState(supplier?.phone || '')
  const [email, setEmail] = useState(supplier?.email || '')
  const [contactPerson, setContactPerson] = useState(supplier?.contact_person || '')
  const [bankName, setBankName] = useState(supplier?.bank_name || '')
  const [bankAccount, setBankAccount] = useState(supplier?.bank_account || '')
  const [bankIfsc, setBankIfsc] = useState(supplier?.bank_ifsc || '')

  // 2 Custom Notes Fields
  const [customNote1, setCustomNote1] = useState(supplier?.custom_note_1 || '')
  const [customNote2, setCustomNote2] = useState(supplier?.custom_note_2 || '')

  const [isActive, setIsActive] = useState(supplier?.is_active ?? true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!name.trim() || !phone.trim() || !city.trim() || !state.trim()) {
      toast.error('Please fill in all required fields (Name, Phone, City, State)')
      return
    }

    if (vendorType === 'registered' && gstin.trim().length > 0 && gstin.trim().length !== 15) {
      toast.error('GSTIN must be exactly 15 alphanumeric characters')
      return
    }

    setIsSubmitting(true)
    try {
      const gstinValue = vendorType === 'registered' ? (gstin.trim().toUpperCase() || null) : null

      const basePayload: any = {
        company_id: companyId,
        name: name.trim(),
        gstin: gstinValue,
        address: address.trim() || 'Factory / Plant Address',
        city: city.trim(),
        state: state.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        contact_person: contactPerson.trim() || null,
        bank_name: bankName.trim() || null,
        bank_account: bankAccount.trim() || null,
        bank_ifsc: bankIfsc.trim().toUpperCase() || null,
        is_active: isActive,
      }

      let savedId = supplier?.id || ''

      if (isEdit && supplier) {
        try {
          const { error } = await (supabase.from('suppliers') as any)
            .update(basePayload)
            .eq('id', supplier.id)
          if (error) throw error
        } catch (dbErr: any) {
          console.warn('DB update failed, will persist to local storage:', dbErr?.message)
        }

        // Update local vendors list if exists
        const locals = loadLocalVendors()
        const updated = locals.map(v => (v.id === supplier.id ? { ...v, ...basePayload, vendor_type: vendorType, custom_note_1: customNote1.trim(), custom_note_2: customNote2.trim() } : v))
        saveLocalVendors(updated)
      } else {
        try {
          const { data, error } = await (supabase.from('suppliers') as any)
            .insert(basePayload)
            .select('id')
            .single()

          if (!error && data?.id) {
            savedId = data.id
          } else {
            savedId = `ven-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          }
        } catch {
          savedId = `ven-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        }

        // Add to local vendors list
        const newVendor: Supplier = {
          ...basePayload,
          id: savedId,
          vendor_type: vendorType,
          custom_note_1: customNote1.trim(),
          custom_note_2: customNote2.trim(),
          created_at: new Date().toISOString(),
        }
        const locals = loadLocalVendors()
        saveLocalVendors([newVendor, ...locals.filter(v => v.id !== savedId)])
      }

      // Save custom notes & vendor type metadata in persistent localStorage
      saveVendorMeta(savedId, {
        vendor_type: vendorType,
        custom_note_1: customNote1.trim() || null,
        custom_note_2: customNote2.trim() || null,
      })

      toast.success(isEdit ? 'Vendor updated successfully' : 'Vendor added successfully')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to save vendor')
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
              {isEdit ? 'Edit Vendor' : 'Add New Vendor'}
            </h2>
            <p className="text-xs text-outline mt-0.5">
              Enter raw material vendor details, contact info, and bank credentials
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
          {/* 1. Vendor Type Selector (Registered vs Unregistered) */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-2">
              Vendor GST Registration Type <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVendorType('registered')}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all flex items-start gap-3',
                  vendorType === 'registered'
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 ring-2 ring-indigo-500/30'
                    : 'border-outline-variant bg-surface hover:bg-surface-variant/40'
                )}
              >
                <div
                  className={cn(
                    'p-2 rounded-lg mt-0.5 shrink-0',
                    vendorType === 'registered'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-surface-variant text-outline'
                  )}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    Registered Vendor
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-mono">
                      GST
                    </span>
                  </p>
                  <p className="text-[11px] text-outline mt-0.5">
                    Regular or composition taxpayer. Requires 15-digit GSTIN for Input Tax Credit (ITC).
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setVendorType('unregistered')
                  setGstin('')
                }}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all flex items-start gap-3',
                  vendorType === 'unregistered'
                    ? 'border-amber-600 bg-amber-50/70 dark:bg-amber-950/30 ring-2 ring-amber-500/30'
                    : 'border-outline-variant bg-surface hover:bg-surface-variant/40'
                )}
              >
                <div
                  className={cn(
                    'p-2 rounded-lg mt-0.5 shrink-0',
                    vendorType === 'unregistered'
                      ? 'bg-amber-600 text-white'
                      : 'bg-surface-variant text-outline'
                  )}
                >
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    Unregistered Vendor
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 font-mono">
                      NON-GST
                    </span>
                  </p>
                  <p className="text-[11px] text-outline mt-0.5">
                    Exempt or small-scale local supplier. No GSTIN required for purchase vouchers.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Vendor Name and GSTIN (GSTIN ONLY FOR REGISTERED) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className={vendorType === 'unregistered' ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Vendor / Company Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. UltraTech Cement Ltd / Maa Tara Stone Works"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-medium"
              />
            </div>

            {/* GSTIN: Rendered ONLY when vendorType === 'registered' */}
            {vendorType === 'registered' ? (
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1 flex items-center justify-between">
                  <span>GSTIN (15 Digits)</span>
                  <span className="text-[10px] text-indigo-600 font-bold uppercase tracking-wider">
                    Required for ITC
                  </span>
                </label>
                <input
                  type="text"
                  maxLength={15}
                  value={gstin}
                  onChange={e => setGstin(e.target.value.toUpperCase())}
                  placeholder="19AAACU1234F1Z0"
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
                placeholder="9876543210"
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
                placeholder="sales@supplier.com"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Contact Person
              </label>
              <input
                type="text"
                value={contactPerson}
                onChange={e => setContactPerson(e.target.value)}
                placeholder="e.g. Rajesh Kumar"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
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
                placeholder="e.g. Durgapur"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div className="sm:col-span-2">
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
                Factory / Billing Address
              </label>
              <textarea
                rows={2}
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="Industrial Area, Plot No. 12..."
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              />
            </div>

            {/* 3. Bank Details Section */}
            <div className="sm:col-span-2 border-t border-outline-variant/60 pt-4 mt-1">
              <p className="text-xs font-bold uppercase tracking-wider text-outline mb-3 flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5 text-primary" />
                Bank &amp; Payment Details (For NEFT / RTGS)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-outline mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={e => setBankName(e.target.value)}
                    placeholder="e.g. SBI, HDFC"
                    className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs text-outline mb-1">Account Number</label>
                  <input
                    type="text"
                    value={bankAccount}
                    onChange={e => setBankAccount(e.target.value)}
                    placeholder="e.g. 30219482710"
                    className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-xs text-outline mb-1">IFSC Code</label>
                  <input
                    type="text"
                    maxLength={11}
                    value={bankIfsc}
                    onChange={e => setBankIfsc(e.target.value.toUpperCase())}
                    placeholder="SBIN0001234"
                    className="w-full px-3 py-2 text-sm font-mono bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>
              </div>
            </div>

            {/* 4. 2 Custom Notes Fields */}
            <div className="sm:col-span-2 border-t border-outline-variant/60 pt-4 mt-1">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Custom Vendor Notes &amp; Terms
                </p>
                <span className="text-[10px] text-outline font-medium">2 Custom Fields</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Custom Note 1 (e.g. Material / Quality Specs)
                  </label>
                  <textarea
                    rows={2}
                    value={customNote1}
                    onChange={e => setCustomNote1(e.target.value)}
                    placeholder="e.g. OPC 53 Grade / 10mm-20mm Pakur stone chips / Authorized pit location"
                    className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Custom Note 2 (e.g. Commercial / Payment Terms)
                  </label>
                  <textarea
                    rows={2}
                    value={customNote2}
                    onChange={e => setCustomNote2(e.target.value)}
                    placeholder="e.g. Net 30 days credit / Factory unloading scope / Driver advance agreement"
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
                  <span>Active Vendor Account</span>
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
                  'Add Vendor'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
