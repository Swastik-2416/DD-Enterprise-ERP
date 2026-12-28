import { batchUsage, type Material } from '@/lib/workflows'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Factory, Plus, Search, CheckCircle2, Play, AlertCircle,
  X, Loader2, Calendar, Settings, Layers, ArrowRight,
  TrendingUp, Sparkles, AlertTriangle
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatNumber, formatDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import { DEFAULT_WAREHOUSE_ID } from '@/lib/constants'
import type { ProductionOrder, BOM, Item, BOMLine, DocumentStatus } from '@/types/database.types'

interface ProductionOrderWithBOM extends ProductionOrder {
  product?: Item
  bom?: BOM & { finished_good?: Item; lines: BOMLine[] }
}

interface BOMWithItem extends BOM {
  finished_good: Item
}

// ─── Data Hooks ─────────────────────────────────────────────────────────────

function useProductionOrders(companyId: string) {
  return useQuery({
    queryKey: ['production_orders', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('production_orders')
        .select(`
          *,
          product:items(id, name, sku),
          bom:boms(
            lines:bom_lines(raw_material_id,qty_per_unit,wastage_pct,unit_id),
            id,
            version,
            notes,
            finished_good:items(id, name, sku)
          )
        `)
        .eq('company_id', companyId)
        .order('planned_date', { ascending: false })

      if (error) throw error
      return (data || []) as ProductionOrderWithBOM[]
    },
    enabled: !!companyId,
  })
}

function useActiveBOMs(companyId: string) {
  return useQuery({
    queryKey: ['active_boms_list', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('boms')
        .select(`
          *,
          finished_good:items(id, name, sku)
        `)
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (error) throw error
      return (data || []) as BOMWithItem[]
    },
    enabled: !!companyId,
  })
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function ProductionOrdersPage() {
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [activeOrder, setActiveOrder] = useState<ProductionOrderWithBOM | null>(null)

  const { data: orders = [], isLoading, error: orderError } = useProductionOrders(companyId)
  const { data: boms = [] } = useActiveBOMs(companyId)

  const {data: catalog = [], isLoading: loadingCatalog} = useQuery({
    queryKey:['batch_items',companyId],
    enabled:!!companyId,
    queryFn: async () => {
      const {data,error} = await supabase.from('items').select('*,unit:units(symbol)')
        .eq('company_id',companyId).eq('is_active',true).order('name')
      if (error) throw error
      return data as Item[]
    },
  })
  const filtered = orders.filter(order => {
    const fgName = (order.product ?? order.bom?.finished_good)?.name || ''
    const q = search.toLowerCase()
    const matchSearch =
      order.order_number.toLowerCase().includes(q) ||
      fgName.toLowerCase().includes(q) ||
      (order.machine_used?.toLowerCase() ?? '').includes(q) ||
      (order.shift?.toLowerCase() ?? '').includes(q)
    const matchStatus = statusFilter === 'all' || order.status === statusFilter
    return matchSearch && matchStatus
  })

  // Aggregates
  const totalPlanned = orders.reduce((s, o) => s + (Number(o.planned_qty) || 0), 0)
  const totalActual = orders.reduce((s, o) => s + (Number(o.actual_qty) || 0), 0)
  const completedOrders = orders.filter(o => o.status === 'posted')
  const completionRate = totalPlanned > 0 ? Math.round((totalActual / totalPlanned) * 100) : 100

  // ─── Output Logging Mutation ───────────────────────────────────────────────
  const logOutputMutation = useMutation({
    mutationFn: async ({ order, actualQty, notes, materials }: BatchOutput & {order: ProductionOrderWithBOM}) => {
      const { error } = await (supabase as any).rpc('post_batch', {
        batch_id: order.id, output_qty:actualQty, materials, remarks:notes, warehouse:DEFAULT_WAREHOUSE_ID,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['production_orders', companyId] })
      queryClient.invalidateQueries({ queryKey: ['stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['dashboard_stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['items', companyId] })
      queryClient.invalidateQueries({queryKey:['production_report_orders',companyId]})
      queryClient.invalidateQueries({queryKey:['dashboard_production_orders',companyId]})
      setActiveOrder(null)
      toast.success('Production logged! FG inventory increased & raw materials deducted.')
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to log production output')
    },
  })

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Orders"
        subtitle="Schedule batches with an optional BOM and record actual material consumption at completion."
        action={
          isManager
            ? {
                label: 'New Production Order',
                icon: Plus,
                onClick: () => setShowModal(true),
              }
            : undefined
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4 max-sm:[&>*:last-child]:col-span-2">
        <KpiCard
          title="Planned Production"
          category="Batch Schedule"
          numericValue={totalPlanned}
          suffix=" pcs"
          subtitle={`Across ${orders.length} scheduled batches`}
          icon={Calendar}
          color="blue"
        />

        <KpiCard
          title="Completed Output"
          category="Finished Units"
          numericValue={totalActual}
          suffix=" pcs"
          subtitle={`${completionRate}% yield (${completedOrders.length} batches posted)`}
          icon={CheckCircle2}
          color="green"
        />

        <KpiCard
          title="Active Recipes (BOMs)"
          category="Mix Formulations"
          numericValue={boms.length}
          suffix=" Formulas"
          subtitle="Mix designs ready for batching"
          icon={Layers}
          color="cyan"
        />
      </div>

      {/* Filters */}
      <div className="bg-surface border border-outline-variant rounded-xl p-4 flex flex-col md:flex-row gap-3 items-center justify-between shadow-xs">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search order #, product name, or machine..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter production orders by status"
            className="w-full md:w-44 px-3 py-2 border border-outline-variant rounded-lg text-sm bg-surface focus:outline-hidden"
          >
            <option value="all">All Statuses ({orders.length})</option>
            <option value="draft">Draft</option>
            <option value="approved">Scheduled / Approved</option>
            <option value="posted">Completed & Posted</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* Production Orders Table */}
      <div className="bg-surface border border-outline-variant rounded-xl overflow-hidden shadow-xs">
        {orderError ? <p role="alert" className="p-4 text-error">Could not load production orders. {orderError.message}</p> : isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Factory}
            title={search ? 'No production orders match your search' : 'No production batches scheduled'}
            description="Create your first production order to schedule factory hydraulic presses and track concrete mix recipes."
            action={
              isManager
                ? {
                    label: 'Schedule First Batch',
                    onClick: () => setShowModal(true),
                  }
                : undefined
            }
          />
        ) : (
          <div className="register-scroll overflow-x-auto">
            <table className="sales-register w-full text-left text-sm">
              <thead className="bg-background border-b border-outline-variant text-xs uppercase font-semibold text-on-surface-variant">
                <tr>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Planned Date</th>
                  <th className="py-3 px-4">Shift</th>
                  <th className="py-3 px-4">Item to Produce</th>
                  <th className="py-3 px-4 text-right">Planned Qty</th>
                  <th className="py-3 px-4 text-right">Actual Output</th>
                  <th className="py-3 px-4">Machine & Mould</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filtered.map(order => {
                  const fg = order.product ?? order.bom?.finished_good
                  return (
                    <tr key={order.id} className="hover:bg-background/50 transition-colors">
                      <td data-label="Order" className="py-3 px-4 font-mono font-semibold text-primary">
                        {order.order_number}
                      </td>
                      <td data-label="Planned date" className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                        {formatDate(order.planned_date)}
                      </td>
                      <td data-label="Shift" className="py-3 px-4">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                          {order.shift || 'General'}
                        </span>
                      </td>
                      <td data-label="Product" className="py-3 px-4">
                        <div className="font-semibold text-on-surface">
                          {fg?.name || 'Finished Paver Block'}
                        </div>
                        <div className="text-xs text-outline font-mono">
                          {fg?.sku || '—'} · {order.bom ? 'Template v' + order.bom.version : 'Custom mix'}
                        </div>
                      </td>
                      <td data-label="Planned quantity" className="py-3 px-4 text-right font-medium text-on-surface-variant">
                        {formatNumber(order.planned_qty)} pcs
                      </td>
                      <td data-label="Actual output" className="py-3 px-4 text-right font-bold text-on-surface">
                        {order.actual_qty ? `${formatNumber(order.actual_qty)} pcs` : '—'}
                      </td>
                      <td data-label="Machine" className="py-3 px-4 text-xs text-on-surface-variant">
                        <div className="font-medium">{order.machine_used || 'Hydraulic Press'}</div>
                        <div className="text-outline">{order.mould_used || 'Standard Mould'}</div>
                      </td>
                      <td data-label="Status" className="py-3 px-4 text-center">
                        <StatusBadge status={order.status} />
                      </td>
                      <td data-label="" className="py-3 px-4 text-center">
                        {order.status === 'approved' && isManager ? (
                          <button
                            type="button"
                            disabled={loadingCatalog} onClick={() => setActiveOrder(order)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 transition-colors shadow-2xs"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Log Output
                          </button>
                        ) : order.status === 'posted' ? (
                          <BatchMaterials order={order} />
                        ) : (
                          <span className="text-xs text-outline capitalize">{order.status}</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log Output Modal */}
      {activeOrder && (
        <LogOutputModal
          catalog={catalog.filter(i => i.type === 'raw_material' || i.type === 'consumable')}
          order={activeOrder}
          onClose={() => setActiveOrder(null)}
          onSubmit={data =>
            logOutputMutation.mutate({ order: activeOrder, ...data })
          }
          isSubmitting={logOutputMutation.isPending}
        />
      )}

      {/* New Production Order Modal */}
      {showModal && isManager && (
        <CreateProductionOrderModal
          companyId={companyId}
          userId={userId}
          existingOrderCount={orders.length}
          products={catalog.filter(i => i.type === 'finished_good')}
          boms={boms}
          onClose={() => setShowModal(false)}
          onSuccess={() => {
            setShowModal(false)
            queryClient.invalidateQueries({ queryKey: ['production_orders', companyId] })
          }}
        />
      )}
    </div>
  )
}

function BatchMaterials({order}: {order: ProductionOrderWithBOM}) {
  const [open,setOpen] = useState(false)
  const {data, error} = useQuery({
    queryKey: ['batch_materials',order.id],
    enabled: open,
    queryFn: async () => {
      const {data,error} = await supabase.from('stock_movements')
        .select('qty,item:items(name,unit:units(symbol))')
        .eq('company_id',order.company_id).eq('ref_doc_id',order.id)
        .eq('movement_type','production_consumption')
      if (error) throw error
      return data as {qty:number;item:Item}[]
    },
  })
  return <details className="text-left text-xs" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-primary font-semibold">Materials</summary>
    {error ? 'Unable to load usage' : !data ? 'Loading…' : !data.length ? 'No usage recorded' :
      data.map((m,i) => <div className="mt-1 whitespace-nowrap" key={i}>
        {m.item?.name} · {Math.abs(m.qty)} {m.item?.unit?.symbol}
      </div>)}
  </details>
}

// ─── Log Output Modal ───────────────────────────────────────────────────────

type BatchOutput = {actualQty:number; notes:string; materials:ReturnType<typeof batchUsage>}

interface LogOutputModalProps {
  catalog: Item[]
  order: ProductionOrderWithBOM
  onClose: () => void
  onSubmit: (data: BatchOutput) => void
  isSubmitting: boolean
}

function LogOutputModal({ catalog, order, onClose, onSubmit, isSubmitting }: LogOutputModalProps) {
  const [actualQty, setActualQty] = useState<number | ''>(order.planned_qty)
  const [notes, setNotes] = useState('')

  const [rows,setRows] = useState<Material[]>(() => order.bom?.lines?.map(l => ({
    id:l.raw_material_id, ratio: catalog.some(i => i.id === l.raw_material_id && i.unit_id === l.unit_id)
      ? l.qty_per_unit * (1 + (l.wastage_pct || 0)/100) : undefined,
  })) ?? [{id:''}])
  const materials = batchUsage(rows, Number(actualQty))
  const update = (index:number,row:Material) => setRows(rows.map((r,i) => i === index ? row : r))
  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault()
    if (!actualQty || Number(actualQty) <= 0) {
      toast.error('Please enter valid actual production quantity')
      return
    }
    if (!materials.length || materials.some(m => !catalog.some(i => i.id === m.id) || !(m.qty > 0)) ||
        new Set(materials.map(m => m.id)).size !== materials.length) {
      toast.error('Select each material once and enter positive usage.')
      return
    }
    onSubmit({ actualQty: Number(actualQty), notes, materials })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-surface rounded-lg max-w-xl max-h-[92vh] overflow-y-auto w-full p-5 border border-outline-variant my-8">
        <div className="flex items-center justify-between pb-3 border-b border-outline-variant mb-4">
          <div>
            <h3 className="text-lg font-bold text-on-surface">Record Finished Goods Output</h3>
            <p className="text-xs text-outline mt-0.5">
              Order {order.order_number} · Planned: {formatNumber(order.planned_qty)} pcs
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

        <form onSubmit={handleConfirm} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Actual Good Pieces Produced <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              required
              value={actualQty}
              onChange={e => setActualQty(e.target.value === '' ? '' : Number(e.target.value))}
              className="w-full px-3 py-2 border border-outline-variant rounded-lg text-lg font-bold text-on-surface bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Batch Remarks / Shift Quality Notes
            </label>
            <input
              type="text"
              placeholder="e.g. Curing started, 15 pcs minor edge breakage"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="font-semibold">Materials used this batch</legend>
            <p className="text-xs text-outline">Enter totals including waste. Suggested amounts scale with output until edited. Posting deducts the amounts below.</p>
            {rows.map((row,i) => {
              const item = catalog.find(it => it.id === row.id)
              return <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_2rem] items-center gap-2">
                <select required aria-label={'Material ' + (i+1)} value={row.id}
                  className="min-w-0 border rounded-md p-2" onChange={e => update(i,{id:e.target.value})}>
                  <option value="">Select material</option>
                  {catalog.map(it => <option key={it.id} value={it.id}>{it.name} ({it.unit?.symbol})</option>)}
                </select>
                <label className="flex items-center border rounded-md px-2 gap-1">
                  <input type="number" required min="0" step="any" aria-label={'Used quantity ' + (i+1)}
                    className="min-w-0 w-full py-2 text-right tabular-nums"
                    value={materials[i].qty || ''} onChange={e => update(i,{id:row.id, qty:Number(e.target.value)})} />
                  <span className="text-xs text-outline">{item?.unit?.symbol}</span>
                </label>
                <button type="button" aria-label={'Remove material ' + (i+1)} className="p-2 hover:text-error"
                  onClick={() => setRows(rows.filter((_,n) => i !== n))}><X size={16}/></button>
              </div>
            })}
            <button type="button" className="doc-action" onClick={() => setRows([...rows,{id:''}])}>+ Add material</button>
          </fieldset>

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
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg shadow-xs flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Posting to Inventory...
                </>
              ) : (
                'Confirm & Post to Stock'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Create Production Order Modal ──────────────────────────────────────────

interface CreateProductionOrderModalProps {
  companyId: string
  userId: string
  existingOrderCount: number
  products: Item[]
  boms: BOMWithItem[]
  onClose: () => void
  onSuccess: () => void
}

function CreateProductionOrderModal({
  companyId,
  userId,
  existingOrderCount,
  boms, products,
  onClose,
  onSuccess,
}: CreateProductionOrderModalProps) {
  const [productId,setProductId] = useState('')
  const [bomId, setBomId] = useState('')
  const [plannedQty, setPlannedQty] = useState<number | ''>(5000)
  const [plannedDate, setPlannedDate] = useState(new Date().toISOString().split('T')[0])
  const [shift, setShift] = useState('Morning Shift (8 AM - 4 PM)')
  const [machineUsed, setMachineUsed] = useState('Paver Block Hydraulic Press #1')
  const [mouldUsed, setMouldUsed] = useState('60mm Zig-Zag Mould')
  const [notes, setNotes] = useState('')

  const now = new Date()
  const year = now.getFullYear() % 100
  const fy = `${year}${year + 1}`
  const orderNumber = `PRD-${fy}-${String(existingOrderCount + 1).padStart(4, '0')}`

  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!productId) {
      toast.error('Select a finished product.')
      return
    }

    if (!plannedQty || Number(plannedQty) <= 0) {
      toast.error('Please enter a valid planned quantity')
      return
    }

    setIsSubmitting(true)
    try {
      const { error } = await (supabase.from('production_orders') as any).insert({
        company_id: companyId,
        order_number: orderNumber,
        finished_good_id:productId,
        bom_id: bomId || null,
        planned_date: plannedDate,
        shift: shift,
        planned_qty: Number(plannedQty),
        status: 'approved', // Auto approved for production scheduling
        machine_used: machineUsed.trim() || null,
        mould_used: mouldUsed.trim() || null,
        notes: notes.trim() || null,
        created_by: userId,
        approved_by: userId,
      })

      if (error) throw error

      toast.success('Production order scheduled successfully')
      onSuccess()
    } catch (err: any) {
      toast.error(err.message || 'Failed to schedule production order')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-surface rounded-lg max-w-lg max-h-[92vh] overflow-y-auto w-full p-6 border border-outline-variant my-8">
        <div className="flex items-center justify-between pb-3 border-b border-outline-variant mb-4">
          <div>
            <h3 className="text-lg font-bold text-on-surface">Schedule Production Batch</h3>
            <p className="text-xs text-outline mt-0.5">
              Choose a product now. Confirm actual material usage when recording output.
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
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Finished product
              <select required className="block w-full border p-2 rounded-md mt-1 text-sm" value={productId}
                onChange={e => {setProductId(e.target.value); setBomId('')}}>
                <option value="">Select product</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold mt-3">BOM template (optional)
              <select className="block w-full border p-2 rounded-md mt-1 text-sm" value={bomId} onChange={e => setBomId(e.target.value)}>
                <option value="">Custom mix for this batch</option>
                {boms.filter(b => b.finished_good_id === productId).map(b => (
                  <option key={b.id} value={b.id}>Version {b.version} · {b.notes || b.finished_good.name}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Planned Quantity (Pieces) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                placeholder="5000"
                value={plannedQty}
                onChange={e => setPlannedQty(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Planned Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                value={plannedDate}
                onChange={e => setPlannedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Shift Schedule
              </label>
              <select
                value={shift}
                onChange={e => setShift(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              >
                <option>Morning Shift (8 AM - 4 PM)</option>
                <option>Evening Shift (4 PM - 12 AM)</option>
                <option>Night Shift (12 AM - 8 AM)</option>
                <option>General Shift</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Batch Order #
              </label>
              <input
                type="text"
                disabled
                value={orderNumber}
                className="w-full px-3 py-2 text-sm font-mono bg-background border border-outline-variant rounded-lg text-outline"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Machine / Press
              </label>
              <input
                type="text"
                value={machineUsed}
                onChange={e => setMachineUsed(e.target.value)}
                placeholder="e.g. Hydraulic Press #1"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Mould Attached
              </label>
              <input
                type="text"
                value={mouldUsed}
                onChange={e => setMouldUsed(e.target.value)}
                placeholder="e.g. 60mm Zig-Zag Mould"
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-lg focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Notes / Production Remarks
            </label>
            <input
              type="text"
              placeholder="e.g. For Highway expansion project order"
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
              className="px-4 py-2 border border-outline-variant text-on-surface-variant text-sm font-medium rounded-lg hover:bg-background"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !productId}
              className="px-5 py-2 bg-primary hover:bg-primary/90 text-white text-sm font-medium rounded-lg shadow-xs flex items-center gap-2 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scheduling...
                </>
              ) : (
                'Create Production Order'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
