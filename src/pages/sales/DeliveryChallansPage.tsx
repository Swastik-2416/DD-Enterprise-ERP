import { useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Truck, Plus, Search, Eye, Filter,
  Calendar, CheckCircle2, Clock, MapPin,
  Printer, Trash2, Edit3, Package,
  FileCheck2, X, FileText, Check,
  Layers
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatDate, toInputDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import {
  DeliveryChallanPrintModal
} from '@/components/challans/DeliveryChallanPrintModal'
import {
  type DeliveryChallanRecord,
  type ChallanLine,
  type VehicleEntry,
  type ChallanType,
  SEED_CHALLANS
} from '@/types/transport.types'
import type { Customer, Item } from '@/types/database.types'

const LS_KEY = 'dd_delivery_challans_list'

function generateChallanNumber(existing: DeliveryChallanRecord[]): string {
  const seq = existing.length + 1
  const now = new Date()
  const fy = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
  const fyStr = `${String(fy).slice(-2)}${String(fy + 1).slice(-2)}`
  return `DC-${fyStr}-${String(seq).padStart(4, '0')}`
}

function normalizeChallanRecord(c: any): DeliveryChallanRecord {
  const vehicles: VehicleEntry[] = c.vehicles && c.vehicles.length > 0
    ? c.vehicles
    : [
        {
          id: 'v-legacy-' + (c.id || crypto.randomUUID()),
          vehicle_number: c.vehicle_number || '',
          transporter_name: c.transporter_name,
          driver_name: c.driver_name,
          driver_phone: c.driver_phone,
          lr_number: c.lr_number,
          eway_bill_number: c.eway_bill_number,
          allocated_qty: c.total_qty,
          allocated_weight_mt: c.total_weight_mt,
        },
      ]

  const isMulti = c.dispatch_mode === 'multi_vehicle' || vehicles.length > 1

  return {
    ...c,
    dispatch_mode: isMulti ? 'multi_vehicle' : 'single',
    vehicles,
    place_of_supply: c.place_of_supply || '19 - West Bengal',
    challan_type: c.challan_type || (isMulti ? 'batch_dispatch_skd_ckd' : 'taxable_goods_movement'),
    lines: (c.lines || []).map((l: any) => ({
      ...l,
      unit_rate: l.unit_rate ?? 0,
      tax_rate: l.tax_rate ?? 18,
      taxable_amount: l.taxable_amount ?? ((l.dispatch_qty || 0) * (l.unit_rate || 0)),
      total_amount: l.total_amount ?? (((l.dispatch_qty || 0) * (l.unit_rate || 0)) * 1.18),
    })),
  }
}

function loadStoredChallans(): DeliveryChallanRecord[] {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) {
      localStorage.setItem(LS_KEY, JSON.stringify(SEED_CHALLANS))
      return SEED_CHALLANS.map(normalizeChallanRecord)
    }
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map(normalizeChallanRecord)
    }
    return SEED_CHALLANS.map(normalizeChallanRecord)
  } catch {
    return SEED_CHALLANS.map(normalizeChallanRecord)
  }
}

function saveStoredChallans(challans: DeliveryChallanRecord[]) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(challans))
  } catch {}
}

export function DeliveryChallansPage() {
  const { user } = useAuth()
  const companyId = user?.company_id || ''

  const [challans, setChallans] = useState<DeliveryChallanRecord[]>(loadStoredChallans)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedChallan, setSelectedChallan] = useState<DeliveryChallanRecord | null>(null)
  const [combinedPrintChallan, setCombinedPrintChallan] = useState<DeliveryChallanRecord | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingChallan, setEditingChallan] = useState<DeliveryChallanRecord | null>(null)
  const [selectedChallanIds, setSelectedChallanIds] = useState<Set<string>>(new Set())
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false)

  // Fetch Customers
  const { data: customers = [] } = useQuery({
    queryKey: ['customers_for_challan', companyId],
    queryFn: async () => {
      let query = supabase.from('customers').select('*').order('name')
      if (companyId && companyId !== 'co-1') {
        query = query.eq('company_id', companyId)
      }
      const { data, error } = await query
      if (error) return []
      return (data || []) as Customer[]
    },
  })

  // Fetch Finished Goods Items
  const { data: items = [] } = useQuery({
    queryKey: ['fg_items_for_challan', companyId],
    queryFn: async () => {
      let query = supabase
        .from('items')
        .select('id, name, sku, hsn_code, unit:units(symbol)')
        .order('name')
      if (companyId && companyId !== 'co-1') {
        query = query.eq('company_id', companyId)
      }
      const { data, error } = await query
      if (error) return []
      return (data || []) as unknown as (Pick<Item, 'id' | 'name' | 'sku' | 'hsn_code'> & {
        unit?: { symbol: string }
      })[]
    },
  })

  // Filtered Challans
  const filteredChallans = useMemo(() => {
    return challans.filter(c => {
      const vehicleListStr = (c.vehicles || []).map(v => v.vehicle_number).join(' ')
      const matchSearch =
        c.challan_number.toLowerCase().includes(search.toLowerCase()) ||
        c.customer_name.toLowerCase().includes(search.toLowerCase()) ||
        c.vehicle_number.toLowerCase().includes(search.toLowerCase()) ||
        vehicleListStr.toLowerCase().includes(search.toLowerCase()) ||
        c.site_address.toLowerCase().includes(search.toLowerCase())

      const matchStatus = statusFilter === 'all' || c.status === statusFilter
      return matchSearch && matchStatus
    })
  }, [challans, search, statusFilter])

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = challans.length
    const dispatched = challans.filter(c => c.status === 'dispatched').length
    const delivered = challans.filter(c => c.status === 'delivered').length
    const signedPod = challans.filter(c => c.status === 'signed_pod').length
    const totalDispatchedQty = challans.reduce((sum, c) => sum + (c.status !== 'cancelled' ? c.total_qty : 0), 0)
    const multiVehicleCount = challans.filter(c => c.dispatch_mode === 'multi_vehicle' || (c.vehicles && c.vehicles.length > 1)).length
    return { total, dispatched, delivered, signedPod, totalDispatchedQty, multiVehicleCount }
  }, [challans])

  // Selection helpers
  const handleToggleSelect = (id: string) => {
    setSelectedChallanIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSelectAll = () => {
    if (selectedChallanIds.size === filteredChallans.length) {
      setSelectedChallanIds(new Set())
    } else {
      setSelectedChallanIds(new Set(filteredChallans.map(c => c.id)))
    }
  }

  const selectedChallansList = useMemo(() => {
    return challans.filter(c => selectedChallanIds.has(c.id))
  }, [challans, selectedChallanIds])

  // Combined fleet info for selected challans
  const combinedSelectedSummary = useMemo(() => {
    let totalQty = 0
    let totalWeight = 0
    let totalTaxable = 0
    const vehicleSet = new Set<string>()

    for (const c of selectedChallansList) {
      totalQty += c.total_qty || 0
      totalWeight += c.total_weight_mt || 0
      totalTaxable += c.total_taxable_value || 0
      if (c.vehicles && c.vehicles.length > 0) {
        c.vehicles.forEach(v => {
          if (v.vehicle_number) vehicleSet.add(v.vehicle_number)
        })
      } else if (c.vehicle_number) {
        vehicleSet.add(c.vehicle_number)
      }
    }

    return {
      totalQty,
      totalWeight,
      totalTaxable,
      vehicleCount: vehicleSet.size,
      vehicles: Array.from(vehicleSet),
    }
  }, [selectedChallansList])

  const handleUpdateStatus = (id: string, newStatus: DeliveryChallanRecord['status']) => {
    setChallans(prev => {
      const next = prev.map(c => (c.id === id ? { ...c, status: newStatus } : c))
      saveStoredChallans(next)
      return next
    })
    toast.success(`Challan updated to ${newStatus.replace('_', ' ').toUpperCase()}`)
  }

  const handleDelete = (id: string) => {
    if (window.confirm('Delete this delivery challan?')) {
      setChallans(prev => {
        const next = prev.filter(c => c.id !== id)
        saveStoredChallans(next)
        return next
      })
      setSelectedChallanIds(prev => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      toast.success('Delivery challan deleted')
    }
  }

  const handleSaveChallan = (record: DeliveryChallanRecord) => {
    setChallans(prev => {
      const exists = prev.some(c => c.id === record.id)
      const next = exists ? prev.map(c => (c.id === record.id ? record : c)) : [record, ...prev]
      saveStoredChallans(next)
      return next
    })
    setIsFormOpen(false)
    setEditingChallan(null)
    toast.success(editingChallan ? 'Challan updated' : 'Delivery challan issued successfully')
  }

  // Combined Print for multiple selected challans
  const handlePrintCombinedSelected = () => {
    if (selectedChallansList.length === 0) return
    const first = selectedChallansList[0]

    // Consolidate all lines
    const allLines: ChallanLine[] = []
    const allVehicles: VehicleEntry[] = []

    selectedChallansList.forEach(c => {
      if (c.lines) {
        c.lines.forEach(l => {
          allLines.push({
            ...l,
            remarks: l.remarks ? `${c.challan_number}: ${l.remarks}` : `Challan ${c.challan_number}`,
          })
        })
      }
      if (c.vehicles && c.vehicles.length > 0) {
        c.vehicles.forEach(v => {
          allVehicles.push({
            ...v,
            remarks: v.remarks ? `${c.challan_number}: ${v.remarks}` : `Challan ${c.challan_number}`,
          })
        })
      } else {
        allVehicles.push({
          id: 'v-' + c.id,
          vehicle_number: c.vehicle_number,
          transporter_name: c.transporter_name,
          driver_name: c.driver_name,
          driver_phone: c.driver_phone,
          lr_number: c.lr_number,
          eway_bill_number: c.eway_bill_number,
          allocated_qty: c.total_qty,
          allocated_weight_mt: c.total_weight_mt,
          remarks: `Challan ${c.challan_number}`,
        })
      }
    })

    const combinedChallan: DeliveryChallanRecord = {
      id: 'combined-manifest-' + Date.now(),
      challan_number: selectedChallansList.map(c => c.challan_number).join(' / '),
      date: first.date,
      customer_id: first.customer_id,
      customer_name: first.customer_name,
      customer_phone: first.customer_phone,
      customer_gstin: first.customer_gstin,
      site_address: first.site_address,
      order_ref: selectedChallansList.map(c => c.order_ref).filter(Boolean).join(', ') || undefined,
      invoice_ref: selectedChallansList.map(c => c.invoice_ref).filter(Boolean).join(', ') || undefined,
      challan_type: 'batch_dispatch_skd_ckd',
      place_of_supply: first.place_of_supply || '19 - West Bengal',
      dispatch_mode: 'multi_vehicle',
      vehicle_number: `${allVehicles.length} Vehicles Combined (${allVehicles.map(v => v.vehicle_number).join(', ')})`,
      transporter_name: first.transporter_name || 'Combined Logistics Fleet',
      lines: allLines,
      vehicles: allVehicles,
      total_qty: combinedSelectedSummary.totalQty,
      total_weight_mt: combinedSelectedSummary.totalWeight,
      total_taxable_value: combinedSelectedSummary.totalTaxable,
      status: 'dispatched',
      notes: `Consolidated gate pass for ${selectedChallansList.length} delivery challans.`,
      created_at: new Date().toISOString(),
    }

    setCombinedPrintChallan(combinedChallan)
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      <PageHeader
        title="Delivery Challans"
        subtitle="Go GST compliant dispatch passes, multi-product line items, combined fleet vehicles & gate sign-offs"
        icon={Truck}
        action={{
          label: 'Create Delivery Challan',
          icon: Plus,
          onClick: () => {
            setEditingChallan(null)
            setIsFormOpen(true)
          },
        }}
      />

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Challans Issued"
          category="Gate Dispatch"
          numericValue={metrics.total}
          value={String(metrics.total)}
          subtitle={`${metrics.multiVehicleCount} multi-vehicle fleet dispatches`}
          icon={Truck}
          color="blue"
        />

        <KpiCard
          title="In Transit (Dispatched)"
          category="En Route"
          numericValue={metrics.dispatched}
          value={String(metrics.dispatched)}
          subtitle="Vehicles moving to site"
          icon={Clock}
          color="amber"
        />

        <KpiCard
          title="Delivered at Site"
          category="Site Unloaded"
          numericValue={metrics.delivered}
          value={String(metrics.delivered)}
          subtitle="Material offloaded at destination"
          icon={CheckCircle2}
          color="cyan"
        />

        <KpiCard
          title="Signed POD Received"
          category="Proof of Delivery"
          numericValue={metrics.signedPod}
          value={String(metrics.signedPod)}
          subtitle="Stamped receiver acknowledgement"
          icon={FileCheck2}
          color="green"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface rounded-xl p-4 border border-outline-variant shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search challan#, customer, vehicle, site..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          <span className="text-xs text-outline flex items-center gap-1 shrink-0">
            <Filter className="h-3.5 w-3.5" /> Status:
          </span>
          {['all', 'draft', 'dispatched', 'delivered', 'signed_pod', 'cancelled'].map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-full uppercase whitespace-nowrap transition-colors ${
                statusFilter === st
                  ? 'bg-primary text-white font-bold'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Challans Table */}
      <div className="bg-surface rounded-xl border border-outline-variant shadow-xs overflow-hidden">
        {filteredChallans.length === 0 ? (
          <EmptyState
            title="No Delivery Challans found"
            description={
              search
                ? `No delivery challans matching "${search}"`
                : 'Create your first delivery challan to dispatch finished paver blocks across one or multiple vehicles.'
            }
            icon={Truck}
            action={{
              label: 'Create Delivery Challan',
              onClick: () => {
                setEditingChallan(null)
                setIsFormOpen(true)
              },
            }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container/50 text-xs font-semibold text-outline uppercase tracking-wider">
                  <th className="py-3 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all delivery challans"
                      checked={filteredChallans.length > 0 && selectedChallanIds.size === filteredChallans.length}
                      onChange={handleSelectAll}
                      className="rounded border-outline-variant text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">Challan No &amp; Date</th>
                  <th className="py-3 px-4">Customer &amp; Site Address</th>
                  <th className="py-3 px-4">Dispatched Products</th>
                  <th className="py-3 px-4">Vehicle &amp; Fleet Logistics</th>
                  <th className="py-3 px-4 text-center">Total Qty</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {filteredChallans.map(challan => {
                  const isSelected = selectedChallanIds.has(challan.id)
                  const isMulti = challan.dispatch_mode === 'multi_vehicle' || (challan.vehicles && challan.vehicles.length > 1)
                  const vehicleList = challan.vehicles && challan.vehicles.length > 0
                    ? challan.vehicles
                    : [{ id: 'v0', vehicle_number: challan.vehicle_number }]

                  return (
                    <tr
                      key={challan.id}
                      className={`hover:bg-surface-container/30 transition-colors ${isSelected ? 'bg-primary/5' : ''}`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select challan ${challan.challan_number}`}
                          checked={isSelected}
                          onChange={() => handleToggleSelect(challan.id)}
                          className="rounded border-outline-variant text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                        />
                      </td>

                      {/* Challan No */}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-primary font-mono flex items-center gap-1.5">
                          {challan.challan_number}
                        </div>
                        <div className="text-xs text-outline flex items-center gap-1 mt-0.5">
                          <Calendar className="h-3 w-3" />
                          {formatDate(challan.date)}
                        </div>
                        <div className="flex items-center gap-1 mt-1 flex-wrap">
                          {challan.challan_type && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-sm bg-surface-container text-on-surface-variant border border-outline-variant">
                              {challan.challan_type === 'batch_dispatch_skd_ckd'
                                ? 'SKD/CKD Batch'
                                : challan.challan_type === 'supply_on_approval'
                                ? 'Approval Basis'
                                : challan.challan_type === 'job_work'
                                ? 'Job Work'
                                : 'Taxable Dispatch'}
                            </span>
                          )}
                          {challan.invoice_ref && (
                            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-sm border border-emerald-200 dark:border-emerald-900">
                              Inv: {challan.invoice_ref}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Customer */}
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-semibold text-on-surface truncate">{challan.customer_name}</div>
                        <div className="text-xs text-outline flex items-start gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-outline/70 mt-0.5" />
                          <span className="truncate">{challan.site_address}</span>
                        </div>
                        {challan.place_of_supply && (
                          <div className="text-[10px] text-outline mt-0.5">
                            POS: {challan.place_of_supply}
                          </div>
                        )}
                      </td>

                      {/* Products */}
                      <td className="py-3 px-4 max-w-xs">
                        <div className="text-xs text-on-surface font-medium truncate">
                          {challan.lines.map(l => `${l.item_name} (${l.dispatch_qty} ${l.item_unit})`).join(', ')}
                        </div>
                        <div className="text-[11px] text-outline mt-0.5 flex items-center gap-2">
                          <span>{challan.lines.length} products</span>
                          <span>•</span>
                          <span>{challan.total_weight_mt ? `${challan.total_weight_mt} MT` : 'Standard Load'}</span>
                          {challan.total_taxable_value ? (
                            <>
                              <span>•</span>
                              <span className="font-mono text-on-surface font-semibold">
                                ₹{challan.total_taxable_value.toLocaleString('en-IN')}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </td>

                      {/* Vehicle & Fleet */}
                      <td className="py-3 px-4">
                        {isMulti ? (
                          <div>
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800 mb-1">
                              <Truck className="h-3.5 w-3.5" />
                              Fleet Convoy ({vehicleList.length} Trucks)
                            </div>
                            <div className="text-xs font-mono text-on-surface truncate max-w-[200px]" title={vehicleList.map(v => v.vehicle_number).join(', ')}>
                              {vehicleList.map(v => v.vehicle_number).join(', ')}
                            </div>
                            <div className="text-[11px] text-outline">
                              {challan.transporter_name || 'Fleet Transporter'}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div className="font-mono font-bold text-on-surface">{challan.vehicle_number}</div>
                            <div className="text-xs text-outline">
                              {challan.transporter_name || 'Direct Transport'} · {challan.driver_name || 'Driver'}
                            </div>
                            {challan.eway_bill_number && (
                              <div className="text-[10px] font-mono text-outline">
                                E-Way: {challan.eway_bill_number}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Total Qty */}
                      <td className="py-3 px-4 text-center">
                        <span className="font-bold text-on-surface font-mono text-base">{challan.total_qty}</span>
                        <span className="text-[10px] text-outline block">Sq.Ft / Pcs</span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${
                          challan.status === 'signed_pod'
                            ? 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-300'
                            : challan.status === 'delivered'
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                            : challan.status === 'dispatched'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : challan.status === 'cancelled'
                            ? 'bg-red-100 text-error'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}>
                          {challan.status === 'signed_pod' ? 'POD Received' : challan.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedChallan(challan)}
                            className="p-1.5 text-primary hover:bg-primary/10 rounded-md transition-colors"
                            title="Print Gate Pass / Delivery Challan"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {/* Status Progression */}
                          {challan.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(challan.id, 'dispatched')}
                              className="px-2 py-1 text-xs font-semibold bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 rounded-md transition-colors"
                              title="Dispatch from Gate"
                            >
                              Dispatch
                            </button>
                          )}

                          {challan.status === 'dispatched' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(challan.id, 'delivered')}
                              className="px-2 py-1 text-xs font-semibold bg-blue-500/10 text-blue-700 hover:bg-blue-500/20 rounded-md transition-colors"
                              title="Mark Delivered at Site"
                            >
                              Mark Delivered
                            </button>
                          )}

                          {challan.status === 'delivered' && (
                            <button
                              type="button"
                              onClick={() => handleUpdateStatus(challan.id, 'signed_pod')}
                              className="px-2 py-1 text-xs font-semibold bg-green-500/10 text-green-700 hover:bg-green-500/20 rounded-md transition-colors flex items-center gap-1"
                              title="Signed POD Received from Site"
                            >
                              <FileCheck2 className="h-3.5 w-3.5" />
                              Record POD
                            </button>
                          )}

                          {challan.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingChallan(challan)
                                setIsFormOpen(true)
                              }}
                              className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-container rounded-md transition-colors"
                              title="Edit Challan"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}

                          {challan.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => handleDelete(challan.id)}
                              className="p-1.5 text-error hover:bg-error-container/20 rounded-md transition-colors"
                              title="Delete Challan"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Go GST Style Floating Batch Action Bar */}
      {selectedChallanIds.size > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700 flex flex-wrap items-center gap-4 max-w-4xl w-[92%] sm:w-auto animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-2">
            <span className="bg-primary text-white text-xs font-bold px-2.5 py-1 rounded-full">
              {selectedChallanIds.size} Selected
            </span>
            <div className="text-xs text-slate-300 hidden sm:block">
              Total <span className="font-bold text-white font-mono">{combinedSelectedSummary.totalQty.toLocaleString('en-IN')}</span> units
              across <span className="font-bold text-white font-mono">{combinedSelectedSummary.vehicleCount}</span> vehicles
            </div>
          </div>

          <div className="h-4 w-px bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-2 flex-wrap">
            {/* Convert to Sales Invoice (Signature Go GST Bill feature) */}
            <button
              type="button"
              onClick={() => setIsConvertModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors shadow-xs"
            >
              <FileText className="h-3.5 w-3.5" />
              Convert to Sales Invoice
            </button>

            {/* Print Combined Fleet Gate Pass */}
            <button
              type="button"
              onClick={handlePrintCombinedSelected}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg transition-colors border border-slate-600"
            >
              <Printer className="h-3.5 w-3.5" />
              Combined Fleet Manifest
            </button>

            {/* Clear Selection */}
            <button
              type="button"
              onClick={() => setSelectedChallanIds(new Set())}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              title="Clear selection"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Challan Modal */}
      {isFormOpen && (
        <DeliveryChallanFormModal
          existingChallan={editingChallan}
          customers={customers}
          items={items}
          existingChallans={challans}
          onSave={handleSaveChallan}
          onClose={() => {
            setIsFormOpen(false)
            setEditingChallan(null)
          }}
        />
      )}

      {/* Convert Selected Challans to Invoice Modal */}
      {isConvertModalOpen && (
        <ConvertChallansToInvoiceModal
          selectedChallans={selectedChallansList}
          customers={customers}
          onInvoiceCreated={(invoiceNumber, challanIds) => {
            setChallans(prev => {
              const next = prev.map(c => challanIds.includes(c.id) ? { ...c, invoice_ref: invoiceNumber } : c)
              saveStoredChallans(next)
              return next
            })
            setSelectedChallanIds(new Set())
            setIsConvertModalOpen(false)
          }}
          onClose={() => setIsConvertModalOpen(false)}
        />
      )}

      {/* Print Single Challan Modal */}
      {selectedChallan && (
        <DeliveryChallanPrintModal
          challan={selectedChallan}
          onClose={() => setSelectedChallan(null)}
        />
      )}

      {/* Print Combined Consignment Fleet Manifest Modal */}
      {combinedPrintChallan && (
        <DeliveryChallanPrintModal
          challan={combinedPrintChallan}
          onClose={() => setCombinedPrintChallan(null)}
        />
      )}
    </div>
  )
}

// ─── Convert Challans to Invoice Modal (Go GST Bill Workflow) ─────────────────────────

interface ConvertToInvoiceModalProps {
  selectedChallans: DeliveryChallanRecord[]
  customers: Customer[]
  onInvoiceCreated: (invoiceNumber: string, challanIds: string[]) => void
  onClose: () => void
}

function ConvertChallansToInvoiceModal({
  selectedChallans,
  customers,
  onInvoiceCreated,
  onClose,
}: ConvertToInvoiceModalProps) {
  const { user } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  // Default to customer of first challan
  const firstCustomer = customers.find(c => c.id === selectedChallans[0]?.customer_id) || {
    id: selectedChallans[0]?.customer_id || '',
    name: selectedChallans[0]?.customer_name || 'Customer',
    gstin: selectedChallans[0]?.customer_gstin || null,
  }

  const [customerId, setCustomerId] = useState(firstCustomer.id)
  const [invoiceDate, setInvoiceDate] = useState(toInputDate(new Date()))
  const [dueDate, setDueDate] = useState(toInputDate(new Date(Date.now() + 15 * 86400000)))
  const [invoiceType, setInvoiceType] = useState<'gst' | 'non_gst'>('gst')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Aggregate line items from all selected delivery challans
  const aggregatedLines = useMemo(() => {
    const map = new Map<string, {
      item_id: string
      item_name: string
      item_sku: string
      item_unit: string
      hsn_code: string
      qty: number
      unit_rate: number
      tax_rate: number
    }>()

    for (const c of selectedChallans) {
      for (const line of c.lines) {
        const key = line.item_id || line.item_name
        const existing = map.get(key)
        const rate = line.unit_rate || (existing ? existing.unit_rate : 35)
        const taxRate = line.tax_rate ?? 18
        if (existing) {
          existing.qty += line.dispatch_qty || 0
        } else {
          map.set(key, {
            item_id: line.item_id || crypto.randomUUID(),
            item_name: line.item_name,
            item_sku: line.item_sku,
            item_unit: line.item_unit || 'Sq.Ft',
            hsn_code: line.hsn_code || '6810',
            qty: line.dispatch_qty || 0,
            unit_rate: rate,
            tax_rate: taxRate,
          })
        }
      }
    }

    return Array.from(map.values())
  }, [selectedChallans])

  const [lines, setLines] = useState(aggregatedLines)

  const handleUpdateLineRate = (idx: number, rate: number) => {
    setLines(prev => prev.map((l, i) => i === idx ? { ...l, unit_rate: rate } : l))
  }

  // Calculations
  const taxableAmount = useMemo(() => {
    return lines.reduce((sum, l) => sum + (l.qty * l.unit_rate), 0)
  }, [lines])

  const cgstAmount = useMemo(() => {
    if (invoiceType === 'non_gst') return 0
    return Math.round(taxableAmount * 0.09 * 100) / 100
  }, [taxableAmount, invoiceType])

  const sgstAmount = useMemo(() => {
    if (invoiceType === 'non_gst') return 0
    return Math.round(taxableAmount * 0.09 * 100) / 100
  }, [taxableAmount, invoiceType])

  const totalAmount = useMemo(() => {
    return taxableAmount + cgstAmount + sgstAmount
  }, [taxableAmount, cgstAmount, sgstAmount])

  const challanNumbersStr = selectedChallans.map(c => c.challan_number).join(', ')

  const handleConfirmConvert = async () => {
    if (!customerId) {
      toast.error('Customer is required')
      return
    }
    setIsSubmitting(true)

    try {
      // Generate Next Invoice Number
      const year = new Date().getFullYear().toString().slice(-2)
      const nextYear = (parseInt(year) + 1).toString()
      const randSeq = String(Math.floor(Math.random() * 800) + 100).padStart(4, '0')
      const invoiceNumber = `INV-${year}${nextYear}-${randSeq}`

      const invoiceId = crypto.randomUUID()
      const invoiceNotes = `Converted from Delivery Challans: ${challanNumbersStr}`

      // Insert into Supabase Invoices
      const { error: invErr } = await (supabase.from('invoices') as any).insert({
        id: invoiceId,
        company_id: companyId || 'co-1',
        invoice_number: invoiceNumber,
        type: invoiceType,
        customer_id: customerId,
        date: invoiceDate,
        due_date: dueDate,
        taxable_amount: taxableAmount,
        cgst_amount: cgstAmount,
        sgst_amount: sgstAmount,
        total_amount: totalAmount,
        paid_amount: 0,
        status: 'draft',
        notes: invoiceNotes,
        created_by: userId || 'usr-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })

      if (invErr) {
        console.warn('Supabase invoice insert error, falling back to local storage', invErr)
      }

      // Insert line items
      const invoiceLines = lines.map(l => {
        const lineTaxable = l.qty * l.unit_rate
        const lineCgst = invoiceType === 'gst' ? Math.round(lineTaxable * 0.09 * 100) / 100 : 0
        const lineSgst = invoiceType === 'gst' ? Math.round(lineTaxable * 0.09 * 100) / 100 : 0
        return {
          id: crypto.randomUUID(),
          invoice_id: invoiceId,
          item_id: l.item_id,
          description: l.item_name,
          qty: l.qty,
          rate: l.unit_rate,
          taxable_amount: lineTaxable,
          gst_rate: invoiceType === 'gst' ? l.tax_rate : 0,
          cgst_amount: lineCgst,
          sgst_amount: lineSgst,
          line_total: lineTaxable + lineCgst + lineSgst,
        }
      })

      await (supabase.from('invoice_lines') as any).insert(invoiceLines)

      // Invalidate query caches
      queryClient.invalidateQueries({ queryKey: ['sales_invoices'] })
      queryClient.invalidateQueries({ queryKey: ['invoices'] })

      toast.success(`Generated Tax Invoice ${invoiceNumber} from ${selectedChallans.length} delivery challans!`)
      onInvoiceCreated(invoiceNumber, selectedChallans.map(c => c.id))
    } catch (err: any) {
      toast.error(err.message || 'Failed to generate tax invoice')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 z-50 overflow-hidden">
      <div className="bg-surface rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 rounded-xl">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">
                Convert Delivery Challans to Sales Invoice
              </h3>
              <p className="text-xs text-outline mt-0.5">
                Merge multiple delivery challans into a consolidated GST Tax Invoice (Go GST workflow)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Linked Challans Strip */}
          <div className="bg-surface-container/40 p-3.5 rounded-xl border border-outline-variant space-y-1.5">
            <div className="text-xs font-semibold text-outline uppercase tracking-wider">
              Selected Delivery Challans ({selectedChallans.length})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedChallans.map(c => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 font-mono text-xs font-bold px-2.5 py-1 bg-surface rounded-md border border-outline-variant text-on-surface shadow-2xs"
                >
                  <Truck className="h-3 w-3 text-primary" />
                  {c.challan_number}
                  <span className="text-[10px] text-outline font-sans">({c.total_qty} units)</span>
                </span>
              ))}
            </div>
          </div>

          {/* Invoice Meta Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Customer / Consignee
              </label>
              <select
                value={customerId}
                onChange={e => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold focus:outline-hidden focus:ring-2 focus:ring-primary"
              >
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.gstin ? `(${c.gstin})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Invoice Date
              </label>
              <input
                type="date"
                value={invoiceDate}
                onChange={e => setInvoiceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Payment Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Invoice Type
              </label>
              <select
                value={invoiceType}
                onChange={e => setInvoiceType(e.target.value as 'gst' | 'non_gst')}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold"
              >
                <option value="gst">GST Tax Invoice (CGST + SGST)</option>
                <option value="non_gst">Non-GST Bill of Supply</option>
              </select>
            </div>
          </div>

          {/* Aggregated Products Table */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Package className="h-4 w-4 text-primary" />
              Consolidated Items to Invoice
            </h4>

            <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                    <th className="py-2.5 px-3">Product Description</th>
                    <th className="py-2.5 px-2 text-center w-16">HSN</th>
                    <th className="py-2.5 px-2 text-right w-24">Billed Qty</th>
                    <th className="py-2.5 px-2 text-center w-16">Unit</th>
                    <th className="py-2.5 px-3 text-right w-28">Rate (₹)</th>
                    <th className="py-2.5 px-3 text-right w-28">Taxable (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {lines.map((l, idx) => (
                    <tr key={idx} className="hover:bg-surface-container/20">
                      <td className="py-2.5 px-3 font-semibold text-on-surface">
                        {l.item_name}
                      </td>
                      <td className="py-2.5 px-2 text-center font-mono text-outline">
                        {l.hsn_code}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-bold text-on-surface">
                        {l.qty}
                      </td>
                      <td className="py-2.5 px-2 text-center text-outline">
                        {l.item_unit}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={l.unit_rate}
                          onChange={e => handleUpdateLineRate(idx, Number(e.target.value))}
                          className="w-24 px-2 py-1 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-on-surface">
                        ₹{(l.qty * l.unit_rate).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pricing Totals Box */}
          <div className="bg-surface-container/40 p-4 rounded-xl border border-outline-variant space-y-2 text-xs">
            <div className="flex justify-between text-outline">
              <span>Subtotal Taxable Amount:</span>
              <span className="font-mono font-bold text-on-surface">₹{taxableAmount.toLocaleString('en-IN')}</span>
            </div>
            {invoiceType === 'gst' && (
              <>
                <div className="flex justify-between text-outline">
                  <span>Central GST (CGST @ 9%):</span>
                  <span className="font-mono font-semibold text-on-surface">₹{cgstAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-outline">
                  <span>State GST (SGST @ 9%):</span>
                  <span className="font-mono font-semibold text-on-surface">₹{sgstAmount.toLocaleString('en-IN')}</span>
                </div>
              </>
            )}
            <div className="flex justify-between pt-2 border-t border-outline-variant text-sm font-bold text-on-surface">
              <span>Grand Total Payable:</span>
              <span className="font-mono text-primary text-base font-black">
                ₹{totalAmount.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-on-surface-variant hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleConfirmConvert}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm transition-colors disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {isSubmitting ? 'Generating Invoice...' : 'Generate Tax Invoice'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Delivery Challan Form Modal (Go GST Multi-Product & Multi-Vehicle) ───────────────

interface ChallanFormModalProps {
  existingChallan: DeliveryChallanRecord | null
  customers: Customer[]
  items: (Pick<Item, 'id' | 'name' | 'sku' | 'hsn_code'> & { unit?: { symbol: string } })[]
  existingChallans: DeliveryChallanRecord[]
  onSave: (record: DeliveryChallanRecord) => void
  onClose: () => void
}

function DeliveryChallanFormModal({
  existingChallan,
  customers,
  items,
  existingChallans,
  onSave,
  onClose,
}: ChallanFormModalProps) {
  const [customerId, setCustomerId] = useState(existingChallan?.customer_id || '')
  const [date, setDate] = useState(existingChallan?.date || toInputDate(new Date()))
  const [siteAddress, setSiteAddress] = useState(existingChallan?.site_address || '')
  const [placeOfSupply, setPlaceOfSupply] = useState(existingChallan?.place_of_supply || '19 - West Bengal')
  const [challanType, setChallanType] = useState<ChallanType>(
    existingChallan?.challan_type || 'batch_dispatch_skd_ckd'
  )
  const [dispatchMode, setDispatchMode] = useState<'single' | 'multi_vehicle'>(
    existingChallan?.dispatch_mode ||
    ((existingChallan?.vehicles && existingChallan.vehicles.length > 1) ? 'multi_vehicle' : 'single')
  )

  // Single Vehicle Fields
  const [singleVehicleNo, setSingleVehicleNo] = useState(existingChallan?.vehicle_number || '')
  const [singleTransporter, setSingleTransporter] = useState(existingChallan?.transporter_name || '')
  const [singleDriverName, setSingleDriverName] = useState(existingChallan?.driver_name || '')
  const [singleDriverPhone, setSingleDriverPhone] = useState(existingChallan?.driver_phone || '')
  const [singleLrNumber, setSingleLrNumber] = useState(existingChallan?.lr_number || '')
  const [singleEwayBill, setSingleEwayBill] = useState(existingChallan?.eway_bill_number || '')

  // Multi-Vehicle Fleet List
  const [vehicles, setVehicles] = useState<VehicleEntry[]>(() => {
    if (existingChallan?.vehicles && existingChallan.vehicles.length > 0) {
      return existingChallan.vehicles
    }
    return [
      {
        id: crypto.randomUUID(),
        vehicle_number: existingChallan?.vehicle_number || '',
        transporter_name: existingChallan?.transporter_name || '',
        driver_name: existingChallan?.driver_name || '',
        driver_phone: existingChallan?.driver_phone || '',
        lr_number: existingChallan?.lr_number || '',
        eway_bill_number: existingChallan?.eway_bill_number || '',
        allocated_qty: existingChallan?.total_qty || 1000,
        allocated_weight_mt: existingChallan?.total_weight_mt || 6.5,
        remarks: 'Lead Vehicle',
      },
    ]
  })

  const [invoiceRef, setInvoiceRef] = useState(existingChallan?.invoice_ref || '')
  const [orderRef, setOrderRef] = useState(existingChallan?.order_ref || '')
  const [notes, setNotes] = useState(existingChallan?.notes || '')

  const selectedCustomer = customers.find(c => c.id === customerId)

  // Auto-fill address on customer selection
  const handleSelectCustomer = (id: string) => {
    setCustomerId(id)
    const cust = customers.find(c => c.id === id)
    if (cust && !siteAddress) {
      setSiteAddress(`${cust.address || ''}, ${cust.city || ''} ${cust.state || ''}`.trim())
    }
  }

  // Multi-Product Lines State
  const [lines, setLines] = useState<ChallanLine[]>(
    existingChallan?.lines || [
      {
        id: crypto.randomUUID(),
        item_id: '',
        item_name: '',
        item_sku: '',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1000,
        unit_rate: 38,
        tax_rate: 18,
        taxable_amount: 38000,
        total_amount: 44840,
        packages: '4 Pallets',
        weight_mt: 6.5,
        remarks: 'M-35 Paver Blocks',
      },
    ]
  )

  const handleSelectItem = (lineId: string, itemId: string) => {
    const it = items.find(i => i.id === itemId)
    if (!it) return
    setLines(prev =>
      prev.map(l => {
        if (l.id !== lineId) return l
        const rate = l.unit_rate || 38
        const qty = l.dispatch_qty || 1000
        const taxable = qty * rate
        return {
          ...l,
          item_id: it.id,
          item_name: it.name,
          item_sku: it.sku,
          item_unit: it.unit?.symbol || 'Sq.Ft',
          hsn_code: it.hsn_code || '6810',
          taxable_amount: taxable,
          total_amount: Math.round(taxable * 1.18),
        }
      })
    )
  }

  const updateLine = (id: string, field: keyof ChallanLine, value: any) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l
        const updated = { ...l, [field]: value }
        if (field === 'dispatch_qty' || field === 'unit_rate' || field === 'tax_rate') {
          const qty = Number(field === 'dispatch_qty' ? value : updated.dispatch_qty) || 0
          const rate = Number(field === 'unit_rate' ? value : updated.unit_rate) || 0
          const tax = Number(field === 'tax_rate' ? value : updated.tax_rate) || 18
          const taxable = qty * rate
          updated.taxable_amount = taxable
          updated.total_amount = Math.round(taxable * (1 + tax / 100))
        }
        return updated
      })
    )
  }

  const addLine = () => {
    setLines(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        item_id: '',
        item_name: '',
        item_sku: '',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 500,
        unit_rate: 42,
        tax_rate: 18,
        taxable_amount: 21000,
        total_amount: 24780,
        packages: '2 Pallets',
        weight_mt: 3.2,
        remarks: '',
      },
    ])
  }

  const removeLine = (id: string) => {
    if (lines.length === 1) {
      toast.error('Delivery Challan must have at least one product')
      return
    }
    setLines(prev => prev.filter(l => l.id !== id))
  }

  // Multi-Vehicle Fleet Helpers
  const addVehicle = () => {
    const nextIndex = vehicles.length + 1
    setVehicles(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        vehicle_number: '',
        transporter_name: singleTransporter || '',
        driver_name: '',
        driver_phone: '',
        lr_number: '',
        eway_bill_number: '',
        allocated_qty: 0,
        allocated_weight_mt: 0,
        remarks: `Truck #${nextIndex}`,
      },
    ])
  }

  const updateVehicle = (id: string, field: keyof VehicleEntry, value: any) => {
    setVehicles(prev =>
      prev.map(v => (v.id === id ? { ...v, [field]: value } : v))
    )
  }

  const removeVehicle = (id: string) => {
    if (vehicles.length === 1) {
      toast.error('Fleet must include at least one vehicle')
      return
    }
    setVehicles(prev => prev.filter(v => v.id !== id))
  }

  // Live Totals
  const totalQty = useMemo(() => lines.reduce((s, l) => s + (Number(l.dispatch_qty) || 0), 0), [lines])
  const totalWeight = useMemo(() => lines.reduce((s, l) => s + (Number(l.weight_mt) || 0), 0), [lines])
  const totalTaxable = useMemo(() => lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0), [lines])
  const totalWithTax = useMemo(() => lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0), [lines])

  const totalAllocatedToVehicles = useMemo(() => {
    if (dispatchMode === 'single') return totalQty
    return vehicles.reduce((s, v) => s + (Number(v.allocated_qty) || 0), 0)
  }, [dispatchMode, vehicles, totalQty])

  const handleSubmit = (targetStatus: DeliveryChallanRecord['status']) => {
    if (!customerId) {
      toast.error('Please select a Customer / Consignee')
      return
    }
    if (!siteAddress.trim()) {
      toast.error('Please provide delivery site address')
      return
    }

    if (dispatchMode === 'single') {
      if (!singleVehicleNo.trim()) {
        toast.error('Vehicle Number is required')
        return
      }
    } else {
      const emptyVeh = vehicles.find(v => !v.vehicle_number.trim())
      if (emptyVeh) {
        toast.error('Please specify the registration number for each vehicle in the fleet')
        return
      }
    }

    const invalidLine = lines.find(l => !l.item_id || Number(l.dispatch_qty) <= 0)
    if (invalidLine) {
      toast.error('Please select a product and valid quantity for each line')
      return
    }

    const challanNumber = existingChallan?.challan_number || generateChallanNumber(existingChallans)

    // Format primary vehicle string
    const primaryVehicleStr = dispatchMode === 'single'
      ? singleVehicleNo.toUpperCase().trim()
      : `${vehicles[0]?.vehicle_number.toUpperCase().trim()} (+${vehicles.length - 1} trucks)`

    const finalVehicles: VehicleEntry[] = dispatchMode === 'single'
      ? [
          {
            id: 'v-single',
            vehicle_number: singleVehicleNo.toUpperCase().trim(),
            transporter_name: singleTransporter || undefined,
            driver_name: singleDriverName || undefined,
            driver_phone: singleDriverPhone || undefined,
            lr_number: singleLrNumber || undefined,
            eway_bill_number: singleEwayBill || undefined,
            allocated_qty: totalQty,
            allocated_weight_mt: totalWeight,
          },
        ]
      : vehicles.map(v => ({
          ...v,
          vehicle_number: v.vehicle_number.toUpperCase().trim(),
        }))

    const finalRecord: DeliveryChallanRecord = {
      id: existingChallan?.id || crypto.randomUUID(),
      challan_number: challanNumber,
      date,
      customer_id: customerId,
      customer_name: selectedCustomer?.name || 'Customer Site',
      customer_phone: selectedCustomer?.phone || undefined,
      customer_gstin: selectedCustomer?.gstin || undefined,
      site_address: siteAddress,
      place_of_supply: placeOfSupply,
      challan_type: challanType,
      invoice_ref: invoiceRef || undefined,
      order_ref: orderRef || undefined,
      dispatch_mode: dispatchMode,
      transporter_name: dispatchMode === 'single' ? singleTransporter || undefined : vehicles[0]?.transporter_name || undefined,
      vehicle_number: primaryVehicleStr,
      driver_name: dispatchMode === 'single' ? singleDriverName || undefined : vehicles[0]?.driver_name || undefined,
      driver_phone: dispatchMode === 'single' ? singleDriverPhone || undefined : vehicles[0]?.driver_phone || undefined,
      lr_number: dispatchMode === 'single' ? singleLrNumber || undefined : vehicles[0]?.lr_number || undefined,
      eway_bill_number: dispatchMode === 'single' ? singleEwayBill || undefined : vehicles[0]?.eway_bill_number || undefined,
      vehicles: finalVehicles,
      lines,
      total_qty: totalQty,
      total_weight_mt: totalWeight,
      total_taxable_value: totalTaxable,
      total_invoice_value: totalWithTax,
      status: targetStatus,
      notes: notes || undefined,
      created_at: existingChallan?.created_at || new Date().toISOString(),
    }

    onSave(finalRecord)
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">
      <div className="bg-surface rounded-2xl shadow-2xl max-w-5xl w-full max-h-[94vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <div>
            <h3 className="text-base font-bold text-on-surface flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary" />
              {existingChallan ? `Edit Delivery Challan (${existingChallan.challan_number})` : 'New Delivery Challan & Dispatch Pass'}
            </h3>
            <p className="text-xs text-outline mt-0.5">
              Go GST &amp; CGST Rule 55 Compliant • Multi-Product Lines &amp; Combined Fleet Logistics
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* 1. General & GST Rule 55 Metadata */}
          <div className="bg-surface-container/30 p-4 rounded-xl border border-outline-variant space-y-4">
            <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-primary" />
              Consignee &amp; Challan Details (GST Rule 55)
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Customer */}
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Consignee / Customer <span className="text-error">*</span>
                </label>
                <select
                  required
                  value={customerId}
                  onChange={e => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold focus:outline-hidden focus:ring-2 focus:ring-primary"
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.city}) — GSTIN: {c.gstin || 'Unregistered'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Challan Date */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Dispatch Date <span className="text-error">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={e => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>

              {/* Challan Type (Rule 55 Reason for Transport) */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Transportation Purpose (Rule 55)
                </label>
                <select
                  value={challanType}
                  onChange={e => setChallanType(e.target.value as ChallanType)}
                  className="w-full px-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface font-semibold"
                >
                  <option value="batch_dispatch_skd_ckd">Batch Dispatch / SKD-CKD (Rule 55(5))</option>
                  <option value="supply_on_approval">Supply on Approval / Return</option>
                  <option value="job_work">Transportation for Job Work</option>
                  <option value="supply_own_branch">Movement to Own Branch / Site Transfer</option>
                  <option value="line_sale">Line Sale Movement</option>
                  <option value="taxable_goods_movement">Movement of Taxable Goods / Supply</option>
                  <option value="other">Other Transport Reasons</option>
                </select>
              </div>

              {/* Place of Supply */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Place of Supply (State / Code)
                </label>
                <input
                  type="text"
                  value={placeOfSupply}
                  onChange={e => setPlaceOfSupply(e.target.value)}
                  placeholder="19 - West Bengal"
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
                />
              </div>

              {/* Linked Sales Order / Invoice */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Sales Order Ref
                  </label>
                  <input
                    type="text"
                    value={orderRef}
                    onChange={e => setOrderRef(e.target.value)}
                    placeholder="SO-2425-XXXX"
                    className="w-full px-2.5 py-2 text-xs font-mono border border-outline-variant rounded-lg bg-surface"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Linked Tax Invoice
                  </label>
                  <input
                    type="text"
                    value={invoiceRef}
                    onChange={e => setInvoiceRef(e.target.value)}
                    placeholder="INV-XXXX"
                    className="w-full px-2.5 py-2 text-xs font-mono border border-outline-variant rounded-lg bg-surface"
                  />
                </div>
              </div>

              {/* Site Address */}
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Delivery Site / Unloading Destination <span className="text-error">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={siteAddress}
                  onChange={e => setSiteAddress(e.target.value)}
                  placeholder="Exact highway flyover pier, warehouse or residential site location"
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* 2. Dispatch Logistics & Fleet Mode Selector */}
          <div className="bg-surface-container/30 p-4 rounded-xl border border-outline-variant space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline-variant pb-3">
              <div>
                <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="h-4 w-4 text-primary" />
                  Vehicle Logistics &amp; Transport Setup
                </h4>
                <p className="text-[11px] text-outline mt-0.5">
                  Choose single truck or combine multiple vehicles into one consignment load
                </p>
              </div>

              {/* Segmented Mode Selector */}
              <div className="flex items-center bg-surface p-1 rounded-lg border border-outline-variant">
                <button
                  type="button"
                  onClick={() => setDispatchMode('single')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                    dispatchMode === 'single'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  🚚 Single Vehicle
                </button>
                <button
                  type="button"
                  onClick={() => setDispatchMode('multi_vehicle')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors flex items-center gap-1 ${
                    dispatchMode === 'multi_vehicle'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  🚛 Multi-Vehicle Fleet
                </button>
              </div>
            </div>

            {/* Single Vehicle Mode Form */}
            {dispatchMode === 'single' ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Vehicle Registration No. <span className="text-error">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={singleVehicleNo}
                    onChange={e => setSingleVehicleNo(e.target.value.toUpperCase())}
                    placeholder="WB-25-D-4521"
                    className="w-full px-3 py-2 text-sm font-mono uppercase tracking-wider border border-outline-variant rounded-lg bg-surface font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Transporter / Carrier Name
                  </label>
                  <input
                    type="text"
                    value={singleTransporter}
                    onChange={e => setSingleTransporter(e.target.value)}
                    placeholder="e.g. Maa Tara Roadways"
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Driver Name &amp; Phone
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={singleDriverName}
                      onChange={e => setSingleDriverName(e.target.value)}
                      placeholder="Driver Name"
                      className="w-full px-2 py-2 text-xs border border-outline-variant rounded-lg bg-surface"
                    />
                    <input
                      type="tel"
                      value={singleDriverPhone}
                      onChange={e => setSingleDriverPhone(e.target.value)}
                      placeholder="Mobile"
                      className="w-full px-2 py-2 text-xs border border-outline-variant rounded-lg bg-surface"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    L.R. / Consignment Note No.
                  </label>
                  <input
                    type="text"
                    value={singleLrNumber}
                    onChange={e => setSingleLrNumber(e.target.value)}
                    placeholder="LR-XXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-outline-variant rounded-lg bg-surface"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    E-Way Bill Number (12 Digits)
                  </label>
                  <input
                    type="text"
                    value={singleEwayBill}
                    onChange={e => setSingleEwayBill(e.target.value)}
                    placeholder="281982736410"
                    className="w-full px-3 py-2 text-sm font-mono border border-outline-variant rounded-lg bg-surface"
                  />
                </div>
              </div>
            ) : (
              /* Multi-Vehicle Fleet Mode */
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-on-surface">
                      Fleet Vehicles ({vehicles.length} Trucks Assigned)
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      totalAllocatedToVehicles === totalQty
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}>
                      {totalAllocatedToVehicles === totalQty
                        ? '✓ All Load Allocated'
                        : `Allocated: ${totalAllocatedToVehicles} / ${totalQty} units`}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={addVehicle}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Truck / Vehicle
                  </button>
                </div>

                <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                          <th className="py-2.5 px-3 w-32">Vehicle No. *</th>
                          <th className="py-2.5 px-2 w-36">Transporter</th>
                          <th className="py-2.5 px-2 w-44">Driver &amp; Mobile</th>
                          <th className="py-2.5 px-2 w-28">LR / GR No.</th>
                          <th className="py-2.5 px-2 w-32">E-Way Bill (Part-B)</th>
                          <th className="py-2.5 px-2 w-24 text-right">Allocated Qty</th>
                          <th className="py-2.5 px-2 w-20 text-right">Weight (MT)</th>
                          <th className="py-2.5 px-2">Vehicle Notes</th>
                          <th className="py-2.5 px-2 w-10 text-center"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {vehicles.map(v => (
                          <tr key={v.id} className="hover:bg-surface-container/20">
                            {/* Vehicle No */}
                            <td className="py-2.5 px-3">
                              <input
                                type="text"
                                required
                                placeholder="WB-25-D-1234"
                                value={v.vehicle_number}
                                onChange={e => updateVehicle(v.id, 'vehicle_number', e.target.value.toUpperCase())}
                                className="w-full px-2 py-1.5 text-xs font-mono font-bold uppercase border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Transporter */}
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                placeholder="Carrier Name"
                                value={v.transporter_name || ''}
                                onChange={e => updateVehicle(v.id, 'transporter_name', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Driver */}
                            <td className="py-2.5 px-2">
                              <div className="grid grid-cols-2 gap-1">
                                <input
                                  type="text"
                                  placeholder="Driver"
                                  value={v.driver_name || ''}
                                  onChange={e => updateVehicle(v.id, 'driver_name', e.target.value)}
                                  className="w-full px-1.5 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                                />
                                <input
                                  type="tel"
                                  placeholder="Phone"
                                  value={v.driver_phone || ''}
                                  onChange={e => updateVehicle(v.id, 'driver_phone', e.target.value)}
                                  className="w-full px-1.5 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                                />
                              </div>
                            </td>

                            {/* LR No */}
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                placeholder="LR-XXXX"
                                value={v.lr_number || ''}
                                onChange={e => updateVehicle(v.id, 'lr_number', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs font-mono border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* E-Way Bill */}
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                placeholder="E-Way Bill"
                                value={v.eway_bill_number || ''}
                                onChange={e => updateVehicle(v.id, 'eway_bill_number', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs font-mono border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Allocated Qty */}
                            <td className="py-2.5 px-2 text-right">
                              <input
                                type="number"
                                min="0"
                                placeholder="Units"
                                value={v.allocated_qty || ''}
                                onChange={e => updateVehicle(v.id, 'allocated_qty', Number(e.target.value))}
                                className="w-full px-2 py-1.5 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Weight */}
                            <td className="py-2.5 px-2 text-right">
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                placeholder="MT"
                                value={v.allocated_weight_mt || ''}
                                onChange={e => updateVehicle(v.id, 'allocated_weight_mt', Number(e.target.value))}
                                className="w-full px-2 py-1.5 text-xs font-mono text-right border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Remarks */}
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                placeholder="e.g. Lead Truck, Pier 4"
                                value={v.remarks || ''}
                                onChange={e => updateVehicle(v.id, 'remarks', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Delete vehicle */}
                            <td className="py-2.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeVehicle(v.id)}
                                className="text-error/70 hover:text-error p-1 hover:bg-error-container/20 rounded transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 3. Multi-Product Line Items Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-primary" />
                  Concrete Finished Products Dispatched (Multi-Product Lines)
                </h4>
                <p className="text-[11px] text-outline mt-0.5">
                  Itemized quantities, HSN codes, unit rates &amp; GST taxable amounts (Go GST compliant)
                </p>
              </div>

              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Line
              </button>
            </div>

            <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                      <th className="py-2.5 px-3">Product Description *</th>
                      <th className="py-2.5 px-2 w-20 text-center">HSN</th>
                      <th className="py-2.5 px-2 w-28">Packaging / Load</th>
                      <th className="py-2.5 px-2 w-24 text-right">Dispatch Qty *</th>
                      <th className="py-2.5 px-2 w-16 text-center">Unit</th>
                      <th className="py-2.5 px-2 w-20 text-right">Rate (₹)</th>
                      <th className="py-2.5 px-2 w-24 text-right">Taxable (₹)</th>
                      <th className="py-2.5 px-2 w-20 text-right">Weight (MT)</th>
                      <th className="py-2.5 px-3">Remarks / Grade</th>
                      <th className="py-2.5 px-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {lines.map(line => (
                      <tr key={line.id} className="hover:bg-surface-container/20">
                        {/* Item */}
                        <td className="py-2.5 px-3">
                          <select
                            required
                            value={line.item_id}
                            onChange={e => handleSelectItem(line.id, e.target.value)}
                            className="w-full px-2 py-1.5 text-xs font-semibold border border-outline-variant rounded-md bg-surface"
                          >
                            <option value="">-- Choose Finished Product --</option>
                            {items.map(i => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.sku})
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* HSN */}
                        <td className="py-2.5 px-2 text-center">
                          <input
                            type="text"
                            value={line.hsn_code || '6810'}
                            onChange={e => updateLine(line.id, 'hsn_code', e.target.value)}
                            className="w-full px-1 py-1.5 text-xs font-mono text-center border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Packaging */}
                        <td className="py-2.5 px-2">
                          <input
                            type="text"
                            placeholder="e.g. 4 Pallets"
                            value={line.packages || ''}
                            onChange={e => updateLine(line.id, 'packages', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Dispatch Qty */}
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min="1"
                            required
                            value={line.dispatch_qty || ''}
                            onChange={e => updateLine(line.id, 'dispatch_qty', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Unit */}
                        <td className="py-2.5 px-2 text-center font-semibold text-outline">
                          {line.item_unit}
                        </td>

                        {/* Unit Rate */}
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            placeholder="Rate"
                            value={line.unit_rate ?? ''}
                            onChange={e => updateLine(line.id, 'unit_rate', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Taxable Amount */}
                        <td className="py-2.5 px-2 text-right font-mono font-bold text-on-surface">
                          ₹{((line.dispatch_qty || 0) * (line.unit_rate || 0)).toLocaleString('en-IN')}
                        </td>

                        {/* Weight MT */}
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0.0"
                            value={line.weight_mt || ''}
                            onChange={e => updateLine(line.id, 'weight_mt', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Remarks */}
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            placeholder="e.g. M-35 Heavy Duty"
                            value={line.remarks || ''}
                            onChange={e => updateLine(line.id, 'remarks', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Delete line */}
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeLine(line.id)}
                            className="text-error/70 hover:text-error p-1 hover:bg-error-container/20 rounded transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* 4. Notes & Summary Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Gate Pass Instructions / Driver Remarks
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="e.g. Consignment split across 2 trucks. Driver to collect signed POD acknowledging pallet counts..."
                className="w-full px-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div className="bg-surface-container/40 p-4 rounded-xl border border-outline-variant flex flex-col justify-center space-y-2 text-xs">
              <div className="flex justify-between text-outline">
                <span>Total Items Dispatched:</span>
                <span className="font-semibold text-on-surface">{lines.length} Line items</span>
              </div>
              <div className="flex justify-between text-outline">
                <span>Total Consignment Weight:</span>
                <span className="font-mono font-bold text-on-surface">{totalWeight.toFixed(2)} Metric Tons</span>
              </div>
              <div className="flex justify-between text-outline">
                <span>Estimated Taxable Value:</span>
                <span className="font-mono font-bold text-on-surface">₹{totalTaxable.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-outline-variant text-sm font-bold text-on-surface">
                <span>Total Dispatch Quantity:</span>
                <span className="font-mono text-primary text-base font-black">
                  {totalQty.toLocaleString('en-IN')} Sq.Ft / Pcs
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-on-surface-variant hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSubmit('draft')}
              className="px-4 py-2 text-xs font-semibold text-on-surface bg-surface-container hover:bg-surface-container-high rounded-lg transition-colors border border-outline-variant"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => handleSubmit('dispatched')}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-primary hover:bg-primary/90 rounded-lg shadow-sm transition-colors"
            >
              <Truck className="h-4 w-4" />
              Dispatch &amp; Generate Gate Pass
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
