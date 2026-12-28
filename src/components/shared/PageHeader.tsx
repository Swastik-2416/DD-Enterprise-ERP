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
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
      <div className="flex items-center gap-3">
        {Icon && (
          <div className="h-10 w-10 shrink-0 rounded-xl bg-primary/10 flex items-center justify-center ring-1 ring-primary/20">
            <Icon className="h-5 w-5 text-primary" />
          </div>
        )}
        <div>
          <h1 className="text-xl font-bold text-on-surface font-heading">{title}</h1>
          {subtitle && <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap empty:hidden">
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
    link: 'text-blue-600 hover:text-blue-700',
  },
  green: {
    iconBg: 'bg-emerald-50 text-emerald-800',
    link: 'text-emerald-600 hover:text-emerald-700',
  },
  red: {
    iconBg: 'bg-rose-50 text-rose-800',
    link: 'text-rose-600 hover:text-rose-700',
  },
  amber: {
    iconBg: 'bg-amber-50 text-amber-800',
    link: 'text-amber-700 hover:text-amber-800',
  },
  purple: {
    iconBg: 'bg-purple-50 text-purple-800',
    link: 'text-purple-600 hover:text-purple-700',
  },
  cyan: {
    iconBg: 'bg-cyan-50 text-cyan-800',
    link: 'text-cyan-700 hover:text-cyan-800',
  },
  indigo: {
    iconBg: 'bg-indigo-50 text-indigo-800',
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
      <div className="p-3 sm:p-4 flex-1 @container">
        <div>
          <div className="flex items-center justify-between gap-1 mb-1">
            <p className="text-xs font-semibold text-on-surface-variant">
              {category && <span className="sr-only">{category} · </span>}
              {title}
            </p>
            {badge && <span className="text-xs text-on-surface-variant">{badge}</span>}
            {Icon && (
              <div className={cn('hidden @[170px]:flex p-1.5 rounded-md', styles.iconBg)}>
                <Icon className="h-4 w-4" />
              </div>
            )}
          </div>

          {/* Metric Value */}
          <div className="mt-1">
            <div className="text-[clamp(1rem,10cqi,1.5rem)] tabular-nums [overflow-wrap:anywhere] font-bold font-heading text-slate-900 tracking-tight leading-tight">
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

          </div>
        </div>

        {/* Subtitle / Trend / Custom children micro-visuals */}
        <div className="mt-1 space-y-2 empty:hidden">
          {children}

          {subtitle && (
            <p className="text-[11px] text-on-surface-variant flex items-center gap-1 font-medium">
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
        <div className="px-3 py-2.5 border-t border-slate-100 bg-slate-50/50 group-hover:bg-slate-50 transition-colors flex items-center justify-between text-xs relative z-10">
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
