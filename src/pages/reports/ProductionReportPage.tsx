import { batchCost, productionCosts, productionToday } from '@/lib/productionCost'
import { downloadCsv } from '@/lib/reports'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Factory, Download, Printer, Calendar, Search, Filter,
  Layers, Package, CheckCircle2, AlertTriangle, TrendingUp,
  Clock, ArrowUpRight, BarChart3, Wrench, ShieldCheck, FileSpreadsheet
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatDate, toInputDate, formatNumber, formatCurrency } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { useCompany } from '@/contexts/CompanyContext'
import type { ProductionOrder, BOM, Item, BOMLine } from '@/types/database.types'

interface ProductionOrderWithDetails extends ProductionOrder {
  product?: Item
  bom?: BOM & {
    finished_good?: Item
  }
}

function getDefaultDates() {
  const toDate = productionToday()
  const [year,month] = toDate.split('-').map(Number)
  const startYear = month >= 4 ? year : year-1
  return {startYear,fromDate:`${startYear}-04-01`,toDate}
}

export function ProductionReportPage() {
  const { user } = useAuth()
  const { company } = useCompany()
  const companyId = user?.company_id || ''

  const defaults = getDefaultDates()
  const [fromDate, setFromDate] = useState(defaults.fromDate)
  const [toDate, setToDate] = useState(defaults.toDate)
  const [activeTab, setActiveTab] = useState<'daily' | 'summary' | 'materials' | 'machines' | 'register'>('daily')
  const [productFilter, setProductFilter] = useState('all')
  const [machineFilter, setMachineFilter] = useState('all')
  const [search, setSearch] = useState('')

  // 1. Fetch Production Orders from Supabase
  const { data: orders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['production_report_orders', companyId],
    enabled: !!companyId,
    refetchInterval: 30000,
    queryFn: async () => {
      const rows: ProductionOrderWithDetails[] = []
      for (;;) {
        const {data,error} = await supabase.from('production_orders')
          .select('*,product:items(id,name,sku),bom:boms(finished_good:items(id,name,sku))')
          .eq('company_id',companyId).eq('status','posted')
          .order('output_date',{ascending:false}).order('id').range(rows.length,rows.length+499)
        if (error) throw error
        rows.push(...data as ProductionOrderWithDetails[])
        if (data.length<500) return rows
      }
    },
  })

  // 2. Filter Orders
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      // Date filter
      const d = o.output_date || o.planned_date
      if (fromDate && d < fromDate) return false
      if (toDate && d > toDate) return false

      // Status filter: only completed / posted runs for actual production reporting
      if (o.status !== 'posted') return false

      // Product filter
      const prodName = (o.product ?? o.bom?.finished_good)?.name || ''
      if (productFilter !== 'all' && prodName !== productFilter) return false

      // Machine filter
      const machine = o.machine_used || 'Standard Vibro Press'
      if (machineFilter !== 'all' && machine !== machineFilter) return false

      // Search
      if (search.trim()) {
        const q = search.toLowerCase()
        const matchNum = o.order_number.toLowerCase().includes(q)
        const matchProd = prodName.toLowerCase().includes(q)
        const matchNotes = (o.notes || '').toLowerCase().includes(q)
        if (!matchNum && !matchProd && !matchNotes) return false
      }

      return true
    })
  }, [orders, fromDate, toDate, productFilter, machineFilter, search])

  const costs = useMemo(() => productionCosts(filteredOrders),[filteredOrders])
  // 3. Aggregate Metrics
  const metrics = useMemo(() => {
    const totalBatches = filteredOrders.length
    const totalPlannedQty = filteredOrders.reduce((s, o) => s + (Number(o.planned_qty) || 0), 0)
    const totalActualQty = filteredOrders.reduce((s, o) => s + (Number(o.actual_qty) || 0), 0)
    const yieldEfficiency = totalPlannedQty > 0 ? Math.round((totalActualQty / totalPlannedQty) * 100) : 0
    const varianceQty = totalActualQty - totalPlannedQty

    return {
      totalBatches,
      totalPlannedQty,
      totalActualQty,
      yieldEfficiency,
      varianceQty,
    }
  }, [filteredOrders])

  // 4. Product Grouping Breakdown
  const productBreakdown = useMemo(() => {
    const map = new Map<string, {
      name: string
      sku: string
      batches: number
      planned: number
      actual: number
      unit: string
      cost: number | null
    }>()

    filteredOrders.forEach(o => {
      const prod = (o.product ?? o.bom?.finished_good)
      const name = prod?.name || 'Standard Concrete Paver'
      const sku = prod?.sku || '—'
      const unit = 'pcs'
      const key = prod?.id || name
      const cost = batchCost(o)
      const actual = Number(o.actual_qty) || 0
      const planned = Number(o.planned_qty) || 0

      if (!map.has(key)) {
        map.set(key, { name, sku, cost, batches: 1, planned, actual, unit })
      } else {
        const cur = map.get(key)!
        cur.cost = cost==null || cur.cost==null ? null : Math.round((cur.cost+cost)*100)/100
        cur.batches += 1
        cur.planned += planned
        cur.actual += actual
      }
    })

    return Array.from(map.values())
  }, [filteredOrders])

  // 6. Machine & Shift Breakdown
  const machineBreakdown = useMemo(() => {
    const map = new Map<string, { machine: string; batches: number; totalPieces: number }>()

    filteredOrders.forEach(o => {
      const machine = o.machine_used || 'Automatic Vibro-Press #1'
      const actual = Number(o.actual_qty) || 0

      if (!map.has(machine)) {
        map.set(machine, { machine, batches: 1, totalPieces: actual })
      } else {
        const cur = map.get(machine)!
        cur.batches += 1
        cur.totalPieces += actual
      }
    })

    return Array.from(map.values())
  }, [filteredOrders])

  // Available finished goods list for filtering
  const productOptions = useMemo(() => {
    const set = new Set<string>()
    orders.forEach(o => {
      const product = o.product ?? o.bom?.finished_good
      if (product?.name) set.add(product.name)
    })
    return Array.from(set)
  }, [orders])

  // Available machines for filtering
  const machineOptions = useMemo(() => {
    const set = new Set<string>()
    orders.forEach(o => {
      if (o.machine_used) set.add(o.machine_used)
    })
    return Array.from(set)
  }, [orders])

  // CSV Export
  const handleExportCSV = () => {
    const rows = activeTab === 'daily' ? [
      ['Production date','Product','SKU','Batches','Good pieces','Material cost (INR)','Cost per piece (INR)'],
      ...costs.daily.map(d => [d.date,d.product?.name,d.product?.sku,d.batches,d.pieces,d.cost,d.unitCost]),
    ] : [
      ['Order number','Batch date','Shift','Machine','Product','SKU','Planned qty','Good pieces','Variance %','Status','Notes','Material cost (INR)','Cost per piece (INR)'],
      ...filteredOrders.map(o => {
        const product = o.product ?? o.bom?.finished_good
        const cost = batchCost(o)
        const variance = o.planned_qty ? ((Number(o.actual_qty)/o.planned_qty-1)*100).toFixed(1)+'%' : ''
        return [o.order_number,o.output_date || o.planned_date,o.shift,o.machine_used,product?.name,product?.sku,
          o.planned_qty,o.actual_qty,variance,o.status,o.notes,cost,cost!=null && o.actual_qty ? cost/o.actual_qty : null]
      }),
    ]
    downloadCsv(`dd_enterprise_production_${activeTab === 'daily' ? 'daily' : 'register'}_${fromDate}_to_${toDate}.csv`,rows)
  }

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="space-y-6">
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          html, body { background: #fff !important; color: #000 !important; }
          .no-print { display: none !important; }
          .print-block { break-inside: avoid; }
        }
      `}</style>

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-on-surface flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-primary" />
            Factory Production Report
          </h1>
          <p className="text-sm text-outline mt-0.5">
            Manufacturing output analytics, raw material consumption register, and machine yield performance
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV} disabled={!filteredOrders.length || isError}
            className="flex items-center gap-2 px-3.5 py-2 bg-surface border border-outline-variant rounded-xl text-sm font-semibold text-on-surface hover:bg-surface-variant transition-colors shadow-xs"
          >
            <Download className="h-4 w-4 text-outline" />
            Export CSV
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-2 px-3.5 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary/90 transition-colors shadow-xs"
          >
            <Printer className="h-4 w-4" />
            Print Report
          </button>
        </div>
      </div>

      {/* Filter and Date Bar */}
      <div className="bg-surface rounded-2xl border border-outline-variant p-4 shadow-xs space-y-4 no-print">
        {/* Preset Range Buttons */}
        <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant/60 pb-3">
          <span className="text-xs font-semibold text-outline uppercase tracking-wider mr-2">Preset Period:</span>
          {[
            { id: 'today', label: 'Today', getDates: () => ({ f: defaults.toDate, t: defaults.toDate }) },
            { id: 'week', label: 'Last 7 days', getDates: () => ({ f: toInputDate(new Date(Date.parse(defaults.toDate) - 6 * 86400000)), t: defaults.toDate }) },
            { id: 'month', label: 'This Month', getDates: () => ({ f: defaults.toDate.slice(0,7)+'-01', t: defaults.toDate }) },
            { id: 'fy', label: `FY ${defaults.startYear}-${(defaults.startYear + 1).toString().slice(2)}`, getDates: () => ({ f: `${defaults.startYear}-04-01`, t: defaults.toDate }) }
          ].map(p => (
            <button
              key={p.id}
              onClick={() => {
                const dates = p.getDates()
                setFromDate(dates.f)
                setToDate(dates.t)
              }}
              className="px-3 py-1 text-xs font-semibold rounded-lg bg-surface-variant text-on-surface hover:bg-primary/10 hover:text-primary transition-colors"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Date Inputs & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/40 border border-outline-variant rounded-xl text-sm font-medium text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/40 border border-outline-variant rounded-xl text-sm font-medium text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
              Product SKU / Type
            </label>
            <select
              value={productFilter}
              onChange={e => setProductFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/40 border border-outline-variant rounded-xl text-sm font-medium text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Products</option>
              {productOptions.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
              Machine / Mould Press
            </label>
            <select
              value={machineFilter}
              onChange={e => setMachineFilter(e.target.value)}
              className="w-full px-3 py-2 bg-surface-variant/40 border border-outline-variant rounded-xl text-sm font-medium text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            >
              <option value="all">All Machines</option>
              {machineOptions.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {isError ? <p role="alert">Unable to load production. <button className="doc-action" onClick={() => refetch()}>Retry</button></p>
        : isLoading ? <p role="status">Loading batches…</p>
        : !filteredOrders.length ? <p>No posted output for these filters.</p>
        : costs.missing > 0 && <p className="text-sm text-on-surface-variant">Historical rates are missing for {costs.missing} batches. Incomplete costs are shown as —.</p>}
      {/* Executive KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 print-block">
        <KpiCard
          title="Total Output Produced"
          value={metrics.totalActualQty}
          category="Plant Output"
          subtitle={`Planned: ${metrics.totalPlannedQty.toLocaleString('en-IN')} Units`}
          suffix=" Pcs"
          icon={Package}
          accentColor="primary"
          formatValue={true}
        />
        <KpiCard
          title="Production Yield Rate"
          value={metrics.yieldEfficiency}
          category="Yield Rate"
          subtitle={`Variance: ${metrics.varianceQty >= 0 ? `+${metrics.varianceQty}` : metrics.varianceQty} Units`}
          suffix="%"
          icon={TrendingUp}
          accentColor="emerald"
          formatValue={true}
        />
        <KpiCard
          title="Completed Batches"
          value={metrics.totalBatches}
          category="Casting Runs"
          subtitle="Hydraulic Pressing Cycles"
          suffix=" Runs"
          icon={Factory}
          accentColor="blue"
          formatValue={true}
        />
        <KpiCard
          title="Material Cost"
          value={costs.total ?? '—'}
          category="Batch materials"
          subtitle="Recorded at purchase rates"
          prefix="₹"
          icon={Layers}
          accentColor="amber"
          formatValue={true}
        />
      </div>

      {/* Tabs Navigation (No Print) */}
      <div className="flex items-center gap-2 border-b border-outline-variant/60 no-print overflow-x-auto pb-1">
        {[
          { id: 'daily', label: 'Daily Unit Cost', icon: Calendar },
          { id: 'summary', label: 'Product Output Breakdown', icon: Package },
          { id: 'materials', label: 'Raw Materials Consumed', icon: Layers },
          { id: 'machines', label: 'Machine & Mould Utilization', icon: Factory },
          { id: 'register', label: 'Daily Batch Register', icon: Clock }
        ].map(t => {
          const Icon = t.icon
          const isActive = activeTab === t.id
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors border-b-2 whitespace-nowrap ${
                isActive
                  ? 'border-primary text-primary bg-primary/5'
                  : 'border-transparent text-outline hover:text-on-surface hover:bg-surface-variant/40'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Print Document Header (Visible when printing) */}
      <div className="hidden print:block border-b-2 border-black pb-4 mb-4">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-black uppercase tracking-tight text-black">
              {company?.name || 'DD ENTERPRISE'}
            </h1>
            <p className="text-xs text-slate-700 font-semibold">
              Concrete Paver Block &amp; Precast Tiles Manufacturing Plant
            </p>
            <p className="text-[10px] text-slate-600">
              {company?.address || 'Factory Site, Nadia, West Bengal'}
            </p>
          </div>
          <div className="text-right">
            <div className="border border-black px-2 py-0.5 text-xs font-black uppercase">
              PLANT MANUFACTURING REGISTER
            </div>
            <p className="text-xs font-mono mt-1">Period: {formatDate(fromDate)} to {formatDate(toDate)}</p>
          </div>
        </div>
      </div>

      {activeTab === 'daily' && (
        <section className="bg-surface rounded-xl border border-outline-variant p-4 space-y-3">
          <h2 className="font-semibold text-sm">Daily material cost per good piece</h2>
          <p className="text-xs text-on-surface-variant">Total material cost ÷ good pieces for each product across shifts. Labour and overheads are excluded.</p>
          <div className="register-scroll overflow-x-auto">
            <table className="sales-register w-full text-sm text-left tabular-nums">
              <thead className="bg-surface-container text-xs"><tr>
                <th className="p-3">Production date</th><th className="p-3">Product</th>
                <th className="p-3 text-right">Batches</th><th className="p-3 text-right">Good pieces</th>
                <th className="p-3 text-right">Material cost</th><th className="p-3 text-right">Cost / piece</th>
              </tr></thead>
              <tbody className="divide-y divide-outline-variant">
                {costs.daily.map(day => <tr key={day.date+':'+day.product?.id}>
                  <td data-label="Production date" className="p-3 whitespace-nowrap">{day.date ? formatDate(day.date) : 'Unknown'}</td>
                  <td data-label="Product" className="p-3">{day.product?.name}<small className="block text-outline">{day.product?.sku}</small></td>
                  <td data-label="Batches" className="p-3 text-right">{day.batches}</td>
                  <td data-label="Good pieces" className="p-3 text-right">{formatNumber(day.pieces,0)}</td>
                  <td data-label="Material cost" className="p-3 text-right">{day.cost==null ? '—' : formatCurrency(day.cost)}</td>
                  <td data-label="Cost / piece" className="p-3 text-right font-bold text-primary"><span className="select-all-label">Cost / piece · </span>{day.unitCost==null ? '—' : formatCurrency(day.unitCost)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 1: Product Output Summary */}
      {(activeTab === 'summary') && (
        <div className="space-y-4 print-block">
          <div className="bg-surface rounded-2xl border border-outline-variant p-5 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-outline mb-3">
              Finished Goods Production By Product SKU
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-variant/50 uppercase text-[11px] font-semibold text-outline border-b border-outline-variant">
                  <tr>
                    <th className="px-4 py-3">Product Description</th>
                    <th className="px-4 py-3">SKU Code</th>
                    <th className="px-4 py-3 text-center">Batch Runs</th>
                    <th className="px-4 py-3 text-right">Planned (Units)</th>
                    <th className="px-4 py-3 text-right">Actual Output</th>
                    <th className="px-4 py-3 text-right">Yield Variance</th>
                    <th className="px-4 py-3 text-right">Material Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {productBreakdown.map((item, idx) => {
                    const variance = item.actual - item.planned
                    const variancePct = item.planned > 0 ? ((variance / item.planned) * 100).toFixed(1) : '0'
                    const cost = item.cost

                    return (
                      <tr key={idx} className="hover:bg-surface-variant/20 transition-colors">
                        <td className="px-4 py-3 font-semibold text-on-surface">
                          {item.name}
                        </td>
                        <td className="px-4 py-3 font-mono text-outline">
                          {item.sku}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-medium">
                          {item.batches}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-outline">
                          {item.planned.toLocaleString('en-IN')} {item.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-on-surface">
                          {item.actual.toLocaleString('en-IN')} {item.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          <span className={variance >= 0 ? 'text-emerald-600' : 'text-amber-600'}>
                            {variance >= 0 ? `+${variance}` : variance} ({variancePct}%)
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-800">
                          {cost==null ? '—' : formatCurrency(cost)}
                        </td>
                      </tr>
                    )
                  })}
                  <tr className="bg-surface-variant/40 font-bold border-t-2 border-outline-variant">
                    <td colSpan={2} className="px-4 py-3 uppercase text-xs">
                      Grand Production Total
                    </td>
                    <td className="px-4 py-3 text-center font-mono">
                      {metrics.totalBatches}
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {metrics.totalPlannedQty.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-primary text-sm">
                      {metrics.totalActualQty.toLocaleString('en-IN')} Units
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-600">
                      {metrics.yieldEfficiency}% Yield
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-amber-800">
                      {costs.total==null ? '—' : formatCurrency(costs.total)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Raw Materials Consumed */}
      {activeTab === 'materials' && (
        <div className="space-y-4 print-block">
          <div className="bg-surface rounded-2xl border border-outline-variant p-5 shadow-xs">
            <div className="flex justify-between items-center mb-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-outline">
                Raw materials consumed
              </h2>
              <span className="text-xs text-outline">Grouped by recorded purchase rate</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-variant/50 uppercase text-[11px] font-semibold text-outline border-b border-outline-variant">
                  <tr>
                    <th className="px-4 py-3">Raw Material / Ingredient</th>
                    <th className="px-4 py-3 text-right">Consumed Quantity</th>
                    <th className="px-4 py-3">UOM</th>
                    <th className="px-4 py-3 text-right">Purchase Rate</th>
                    <th className="px-4 py-3 text-right">Amount (INR)</th>
                    <th className="px-4 py-3 text-center">Cost Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {costs.materials.map((rm, idx) => (
                    <tr key={idx} className="hover:bg-surface-variant/20 transition-colors">
                      <td className="px-4 py-3 font-semibold text-on-surface">
                        {rm.name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-on-surface">
                        {rm.qty.toLocaleString('en-IN',{maximumFractionDigits:8})}
                      </td>
                      <td className="px-4 py-3 text-outline font-medium">
                        {rm.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-outline">
                        ₹{rm.rate}/{rm.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-on-surface">
                        {formatCurrency(rm.amount)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary">
                          {costs.total ? (100*rm.amount/costs.total).toFixed(1)+'%' : '—'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-surface-variant/40 font-bold border-t-2 border-outline-variant">
                    <td colSpan={4} className="px-4 py-3 uppercase text-xs">
                      Total Material Cost
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-amber-800">
                      {costs.total==null ? '—' : formatCurrency(costs.total)}
                    </td>
                    <td className="px-4 py-3 text-center font-mono">{costs.total ? '100%' : '—'}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Machine & Mould Utilization */}
      {activeTab === 'machines' && (
        <div className="space-y-4 print-block">
          <div className="bg-surface rounded-2xl border border-outline-variant p-5 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-outline mb-3">
              Press Line &amp; Vibration Equipment Operating Utilization
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-variant/50 uppercase text-[11px] font-semibold text-outline border-b border-outline-variant">
                  <tr>
                    <th className="px-4 py-3">Machine / Workstation</th>
                    <th className="px-4 py-3 text-center">Batches Run</th>
                    <th className="px-4 py-3 text-right">Total Units Pressed</th>
                    <th className="px-4 py-3 text-right">Avg Output / Batch</th>
                    <th className="px-4 py-3 text-center">Equipment Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {machineBreakdown.map((m, idx) => (
                    <tr key={idx} className="hover:bg-surface-variant/20 transition-colors">
                      <td className="px-4 py-3 font-semibold text-on-surface flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-primary shrink-0" />
                        {m.machine}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-medium">
                        {m.batches}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-on-surface">
                        {m.totalPieces.toLocaleString('en-IN')} Pcs
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-outline">
                        {Math.round(m.totalPieces / (m.batches || 1)).toLocaleString('en-IN')} Pcs
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700">
                          Operational
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Daily Batch Register Log */}
      {activeTab === 'register' && (
        <div className="space-y-4 print-block">
          <div className="bg-surface rounded-2xl border border-outline-variant p-5 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-outline mb-3">
              Chronological Manufacturing Batch Execution Log
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface-variant/50 uppercase text-[11px] font-semibold text-outline border-b border-outline-variant">
                  <tr>
                    <th className="px-4 py-3">Batch # &amp; Date</th>
                    <th className="px-4 py-3">Product Description</th>
                    <th className="px-4 py-3">Machine &amp; Shift</th>
                    <th className="px-4 py-3 text-right">Planned Qty</th>
                    <th className="px-4 py-3 text-right">Actual Output</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3">Mix / Batch Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {filteredOrders.map(order => {
                    const actual = Number(order.actual_qty) || 0
                    const planned = Number(order.planned_qty) || 0

                    return (
                      <tr key={order.id} className="hover:bg-surface-variant/20 transition-colors">
                        <td className="px-4 py-3 align-top">
                          <span className="font-semibold text-primary font-mono block">
                            {order.order_number}
                          </span>
                          <span className="text-[11px] text-outline flex items-center gap-1 mt-0.5">
                            <Calendar className="h-3 w-3" />
                            {formatDate(order.output_date || order.planned_date)}
                          </span>
                        </td>

                        <td className="px-4 py-3 align-top font-medium text-on-surface">
                          <div>{(order.product ?? order.bom?.finished_good)?.name || 'Paver Block'}</div>
                          <span className="text-[10px] text-outline font-mono">
                            {(order.product ?? order.bom?.finished_good)?.sku}
                          </span>
                        </td>

                        <td className="px-4 py-3 align-top">
                          <div className="text-xs text-on-surface font-medium">
                            {order.machine_used || 'Vibro-Press #1'}
                          </div>
                          <div className="text-[11px] text-outline">
                            {order.shift || 'General Shift'}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-top text-right font-mono text-outline">
                          {planned.toLocaleString('en-IN')}
                        </td>

                        <td className="px-4 py-3 align-top text-right font-mono font-bold text-on-surface">
                          {actual.toLocaleString('en-IN')}
                        </td>

                        <td className="px-4 py-3 align-top text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-700">
                            Completed
                          </span>
                        </td>

                        <td className="px-4 py-3 align-top text-outline max-w-xs">
                          {order.notes || '-'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Signature Section for Print Output */}
      <div className="hidden print:grid grid-cols-3 gap-6 pt-12 text-center text-xs">
        <div className="border-t border-black pt-1">
          <span className="font-semibold">Plant Supervisor</span>
        </div>
        <div className="border-t border-black pt-1">
          <span className="font-semibold">Quality &amp; Lab In-Charge</span>
        </div>
        <div className="border-t border-black pt-1">
          <span className="font-semibold">Factory General Manager</span>
        </div>
      </div>
    </div>
  )
}
