import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { format } from 'date-fns/format'
import toast from 'react-hot-toast'
import { useSalesDocuments } from '@/lib/salesDocuments'
import { available, invoiceDependency, linkedInvoiceRef, issued, type Bill } from '@/lib/workflows'
import { LinkedInvoice } from './InvoicesPage'
import type { DeliveryChallanRecord } from '@/types/transport.types'

export function ChallanReturns({ bills, ready }: { bills: Bill[]; ready: boolean }) {
  const sales = useSalesDocuments()
  const [params,setParams] = useSearchParams()
  const [billing,setBilling] = useState(false)
  const docs = sales.challans.filter(issued)
  const current = docs.find(d => d.id === params.get('challan'))
  const blocker = (d: DeliveryChallanRecord) => invoiceDependency(d.id,bills) || linkedInvoiceRef(d,bills)
  const issue = current && blocker(current)
  if (sales.notice) return sales.notice
  return <section className="p-4 bg-surface border border-outline-variant rounded-xl text-sm space-y-4">
    <h2 className="font-semibold">Returns before invoicing</h2>
    <label className="block">Delivery challan
      <select className="erp-field mt-1" value={current?.id || ''} disabled={!ready}
        onChange={e => setParams(e.target.value ? {challan:e.target.value} : {})}>
        <option value="">Choose a dispatched challan</option>
        {docs.map(d => <option key={d.id} value={d.id}>{d.challan_number} · {d.customer_name}</option>)}
      </select>
    </label>
    {current && ready && (issue ? <p>Remove {issue} before changing returns on this challan.</p> :
      <ReturnForm key={JSON.stringify([current.id,current.prebill_return])} doc={current} saving={sales.saving}
        onSave={async returned => {
          if (await sales.save({...current,prebill_return:returned})) {
            toast.success(returned ? 'Challan return saved' : 'Return removed')
          }
        }} onInvoice={() => setBilling(true)} />)}
    {docs.filter(c => c.prebill_return).map(c => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
      <span>{c.challan_number} · {c.customer_name} · {c.prebill_return?.date}</span>
      <button className="doc-action" onClick={() => setParams({challan:c.id})}>{blocker(c) || 'Edit return'}</button>
    </div>)}
    {billing && current && <LinkedInvoice docs={[current]} bills={bills} onClose={() => setBilling(false)} />}
  </section>
}

function ReturnForm({doc,saving,onSave,onInvoice}: {
  doc: DeliveryChallanRecord; saving:boolean
  onSave:(entry:DeliveryChallanRecord['prebill_return'])=>Promise<void>; onInvoice:()=>void
}) {
  const saved = doc.prebill_return
  const [date,setDate] = useState(saved?.date || format(new Date(),'yyyy-MM-dd'))
  const [reason,setReason] = useState(saved?.reason || '')
  const [quantities,setQuantities] = useState<Record<string,number>>(saved?.quantities || {})
  const dirty = reason !== (saved?.reason || '') || !!saved && date !== saved.date ||
    doc.lines.some(l => (quantities[l.id] || 0) !== (saved?.quantities[l.id] || 0))
  return <form className="space-y-3" onSubmit={e => {
    e.preventDefault()
    if (!reason.trim() || !Object.values(quantities).some(q => q > 0)) return toast.error('Enter a returned quantity and reason.')
    void onSave({date,reason:reason.trim(),quantities})
  }}>
    {doc.lines.map(l => <label key={l.id} className="flex items-center justify-between gap-3">
      <span>{l.item_name}<small className="block">Dispatched {l.dispatch_qty} · Billable {Number((l.dispatch_qty - (quantities[l.id] || 0)).toFixed(8))} {l.item_unit}</small></span>
      <input type="number" min="0" max={l.dispatch_qty} step="any" placeholder="Returned" className="erp-field max-w-32"
        value={quantities[l.id] || ''} onChange={e => setQuantities({...quantities,[l.id]:Number(e.target.value)})} />
    </label>)}
    <div className="grid sm:grid-cols-2 gap-3">
      <label>Return date<input className="erp-field" type="date" min={doc.date} required value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>Reason<input className="erp-field" required value={reason} onChange={e => setReason(e.target.value)} /></label>
    </div>
    <div className="flex flex-wrap gap-2">
      <button disabled={saving || !dirty} className="doc-action">{saved ? 'Update return' : 'Save return'}</button>
      {saved && <button className="doc-action" type="button" disabled={saving} onClick={() => {
        if (confirm('Remove this return and restore the billable quantity?')) void onSave(undefined)
      }}>Delete return</button>}
      {available(doc,[]).length > 0 && <button type="button" disabled={saving || dirty} className="erp-primary" onClick={onInvoice}>Create sales invoice</button>}
    </div>
  </form>
}
