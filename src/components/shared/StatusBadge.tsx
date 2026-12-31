import { cn } from '@/lib/cn'
import type { DocumentStatus } from '@/types/database.types'

const STATUS_CONFIG: Record<DocumentStatus, { label: string; className: string }> = {
  draft:     { label: 'Draft',     className: 'bg-surface-container text-on-surface-variant' },
  submitted: { label: 'Submitted', className: 'bg-yellow-100 text-yellow-700' },
  approved:  { label: 'Approved',  className: 'bg-primary/10 text-primary' },
  posted:    { label: 'Posted',    className: 'bg-green-100 text-green-700' },
  cancelled: { label: 'Cancelled', className: 'bg-red-100 text-error' },
}

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const cfg = STATUS_CONFIG[status]
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium', cfg.className)}>
      {cfg.label}
    </span>
  )
}

export function stockStatus(qty: number, min: number) {
  const pct = min > 0 ? qty / min : 1
  return pct < 0.5 ? 'Critical' : pct < 1 ? 'Low' : 'OK'
}

export function StockBadge({ qty, min }: { qty: number; min: number }) {
  const label = stockStatus(qty, min)
  const cls = label === 'Critical'
    ? 'bg-red-100 text-on-error-container'
    : label === 'Low'
      ? 'bg-yellow-100 text-yellow-700'
      : 'bg-green-100 text-green-700'
  return (
    <span className={cn('inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium', cls)}>
      {label}
    </span>
  )
}
