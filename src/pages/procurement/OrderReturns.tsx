import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { toInputDate } from '@/lib/formatters'
import { acceptedLines, type OrderReturn } from '@/lib/purchaseFlow'
import type { PurchaseOrderRecord } from '@/components/orders/PurchaseOrderPrintModal'

export function OrderReturns({ companyId }: { companyId: string }) {
  const [params,setParams] = useSearchParams()
  const navigate = useNavigate()
  const query = useQuery({
    queryKey:['purchase_order_returns',companyId],
    refetchInterval: 12000,
    queryFn: async () => {
      const [returns, suppliers, bills] = await Promise.all([
        (supabase as any).from('purchase_order_returns').select('*').eq('company_id',companyId),
        supabase.from('suppliers').select('id').eq('company_id',companyId),
        supabase.from('purchase_invoices').select('purchase_order_id,invoice_number').eq('company_id',companyId)
          .neq('status','cancelled').not('purchase_order_id','is',null),
      ])
      if (returns.error || suppliers.error || bills.error) throw returns.error || suppliers.error || bills.error
      const saved = returns.data as OrderReturn[]
      const vendors = new Set((suppliers.data as {id:string}[]).map(s => s.id))
      const local: PurchaseOrderRecord[] = JSON.parse(localStorage.getItem('dd_purchase_orders_list') || '[]')
      const orders = new Map(local.filter(o => vendors.has(o.supplier_id) && ['approved','posted'].includes(o.status))
        .map(o => [o.id,o]))
      for (const r of saved) orders.set(r.order_id,r.source_order)
      return {orders,saved,bills:bills.data as {purchase_order_id:string;invoice_number:string}[]}
    },
  })
  if (query.isError) return <p role="alert">Unable to load purchase orders and returns. <button className="doc-action" onClick={() => query.refetch()}>Retry</button></p>
  if (!query.data) return <p role="status">Loading purchase orders…</p>
  const {orders,saved,bills} = query.data
  const order = orders.get(params.get('order') || '')
  const current = saved.find(r => r.order_id === order?.id)
  const bill = bills.find(b => b.purchase_order_id === order?.id)
  return <section className="p-4 bg-surface rounded-xl border border-outline-variant space-y-3 text-sm">
    <h2 className="font-semibold">Returns before invoicing</h2>
    <label className="block">Purchase order
      <select className="erp-field mt-1" value={order?.id || ''} onChange={e => setParams({order:e.target.value})}>
        <option value="">Select an approved or confirmed order</option>
        {[...orders.values()].map(o => <option key={o.id} value={o.id}>{o.po_number} · {o.supplier_name}</option>)}
      </select>
    </label>
    {order && (bill ? <p>Invoiced on {bill.invoice_number}. Delete the invoice first to change this return.</p> :
      <OrderForm key={current?.revision || order.id} order={order} current={current}
        onInvoice={() => navigate('/procurement/purchase-invoices',{state:{companyId,order,current}})}
        save={async changes => {
          const table = (supabase as any).from('purchase_order_returns')
          const result = current
            ? await (changes ? table.update(changes) : table.delete()).eq('company_id',companyId)
              .eq('order_id',order.id).eq('revision',current.revision).select('order_id').single()
            : await table.insert({...changes,company_id:companyId,order_id:order.id,source_order:order})
          if (result.error) throw result.error
          await query.refetch()
        }} />)}
    {saved.map(r => <button key={r.order_id} className="doc-action mr-2" onClick={() => setParams({order:r.order_id})}>
      {r.source_order.po_number} · {r.date} · {r.reason}
    </button>)}
  </section>
}

function OrderForm({order,current,save,onInvoice}: {
  order:PurchaseOrderRecord; current?:OrderReturn
  save:(changes?:Pick<OrderReturn,'quantities'|'reason'|'date'>)=>Promise<void>
  onInvoice:()=>void
}) {
  const [quantities,setQuantities] = useState(current?.quantities || {})
  const [reason,setReason] = useState(current?.reason || '')
  const [date,setDate] = useState(current?.date || toInputDate(new Date()))
  const [busy,setBusy] = useState(false)
  const dirty = reason !== (current?.reason || '') || (current && current.date !== date) ||
    order.lines.some(l => (current?.quantities[l.id] || 0) !== (quantities[l.id] || 0))
  async function submit(remove=false) {
    if (remove && !confirm('Remove this return and restore the order quantities?')) return
    if (!remove && (!reason.trim() || !Object.values(quantities).some(q => q>0))) return toast.error('Enter a quantity and reason.')
    setBusy(true)
    try {
      await save(remove ? undefined : {quantities,reason:reason.trim(),date})
      toast.success(remove ? 'Return removed' : 'Return saved')
    } catch (err) {
      toast.error((err as Error).message || 'Unable to save. Refresh the order.')
    } finally { setBusy(false) }
  }
  return <form className="space-y-3" onSubmit={e => {e.preventDefault(); void submit()}}>
    {order.lines.map(l => <label key={l.id} className="flex items-center justify-between gap-3">
      <span>{l.item_name}<small className="block">Ordered {l.qty} · Billable {Number((l.qty-(quantities[l.id] || 0)).toFixed(8))} {l.item_unit}</small></span>
      <input className="erp-field max-w-32" type="number" min="0" max={l.qty} step="any" placeholder="Returned"
        value={quantities[l.id] || ''} onChange={e => setQuantities({...quantities,[l.id]:Number(e.target.value)})}/>
    </label>)}
    <div className="grid sm:grid-cols-2 gap-3">
      <label>Return date<input type="date" className="erp-field" min={order.date} required value={date} onChange={e => setDate(e.target.value)}/></label>
      <label>Reason<input className="erp-field" required value={reason} onChange={e => setReason(e.target.value)}/></label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="doc-action" disabled={busy || !dirty}>{current ? 'Update return' : 'Save return'}</button>
      {current && <button type="button" className="doc-action" disabled={busy} onClick={() => submit(true)}>Delete return</button>}
      {acceptedLines(order,quantities).length>0 && <button type="button" className="erp-primary" disabled={busy || !!dirty} onClick={onInvoice}>Create purchase invoice</button>}
    </div>
  </form>
}
