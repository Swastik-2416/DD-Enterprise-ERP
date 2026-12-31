import { ChallanReturns } from './ChallanReturns'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RotateCcw } from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader } from '@/components/shared/PageHeader'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDate } from '@/lib/formatters'
import type { Database } from '@/types/database.types'
import { operations } from '@/lib/supabase'
import { useInvoices, useInvoiceLines } from './InvoicesPage'

export function SalesReturnsPage() {
  const { user, isManager } = useAuth()
  const cache = useQueryClient()
  const [invoiceId, setInvoice] = useState('')
  const [lineId, setLine] = useState('')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [request, setRequest] = useState(() => crypto.randomUUID())
  const invoices = useInvoices(user!.company_id)
  const posted = invoices.data?.filter(i => i.status === 'posted' && i.type !== 'proforma') || []
  const lines = useInvoiceLines(invoiceId)
  const notes = useQuery({
    queryKey: ['sales_returns', user!.company_id],
    refetchInterval: 12000,
    queryFn: async () => {
      const rows: (Database['public']['Tables']['sales_returns']['Row'] & { item: { name: string } | null })[] = []
      for (;;) {
        const { data, error } = await operations.from('sales_returns').select('*,item:items(name)')
          .order('number', { ascending: false }).range(rows.length, rows.length + 499)
        if (error) throw error
        rows.push(...data as unknown as typeof rows)
        if (data.length < 500) return rows
      }
    },
  })
  const line = lines.data?.find(l => l.id === lineId)
  const returned = notes.data?.filter(n => n.line_id === lineId).reduce((sum, n) => sum + Number(n.qty), 0) || 0
  const remaining = Number(((line?.qty || 0) - returned).toFixed(8))
  const valid = line && Number(qty) > 0 && Number(qty) <= remaining && reason.trim() && !notes.error
  const invoice = posted.find(i => i.id === invoiceId)
  const problem = invoices.error || lines.error || notes.error

  async function post(event: React.FormEvent) {
    event.preventDefault()
    if (!valid || !invoice || busy || !isManager) return
    if (!confirm('Post a credit note for ' + qty + ' units against ' + invoice.invoice_number + ' and restore stock?')) return
    setBusy(true)
    try {
      const { data, error } = await operations.rpc('post_sales_return', {
        request_id: request, source_line: lineId, quantity: Number(qty), reason_text: reason.trim(),
      })
      if (error) throw error
      toast.success('Credit note CN-' + data + ' posted. Stock restored.')
      setQty('')
      setReason('')
      setLine('')
      setRequest(crypto.randomUUID())
      await cache.invalidateQueries()
    } catch (err) {
      toast.error((err as Error).message)
      await notes.refetch()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      <PageHeader title="Sales Returns" icon={RotateCcw}
        subtitle="Record returns before billing or issue a credit note after posting." />
      {isManager && <ChallanReturns bills={invoices.data || []} ready={invoices.isSuccess} />}
      {problem && <p role="alert" className="text-red-800">Could not refresh return records. <button className="doc-action" onClick={() => cache.invalidateQueries()}>Retry</button></p>}
      {isManager && (
        <form onSubmit={post} className="p-4 sm:p-5 bg-surface border border-outline-variant rounded-xl text-sm">
          <fieldset disabled={busy || invoices.isLoading || notes.isLoading} className="grid gap-4 sm:grid-cols-2 min-w-0">
            <legend className="font-semibold mb-4">New credit note</legend>
            <label className="min-w-0">Posted invoice
              <select required className="erp-field mt-1" value={invoiceId} onChange={e => {
                setInvoice(e.target.value); setLine(''); setQty(''); setReason('')
              }}>
                <option value="">{invoices.isLoading ? 'Loading…' : posted.length ? 'Select invoice' : 'No posted invoices'}</option>
                {posted.map(i => <option key={i.id} value={i.id}>{i.invoice_number} · {i.customer?.name}</option>)}
              </select>
            </label>
            <label className="min-w-0">Invoiced item
              <select className="erp-field mt-1" required value={lineId} disabled={!invoice || lines.isLoading}
                onChange={e => { setLine(e.target.value); setQty('') }}>
                <option value="">Select line</option>
                {lines.data?.map((l, i) => <option key={l.id} value={l.id} disabled={!l.item_id || l.item?.type === 'service'}>
                  {i + 1}. {l.item?.name || l.description} · {l.qty} × {formatCurrency(l.rate)}
                </option>)}
              </select>
            </label>
            <label>Return quantity
              <input className="erp-field mt-1" type="number" step="any" min="0" max={remaining} required
                disabled={!line || remaining <= 0} value={qty} onChange={e => setQty(e.target.value)} />
              {line && <span className="block mt-1 text-xs">Invoiced {line.qty} · Returned {returned} · Remaining {remaining} {line.item?.unit?.symbol}</span>}
            </label>
            <label>Reason
              <input className="erp-field mt-1" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
            </label>
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-4">
              <p>Estimated credit incl. tax <strong>{valid ? formatCurrency(line.line_total * Number(qty) / line.qty) : '—'}</strong></p>
              <button className="erp-primary" disabled={!valid || !invoice || !!problem}>{busy ? 'Posting…' : 'Post credit note'}</button>
            </div>
          </fieldset>
        </form>
      )}
      <section className="bg-surface border border-outline-variant rounded-xl divide-y divide-outline-variant text-sm">
        <h2 className="p-4 font-semibold">Credit notes</h2>
        {notes.isLoading && <p className="p-4">Loading credit notes…</p>}
        {notes.data?.length === 0 && <p className="p-4">No credit notes posted.</p>}
        {notes.data?.map(n => {
          const source = posted.find(i => i.id === n.invoice_id)
          return <div key={n.id} className="grid grid-cols-2 md:grid-cols-4 gap-3 p-4 break-words">
            <div><strong>CN-{n.number}</strong><p>{formatDate(n.created_at)}</p></div>
            <div>{source?.invoice_number}<p>{source?.customer?.name}</p></div>
            <div>{n.item?.name} · Qty {n.qty}<p className="text-xs">{n.reason}</p></div>
            <strong className="text-right tabular-nums">{formatCurrency(n.amount)}</strong>
          </div>
        })}
      </section>
    </div>
  )
}
