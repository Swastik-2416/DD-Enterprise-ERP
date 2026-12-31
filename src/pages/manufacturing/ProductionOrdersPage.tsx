import { useCompany } from '@/contexts/CompanyContext'
import { downloadProductionPdf } from './productionPdf'
import { batchCost, materialAmount, productionToday } from '@/lib/productionCost'
import { Link } from 'react-router-dom'
import { batchUsage, type Material } from '@/lib/workflows'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Factory, Plus, Search, CheckCircle2, Play, AlertCircle,
  X, Loader2, Calendar, Settings, Layers, ArrowRight,
  TrendingUp, Sparkles, AlertTriangle, ClipboardPen, Pencil, Trash2, FileDown
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { formatNumber, formatDate, formatCurrency } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import { DEFAULT_WAREHOUSE_ID } from '@/lib/constants'
import type { ProductionOrder, BOM, Item, BOMLine, DocumentStatus } from '@/types/database.types'

type BatchItem = Item & { balances: {warehouse_id:string; qty_on_hand:number}[] }

interface ProductionOrderWithBOM extends ProductionOrder {
  legacyUsage?: {id:string; name:string; qty:number; unit:string}[]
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
  const { company } = useCompany()
  const [editing,setEditing] = useState<ProductionOrderWithBOM | null>(null)
  const [loadingBatch,setLoadingBatch] = useState(false)
  const companyId = user?.company_id || ''
  const userId = user?.id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [showModal, setShowModal] = useState(false)
  const [activeOrder, setActiveOrder] = useState<ProductionOrderWithBOM | null>(null)

  const { data: orders = [], isLoading, error: orderError } = useProductionOrders(companyId)
  const { data: boms = [] } = useActiveBOMs(companyId)

  const {data: catalog = [], isLoading: loadingCatalog, isError: catalogError} = useQuery({
    queryKey:['batch_items',companyId],
    enabled:!!companyId, staleTime:0, refetchInterval:30000,
    queryFn: async () => {
      const items: BatchItem[] = []
      for (;;) {
        const {data,error} = await supabase.from('items')
          .select('*,unit:units(symbol),balances:stock_balances(warehouse_id,qty_on_hand)')
          .eq('company_id',companyId).order('name').order('id')
          .range(items.length,items.length+499)
        if (error) throw error
        items.push(...data as BatchItem[])
        if (data.length < 500) return items
      }
    },
  })
  const liveOrders = orders.filter(order => order.status !== 'cancelled')
  const filtered = orders.filter(order => {
    const fgName = (order.product ?? order.bom?.finished_good)?.name || ''
    const q = search.toLowerCase()
    const matchSearch =
      order.order_number.toLowerCase().includes(q) ||
      fgName.toLowerCase().includes(q) ||
      (order.machine_used?.toLowerCase() ?? '').includes(q) ||
      (order.shift?.toLowerCase() ?? '').includes(q)
    const matchStatus = statusFilter === 'all' ? order.status !== 'cancelled' : order.status === statusFilter
    return matchSearch && matchStatus
  })

  // Aggregates
  const totalPlanned = liveOrders.reduce((s, o) => s + (Number(o.planned_qty) || 0), 0)
  const totalActual = liveOrders.reduce((s, o) => s + (Number(o.actual_qty) || 0), 0)
  const completedOrders = orders.filter(o => o.status === 'posted')
  const completionRate = totalPlanned > 0 ? Math.round((totalActual / totalPlanned) * 100) : 100

  // ─── Output Logging Mutation ───────────────────────────────────────────────
  const logOutputMutation = useMutation({
    mutationFn: async ({order,output}: {order:ProductionOrderWithBOM; output?:BatchOutput}) => {
      const { error } = await (supabase as any).rpc('post_batch', {
        batch_id: order.id, expected_version: order.updated_at,
        operation: !output ? 'cancel' : order.status === 'posted' ? 'edit' : 'post',
        production_date:output?.productionDate ?? null, output_qty:output?.actualQty ?? null,
        materials:output?.materials ?? null, remarks:output?.notes ?? null, warehouse:DEFAULT_WAREHOUSE_ID,
      })
      if (error) throw error
    },
    onSuccess: (_, {order,output}) => {
      queryClient.invalidateQueries({ queryKey: ['production_orders', companyId] })
      queryClient.invalidateQueries({ queryKey: ['stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['dashboard_stock_balances', companyId] })
      queryClient.invalidateQueries({ queryKey: ['items', companyId] })
      queryClient.invalidateQueries({queryKey:['production_report_orders',companyId]})
      queryClient.invalidateQueries({queryKey:['dashboard_production_orders',companyId]})
      for (const key of ['stock_report_balances','item_stock_movements','batch_items','exec_production_orders','pl_production']) {
        queryClient.invalidateQueries({queryKey:[key,companyId]})
      }
      setActiveOrder(null)
      queryClient.invalidateQueries({queryKey:['batch_materials',order.id]})
      toast.success(!output ? 'Order moved to Cancelled.' : order.status==='posted' ? 'Output and inventory corrected.' : 'Output posted and material stock deducted.', {id:'batch-post'})
    },
    onError: (err: any) => {
      queryClient.invalidateQueries({queryKey:['batch_items',companyId]})
      queryClient.invalidateQueries({queryKey:['production_orders',companyId]})
      toast.error(err.message || 'Unable to update this batch.', {id:'batch-post'})
    },
  })

  async function openPosted(order:ProductionOrderWithBOM, action:'edit'|'pdf') {
    setLoadingBatch(true)
    try {
      const legacyUsage = order.material_usage?.length ? undefined : await queryClient.fetchQuery(usageQuery(order))
      if (action==='pdf') {
        const product = order.product ?? order.bom?.finished_good
        await downloadProductionPdf(company.name,order,[product?.name,product?.sku].filter(Boolean).join(' / ') || '-',
          order.material_usage?.length ? order.material_usage : legacyUsage || [])
      } else {
        if (legacyUsage && !legacyUsage.length) return toast.error('No recorded stock usage for this batch.')
        setActiveOrder({...order,legacyUsage})
      }
    } catch (error) {
      toast.error((error as Error).message || 'Unable to load production details.')
    } finally {
      setLoadingBatch(false)
    }
  }

  const busy = loadingBatch || logOutputMutation.isPending

  return (
    <div className="space-y-6">
      <PageHeader
        title="Production Orders"
        actions={<Link className="doc-action" to="/reports/production">Daily unit costs</Link>}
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

      {catalogError && <p role="alert">Unable to load materials. <button className="doc-action"
        onClick={() => queryClient.invalidateQueries({queryKey:['batch_items',companyId]})}>Retry</button></p>}
      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-4 max-sm:[&>*:last-child]:col-span-2">
        <KpiCard
          title="Planned Production"
          category="Batch Schedule"
          numericValue={totalPlanned}
          suffix=" pcs"
          subtitle={`Across ${liveOrders.length} scheduled batches`}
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
            <option value="all">Active ({liveOrders.length})</option>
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
                        <div className="font-medium">{order.machine_used || '—'}</div>
                        <div className="text-outline">{order.mould_used || '—'}</div>
                      </td>
                      <td data-label="Status" className="py-3 px-4 text-center">
                        <StatusBadge status={order.status} />
                      </td>
                      <td data-label="" className="py-3 px-4 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1 min-w-40">
                          {order.status==='approved' && isManager &&
                            <button className="doc-action" disabled={busy || loadingCatalog || catalogError}
                              onClick={() => setActiveOrder(order)}>Log Output</button>}
                          {order.status==='posted' && <BatchMaterials order={order} />}
                          <div className="flex items-center gap-1">
                            {order.status==='posted' && <>
                              <button className={`${actionIcon} text-primary`} title="Download PDF" aria-label="Download PDF" disabled={busy} onClick={() => openPosted(order,'pdf')}><FileDown size={17} aria-hidden="true" /></button>
                              {isManager && <button className={`${actionIcon} text-primary`} title="Edit output" aria-label="Edit output" disabled={busy || loadingCatalog || catalogError}
                                onClick={() => openPosted(order,'edit')}><ClipboardPen size={17} aria-hidden="true" /></button>}
                            </>}
                            {isManager && order.status!=='cancelled' && <>
                              <button className={`${actionIcon} text-primary`} title="Edit order" aria-label="Edit order" disabled={busy || loadingCatalog}
                                onClick={() => {setEditing(order);setShowModal(true)}}><Pencil size={17} aria-hidden="true" /></button>
                              <button className={`${actionIcon} text-error`} title="Delete" aria-label="Delete" disabled={busy} onClick={() => {
                                const reversal = order.status==='posted' ? ' This restores used materials and removes the finished pieces from stock.' : ''
                                if (confirm(`Delete ${order.order_number}?${reversal} The order will remain under Cancelled.`)) {
                                  logOutputMutation.mutate({order})
                                }
                              }}><Trash2 size={17} aria-hidden="true" /></button>
                            </>}
                          </div>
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

      {/* Log Output Modal */}
      {activeOrder && (
        <LogOutputModal
          catalog={catalog.filter(i => (i.type === 'raw_material' || i.type === 'consumable') &&
            (i.is_active !== false || activeOrder.material_usage?.some(m=>m.id===i.id)))}
          order={activeOrder}
          onClose={() => setActiveOrder(null)}
          onSubmit={data =>
            logOutputMutation.mutate({ order: activeOrder, output:data })
          }
          isSubmitting={logOutputMutation.isPending}
        />
      )}

      {/* New Production Order Modal */}
      {showModal && isManager && (
        <CreateProductionOrderModal
          companyId={companyId}
          userId={userId}
          initial={editing} existingOrderCount={orders.length}
          products={catalog.filter(i => i.type === 'finished_good' && i.is_active !== false)}
          boms={boms}
          onClose={() => {setShowModal(false);setEditing(null)}}
          onSuccess={() => {
            setShowModal(false)
            setEditing(null)
            for (const key of ['production_report_orders','dashboard_production_orders','exec_production_orders','pl_production']) {
              queryClient.invalidateQueries({queryKey:[key,companyId]})
            }
            queryClient.invalidateQueries({ queryKey: ['production_orders', companyId] })
          }}
        />
      )}
    </div>
  )
}

function usageQuery(order:ProductionOrderWithBOM) {
  return {
    queryKey:['batch_materials',order.id],
    queryFn: async () => {
      const {data,error} = await supabase.from('stock_movements')
        .select('item_id,qty,item:items(name,unit:units(symbol))')
        .eq('company_id',order.company_id).eq('ref_doc_id',order.id)
        .eq('ref_doc_type','production_order').eq('movement_type','production_consumption')
      if (error) throw error
      return (data as {item_id:string;qty:number;item:Item}[]).map(m => ({
        id:m.item_id,name:m.item?.name || m.item_id,unit:m.item?.unit?.symbol || '',qty:Math.abs(m.qty),
      }))
    },
  }
}

const actionIcon = 'inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary'

function BatchMaterials({order}: {order: ProductionOrderWithBOM}) {
  const [open,setOpen] = useState(false)
  const {data,error} = useQuery({...usageQuery(order),enabled:open && !order.material_usage?.length})
  const cost = batchCost(order)
  if (cost != null && order.actual_qty) return <details className="text-left text-xs">
    <summary className="cursor-pointer text-primary font-semibold">Materials · {formatCurrency(cost/order.actual_qty)}/pc</summary>
    <div className="mt-2 space-y-1 min-w-40">
      {order.output_date && <p>{formatDate(order.output_date)}</p>}
      {order.material_usage?.map(line => <p key={line.id}><strong>{line.name}</strong><br/>
        {line.qty} {line.unit} × ₹{line.rate} = {formatCurrency(line.amount)}</p>)}
      <p className="font-semibold">Total {formatCurrency(cost)}</p>
    </div>
  </details>
  return <details className="text-left text-xs" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-primary font-semibold">Materials</summary>
    {error ? 'Unable to load usage' : !data ? 'Loading…' : !data.length ? 'No usage recorded' :
      data.map((m,i) => <div className="mt-1 whitespace-nowrap" key={i}>
        {m.name} · {m.qty} {m.unit}
      </div>)}
  </details>
}

// ─── Log Output Modal ───────────────────────────────────────────────────────

type BatchOutput = {actualQty:number; productionDate:string; notes:string; materials:{id:string; qty:number; rate:number}[]}

interface LogOutputModalProps {
  catalog: BatchItem[]
  order: ProductionOrderWithBOM
  onClose: () => void
  onSubmit: (data: BatchOutput) => void
  isSubmitting: boolean
}

function LogOutputModal({ catalog, order, onClose, onSubmit, isSubmitting }: LogOutputModalProps) {
  const correcting = order.status==='posted'
  const original = order.material_usage?.length ? order.material_usage : order.legacyUsage
  const [actualQty, setActualQty] = useState<number | ''>(order.actual_qty ?? order.planned_qty)
  const [notes, setNotes] = useState(correcting ? order.notes || '' : '')

  const [productionDate,setProductionDate] = useState(order.output_date || productionToday())
  const [rows,setRows] = useState<Material[]>(() => original?.map(({id,qty}) => ({id,qty})) ?? order.bom?.lines?.map(l => ({
    id:l.raw_material_id, ratio: catalog.some(i => i.id === l.raw_material_id && i.unit_id === l.unit_id)
      ? l.qty_per_unit * (1 + (l.wastage_pct || 0)/100) : undefined,
  })) ?? [{id:''}])
  const materials = batchUsage(rows, Number(actualQty)).map(line => {
    const item = catalog.find(it => it.id === line.id)
    const saved = order.material_usage?.find(m => m.id===line.id)
    const rate = Number(saved?.rate ?? item?.purchase_rate ?? 0)
    const stock = Number(item?.balances?.find(b => b.warehouse_id === DEFAULT_WAREHOUSE_ID)?.qty_on_hand || 0) + (original?.find(m=>m.id===line.id)?.qty || 0)
    return {...line,item,stock,rate,amount:materialAmount(line.qty,rate)}
  })
  const priced = materials.length > 0 && materials.every(m => m.rate>0 && m.qty>0)
  const total = materials.reduce((sum,m) => sum + Math.round(m.amount*100),0)/100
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
    if (!priced) return toast.error('Set a purchase rate for every material in Items first.', {id:'batch-post'})
    if (materials.some(m => m.qty>m.stock)) return toast.error('Check the highlighted stock shortages.', {id:'batch-post'})
    if (correcting && !confirm('Save corrected output and apply the difference to inventory?')) return
    onSubmit({actualQty:Number(actualQty),productionDate,notes,materials:materials.map(({id,qty,rate}) => ({id,qty,rate}))})
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-surface rounded-lg max-w-3xl max-h-[92vh] overflow-y-auto w-full p-5 border border-outline-variant my-8">
        <div className="flex items-center justify-between pb-3 border-b border-outline-variant mb-4">
          <div>
            <h3 className="text-lg font-bold text-on-surface">{correcting ? 'Edit production output' : 'Record Finished Goods Output'}</h3>
            <p className="text-xs text-outline mt-0.5">
              Order {order.order_number} · Planned: {formatNumber(order.planned_qty)} pcs
            </p>
          </div>
          <button
            type="button"
            aria-label="Close" disabled={isSubmitting} onClick={onClose}
            className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-background"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4 text-sm">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-on-surface-variant">Production date
              <input className="erp-field mt-1 text-base" type="date" value={productionDate} max={productionToday()}
                required onChange={e => setProductionDate(e.target.value)} />
            </label>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                Actual Good Pieces Produced <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                min="1"
                required
                aria-label="Good pieces produced" value={actualQty}
                onChange={e => setActualQty(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full px-3 py-2 border border-outline-variant rounded-lg text-lg font-bold text-on-surface bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>
          <fieldset className="space-y-2 min-w-0">
            <legend className="font-semibold">Materials used this batch</legend>
            <p className="text-xs text-on-surface-variant">
              {correcting ? 'Enter corrected totals. Only the difference affects stock.' : 'Include waste. Posting deducts the quantities below from stock.'}
              {order.legacyUsage && ' No historical rates were saved. This correction uses current purchase rates.'}
              {order.material_usage?.length ? ' Existing materials keep their recorded rates.' : null}
            </p>
            {materials.map(({id,item,qty,rate,amount,stock},i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,2fr)_1.15fr_1fr_1fr_2rem] gap-2 items-start border-b border-outline-variant pb-3 text-xs">
                <label className="col-span-2 sm:col-span-1 min-w-0">Material name
                  <select required aria-label={'Material ' + (i+1)} value={id} className="erp-field mt-1 text-sm"
                    onChange={e => update(i,{id:e.target.value})}>
                    <option value="">Select material</option>
                    {catalog.map(it => <option key={it.id} value={it.id}>{it.name} ({it.unit?.symbol || it.sku})</option>)}
                  </select>
                  {item && <span className={qty>stock ? 'text-error font-semibold' : 'text-on-surface-variant'}>
                    {qty>stock ? 'Insufficient stock' : correcting ? 'Available incl. batch' : 'In stock'} · {stock} {item.unit?.symbol}
                  </span>}
                </label>
                <label className="col-span-full sm:col-span-1 min-w-0">Quantity {item?.unit?.symbol}
                  <input type="number" required min="0" step="any" aria-label={'Used quantity ' + (i+1)}
                    className="erp-field mt-1 text-right text-sm tabular-nums"
                    value={qty || ''} onChange={e => update(i,{id,qty:Number(e.target.value)})} />
                </label>
                <div className="sm:text-right">Purchase rate
                  <div className="py-1 sm:py-3 text-sm tabular-nums break-all">{!item ? '—' : rate>0 ? '₹'+rate.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:8}) : <span className="text-error">Rate missing</span>}</div>
                </div>
                <div className="col-span-2 sm:col-span-1 text-right">Amount
                  <div className="py-1 sm:py-3 text-sm font-semibold tabular-nums break-all">{rate>0 && qty>0 ? formatCurrency(amount) : '—'}</div>
                </div>
                <button type="button" aria-label={'Remove material ' + (i+1)} className="col-start-3 sm:col-start-5 row-start-1 mt-5 p-2 hover:text-error"
                  onClick={() => setRows(rows.filter((_,n) => i !== n))}><X size={16}/></button>
              </div>
            ))}
            <button type="button" className="doc-action" onClick={() => setRows([...rows,{id:''}])}>+ Add material</button>
          </fieldset>
          <div aria-live="polite" className="grid grid-cols-2 gap-3 rounded-lg bg-surface-container p-3 text-xs">
            <div>Material cost<strong className="block text-base tabular-nums">{priced ? formatCurrency(total) : '—'}</strong></div>
            <div className="text-right">Cost per good piece<strong className="block text-base text-primary tabular-nums">
              {priced && Number(actualQty)>0 ? formatCurrency(total/Number(actualQty)) : '—'}
            </strong></div>
          </div>
          <div>
            <label htmlFor="batch-remarks" className="block text-xs font-semibold text-on-surface-variant mb-1">
              {correcting ? 'Order and batch notes' : 'Batch Remarks / Shift Quality Notes'}
            </label>
            <input
              type="text"
              id="batch-remarks" placeholder="e.g. Curing started, 15 pcs minor edge breakage"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:ring-2 focus:ring-primary/20 focus:border-primary"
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
              disabled={isSubmitting}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg shadow-xs flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Posting to Inventory...
                </>
              ) : (
                correcting ? 'Save output' : 'Confirm & Post to Stock'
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
  initial: ProductionOrderWithBOM | null
  companyId: string
  userId: string
  existingOrderCount: number
  products: Item[]
  boms: BOMWithItem[]
  onClose: () => void
  onSuccess: () => void
}

function CreateProductionOrderModal({
  initial, companyId,
  userId,
  existingOrderCount,
  boms, products,
  onClose,
  onSuccess,
}: CreateProductionOrderModalProps) {
  const posted = initial?.status==='posted'
  const [productId,setProductId] = useState(initial?.product?.id || initial?.bom?.finished_good?.id || '')
  const [bomId, setBomId] = useState(initial?.bom_id || '')
  const [plannedQty, setPlannedQty] = useState<number | ''>(initial?.planned_qty ?? 5000)
  const [plannedDate, setPlannedDate] = useState(initial?.planned_date || productionToday())
  const [shift, setShift] = useState(initial ? initial.shift || '' : 'Morning Shift (8 AM - 4 PM)')
  const [machineUsed, setMachineUsed] = useState(initial ? initial.machine_used || '' : 'Paver Block Hydraulic Press #1')
  const [mouldUsed, setMouldUsed] = useState(initial ? initial.mould_used || '' : '60mm Zig-Zag Mould')
  const [notes, setNotes] = useState(initial?.notes || '')

  const now = new Date()
  const year = now.getFullYear() % 100
  const fy = `${year}${year + 1}`
  const orderNumber = initial?.order_number || `PRD-${fy}-${String(existingOrderCount + 1).padStart(4, '0')}`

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
      const values = {
        ...(posted ? {} : {finished_good_id:productId,bom_id:bomId || null}),
        planned_date:plannedDate,shift:shift || null,planned_qty:Number(plannedQty),
        machine_used:machineUsed.trim() || null,mould_used:mouldUsed.trim() || null,notes:notes.trim() || null,
      }
      const table = supabase.from('production_orders') as any
      const {error} = initial
        ? await table.update({...values,updated_at:new Date().toISOString()}).eq('company_id',companyId)
          .eq('id',initial.id).eq('status',initial.status).eq('updated_at',initial.updated_at).select('id').single()
        : await table.insert({...values,company_id:companyId,order_number:orderNumber,status:'approved',
            created_by:userId,approved_by:userId})
      if (error?.code==='PGRST116') throw new Error('Order changed. Close and refresh before editing.')
      if (error) throw error
      toast.success(initial ? 'Production order updated' : 'Production order scheduled successfully')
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
            <h3 className="text-lg font-bold text-on-surface">{initial ? 'Edit production order' : 'Schedule Production Batch'}</h3>
            <p className="text-xs text-outline mt-0.5">
              {posted ? 'Use Edit output for quantities and material usage. The posted product and BOM are fixed.' : 'Choose a product now. Confirm actual material usage when recording output.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close" disabled={isSubmitting} onClick={onClose}
            className="p-1 rounded-lg text-outline hover:text-on-surface hover:bg-background"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1">
              Finished product
              <select required className="block w-full border p-2 rounded-md mt-1 text-sm" disabled={posted} value={productId}
                onChange={e => {setProductId(e.target.value); setBomId('')}}>
                <option value="">Select product</option>
                {initial && productId && !products.some(p=>p.id===productId) && <option value={productId}>{(initial.product ?? initial.bom?.finished_good)?.name}</option>}
                {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
              </select>
            </label>
            <label className="block text-xs font-semibold mt-3">BOM template (optional)
              <select className="block w-full border p-2 rounded-md mt-1 text-sm" disabled={posted} value={bomId} onChange={e => setBomId(e.target.value)}>
                <option value="">Custom mix for this batch</option>
                {initial && bomId && !boms.some(b=>b.id===bomId) && <option value={bomId}>Version {initial.bom?.version}</option>}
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
                {initial && !shift && <option value="">No shift</option>}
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
                  Saving...
                </>
              ) : (
                initial ? 'Save order' : 'Create Production Order'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
