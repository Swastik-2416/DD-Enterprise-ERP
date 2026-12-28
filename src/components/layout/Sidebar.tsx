import React, { useState, useMemo } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import {
  LayoutDashboard, Package, ShoppingCart, Factory, ShoppingBag,
  CreditCard, Users, UserCheck, TrendingUp, Truck, BarChart3,
  ChevronRight, Building2, Settings, X, Clock,
  ShieldCheck, RotateCcw, Search, PanelLeftClose, PanelLeftOpen,
  ArrowDownLeft, ArrowUpRight, FileText
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { useCompany } from '@/contexts/CompanyContext'

interface NavItem {
  label: string
  icon: React.ElementType
  path?: string
  badge?: string
  children?: NavItem[]
}

interface NavSection {
  title: string
  items: NavItem[]
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Core Cockpit',
    items: [
      { label: 'Dashboard', icon: LayoutDashboard, path: '/' },
      { label: 'Executive Analytics', icon: TrendingUp, path: '/analytics', badge: 'BI' },
    ]
  },
  {
    title: 'Plant & Operations',
    items: [
      {
        label: 'Manufacturing', icon: Factory, children: [
          { label: 'Production Orders', icon: Factory, path: '/manufacturing/production-orders' },
          { label: 'FG Inventory', icon: Package, path: '/manufacturing/fg-inventory' },
          { label: 'Stock Transfers', icon: Truck, path: '/inventory/transfers' },
        ]
      },
      {
        label: 'Master Data', icon: Package, children: [
          { label: 'Items & SKUs', icon: Package, path: '/master/items' },
          { label: 'Bill of Materials', icon: Factory, path: '/master/bom' },
          { label: 'Warehouses', icon: Building2, path: '/master/warehouses' },
          { label: 'Units of Measure', icon: Settings, path: '/master/units' },
          { label: 'Categories', icon: Package, path: '/master/categories' },
        ]
      },
      {
        label: 'Procurement', icon: ShoppingCart, children: [
          { label: 'Purchase Orders', icon: ShoppingCart, path: '/procurement/purchase-orders' },
          { label: 'Purchase Invoices', icon: ShoppingCart, path: '/procurement/purchase-invoices' },
          { label: 'Goods Receipts', icon: Package, path: '/procurement/goods-receipts' },
          { label: 'Purchase Returns', icon: RotateCcw, path: '/procurement/returns' },
        ]
      },
    ]
  },
  {
    title: 'Commerce & Partners',
    items: [
      {
        label: 'Sales', icon: ShoppingBag, children: [
          { label: 'Quotations', icon: ShoppingBag, path: '/sales/quotations' },
          { label: 'Sales Orders', icon: ShoppingBag, path: '/sales/orders' },
          { label: 'Proforma Invoices', icon: FileText, path: '/sales/proforma' },
          { label: 'Invoices', icon: ShoppingBag, path: '/sales/invoices' },
          { label: 'Delivery Challans', icon: Truck, path: '/sales/delivery-challans' },
        ]
      },
      {
        label: 'Payments', icon: CreditCard, children: [
          { label: 'Customer Receipts', icon: ArrowDownLeft, path: '/payments/inward' },
          { label: 'Vendor Payments', icon: ArrowUpRight, path: '/payments/outward' },
        ]
      },
      {
        label: 'Stakeholders', icon: Users, children: [
          { label: 'Vendors', icon: Building2, path: '/stakeholders/vendors' },
          { label: 'Customers', icon: UserCheck, path: '/stakeholders/customers' },
          { label: 'Labour Teams', icon: Users, path: '/stakeholders/labour' },
          { label: 'Transporters', icon: Truck, path: '/stakeholders/transporters' },
        ]
      },
    ]
  },
  {
    title: 'Finance & Compliance',
    items: [
      {
        label: 'Finance & Ledger', icon: TrendingUp, children: [
          { label: 'Customer Ledger', icon: TrendingUp, path: '/finance/customer-ledger' },
          { label: 'Vendor Ledger', icon: TrendingUp, path: '/finance/vendor-ledger' },
          { label: 'Outstanding Aging', icon: Clock, path: '/finance/aging' },
          { label: 'Expenses', icon: TrendingUp, path: '/finance/expenses' },
          { label: 'Other Income', icon: TrendingUp, path: '/finance/other-income' },
          { label: 'P&L Report', icon: TrendingUp, path: '/finance/pl-report' },
        ]
      },
      {
        label: 'Transport & Fleet', icon: Truck, children: [
          { label: 'Freight Register', icon: Truck, path: '/transport/freight' },
          { label: 'Transporter Payments', icon: CreditCard, path: '/transport/payments' },
        ]
      },
      {
        label: 'HR & Workforce', icon: UserCheck, children: [
          { label: 'Attendance', icon: UserCheck, path: '/hr/attendance' },
        ]
      },
      {
        label: 'Reports & Audit', icon: BarChart3, children: [
          { label: 'Sales Register', icon: BarChart3, path: '/reports/sales' },
          { label: 'Purchase Register', icon: BarChart3, path: '/reports/purchases' },
          { label: 'Stock Report', icon: BarChart3, path: '/reports/stock' },
          { label: 'Production Report', icon: BarChart3, path: '/reports/production' },
          { label: 'GST Summary', icon: BarChart3, path: '/reports/gst' },
          { label: 'Audit Trail', icon: ShieldCheck, path: '/settings/audit-logs' },
        ]
      },
    ]
  },
]

function NavGroup({ item, depth = 0, collapsed }: { item: NavItem; depth?: number; collapsed: boolean }) {
  const location = useLocation()
  const hasActiveChild = item.children?.some(c =>
    c.path ? location.pathname === c.path || (c.path !== '/' && location.pathname.startsWith(c.path)) : false
  )
  const [open, setOpen] = useState(hasActiveChild ?? false)
  const contentRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (hasActiveChild) setOpen(true)
  }, [hasActiveChild])

  if (item.path) {
    if (collapsed) {
      return (
        <NavLink
          to={item.path}
          end={item.path === '/'}
          title={item.label}
          className={({ isActive }) =>
            cn(
              'relative flex items-center justify-center p-2.5 rounded-xl transition-all duration-200 group',
              isActive
                ? 'bg-blue-50 text-blue-600'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute -left-1 top-2 bottom-2 w-0.5 rounded-full bg-blue-500" />
              )}
              <item.icon className="h-4 w-4 shrink-0" />
            </>
          )}
        </NavLink>
      )
    }

    return (
      <NavLink
        to={item.path}
        end={item.path === '/'}
        className={({ isActive }) =>
          cn(
            'group relative flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-xl transition-all duration-200',
            depth > 0 ? 'ml-2 text-slate-500 hover:text-slate-800' : 'text-slate-500 hover:text-slate-800',
            isActive
              ? 'bg-blue-50 text-blue-700 font-semibold'
              : 'hover:bg-slate-100 hover:translate-x-0.5'
          )
        }
      >
        {({ isActive }) => (
          <>
            {isActive && (
              <span className="absolute -left-1 top-1.5 bottom-1.5 w-0.5 rounded-full bg-blue-500" />
            )}

            <span className={cn(
              'p-1.5 rounded-lg transition-colors shrink-0',
              isActive ? 'bg-blue-100 text-blue-600' : 'bg-slate-100 text-slate-400 group-hover:text-blue-500 group-hover:bg-blue-50'
            )}>
              <item.icon className="h-3.5 w-3.5" />
            </span>

            <span className="truncate flex-1">{item.label}</span>

            {item.badge && (
              <span className={cn(
                'text-[9px] font-bold px-1.5 py-0.5 rounded-md tracking-wide uppercase',
                isActive ? 'bg-blue-100 text-blue-600' : 'bg-slate-200 text-slate-500'
              )}>
                {item.badge}
              </span>
            )}
          </>
        )}
      </NavLink>
    )
  }

  if (collapsed) {
    return (
      <div className="relative group/parent">
        <button
          title={item.label}
          className={cn(
            'w-full flex items-center justify-center p-2.5 rounded-xl transition-all duration-200',
            hasActiveChild
              ? 'bg-blue-50 text-blue-500'
              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
          )}
        >
          <item.icon className="h-4 w-4 shrink-0" />
        </button>
        <div className="absolute left-full top-0 ml-2 z-50 hidden group-hover/parent:block">
          <div className="bg-white border border-slate-200 shadow-xl rounded-xl py-1.5 min-w-[168px]">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 pb-1 pt-0.5">{item.label}</p>
            {item.children?.map(child => {
              const isChildActive = child.path ? location.pathname === child.path || (child.path !== '/' && location.pathname.startsWith(child.path)) : false
              return (
                <NavLink
                  key={child.label}
                  to={child.path || '#'}
                  className={cn(
                    'flex items-center gap-2 px-3 py-1.5 text-xs transition-colors',
                    isChildActive ? 'bg-blue-50 text-blue-600 font-medium' : 'text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <child.icon className="h-3 w-3 shrink-0" />
                  {child.label}
                </NavLink>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          'w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-all duration-200 group text-left',
          hasActiveChild
            ? 'text-slate-800 font-semibold bg-slate-100'
            : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
        )}
      >
        <span className={cn(
          'p-1.5 rounded-lg transition-colors shrink-0',
          hasActiveChild ? 'bg-blue-100 text-blue-500' : 'bg-slate-100 text-slate-400 group-hover:text-blue-500 group-hover:bg-blue-50'
        )}>
          <item.icon className="h-3.5 w-3.5" />
        </span>

        <span className="flex-1 truncate">{item.label}</span>

        <span className={cn(
          'p-0.5 rounded text-slate-400 transition-transform duration-200',
          open && 'rotate-90 text-blue-500'
        )}>
          <ChevronRight className="h-3 w-3" />
        </span>
      </button>

      {/* Connected Tree Submenu */}
      <div
        ref={contentRef}
        style={{ maxHeight: open ? `${(item.children?.length || 0) * 44 + 40}px` : '0px' }}
        className="overflow-hidden transition-all duration-300 ease-in-out pl-4 ml-3 border-l border-slate-200 mt-1 space-y-1"
      >
        {item.children?.map(child => {
          const isChildActive = child.path ? location.pathname === child.path || (child.path !== '/' && location.pathname.startsWith(child.path)) : false
          return (
            <NavLink
              key={child.label}
              to={child.path || '#'}
              className={cn(
                'relative flex items-center gap-2.5 px-3 py-1.5 text-xs rounded-lg transition-all duration-150',
                isChildActive
                  ? 'bg-blue-50 text-blue-600 font-medium'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              )}
            >
              <span className={cn(
                'absolute -left-[17px] top-1/2 -translate-y-1/2 rounded-full transition-all',
                isChildActive
                  ? 'w-2 h-2 bg-blue-500 shadow-[0_0_6px_rgba(59,130,246,0.4)]'
                  : 'w-1.5 h-px bg-slate-300'
              )} />
              <child.icon className={cn('h-3.5 w-3.5 shrink-0', isChildActive ? 'text-blue-500' : 'text-slate-400')} />
              <span className="truncate">{child.label}</span>
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}

interface SidebarProps {
  open: boolean
  onClose: () => void
  collapsed: boolean
  onToggleCollapse: () => void
}

export function Sidebar({ open, onClose, collapsed, onToggleCollapse }: SidebarProps) {
  const { company } = useCompany()
  const [searchQuery, setSearchQuery] = useState('')

  const filteredSections = useMemo(() => {
    if (!searchQuery.trim()) return NAV_SECTIONS
    const q = searchQuery.toLowerCase()
    return NAV_SECTIONS.map(section => {
      const matchedItems = section.items.reduce<NavItem[]>((acc, item) => {
        if (item.label.toLowerCase().includes(q)) {
          acc.push(item)
        } else if (item.children) {
          const matchingChildren = item.children.filter(c => c.label.toLowerCase().includes(q))
          if (matchingChildren.length > 0) acc.push({ ...item, children: matchingChildren })
        }
        return acc
      }, [])
      return { ...section, items: matchedItems }
    }).filter(section => section.items.length > 0)
  }, [searchQuery])

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 bg-slate-900/30 backdrop-blur-xs z-30 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={cn(
          'fixed top-0 left-0 h-full z-40 flex flex-col select-none',
          'bg-surface border-r border-outline-variant shadow-sm',
          'transition-[width,transform] duration-300 ease-in-out',
          collapsed ? 'w-[64px]' : 'w-[264px]',
          open ? 'translate-x-0' : '-translate-x-full',
          'lg:translate-x-0 lg:static lg:z-auto'
        )}
      >
        {/* Brand Header */}
        <div className={cn(
          'border-b border-slate-200 shrink-0 bg-surface',
          collapsed ? 'p-3' : 'p-4'
        )}>
          <div className={cn(
            'flex items-center',
            collapsed ? 'flex-col gap-2' : 'justify-between gap-2'
          )}>
            {/* Logo */}
            <div className={cn('flex items-center gap-3 min-w-0', collapsed && 'justify-center')}>
              {company.logo_url ? (
                <div className="h-9 w-9 rounded-xl ring-1 ring-slate-200 shadow-sm flex items-center justify-center shrink-0 bg-white">
                  <img
                    src={company.logo_url}
                    alt={company.name}
                    className="h-full w-full object-contain rounded-xl p-1"
                    onError={e => { ;(e.target as HTMLElement).style.display = 'none' }}
                  />
                </div>
              ) : (
                <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-md shadow-blue-100 ring-1 ring-blue-200">
                  <Factory className="h-4 w-4 text-white" />
                </div>
              )}
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-slate-800 tracking-tight truncate">
                    {company.name}
                  </div>
                </div>
              )}
            </div>

            {/* Controls row */}
            <div className={cn('flex items-center', collapsed ? 'justify-center' : 'gap-1 shrink-0')}>
              {/* Desktop collapse toggle */}
              <button
                onClick={onToggleCollapse}
                className="hidden lg:flex p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {collapsed
                  ? <PanelLeftOpen className="h-3.5 w-3.5" />
                  : <PanelLeftClose className="h-3.5 w-3.5" />
                }
              </button>
              {/* Mobile close */}
              <button
                onClick={onClose}
                className="lg:hidden p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search — hidden when collapsed */}
          {!collapsed && (
            <div className="relative mt-3">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Jump to module..."
                className="w-full bg-white border border-slate-200 rounded-lg pl-8 pr-7 py-1.5 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-300/50 transition-all"
              />
              {searchQuery ? (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3 w-3" />
                </button>
              ) : (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-slate-400 px-1 py-0.5 rounded border border-slate-200">
                  ⌘K
                </span>
              )}
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className={cn('flex-1 overflow-y-auto py-3 space-y-3', collapsed ? 'px-1.5' : 'px-3')}>
          {filteredSections.map(section => (
            <div key={section.title} className="space-y-0.5">
              {collapsed
                ? <div className="h-px bg-slate-200 mx-1 mb-1" />
                : (
                  <div className="px-3 pt-1 pb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                    <span className="truncate">{section.title}</span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </div>
                )
              }
              <div className="space-y-0.5">
                {section.items.map(item => (
                  <NavGroup key={item.label} item={item} collapsed={collapsed} />
                ))}
              </div>
            </div>
          ))}
          {filteredSections.length === 0 && !collapsed && (
            <div className="p-4 text-center text-xs text-slate-400">
              No module found matching "{searchQuery}"
            </div>
          )}
        </nav>

        {/* Footer */}
        <div className={cn(
          'border-t border-slate-200 bg-slate-50 shrink-0 space-y-1.5',
          collapsed ? 'p-2' : 'p-3'
        )}>

          {/* Settings */}
          <NavLink
            to="/settings"
            title={collapsed ? 'System Settings' : undefined}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-xl text-xs font-medium transition-all duration-200',
                collapsed ? 'justify-center p-2.5' : 'px-3 py-2',
                isActive
                  ? 'bg-blue-50 text-blue-600 font-semibold'
                  : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200'
              )
            }
          >
            <Settings className="h-4 w-4 text-slate-400 group-hover:text-blue-500 group-hover:rotate-45 transition-transform duration-300 shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1">System Settings</span>
                <span className="text-[10px] text-slate-400 font-mono">Config</span>
              </>
            )}
          </NavLink>
        </div>
      </aside>
    </>
  )
}
