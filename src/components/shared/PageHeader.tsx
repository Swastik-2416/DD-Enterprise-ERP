import { type LucideIcon, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/cn'

interface PageHeaderProps {
  title: string
  subtitle?: string
  icon?: LucideIcon
  actions?: React.ReactNode
  action?: {
    label: string
    icon?: LucideIcon
    onClick: () => void
  }
}

export function PageHeader({ title, subtitle, icon: Icon, actions, action }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center ring-1 ring-primary/20">
            <Icon className="h-5 w-5 text-primary" />
          </div>
        )}
        <div>
          <h1 className="text-xl font-bold text-on-surface font-heading">{title}</h1>
          {subtitle && <p className="text-xs text-outline mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="inline-flex items-center gap-2 px-4 py-2 bg-primary hover:bg-primary/90 text-white text-xs font-semibold rounded-xl transition-all"
          >
            {action.icon && <action.icon className="h-4 w-4" />}
            {action.label}
          </button>
        )}
        {actions}
      </div>
    </div>
  )
}

export interface KpiCardProps {
  title: string
  value?: string | number
  subtitle?: string
  icon?: LucideIcon
  trend?: { value: string; positive: boolean }
  color?: 'blue' | 'green' | 'red' | 'amber' | 'purple' | 'cyan' | 'indigo' | string
  accentColor?: string
  formatValue?: boolean
  category?: string
  badge?: string
  numericValue?: number
  prefix?: string
  suffix?: string
  decimals?: number
  actionLink?: { label: string; href: string }
  children?: React.ReactNode
}

const COLOR_MAP: Record<string, keyof typeof COLOR_STYLES> = {
  blue: 'blue',
  primary: 'blue',
  green: 'green',
  emerald: 'green',
  teal: 'green',
  red: 'red',
  rose: 'red',
  amber: 'amber',
  orange: 'amber',
  yellow: 'amber',
  purple: 'purple',
  violet: 'purple',
  cyan: 'cyan',
  indigo: 'indigo',
  slate: 'blue',
  gray: 'blue',
}

const COLOR_STYLES = {
  blue: {
    iconBg: 'bg-blue-50 text-blue-800',
    pill: 'bg-blue-50 text-blue-700 border-blue-200/60',
    dot: 'bg-blue-500',
    link: 'text-blue-600 hover:text-blue-700',
  },
  green: {
    iconBg: 'bg-emerald-50 text-emerald-800',
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200/60',
    dot: 'bg-emerald-500',
    link: 'text-emerald-600 hover:text-emerald-700',
  },
  red: {
    iconBg: 'bg-rose-50 text-rose-800',
    pill: 'bg-rose-50 text-rose-700 border-rose-200/60',
    dot: 'bg-rose-500',
    link: 'text-rose-600 hover:text-rose-700',
  },
  amber: {
    iconBg: 'bg-amber-50 text-amber-800',
    pill: 'bg-amber-50 text-amber-800 border-amber-200/60',
    dot: 'bg-amber-500',
    link: 'text-amber-700 hover:text-amber-800',
  },
  purple: {
    iconBg: 'bg-purple-50 text-purple-800',
    pill: 'bg-purple-50 text-purple-700 border-purple-200/60',
    dot: 'bg-purple-500',
    link: 'text-purple-600 hover:text-purple-700',
  },
  cyan: {
    iconBg: 'bg-cyan-50 text-cyan-800',
    pill: 'bg-cyan-50 text-cyan-800 border-cyan-200/60',
    dot: 'bg-cyan-500',
    link: 'text-cyan-700 hover:text-cyan-800',
  },
  indigo: {
    iconBg: 'bg-indigo-50 text-indigo-800',
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200/60',
    dot: 'bg-indigo-500',
    link: 'text-indigo-600 hover:text-indigo-700',
  },
}

function MetricNumber({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
}: {
  value: number
  prefix?: string
  suffix?: string
  decimals?: number
}) {
  const displayValue = value
  const formatted =
    decimals > 0
      ? displayValue.toLocaleString('en-IN', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : Math.round(displayValue).toLocaleString('en-IN')

  return (
    <span>
      {prefix}
      {formatted}
      {suffix}
    </span>
  )
}

export function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  color = 'blue',
  accentColor,
  formatValue,
  category,
  badge,
  numericValue,
  prefix,
  suffix,
  decimals,
  actionLink,
  children,
}: KpiCardProps) {
  const resolvedColor = accentColor || color || 'blue'
  const styles = COLOR_STYLES[COLOR_MAP[resolvedColor] || 'blue'] || COLOR_STYLES.blue

  return (
    <div className="group bg-surface rounded-lg border border-outline-variant overflow-hidden flex flex-col justify-between">
      {/* Main Content Body */}
      <div className="p-5 flex-1 flex flex-col justify-between relative z-10">
        <div>
          {/* Header Row: Category and icon */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              {category && (
                <span className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase border',
                  styles.pill
                )}>
                  <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', styles.dot)} />
                  <span className="truncate">{category}</span>
                </span>
              )}
              {badge && (
                <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200/60 truncate">
                  {badge}
                </span>
              )}
            </div>

            {Icon && (
              <div className={cn(
                'h-9 w-9 rounded-md flex items-center justify-center shrink-0',
                styles.iconBg
              )}>
                <Icon className="h-5 w-5" />
              </div>
            )}
          </div>

          {/* Metric Value */}
          <div className="mt-1">
            <div className="text-2xl sm:text-3xl font-extrabold font-heading text-slate-900 tracking-tight leading-tight">
              {typeof numericValue === 'number' ? (
                <MetricNumber
                  value={numericValue}
                  prefix={prefix}
                  suffix={suffix}
                  decimals={decimals ?? (prefix === '₹' ? 2 : 0)}
                />
              ) : typeof value === 'number' ? (
                <MetricNumber
                  value={value}
                  prefix={prefix}
                  suffix={suffix}
                  decimals={decimals ?? (prefix === '₹' ? 2 : 0)}
                />
              ) : (
                value ?? ''
              )}
            </div>

            <p className="text-xs font-semibold text-slate-500 tracking-wide mt-1">
              {title}
            </p>
          </div>
        </div>

        {/* Subtitle / Trend / Custom children micro-visuals */}
        <div className="mt-3 space-y-2">
          {children}

          {subtitle && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
              {subtitle}
            </p>
          )}

          {trend && (
            <div className={cn(
              'inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md mt-1',
              trend.positive ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50'
            )}>
              <span>{trend.positive ? '↑' : '↓'}</span>
              <span>{trend.value}</span>
            </div>
          )}
        </div>
      </div>

      {/* Action Footer Bar */}
      {actionLink && (
        <div className="px-5 py-2.5 border-t border-slate-100 bg-slate-50/50 group-hover:bg-slate-50 transition-colors flex items-center justify-between text-xs relative z-10">
          <Link
            to={actionLink.href}
            className={cn('font-semibold flex items-center gap-1.5 transition-colors w-full justify-between', styles.link)}
          >
            <span>{actionLink.label}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>
        </div>
      )}
    </div>
  )
}
