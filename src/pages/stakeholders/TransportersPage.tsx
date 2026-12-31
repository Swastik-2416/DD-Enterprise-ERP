import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Truck, Plus, Search, Edit3, Trash2, Building2,
  Phone, MapPin, X, CheckCircle2, XCircle, Car,
  Eye, ExternalLink, Copy, Check, FileText,
  Calendar, ArrowUpRight
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { SEED_TRANSPORTERS, transporterRegistration } from '@/types/transport.types'
import type { Transporter, FreightTrip } from '@/types/transport.types'

const LS_KEY = 'dd_transporters_list'
const LS_TRIPS_KEY = 'dd_freight_register_trips'

function loadTransporters(): Transporter[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) return parsed
    }
  } catch {/* ignore */}
  return SEED_TRANSPORTERS
}

function saveTransporters(list: Transporter[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(list))
}

function loadTrips(): FreightTrip[] {
  try {
    const raw = localStorage.getItem(LS_TRIPS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed
    }
  } catch {/* ignore */}
  return []
}

function generateId() {
  return `trans-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

// ─── Complete Transporter Detail View Modal ──────────────────────────────────

interface ViewModalProps {
  transporter: Transporter
  trips: FreightTrip[]
  onClose: () => void
  onEdit: () => void
  onUpdateVehicles: (vehicles: string[]) => void
}

function TransporterDetailModal({
  transporter,
  trips,
  onClose,
  onEdit,
  onUpdateVehicles,
}: ViewModalProps) {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<'overview' | 'fleet' | 'trips'>('overview')
  const [newVehicle, setNewVehicle] = useState('')
  const [copiedField, setCopiedField] = useState<string | null>(null)

  // Filter trips for this transporter safely
  const transporterTrips = useMemo(() => {
    if (!Array.isArray(trips) || !transporter) return []
    const transName = (transporter.name || '').toLowerCase().trim()
    return trips.filter(
      t =>
        t &&
        (t.transporter_id === transporter.id ||
          (t.transporter_name && t.transporter_name.toLowerCase().trim() === transName))
    )
  }, [trips, transporter])

  const totalBilled = transporterTrips.reduce((acc, t) => acc + (Number(t?.total_freight) || 0), 0)
  const totalAdvances = transporterTrips.reduce((acc, t) => acc + (Number(t?.advance_paid) || 0), 0)
  const totalBalance = transporterTrips.reduce((acc, t) => acc + (Number(t?.balance_payable) || 0), 0)

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    toast.success(`Copied ${field}`)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault()
    const plate = newVehicle.trim().toUpperCase()
    if (!plate) return
    const current = transporter.vehicle_numbers || []
    if (current.includes(plate)) {
      toast.error('Vehicle already registered in fleet')
      return
    }
    const updated = [...current, plate]
    onUpdateVehicles(updated)
    setNewVehicle('')
    toast.success(`Added vehicle ${plate}`)
  }

  const handleRemoveVehicle = (plate: string) => {
    const current = transporter.vehicle_numbers || []
    const updated = current.filter((v: string) => v !== plate)
    onUpdateVehicles(updated)
    toast.success(`Removed vehicle ${plate}`)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-6 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4 border-b border-slate-800">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-lg shrink-0">
              <Truck className="h-7 w-7" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-xl font-bold tracking-tight text-white">{transporter.name}</h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    transporter.is_active
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {transporter.is_active ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                  {transporter.is_active ? 'Active Transporter' : 'Inactive'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 flex items-center gap-2">
                {transporter.contact_person && <span>Contact: <strong className="text-slate-200">{transporter.contact_person}</strong></span>}
                {transporter.city && <span>• {transporter.city}</span>}
                {transporter.id && <span>• ID: <span className="font-mono text-slate-300">{transporter.id}</span></span>}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-medium border border-slate-700 transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5 text-blue-400" />
              Edit Transporter
            </button>
            <button
              onClick={() => navigate('/transport/freight')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-medium shadow-sm transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Trip
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Quick KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-slate-100 border-b border-outline-variant">
          <div className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Fleet Vehicles</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{transporter.vehicle_numbers?.length || 0}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Registered trucks</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Trips</p>
            <p className="text-xl font-bold text-blue-600 mt-0.5">{transporterTrips.length}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Consignments logged</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Total Billed</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5">{formatCurrency(totalBilled)}</p>
            <p className="text-[11px] text-emerald-600 mt-0.5">Adv: {formatCurrency(totalAdvances)}</p>
          </div>
          <div className="bg-white p-4">
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Pending Balance</p>
            <p className="text-xl font-bold text-amber-600 mt-0.5">{formatCurrency(totalBalance)}</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Payable upon POD</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-outline-variant px-6 bg-surface">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'overview'
                ? 'border-primary text-primary'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Building2 className="h-4 w-4" />
            Agency Overview & Tax
          </button>
          <button
            onClick={() => setActiveTab('fleet')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'fleet'
                ? 'border-primary text-primary'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Car className="h-4 w-4" />
            Registered Fleet ({transporter.vehicle_numbers?.length || 0})
          </button>
          <button
            onClick={() => setActiveTab('trips')}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              activeTab === 'trips'
                ? 'border-primary text-primary'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <FileText className="h-4 w-4" />
            Lorry Trips History ({transporterTrips.length})
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Contact Information */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-3 flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-primary" />
                  Contact Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-background p-4 rounded-xl border border-outline-variant">
                  <div>
                    <span className="text-xs text-on-surface-variant">Primary Phone</span>
                    <div className="flex items-center gap-2 mt-1">
                      <a
                        href={`tel:${transporter.phone}`}
                        className="text-sm font-semibold text-primary hover:underline flex items-center gap-1"
                      >
                        {transporter.phone}
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-on-surface-variant">Alternate Phone</span>
                    <p className="text-sm font-semibold text-on-surface mt-1">
                      {transporter.alt_phone || <span className="text-on-surface-variant/50 font-normal">Not Provided</span>}
                    </p>
                  </div>

                  <div>
                    <span className="text-xs text-on-surface-variant">Contact Person / Manager</span>
                    <p className="text-sm font-semibold text-on-surface mt-1">
                      {transporter.contact_person || <span className="text-on-surface-variant/50 font-normal">Not Specified</span>}
                    </p>
                  </div>
                </div>
              </div>

              {/* Business, Tax & Location */}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-3 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-primary" />
                  Address & Tax Details
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-background p-4 rounded-xl border border-outline-variant space-y-3">
                    <div>
                      <span className="text-xs text-on-surface-variant">Operating City</span>
                      <p className="text-sm font-semibold text-on-surface mt-0.5">
                        {transporter.city || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-on-surface-variant">Registered Terminal / Depot Address</span>
                      <p className="text-sm text-on-surface mt-0.5 whitespace-pre-wrap">
                        {transporter.address || <span className="text-on-surface-variant/50">No address recorded</span>}
                      </p>
                    </div>
                  </div>

                  <div className="bg-background p-4 rounded-xl border border-outline-variant space-y-3">
                    <div>
                      <span className="text-xs text-on-surface-variant">GST registration · {transporterRegistration(transporter)}</span>
                      <div className="flex items-center justify-between mt-0.5">
                        <span className="text-sm font-mono font-semibold text-on-surface">
                          {transporter.gstin || 'No GSTIN'}
                        </span>
                        {transporter.gstin && (
                          <button
                            onClick={() => handleCopy(transporter.gstin!, 'GSTIN')}
                            className="p-1 hover:bg-white rounded text-on-surface-variant hover:text-on-surface"
                            title="Copy GSTIN"
                          >
                            {copiedField === 'GSTIN' ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <span className="text-xs text-on-surface-variant">PAN (Permanent Account Number)</span>
                      <div className="flex items-center justify-between mt-0.5">
                        <span className="text-sm font-mono font-semibold text-on-surface">
                          {transporter.pan || '—'}
                        </span>
                        {transporter.pan && (
                          <button
                            onClick={() => handleCopy(transporter.pan!, 'PAN')}
                            className="p-1 hover:bg-white rounded text-on-surface-variant hover:text-on-surface"
                            title="Copy PAN"
                          >
                            {copiedField === 'PAN' ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <span className="text-xs text-on-surface-variant">Registration Date</span>
                      <p className="text-xs text-on-surface-variant mt-0.5 flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {transporter.created_at ? formatDate(transporter.created_at) : '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'fleet' && (
            <div className="space-y-4">
              {/* Quick Add Vehicle Form */}
              <form onSubmit={handleAddVehicle} className="flex gap-2 p-3 bg-background rounded-xl border border-outline-variant">
                <div className="relative flex-1">
                  <Car className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-on-surface-variant" />
                  <input
                    type="text"
                    value={newVehicle}
                    onChange={e => setNewVehicle(e.target.value)}
                    placeholder="Enter Registration Number (e.g. WB-25-E-1234)"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-outline-variant rounded-lg font-mono uppercase focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90 flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="h-4 w-4" /> Add Vehicle
                </button>
              </form>

              {/* Vehicle Badges Grid */}
              {(!transporter.vehicle_numbers || transporter.vehicle_numbers.length === 0) ? (
                <div className="text-center py-12 bg-background rounded-xl border border-dashed border-outline-variant">
                  <Car className="h-8 w-8 text-on-surface-variant/40 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-on-surface">No vehicles registered</p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Add truck registration numbers using the input above.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {transporter.vehicle_numbers.map((plate: string) => (
                    <div
                      key={plate}
                      className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-xl hover:border-blue-300 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                          <Car className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-mono font-bold text-slate-900 tracking-wide">{plate}</p>
                          <p className="text-[11px] text-slate-500">Commercial Heavy Vehicle</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveVehicle(plate)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Remove vehicle from fleet"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'trips' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-on-surface-variant">
                  Showing all trip freight consignments handled by {transporter.name}
                </p>
                <button
                  onClick={() => navigate('/transport/freight')}
                  className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                >
                  Open Full Freight Register
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>

              {transporterTrips.length === 0 ? (
                <div className="text-center py-12 bg-background rounded-xl border border-dashed border-outline-variant">
                  <FileText className="h-8 w-8 text-on-surface-variant/40 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-on-surface">No freight trips recorded yet</p>
                  <p className="text-xs text-on-surface-variant mt-0.5 mb-4">
                    When you log trips for this transporter in the Freight Register, they will appear here.
                  </p>
                  <button
                    onClick={() => navigate('/transport/freight')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90"
                  >
                    <Plus className="h-4 w-4" /> Log Consignment Trip
                  </button>
                </div>
              ) : (
                <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-background border-b border-outline-variant">
                        <tr>
                          <th className="text-left px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Trip # & Date</th>
                          <th className="text-left px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Vehicle</th>
                          <th className="text-left px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Destination / Material</th>
                          <th className="text-right px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Freight (₹)</th>
                          <th className="text-right px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Advance / Bal</th>
                          <th className="text-center px-3.5 py-2.5 font-semibold text-on-surface-variant uppercase">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {transporterTrips.map(trip => (
                          <tr key={trip.id} className="hover:bg-background/60 transition-colors">
                            <td className="px-3.5 py-2.5">
                              <span className="font-mono font-semibold text-primary">{trip.trip_number}</span>
                              <p className="text-[11px] text-on-surface-variant">{trip.date}</p>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span className="font-mono font-medium px-2 py-0.5 bg-blue-50 text-blue-700 rounded border border-blue-200">
                                {trip.vehicle_number}
                              </span>
                              {trip.driver_name && (
                                <p className="text-[11px] text-on-surface-variant mt-0.5">{trip.driver_name}</p>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <p className="font-medium text-on-surface line-clamp-1">{trip.destination}</p>
                              <p className="text-[11px] text-on-surface-variant line-clamp-1">{trip.material_description}</p>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-semibold text-on-surface">
                              {formatCurrency(trip.total_freight)}
                            </td>
                            <td className="px-3.5 py-2.5 text-right">
                              <p className="text-emerald-600 font-medium">Adv: {formatCurrency(trip.advance_paid)}</p>
                              <p className="text-amber-600 font-semibold">Bal: {formatCurrency(trip.balance_payable)}</p>
                            </td>
                            <td className="px-3.5 py-2.5 text-center">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-slate-100 text-slate-700">
                                {(trip.status || 'in_transit').replace('_', ' ')}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-background border-t border-outline-variant flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface border border-outline-variant rounded-lg hover:bg-surface transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Add / Edit Form Modal ───────────────────────────────────────────────────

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
  const [registered, setRegistered] = useState(transporterRegistration(initial ?? undefined) === 'Registered')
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
      gstin: registered ? gstin.trim().toUpperCase() : undefined,
      pan: pan.trim().toUpperCase() || undefined,
      vehicle_numbers: vehicles.length ? vehicles : undefined,
      is_active: isActive,
      created_at: initial?.created_at ?? new Date().toISOString(),
    }
    onSave(record)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-outline-variant sticky top-0 bg-surface z-10">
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

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5">
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-on-surface-variant">GST registration</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['Registered', 'Unregistered'] as const).map(type => (
                <label key={type} className={`flex items-center gap-2 px-2 py-3 sm:px-3 rounded-lg border cursor-pointer text-xs sm:text-sm font-semibold ${registered === (type === 'Registered')
                  ? 'bg-primary/5 border-primary text-primary' : 'border-outline-variant text-on-surface-variant'}`}>
                  <input type="radio" name="registration" value={type} className="accent-primary"
                    checked={registered === (type === 'Registered')}
                    onChange={() => setRegistered(type === 'Registered')} />
                  {type}
                </label>
              ))}
            </div>
            {!registered && initial?.gstin && (
              <p className="mt-2 text-xs text-on-surface-variant">Saving as unregistered will remove the GSTIN.</p>
            )}
          </fieldset>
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

            {registered && (
              <label className="text-xs font-semibold text-on-surface-variant">
                GSTIN <span className="text-red-500">*</span>
                <input
                  type="text"
                  required
                  value={gstin}
                  onChange={e => setGstin(e.target.value.trim().toUpperCase())}
                  placeholder="19AABCM1234T1Z2"
                  pattern="[0-9A-Z]{15}"
                  title="Enter a 15-character GSTIN using letters and numbers"
                  maxLength={15}
                  className="block mt-1 w-full px-3 py-2 text-sm font-normal bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono"
                />
              </label>
            )}

            <div className={registered ? '' : 'sm:col-span-2'}>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">PAN</label>
              <input
                type="text"
                value={pan}
                onChange={e => setPan(e.target.value)}
                placeholder="AABCM1234T"
                maxLength={10}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono uppercase"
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
                className="flex-1 px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-mono uppercase"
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
                {vehicles.map((v: string) => (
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
              onClick={() => setIsActive((p: boolean) => !p)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isActive ? 'bg-green-500' : 'bg-gray-300'}`}
            >
              <span className={`inline-block h-4 w-4 transform rounded-full bg-surface shadow transition-transform ${isActive ? 'translate-x-6' : 'translate-x-1'}`} />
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
  const [trips] = useState<FreightTrip[]>(loadTrips)
  const [search, setSearch] = useState('')
  const [registrationFilter, setRegistrationFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Transporter | null>(null)
  const [viewTarget, setViewTarget] = useState<Transporter | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Transporter | null>(null)

  // Persist on change
  useEffect(() => { saveTransporters(transporters) }, [transporters])

  // Keep viewTarget in sync if transporters change
  const currentViewTarget = useMemo(() => {
    if (!viewTarget) return null
    return transporters.find(t => t.id === viewTarget.id) || viewTarget
  }, [transporters, viewTarget])

  // KPIs
  const totalVehicles = transporters.reduce((acc, t) => acc + (Array.isArray(t?.vehicle_numbers) ? t.vehicle_numbers.length : 0), 0)
  const activeCount = transporters.filter(t => !!t?.is_active).length

  // Filter
  const filtered = transporters.filter(t => {
    if (!t) return false
    const q = search.toLowerCase()
    const nameMatch = (t.name || '').toLowerCase().includes(q)
    const cityMatch = (t.city || '').toLowerCase().includes(q)
    const gstinMatch = (t.gstin || '').toLowerCase().includes(q)
    const panMatch = (t.pan || '').toLowerCase().includes(q)
    const phoneMatch = (t.phone || '').includes(q)
    const personMatch = (t.contact_person || '').toLowerCase().includes(q)
    const vehicleMatch = Array.isArray(t.vehicle_numbers) && t.vehicle_numbers.some((v: string) => (v || '').toLowerCase().includes(q))
    
    const matchSearch = nameMatch || cityMatch || gstinMatch || panMatch || phoneMatch || personMatch || vehicleMatch
    if (!matchSearch) return false
    if (registrationFilter !== 'all' && transporterRegistration(t) !== registrationFilter) return false
    if (statusFilter === 'active') return !!t.is_active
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
    if (registrationFilter !== 'all' && registrationFilter !== transporterRegistration(record)) {
      setRegistrationFilter('all')
    }
    toast.success(editTarget ? 'Transporter updated' : 'Transporter added')
    setShowForm(false)
    setEditTarget(null)
  }

  const handleUpdateVehicles = (transporterId: string, vehicles: string[]) => {
    setTransporters(prev =>
      prev.map(t => (t.id === transporterId ? { ...t, vehicle_numbers: vehicles } : t))
    )
  }

  const handleToggleActive = (t: Transporter) => {
    setTransporters(prev => prev.map(x => x.id === t.id ? { ...x, is_active: !x.is_active } : x))
    toast.success(t.is_active ? `${t.name} deactivated` : `${t.name} activated`)
  }

  const handleDelete = (t: Transporter) => {
    setTransporters(prev => prev.filter(x => x.id !== t.id))
    setDeleteTarget(null)
    if (viewTarget?.id === t.id) setViewTarget(null)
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
          title="Total Transporters"
          category="Directory"
          numericValue={transporters.length}
          icon={Building2}
          color="blue"
          subtitle="All agencies"
        />
        <KpiCard
          title="Active Transporters"
          category="Fleet Operations"
          numericValue={activeCount}
          icon={CheckCircle2}
          color="green"
          subtitle="Available for dispatch"
        />
        <KpiCard
          title="Total Vehicles"
          category="Lorry Capacity"
          numericValue={totalVehicles}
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
            placeholder="Search by name, city, GSTIN, vehicle no, phone…"
            className="w-full pl-9 pr-4 py-2.5 text-sm bg-white border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>
        <select aria-label="Filter by GST registration"
          value={registrationFilter} onChange={e => setRegistrationFilter(e.target.value)}
          className="rounded-xl border border-outline-variant bg-surface px-3 py-2 text-sm focus:ring-2 focus:ring-primary/20">
          <option value="all">All GST statuses</option>
          <option>Registered</option>
          <option>Unregistered</option>
        </select>
        <div className="flex items-center gap-1 bg-surface border border-outline-variant rounded-xl p-1">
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
          icon={Truck}
          title="No transporters found"
          description={transporters.length ? 'Try a different search or filter.' : 'Add your first transporter to get started.'}
          action={
            !transporters.length ? (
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
                  <tr key={t.id} className="hover:bg-blue-50/40 transition-colors group">
                    {/* Name */}
                    <td className="px-4 py-3">
                      <div
                        className="flex items-center gap-3 cursor-pointer"
                        onClick={() => setViewTarget(t)}
                      >
                        <div className="h-9 w-9 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0 group-hover:bg-blue-600 group-hover:text-white transition-colors">
                          <Truck className="h-4 w-4 text-blue-600 group-hover:text-white transition-colors" />
                        </div>
                        <div>
                          <p className="font-semibold text-on-surface hover:text-primary transition-colors flex items-center gap-1.5">
                            {t.name}
                            <ArrowUpRight className="h-3 w-3 text-on-surface-variant/40 group-hover:text-primary transition-colors" />
                          </p>
                          <p className="text-xs font-medium text-primary">{transporterRegistration(t)}</p>
                          {t.contact_person && (
                            <p className="text-xs text-on-surface-variant">{t.contact_person}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Contact */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-on-surface-variant">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <a href={`tel:${t.phone}`} className="text-sm font-medium hover:text-primary transition-colors">
                          {t.phone}
                        </a>
                      </div>
                      {t.alt_phone && (
                        <p className="text-xs text-on-surface-variant ml-5">{t.alt_phone}</p>
                      )}
                    </td>

                    {/* Location */}
                    <td className="px-4 py-3 hidden md:table-cell">
                      {t.city ? (
                        <div className="flex items-center gap-1.5 text-on-surface-variant">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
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
                          {t.vehicle_numbers.slice(0, 2).map((v: string) => (
                            <span key={v} className="inline-block px-2 py-0.5 bg-blue-50 text-blue-700 text-xs font-mono rounded border border-blue-200">
                              {v}
                            </span>
                          ))}
                          {t.vehicle_numbers.length > 2 && (
                            <span
                              onClick={() => setViewTarget(t)}
                              className="inline-block px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded font-medium cursor-pointer hover:bg-gray-200"
                            >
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
                        {/* View Details */}
                        <button
                          onClick={() => setViewTarget(t)}
                          title="View Transporter Details"
                          className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-900 transition-colors"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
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

      {/* Complete Transporter Detail View Modal */}
      {currentViewTarget && (
        <TransporterDetailModal
          transporter={currentViewTarget}
          trips={trips}
          onClose={() => setViewTarget(null)}
          onEdit={() => {
            setEditTarget(currentViewTarget)
            setShowForm(true)
          }}
          onUpdateVehicles={(vehicles: string[]) => handleUpdateVehicles(currentViewTarget.id, vehicles)}
        />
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
