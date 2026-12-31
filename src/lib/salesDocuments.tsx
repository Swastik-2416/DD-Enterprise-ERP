import type { ProformaRecord } from '@/types/proforma'
import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'
import { useCompany } from '@/contexts/CompanyContext'
import type { QuotationRecord, SalesOrderRecord } from '@/types/sales.types'
import type { DeliveryChallanRecord, VehicleEntry } from '@/types/transport.types'
import { operations, supabase } from './supabase'
import { reference, reconcile } from './workflows'

type SalesDocument = ProformaRecord | QuotationRecord | SalesOrderRecord | DeliveryChallanRecord
type Row = { document: SalesDocument; revision: number; archived: boolean }
type Change = SalesDocument & { _archive?: boolean }
const numberOf = (d: SalesDocument) => 'invoice_number' in d ? d.invoice_number : 'challan_number' in d ? d.challan_number : reference(d)

function normalizeChallanRecord(c: any): DeliveryChallanRecord {
  const handDelivery = c.dispatch_mode === 'hand_delivery'
  const vehicles: VehicleEntry[] = handDelivery ? [] : c.vehicles && c.vehicles.length > 0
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
    status: c.status === 'pending' ? 'draft' : c.status,
    dispatch_mode: handDelivery ? 'hand_delivery' : isMulti ? 'multi_vehicle' : 'single',
    vehicles,
    place_of_supply: c.place_of_supply || '19 - West Bengal',
    challan_type: c.challan_type || (isMulti ? 'batch_dispatch_skd_ckd' : 'taxable_goods_movement'),
    lines: (c.lines || []).map((l: any) => ({
      ...l,
      dispatch_qty: l.dispatch_qty ?? l.dispatched_qty ?? 0,
      unit_rate: l.unit_rate ?? l.rate ?? 0,
      tax_rate: l.tax_rate ?? 18,
      taxable_amount: l.taxable_amount ?? l.amount ?? ((l.dispatch_qty || 0) * (l.unit_rate || 0)),
      total_amount: l.total_amount ?? (l.amount != null ? l.amount * 1.18 : undefined) ?? (((l.dispatch_qty || 0) * (l.unit_rate || 0)) * 1.18),
    })),
  }
}

// Original browser records have no tenant ID. Keep them intact and require a destination review.
function browserRecords() {
  const records: SalesDocument[] = []
  const errors: string[] = []
  for (const key of ['dd_quotations_list','dd_sales_orders_list','dd_delivery_challans_list']) {
    try {
      const values = JSON.parse(localStorage.getItem(key) || '[]')
      if (!Array.isArray(values)) throw Error()
      for (const d of values) {
        if (!d?.id || !numberOf(d) || !Array.isArray(d.lines)) {
          errors.push(key)
          continue
        }
        if (/^(qt|so|dc)-seed-/.test(d.id)) continue
        records.push('challan_number' in d ? normalizeChallanRecord(d) : d)
      }
    } catch {
      errors.push(key)
    }
  }
  return { records, errors }
}

export function useSalesDocuments() {
  const {user} = useAuth()
  const tenant = user?.company_id
  const client = useQueryClient()
  const queryKey = ['sales_documents',tenant]
  const query = useQuery({
    queryKey, enabled: !!tenant, staleTime: 0, refetchInterval: 12000,
    queryFn: async () => {
      const rows: Row[] = []
      for (;;) {
        const {data,error} = await supabase.from('sales_documents')
          .select('document,revision,archived').eq('company_id',tenant!)
          .order('id').range(rows.length,rows.length + 499)
        if (error) throw error
        rows.push(...data as Row[])
        if (data.length < 500) return rows
      }
    },
  })
  const registers = useMemo(() => {
    const quotes: QuotationRecord[] = []
    const orders: SalesOrderRecord[] = []
    const proformas: ProformaRecord[] = []
    const challans: DeliveryChallanRecord[] = []
    const numbers = new Set<string>()
    for (const row of query.data ?? []) {
      numbers.add(numberOf(row.document))
      if (row.archived) continue
      const d = {...row.document, _revision:row.revision}
      if ('quote_number' in d) quotes.push(d)
      else if ('order_number' in d) orders.push(d)
      else if ('invoice_number' in d) proformas.push(d)
      else challans.push(d)
    }
    const newest = (a:SalesDocument,b:SalesDocument) => (b.created_at ?? b.date ?? '').localeCompare(a.created_at ?? a.date ?? '')
    quotes.sort(newest)
    orders.sort(newest)
    challans.sort(newest)
    proformas.sort(newest)
    const orderDispatches = challans.map(c => {
      const pi = proformas.find(p => p.id === c.source_id)
      return pi?.order_id ? {...c,source_id:pi.order_id} : c
    })
    return {quotes, proformas, orders:orders.map(o => reconcile(o,orderDispatches)),challans,numbers}
  },[query.data])

  function nextNumber(prefix: 'QT'|'SO'|'DC'|'PI') {
    const today = new Date()
    const start = today.getFullYear() - (today.getMonth() < 3 ? 1 : 0)
    const base = prefix + '-' + String(start).slice(-2) + String(start+1).slice(-2) + '-'
    let seq = 1
    for (const n of registers.numbers) {
      if (n.startsWith(base)) seq = Math.max(seq,(Number(n.slice(base.length)) || 0) + 1)
    }
    return base + String(seq).padStart(4,'0')
  }

  const pending = useRef(false)
  const [saving,setSaving] = useState(false)
  async function save(...changes:Change[]) {
    if (pending.current || !query.data || !tenant) return false
    if (!navigator.onLine) {
      toast.error('Offline. Keep the form open and retry when connected.')
      return false
    }
    pending.current = true
    setSaving(true)
    try {
      const {error} = await operations.rpc('save_sales_documents',{tenant,changes})
      if (error) throw error
      await client.invalidateQueries({queryKey})
      return true
    } catch (err) {
      const problem = err as {message?:string;code?:string}
      toast.error(problem.code === '23505' ? 'Document number already used. Refresh and retry.' :
        problem.message || 'Unable to save. Check your connection and retry.')
      void client.invalidateQueries({queryKey})
      return false
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const notice = !query.data ? <div role="status" className="p-5 bg-surface border rounded-lg">
    {query.error ? <>Sales data unavailable. {query.error.message} <button className="doc-action" onClick={() => query.refetch()}>Retry</button></> : 'Loading sales documents…'}
  </div> : null
  return {...registers, nextNumber, notice, save, saving, rows:query.data, error:query.error}
}

export function SalesSync({sales}: {sales:ReturnType<typeof useSalesDocuments>}) {
  const {company} = useCompany()
  const [legacy] = useState(browserRecords)
  const [imported,setImported] = useState(false)
  const [excluded,setExcluded] = useState<string[]>([])
  const pending = legacy.records.filter(d => !sales.rows?.some(row => row.document.id === d.id))
  const conflicts = pending.filter(d => sales.numbers.has(numberOf(d)))
  const ready = pending.filter(d => !conflicts.includes(d) && !excluded.includes(d.id))
  return <>
    {sales.error && <p role="alert">Sync interrupted. Showing the last saved data. {sales.error.message}</p>}
    {sales.saving && <p role="status">Saving to Supabase…</p>}
    {!!legacy.errors.length && <p role="alert">Some browser records could not be read. Keep this browser’s storage intact.</p>}
    {imported && <p role="status">Import saved. Original records remain in this browser.</p>}
    {!!pending.length && <details className="bg-surface border rounded-lg p-4 text-sm">
      <summary className="font-semibold cursor-pointer">Review {pending.length} browser records before importing into {company.name}</summary>
      <p className="my-2">Only import records belonging to this company. Browser copies stay on this device.</p>
      <ul className="max-h-48 overflow-auto mb-3">
        {pending.map(d => <li key={d.id}><label className="inline-flex items-center gap-2 py-1">
          <input type="checkbox" disabled={conflicts.includes(d) || sales.saving} checked={ready.includes(d)}
            onChange={e => setExcluded(e.target.checked ? excluded.filter(id => id !== d.id) : [...excluded,d.id])}/>
          {numberOf(d)} · {'customer_name' in d ? d.customer_name : d.customer.name} · {d.date}</label>
          {conflicts.includes(d) && <strong> · Number already in use. Kept locally.</strong>}</li>)}
      </ul>
      {!!ready.length && <button className="doc-action" disabled={sales.saving} onClick={async () => {
        if (await sales.save(...ready)) setImported(true)
      }}>Import {ready.length} records into {company.name}</button>}
    </details>}
  </>
}
