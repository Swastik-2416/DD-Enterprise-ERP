import { useState, useEffect } from 'react'
import {
  Truck, Plus, Search, Edit3, Trash2, Building2,
  Phone, MapPin, X, CheckCircle2, XCircle, Car
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { SEED_TRANSPORTERS } from '@/types/transport.types'
import type { Transporter } from '@/types/transport.types'

const LS_KEY = 'dd_transporters_list'

function loadTransporters(): Transporter[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw) as Transporter[]
  } catch {/* ignore */}
  return SEED_TRANSPORTERS
}

function saveTransporters(list: Transporter[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(list))
}

function generateId() {
  return `trans-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

// ─── Form Modal ──────────────────────────────────────────────────────────────

interface FormModalProps {
  initial?: Transporter | null
  onClose: () => void
  onSave: (t: Transporter) => void
}

function FormModal({ initial, onClose, onSave }: FormModalProps) {
  const isEdit = !!initial

  const [name, setName] = useState(initial?.name ?? '')
  const [contactPerson, setContactPerson] = useState(initial?.contact_person ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [altPhone, setAltPhone] = useState(initial?.alt_phone ?? '')
  const [city, setCity] = useState(initial?.city ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [gstin, setGstin] = useState(initial?.gstin ?? '')
  const [pan, setPan] = useState(initial?.pan ?? '')
  const [vehicleInput, setVehicleInput] = useState('')
  const [vehicles, setVehicles] = useState<string[]>(initial?.vehicle_numbers ?? [])
  const [isActive, setIsActive] = useState(initial?.is_active ?? true)

  const addVehicle = () => {
    const v = vehicleInput.trim().toUpperCase()
    if (v && !vehicles.includes(v)) {
      setVehicles(prev => [...prev, v])
    }
    setVehicleInput('')
  }

  const removeVehicle = (v: string) => setVehicles(prev => prev.filter(x => x !== v))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { toast.error('Transporter name is required'); return }
    if (!phone.trim()) { toast.error('Phone number is required'); return }

    const record: Transporter = {
      id: initial?.id ?? generateId(),
      name: name.trim(),
      contact_person: contactPerson.trim() || undefined,
      phone: phone.trim(),
      alt_phone: altPhone.trim() || undefined,
      city: city.trim() || undefined,
      address: address.trim() || undefined,
      gstin: gstin.trim().toUpperCase() || undefined,
      pan: pan.trim().toUpperCase() || undefined,
      vehicle_numbers: vehicles.length ? vehicles : undefined,
      is_active: isActive,
      created_at: initial?.created_at ?? new Date().toISOString(),
    }
    onSave(record)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-outline-variant sticky top-0 bg-white z-10">
          <div>
            <h2 className="text-lg font-bold text-on-surface">
              {isEdit ? 'Edit Transporter' : 'Add New Transporter'}
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {isEdit ? 'Update transporter details & vehicle fleet' : 'Register a lorry / transport agency'}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-background text-on-surface-variant">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Row 1 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Transporter / Agency Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Maa Tara Roadways"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Phone <span className="text-red-500">*</span>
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
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">Alt Phone</label>
              <input
                type="tel"
                value={altPhone}
                onChange={e => setAltPhone(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">Contact Person</label>
              <input
                type="text"
                value={contactPerson}
                onChange={e => setContactPerson(e.target.value)}
                placeholder="e.g. Subrata Ghosh"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={e => setCity(e.target.value)}
                placeholder="e.g. Barasat"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">GSTIN</label>
              <input
                type="text"
                value={gstin}
                onChange={e => setGstin(e.target.value)}
                placeholder="19AABCM1234T1Z2"
                maxLength={15}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">PAN</label>
              <input
                type="text"
                value={pan}
                onChange={e => setPan(e.target.value)}
                placeholder="AABCM1234T"
                maxLength={10}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">Address</label>
              <textarea
                rows={2}
                value={address}
                onChange={e => setAddress(e.target.value)}
                placeholder="NH-34 Truck Terminal, Barasat, North 24 Parganas"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              />
            </div>
          </div>

          {/* Vehicle Numbers */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-2">
              Vehicle Numbers (Truck / Lorry fleet)
            </label>
            <div className="flex gap-2 mb-2">
              <input
                type="text"
                value={vehicleInput}
                onChange={e => setVehicleInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addVehicle() } }}
                placeholder="e.g. WB-25-D-4521"
                className="flex-1 px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
              />
              <button
                type="button"
                onClick={addVehicle}
                className="px-4 py-2 text-sm bg-primary text-white rounded-lg hover:bg-primary/90 font-medium"
              >
                Add
              </button>
            </div>
            {vehicles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {vehicles.map(v => (
                  <span key={v} className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-700 text-xs font-mono rounded-full border border-blue-200">
                    <Car className="h-3 w-3" />
                    {v}
                    <button type="button" onClick={() => removeVehicle(v)} className="ml-0.5 hover:text-red-600">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Active Toggle */}
          <div className="flex items-center justify-between p-3 bg-background rounded-lg border border-outline-variant">
            <div>
              <p className="text-sm font-medium text-on-surface">Active Status</p>
              <p className="text-xs text-on-surface-variant">Inactive transporters won't appear in freight forms</p>
            </div>
            <button
              type="button"
              onClick={() => setIsActive(p => !p)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isActive ? 'bg-green-500' : 'bg-gray-300'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isActive ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
          </div>

          {/* Footer Buttons */}
          <div className="flex justify-end gap-3 pt-2 border-t border-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-on-surface-variant border border-outline-variant rounded-lg hover:bg-background"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm text-white bg-primary rounded-lg hover:bg-primary/90 font-medium shadow-xs"
            >
              {isEdit ? 'Save Changes' : 'Add Transporter'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Delete Confirm Dialog ───────────────────────────────────────────────────

function DeleteDialog({ transporter, onCancel, onConfirm }: {
  transporter: Transporter
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-red-100 rounded-full">
            <Trash2 className="h-5 w-5 text-red-600" />
          </div>
          <div>
            <h3 className="font-bold text-on-surface">Delete Transporter?</h3>
            <p className="text-xs text-on-surface-variant">This cannot be undone</p>
          </div>
        </div>
        <p className="text-sm text-on-surface-variant mb-5">
          Are you sure you want to remove <span className="font-semibold text-on-surface">{transporter.name}</span>?
        </p>
        <div className="flex gap-3">
          <button
            onClick={onCancel}
            className="flex-1 px-4 py-2 text-sm border border-outline-variant rounded-lg hover:bg-background text-on-surface-variant"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 px-4 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export function TransportersPage() {
  const [transporters, setTransporters] = useState<Transporter[]>(loadTransporters)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Transporter | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Transporter | null>(null)

  // Persist on change
  useEffect(() => { saveTransporters(transporters) }, [transporters])

  // KPIs
  const totalVehicles = transporters.reduce((acc, t) => acc + (t.vehicle_numbers?.length ?? 0), 0)
  const activeCount = transporters.filter(t => t.is_active).length

  // Filter
  const filtered = transporters.filter(t => {
    const q = search.toLowerCase()
    const matchSearch =
      t.name.toLowerCase().includes(q) ||
      (t.city ?? '').toLowerCase().includes(q) ||
      (t.gstin ?? '').toLowerCase().includes(q) ||
      (t.pan ?? '').toLowerCase().includes(q) ||
      t.phone.includes(q) ||
      (t.contact_person ?? '').toLowerCase().includes(q) ||
      (t.vehicle_numbers ?? []).some(v => v.toLowerCase().includes(q))
    if (!matchSearch) return false
    if (statusFilter === 'active') return t.is_active
    if (statusFilter === 'inactive') return !t.is_active
    return true
  })

  const handleSave = (record: Transporter) => {
    setTransporters(prev => {
      const idx = prev.findIndex(x => x.id === record.id)
      if (idx >= 0) {
        const updated = [...prev]
        updated[idx] = record
        return updated
      }
      return [record, ...prev]
    })
    toast.success(editTarget ? 'Transporter updated' : 'Transporter added')
    setShowForm(false)
    setEditTarget(null)
  }

  const handleToggleActive = (t: Transporter) => {
    setTransporters(prev => prev.map(x => x.id === t.id ? { ...x, is_active: !x.is_active } : x))
    toast.success(t.is_active ? `${t.name} deactivated` : `${t.name} activated`)
  }

  const handleDelete = (t: Transporter) => {
    setTransporters(prev => prev.filter(x => x.id !== t.id))
    setDeleteTarget(null)
    toast.success('Transporter removed')
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Transporters"
        subtitle="Manage lorry agencies, vehicle fleets & driver contacts"
        icon={Truck}
        actions={
          <button
            onClick={() => { setEditTarget(null); setShowForm(true) }}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl hover:bg-primary/90 shadow-sm"
          >
            <Plus className="h-4 w-4" />
            Add Transporter
          </button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          label="Total Transporters"
          value={transporters.length}
          icon={Building2}
          color="blue"
          subtitle="Registered agencies"
        />
        <KpiCard
          label="Active Transporters"
          value={activeCount}
          icon={CheckCircle2}
          color="green"
          subtitle="Available for dispatch"
        />
        <KpiCard
          label="Total Vehicles"
          value={totalVehicles}
          icon={Truck}
          color="purple"
          subtitle="Fleet registered"
        />
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, city, GSTIN, vehicle no…"
            className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>
        <div className="flex items-center gap-1 bg-white border border-outline-variant rounded-xl p-1">
          {(['all', 'active', 'inactive'] as const).map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${statusFilter === s ? 'bg-primary text-white' : 'text-on-surface-variant hover:bg-background'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Truck className="h-10 w-10 text-on-surface-variant/40" />}
          title="No transporters found"
          description={search ? 'Try a different search term.' : 'Add your first transporter to get started.'}
          action={
            !search ? (
              <button
                onClick={() => { setEditTarget(null); setShowForm(true) }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-white text-sm rounded-lg hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" /> Add Transporter
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white rounded-2xl border border-outline-variant overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-background border-b border-outline-variant">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Transporter</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Contact</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide hidden md:table-cell">Location</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide hidden lg:table-cell">GSTIN / PAN</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Vehicles</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Status</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-on-surface-variant uppercase tracking-wide">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {filtered.map(t => (
                  <tr key={t.id} className="hover:bg-background/60 transition-colors">
                    {/* Name */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
                          <Truck className="h-4 w-4 text-blue-600" />
                        </div>
                        <div>
                          <p className="font-semibold text-on-surface">{t.name}</p>
                          {t.contact_person && (
                            <p className="text-xs text-on-surface-variant">{t.contact_person}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Contact */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-on-surface-variant">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-sm">{t.phone}</span>
                      </div>
                      {t.alt_phone && (
                        <p className="text-xs text-on-surface-variant ml-5">{t.alt_phone}</p>
                      )}
                    </td>

                    {/* Location */}
                    <td className="px-4 py-3 hidden md:table-cell">
                      {t.city ? (
                        <div className="flex items-center gap-1.5 text-on-surface-variant">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span className="text-sm">{t.city}</span>
                        </div>
                      ) : (
                        <span className="text-xs text-on-surface-variant/40">—</span>
                      )}
                    </td>

                    {/* GSTIN / PAN */}
                    <td className="px-4 py-3 hidden lg:table-cell">
                      {t.gstin && (
                        <p className="text-xs font-mono text-on-surface-variant">{t.gstin}</p>
                      )}
                      {t.pan && (
                        <p className="text-xs font-mono text-on-surface-variant/70">{t.pan}</p>
                      )}
                      {!t.gstin && !t.pan && (
                        <span className="text-xs text-on-surface-variant/40">—</span>
                      )}
                    </td>

                    {/* Vehicles */}
                    <td className="px-4 py-3">
                      {t.vehicle_numbers?.length ? (
                        <div className="flex flex-wrap gap-1">
                          {t.vehicle_numbers.slice(0, 2).map(v => (
                            <span key={v} className="inline-block px-2 py-0.5 bg-blue-50 text-blue-700 text-xs font-mono rounded border border-blue-200">
                              {v}
                            </span>
                          ))}
                          {t.vehicle_numbers.length > 2 && (
                            <span className="inline-block px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded">
                              +{t.vehicle_numbers.length - 2}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-on-surface-variant/40">—</span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${t.is_active ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'}`}>
                        {t.is_active ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                        {t.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {/* Edit */}
                        <button
                          onClick={() => { setEditTarget(t); setShowForm(true) }}
                          title="Edit"
                          className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {/* Toggle Active */}
                        <button
                          onClick={() => handleToggleActive(t)}
                          title={t.is_active ? 'Deactivate' : 'Activate'}
                          className={`p-1.5 rounded-lg transition-colors ${t.is_active ? 'hover:bg-orange-50 text-orange-500 hover:text-orange-600' : 'hover:bg-green-50 text-green-600 hover:text-green-700'}`}
                        >
                          {t.is_active ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                        </button>
                        {/* Delete */}
                        <button
                          onClick={() => setDeleteTarget(t)}
                          title="Delete"
                          className="p-1.5 rounded-lg hover:bg-red-50 text-red-500 hover:text-red-600 transition-colors"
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

          {/* Footer count */}
          <div className="px-4 py-3 border-t border-outline-variant bg-background">
            <p className="text-xs text-on-surface-variant">
              Showing {filtered.length} of {transporters.length} transporter{transporters.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showForm && (
        <FormModal
          initial={editTarget}
          onClose={() => { setShowForm(false); setEditTarget(null) }}
          onSave={handleSave}
        />
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <DeleteDialog
          transporter={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => handleDelete(deleteTarget)}
        />
      )}
    </div>
  )
}
