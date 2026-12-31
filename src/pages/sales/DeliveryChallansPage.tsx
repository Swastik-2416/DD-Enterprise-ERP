import { SalesSync, useSalesDocuments } from '@/lib/salesDocuments'
import type { SalesOrderRecord } from '@/types/sales.types'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { LinkedInvoice, useInvoices } from './InvoicesPage'
import { quotationAddress, invoiceDependency, linkedInvoiceRef, available, dispatchAmounts, dispatchLines, issued, reference } from '@/lib/workflows'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Truck, Plus, Search, Eye, Filter,
  Calendar, CheckCircle2, Clock, MapPin,
  Printer, Trash2, Edit3, Package,
  FileCheck2, X, FileText,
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
} from '@/types/transport.types'
import type { Customer, Item } from '@/types/database.types'


export function DeliveryChallansPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''

  const sales = useSalesDocuments()
  const {challans,orders,quotes} = sales
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedChallan, setSelectedChallan] = useState<DeliveryChallanRecord | null>(null)
  const [combinedPrintChallan, setCombinedPrintChallan] = useState<DeliveryChallanRecord | null>(null)
  const [params,setParams] = useSearchParams()
  const from = params.get('from')
  const navigate = useNavigate()
  const { data:bills = [], isSuccess: loaded } = useInvoices(companyId)
  const proformaSources = useMemo(() => sales.proformas.map((p): SalesOrderRecord => ({
    id:p.id, order_number:p.invoice_number, customer_id:p.customer_id, customer_name:p.customer.name,
    customer_phone:p.customer.phone || '', customer_gstin:p.customer.gstin || '', date:p.date,
    site_address:p.shipping_address || p.customer.address || '', promised_delivery_date:p.due_date || p.date,
    payment_terms:p.payment_terms || '', dispatch_mode:orders.find(o => o.id === p.order_id)?.dispatch_mode || '',
    status:p.status === 'cancelled' || invoiceDependency(p.id,bills) ? 'cancelled' : 'confirmed',
    lines:(p.lines || []).map(l => ({
      id:l.id,item_id:l.item_id || '',item_name:l.description || l.item?.name || '',item_unit:l.item?.unit?.symbol || 'Pcs',
      item_sku:l.item?.sku || '',hsn_code:l.item?.hsn_code || '',ordered_qty:l.qty,rate:l.rate,gst_rate:l.gst_rate,
      pending_qty:l.qty,dispatched_qty:0,taxable_amount:l.taxable_amount,cgst_amount:l.cgst_amount,sgst_amount:l.sgst_amount,
      total_amount:l.line_total,production_status:'pending',
    })),
    total_amount:p.total_amount,total_qty:0,total_dispatched_qty:0,advance_received:0,balance_receivable:p.total_amount,
    taxable_amount:p.taxable_amount,cgst_amount:p.cgst_amount,sgst_amount:p.sgst_amount,created_at:p.created_at,
  })),[sales.proformas,orders,bills])
  const sources = [...orders,...quotes,...proformaSources]
  const source = sources.find(d => d.id === from)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const closeForm = () => {
    setIsFormOpen(false)
    setEditingChallan(null)
    if (from) setParams({}, {replace:true})
  }
  const nextNumber = sales.nextNumber('DC')
  const draft = useMemo<DeliveryChallanRecord | null>(() => {
    if (!source || ('quote_number' in source && !loaded)) return null
    const pi = sales.proformas.find(p => p.id === source.id)
    const quote = 'quote_number' in source ? source : quotes.find(q => q.quote_number === source.quote_ref)
    const lines = dispatchLines(source,challans,bills)
    return {
      billing_name:pi?.billing_name || quote?.billing_name, billing_address:pi?.billing_address || (quote && quotationAddress(quote,'billing')),
      consignee_name:pi?.consignee_name || quote?.shipping_name,
      id:crypto.randomUUID(), source_id:source.id, order_ref:reference(source),
      challan_number:nextNumber, date:toInputDate(new Date()),
      customer_id:source.customer_id || '',customer_name:source.customer_name,
      customer_phone:source.customer_phone,customer_gstin:source.customer_gstin,
      site_address:('quote_number' in source && quotationAddress(source,'shipping')) || source.site_address || '',
      dispatch_mode: 'dispatch_mode' in source && source.dispatch_mode === 'Hand Delivery' ? 'hand_delivery' : 'single',
      vehicle_number:'',status:'draft',challan_type:'taxable_goods_movement',
      lines,total_qty:lines.reduce((sum,l)=>sum+l.dispatch_qty,0),created_at:new Date().toISOString(),
    }
  },[source,loaded,challans,bills,nextNumber])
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
    const totalDispatchedQty = challans.reduce((sum, c) => sum + (issued(c) ? c.total_qty : 0), 0)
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
    if (filteredChallans.every(c => selectedChallanIds.has(c.id))) {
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

  const canDispatch = (record: DeliveryChallanRecord) => {
    if (!record.source_id && !record.order_ref) return true
    const parent = sources.find(d => record.source_id ? d.id === record.source_id : reference(d) === record.order_ref)
    if (!parent && !record.source_id) return true
    if (!parent || (parent.customer_id && parent.customer_id !== record.customer_id) || ['cancelled','converted','declined','expired'].includes(parent.status)
        || ('quote_number' in parent && !loaded)) {
      toast.error('Check the source document and customer before dispatch.')
      return false
    }
    const remaining = dispatchLines(parent,challans.filter(c => c.id !== record.id),bills)
    for (const l of record.lines) {
      const row = remaining.find(r => r.item_id === l.item_id && (!l.source_line_id || r.source_line_id === l.source_line_id))
      if (!row || !(l.dispatch_qty > 0) || l.dispatch_qty > row.dispatch_qty) {
        toast.error(l.item_name + ' exceeds the remaining quantity. Check ' + reference(parent))
        return false
      }
      row.dispatch_qty -= l.dispatch_qty
    }
    return true
  }

  const handleUpdateStatus = async (id: string, newStatus: DeliveryChallanRecord['status']) => {
    const current = challans.find(c => c.id === id)
    if (current && newStatus === 'dispatched') {
      if (current.dispatch_mode !== 'hand_delivery' && !current.vehicle_number.trim()) {
        setEditingChallan(current)
        setIsFormOpen(true)
        return
      }
      if (!canDispatch(current)) return
    }
    if (!current || !await sales.save({...current,status:newStatus})) return
    toast.success(`Challan updated to ${newStatus.replace('_', ' ').toUpperCase()}`)
  }

  const handleDelete = async (id: string) => {
    const current = challans.find(c => c.id === id)
    if (current && window.confirm('Archive this delivery challan?')) {
      if (!await sales.save({...current,_archive:true})) return
      setSelectedChallanIds(prev => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      toast.success('Delivery challan archived')
    }
  }

  const handleSaveChallan = async (record: DeliveryChallanRecord) => {
    if (!canDispatch(record)) return
    if (!await sales.save({...draft,...editingChallan,...record,challan_number: editingChallan?.challan_number ?? nextNumber})) return
    closeForm()
    toast.success(record.status === 'draft' ? 'Challan draft saved' : editingChallan ? 'Challan updated' : 'Delivery challan issued successfully')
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
            remarks: [c.challan_number, c.dispatch_mode === 'hand_delivery' && 'Hand Delivery', l.remarks].filter(Boolean).join(' · '),
          })
        })
      }
      if (c.dispatch_mode === 'hand_delivery') return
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
      challan_type: allVehicles.length ? 'batch_dispatch_skd_ckd' : first.challan_type,
      place_of_supply: first.place_of_supply || '19 - West Bengal',
      dispatch_mode: allVehicles.length ? 'multi_vehicle' : 'hand_delivery',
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

  if (sales.notice) return sales.notice
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      <SalesSync sales={sales} />
      <PageHeader
        title="Delivery Challans"
        subtitle="Track dispatches and invoice the remaining quantities for one or more challans."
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
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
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

        <label className="flex items-center gap-2 w-full sm:w-auto text-xs text-on-surface-variant">
          <Filter className="h-4 w-4" /> Status
          <select
            value={statusFilter}
            onChange={event => setStatusFilter(event.target.value)}
            className="flex-1 rounded-lg border border-outline-variant bg-surface p-2 text-sm capitalize"
          >
            {['all', 'draft', 'dispatched', 'delivered', 'signed_pod', 'cancelled'].map(st => (
              <option key={st} value={st}>{st.replaceAll('_', ' ').replace('pod', 'POD')}</option>
            ))}
          </select>
        </label>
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
          <div className="register-scroll overflow-x-auto">
            <table className="sales-register w-full text-left border-collapse text-sm">
              <thead className="bulk-select">
                <tr className="border-b border-outline-variant bg-surface-container/50 text-xs font-semibold text-outline uppercase tracking-wider">
                  <th className="py-3 px-3 w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all delivery challans"
                      checked={filteredChallans.length > 0 && filteredChallans.every(c => selectedChallanIds.has(c.id))}
                      onChange={handleSelectAll}
                      className="rounded border-outline-variant text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                    />
                    <span className="select-all-label">Select all</span>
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
                  const unbilled = available(challan,bills)
                  const bill = invoiceDependency(challan.id,bills) || linkedInvoiceRef(challan,bills)
                  const child = bill || (challan.prebill_return && 'sales return')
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
                      <td data-label="Select" className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select challan ${challan.challan_number}`}
                          checked={isSelected}
                          onChange={() => handleToggleSelect(challan.id)}
                          className="rounded border-outline-variant text-primary focus:ring-primary h-4 w-4 cursor-pointer"
                        />
                      </td>

                      {/* Challan No */}
                      <td data-label="Challan" className="py-3 px-4">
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
                          {challan.order_ref && <span className="text-xs text-outline">{challan.order_ref}</span>}
                          {bills.filter(b => b.status !== 'cancelled' && b.allocations?.some(a => a.key.startsWith(challan.id + ':')))
                            .map(b => <span key={b.id} className="text-xs text-primary">{b.invoice_number}</span>)}
                          {challan.invoice_ref && (
                            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded-sm border border-emerald-200 dark:border-emerald-900">
                              Inv: {challan.invoice_ref}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Customer */}
                      <td data-label="Customer" className="py-3 px-4 max-w-xs">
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
                      <td data-label="Products" className="py-3 px-4 max-w-xs">
                        <div className="text-xs text-on-surface font-medium truncate">
                          {challan.lines.map(l => `${l.item_name} (${l.dispatch_qty} ${l.item_unit})`).join(', ')}
                        </div>
                        {loaded && unbilled.map(l => <div key={l.id} className="text-xs text-primary mt-1">
                          To invoice · {l.qty} {l.unit} · {l.description}
                        </div>)}
                        <div className="text-[11px] text-outline mt-0.5 flex items-center gap-2">
                          <span>{challan.lines.length} products</span>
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
                      <td data-label="Transport" className="py-3 px-4">
                        {challan.dispatch_mode === 'hand_delivery' ? 'Hand Delivery' : isMulti ? (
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
                      <td data-label="Quantity" className="py-3 px-4 text-center">
                        <span className="font-bold text-on-surface font-mono text-base">{challan.total_qty}</span>
                        <span className="text-[10px] text-outline block">Sq.Ft / Pcs</span>
                      </td>

                      {/* Status */}
                      <td data-label="Status" className="py-3 px-4 text-center">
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
                      <td data-label="" className="py-3 px-4 text-right">
                        <div className="flex flex-wrap min-w-40 max-w-60 items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedChallan(challan)}
                            className="p-1.5 text-primary hover:bg-primary/10 rounded-md transition-colors"
                            title="Print Gate Pass / Delivery Challan"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {issued(challan) && loaded && !linkedInvoiceRef(challan,bills) && (
                            unbilled.length ?
                            <button className="doc-action" onClick={() => {
                              setSelectedChallanIds(new Set([challan.id]))
                              setIsConvertModalOpen(true)
                            }}>Invoice</button> : <span className="text-xs text-emerald-800">{!bill && challan.prebill_return ? 'Returned' : 'Billed'}</span>
                          )}
                          {isManager && loaded && issued(challan) && !bill &&
                            <button className="doc-action" onClick={() => navigate('/sales/credit-notes?challan=' + encodeURIComponent(challan.id))}>
                              {challan.prebill_return ? 'Edit return' : 'Return'}
                            </button>}
                          {child && <span className="text-xs text-outline">Remove {child} first to edit or delete</span>}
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

                          {loaded && !child && (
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

                          {loaded && !child && (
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
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-3 mx-auto z-10 bg-slate-900 text-white px-3 sm:px-5 py-3 rounded-lg border border-slate-700 flex flex-wrap items-center gap-2 max-w-4xl w-full sm:w-auto animate-in fade-in slide-in-from-bottom-4 duration-200">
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
              onClick={() => {
                if (!loaded || selectedChallansList.some(c => !available(c,bills).length || c.customer_id !== selectedChallansList[0].customer_id)) {
                  toast.error('Select dispatched challans with unbilled quantities for one customer.')
                  return
                }
                setIsConvertModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors shadow-xs"
            >
              <FileText className="h-3.5 w-3.5" />
              Create invoice
            </button>

            {/* Print Combined Fleet Gate Pass */}
            <button
              type="button"
              onClick={handlePrintCombinedSelected}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg transition-colors border border-slate-600"
            >
              <Printer className="h-3.5 w-3.5" />
              Print manifest
            </button>

            {/* Clear Selection */}
            <button
              type="button"
              onClick={() => setSelectedChallanIds(new Set())}
              className="max-sm:absolute max-sm:right-2 max-sm:top-2 p-1.5 text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
              title="Clear selection"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Challan Modal */}
      {from && !source && <p role="alert">Source document unavailable for this company.</p>}
      {source && !loaded && "quote_number" in source && <p role="status">Waiting for invoice balances before dispatch.</p>}
      {draft && !draft.lines.length && <p role="status">No quantity remains to dispatch.</p>}
      {(isFormOpen || !!draft?.lines.length) && (
        <DeliveryChallanFormModal
          existingChallan={editingChallan ?? draft}
          customers={customers}
          items={items}
          editing={!!editingChallan} nextNumber={nextNumber}
          onSave={handleSaveChallan}
          onClose={closeForm}
        />
      )}

      {isConvertModalOpen && (
        <LinkedInvoice docs={selectedChallansList} bills={bills} onClose={() => {
          setIsConvertModalOpen(false)
          setSelectedChallanIds(new Set())
        }} />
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

interface ChallanFormModalProps {
  existingChallan: DeliveryChallanRecord | null
  customers: Customer[]
  items: (Pick<Item, 'id' | 'name' | 'sku' | 'hsn_code'> & { unit?: { symbol: string } })[]
  editing: boolean
  nextNumber: string
  onSave: (record: DeliveryChallanRecord) => void
  onClose: () => void
}

function DeliveryChallanFormModal({
  existingChallan,
  customers,
  items,
  editing, nextNumber,
  onSave,
  onClose,
}: ChallanFormModalProps) {
  const linked = !!existingChallan?.source_id
  const [customerId, setCustomerId] = useState(existingChallan?.customer_id || '')
  const [date, setDate] = useState(existingChallan?.date || toInputDate(new Date()))
  const [siteAddress, setSiteAddress] = useState(existingChallan?.site_address || '')
  const [placeOfSupply, setPlaceOfSupply] = useState(existingChallan?.place_of_supply || '19 - West Bengal')
  const [challanType, setChallanType] = useState<ChallanType>(
    existingChallan?.challan_type || 'batch_dispatch_skd_ckd'
  )
  const [dispatchMode, setDispatchMode] = useState<NonNullable<DeliveryChallanRecord['dispatch_mode']>>(
    existingChallan?.dispatch_mode ||
    ((existingChallan?.vehicles && existingChallan.vehicles.length > 1) ? 'multi_vehicle' : 'single')
  )

  const handDelivery = dispatchMode === 'hand_delivery'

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
          const tax = Number(field === 'tax_rate' ? value : updated.tax_rate) || 0
          Object.assign(updated, dispatchAmounts(qty,rate,tax))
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
    if (dispatchMode !== 'multi_vehicle') return totalQty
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
      if (targetStatus !== 'draft' && !singleVehicleNo.trim()) {
        toast.error('Vehicle Number is required')
        return
      }
    } else if (dispatchMode === 'multi_vehicle') {
      const emptyVeh = vehicles.find(v => !v.vehicle_number.trim())
      if (emptyVeh) {
        toast.error('Please specify the registration number for each vehicle in the fleet')
        return
      }
    }

    const invalidLine = lines.find(l => !l.item_id || !(Number(l.dispatch_qty) > 0) || (l.unit_rate ?? 0) < 0)
    if (!lines.length || invalidLine) {
      toast.error('Please select a product and valid quantity for each line')
      return
    }

    const challanNumber = existingChallan?.challan_number || nextNumber

    // Format primary vehicle string
    const primaryVehicleStr = handDelivery ? '' : dispatchMode === 'single'
      ? singleVehicleNo.toUpperCase().trim()
      : `${vehicles[0]?.vehicle_number.toUpperCase().trim()} (+${vehicles.length - 1} trucks)`

    const finalVehicles: VehicleEntry[] = handDelivery ? [] : dispatchMode === 'single'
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
      source_id: existingChallan?.source_id,
      challan_number: challanNumber,
      date,
      customer_id: customerId,
      customer_name: selectedCustomer?.name || existingChallan?.customer_name || 'Customer Site',
      customer_phone: selectedCustomer?.phone || undefined,
      customer_gstin: selectedCustomer?.gstin || undefined,
      site_address: siteAddress,
      place_of_supply: placeOfSupply,
      challan_type: challanType,
      invoice_ref: invoiceRef || undefined,
      order_ref: orderRef || undefined,
      dispatch_mode: dispatchMode,
      transporter_name: finalVehicles[0]?.transporter_name || undefined,
      vehicle_number: primaryVehicleStr,
      driver_name: finalVehicles[0]?.driver_name || undefined,
      driver_phone: finalVehicles[0]?.driver_phone || undefined,
      lr_number: finalVehicles[0]?.lr_number || undefined,
      eway_bill_number: finalVehicles[0]?.eway_bill_number || undefined,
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
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">
      <div className="bg-surface rounded-lg max-w-5xl w-full max-h-[94vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <div>
            <h3 className="text-base font-bold text-on-surface flex items-center gap-2">
              <Truck className="h-5 w-5 text-primary" />
              {existingChallan && editing ? `Edit Delivery Challan (${existingChallan.challan_number})` : 'New Delivery Challan & Dispatch Pass'}
            </h3>
            <p className="text-xs text-outline mt-0.5">
              {linked ? "From " + orderRef + " · Review quantities and enter vehicle details." : "Enter the customer, vehicle and products for dispatch."}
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
                  disabled={linked && !!existingChallan?.customer_id} value={customerId}
                  onChange={e => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold focus:outline-hidden focus:ring-2 focus:ring-primary"
                >
                  <option value="">-- Choose Customer --</option>
                  {linked && !selectedCustomer && <option value={customerId}>{existingChallan?.customer_name}</option>}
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
                    Order / quotation ref
                  </label>
                  <input
                    type="text"
                    readOnly={linked} value={orderRef}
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
                  Delivery Mode
                </h4>
              </div>
              <div className="flex flex-wrap gap-1 bg-surface p-1 rounded-lg border border-outline-variant">
                {([
                  ['single', 'Single vehicle'],
                  ['multi_vehicle', 'Multi-vehicle fleet'],
                  ['hand_delivery', 'Hand Delivery'],
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={dispatchMode === mode}
                    onClick={() => setDispatchMode(mode)}
                    className="px-3 py-2 text-xs font-semibold rounded-md text-on-surface-variant aria-pressed:bg-primary aria-pressed:text-white"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {handDelivery ? null : dispatchMode === 'single' ? (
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
                  <div className="register-scroll overflow-x-auto">
                    <table className="sales-register entry-lines w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                          <th className="py-2.5 px-3 w-32">Vehicle No. *</th>
                          <th className="py-2.5 px-2 w-36">Transporter</th>
                          <th className="py-2.5 px-2 w-44">Driver &amp; Mobile</th>
                          <th className="py-2.5 px-2 w-28">LR / GR No.</th>
                          <th className="py-2.5 px-2 w-32">E-Way Bill (Part-B)</th>
                          <th className="py-2.5 px-2 w-24 text-right">Allocated Qty</th>
                          <th className="py-2.5 px-2">Vehicle Notes</th>
                          <th className="py-2.5 px-2 w-10 text-center"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant">
                        {vehicles.map(v => (
                          <tr key={v.id} className="hover:bg-surface-container/20">
                            {/* Vehicle No */}
                            <td data-label="Vehicle No. *" className="py-2.5 px-3">
                              <input aria-label="Vehicle No. *"
                                type="text"
                                required
                                placeholder="WB-25-D-1234"
                                value={v.vehicle_number}
                                onChange={e => updateVehicle(v.id, 'vehicle_number', e.target.value.toUpperCase())}
                                className="w-full px-2 py-1.5 text-xs font-mono font-bold uppercase border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Transporter */}
                            <td data-label="Transporter" className="py-2.5 px-2">
                              <input aria-label="Transporter"
                                type="text"
                                placeholder="Carrier Name"
                                value={v.transporter_name || ''}
                                onChange={e => updateVehicle(v.id, 'transporter_name', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Driver */}
                            <td data-label="Driver &amp; Mobile" className="py-2.5 px-2">
                              <div className="grid sm:grid-cols-2 gap-1">
                                <input aria-label="Driver name"
                                  type="text"
                                  placeholder="Driver"
                                  value={v.driver_name || ''}
                                  onChange={e => updateVehicle(v.id, 'driver_name', e.target.value)}
                                  className="w-full px-1.5 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                                />
                                <input aria-label="Driver phone"
                                  type="tel"
                                  placeholder="Phone"
                                  value={v.driver_phone || ''}
                                  onChange={e => updateVehicle(v.id, 'driver_phone', e.target.value)}
                                  className="w-full px-1.5 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                                />
                              </div>
                            </td>

                            {/* LR No */}
                            <td data-label="LR / GR No." className="py-2.5 px-2">
                              <input aria-label="LR / GR No."
                                type="text"
                                placeholder="LR-XXXX"
                                value={v.lr_number || ''}
                                onChange={e => updateVehicle(v.id, 'lr_number', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs font-mono border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* E-Way Bill */}
                            <td data-label="E-Way Bill (Part-B)" className="py-2.5 px-2">
                              <input aria-label="E-Way Bill (Part-B)"
                                type="text"
                                placeholder="E-Way Bill"
                                value={v.eway_bill_number || ''}
                                onChange={e => updateVehicle(v.id, 'eway_bill_number', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs font-mono border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Allocated Qty */}
                            <td data-label="Allocated Qty" className="py-2.5 px-2 text-right">
                              <input aria-label="Allocated Qty"
                                type="number"
                                min="0"
                                placeholder="Units"
                                value={v.allocated_qty || ''}
                                onChange={e => updateVehicle(v.id, 'allocated_qty', Number(e.target.value))}
                                className="w-full px-2 py-1.5 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Remarks */}
                            <td data-label="Vehicle Notes" className="py-2.5 px-2">
                              <input aria-label="Vehicle Notes"
                                type="text"
                                placeholder="e.g. Lead Truck, Pier 4"
                                value={v.remarks || ''}
                                onChange={e => updateVehicle(v.id, 'remarks', e.target.value)}
                                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                              />
                            </td>

                            {/* Delete vehicle */}
                            <td data-label="" className="py-2.5 px-2 text-center">
                              <button aria-label="Remove vehicle"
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
                  Itemized quantities, HSN codes, unit rates &amp; GST taxable amounts
                </p>
              </div>

              <button
                type="button"
                hidden={linked} disabled={linked} onClick={addLine}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Product Line
              </button>
            </div>

            <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
              <div className="register-scroll overflow-x-auto">
                <table className="sales-register entry-lines w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                      <th className="py-2.5 px-3">Product Description *</th>
                      <th className="py-2.5 px-2 w-20 text-center">HSN</th>
                      <th className="py-2.5 px-2 w-28">Packaging / Load</th>
                      <th className="py-2.5 px-2 w-24 text-right">Dispatch Qty *</th>
                      <th className="py-2.5 px-2 w-16 text-center">Unit</th>
                      <th className="py-2.5 px-2 w-20 text-right">Rate (₹)</th>
                      <th className="py-2.5 px-2 w-24 text-right">Taxable (₹)</th>
                      <th className="py-2.5 px-3">Remarks / Grade</th>
                      <th className="py-2.5 px-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {lines.map(line => (
                      <tr key={line.id} className="hover:bg-surface-container/20">
                        {/* Item */}
                        <td data-label="Product Description *" className="py-2.5 px-3">
                          <select aria-label="Product Description *"
                            required
                            disabled={linked} value={line.item_id}
                            onChange={e => handleSelectItem(line.id, e.target.value)}
                            className="w-full px-2 py-1.5 text-xs font-semibold border border-outline-variant rounded-md bg-surface"
                          >
                            <option value="">-- Choose Finished Product --</option>
                            {linked && !items.some(i => i.id === line.item_id) && <option value={line.item_id}>{line.item_name}</option>}
                            {items.map(i => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.sku})
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* HSN */}
                        <td data-label="HSN" className="py-2.5 px-2 text-center">
                          <input aria-label="HSN"
                            type="text"
                            value={line.hsn_code || '6810'}
                            onChange={e => updateLine(line.id, 'hsn_code', e.target.value)}
                            className="w-full px-1 py-1.5 text-xs font-mono text-center border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Packaging */}
                        <td data-label="Packaging / Load" className="py-2.5 px-2">
                          <input aria-label="Packaging / Load"
                            type="text"
                            placeholder="e.g. 4 Pallets"
                            value={line.packages || ''}
                            onChange={e => updateLine(line.id, 'packages', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Dispatch Qty */}
                        <td data-label="Dispatch Qty *" className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min="1"
                            required
                            aria-label={'Dispatch quantity for ' + line.item_name}
                            value={line.dispatch_qty || ''}
                            onChange={e => updateLine(line.id, 'dispatch_qty', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Unit */}
                        <td data-label="Unit" className="py-2.5 px-2 text-center font-semibold text-outline">
                          {line.item_unit}
                        </td>

                        {/* Unit Rate */}
                        <td data-label="Rate (₹)" className="py-2.5 px-2 text-right">
                          <input aria-label="Rate (₹)"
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
                        <td data-label="Taxable (₹)" className="py-2.5 px-2 text-right font-mono font-bold text-on-surface">
                          ₹{((line.dispatch_qty || 0) * (line.unit_rate || 0)).toLocaleString('en-IN')}
                        </td>

                        {/* Remarks */}
                        <td data-label="Remarks / Grade" className="py-2.5 px-3">
                          <input aria-label="Remarks / Grade"
                            type="text"
                            placeholder="e.g. M-35 Heavy Duty"
                            value={line.remarks || ''}
                            onChange={e => updateLine(line.id, 'remarks', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        {/* Delete line */}
                        <td data-label="" className="py-2.5 px-2 text-center">
                          <button aria-label="Remove line"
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
        <div className="px-3 sm:px-6 py-3.5 border-t border-outline-variant flex flex-wrap gap-2 items-center justify-between bg-surface shrink-0">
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
              hidden={editing && existingChallan?.status !== 'draft'} onClick={() => handleSubmit('draft')}
              className="px-4 py-2 text-xs font-semibold text-on-surface bg-surface-container hover:bg-surface-container-high rounded-lg transition-colors border border-outline-variant"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => handleSubmit(editing && existingChallan && issued(existingChallan) ? existingChallan.status : 'dispatched')}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-primary hover:bg-primary/90 rounded-lg shadow-sm transition-colors"
            >
              <Truck className="h-4 w-4" />
              {editing && existingChallan && issued(existingChallan) ? 'Save changes' : 'Dispatch & Generate Gate Pass'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
