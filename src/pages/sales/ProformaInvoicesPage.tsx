import { useInvoices } from './InvoicesPage'
import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  FileText, Plus, Search, Eye, Filter, Printer,
  Trash2, X, ArrowRight, CheckCircle2,
  Package, Building2, IndianRupee,
  Clock, Send, FileCheck
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { DDInvoicePrintModal } from '@/components/invoices/DDInvoicePrintModal'
import { formatCurrency, formatDate, amountInWords } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import type { Invoice, InvoiceLine, Customer, Item, DocumentStatus } from '@/types/database.types'

const LS_PROFORMA_KEY = 'dd_proforma_invoices'

type ProformaCustomer = Pick<Customer,'id'|'company_id'|'name'|'gstin'|'phone'|'address'|'city'|'state'|'is_active'|'credit_limit'|'created_at'> & {
  pincode?: string | null; credit_days?: number; updated_at?: string
}
type ProformaLine = Omit<InvoiceLine,'item'> & {
  igst_amount?:number
  item?: Omit<Partial<Item>,'unit'> & {
    unit?: {id:string;symbol:string}; cost_price?:number; reorder_level?:number; updated_at?:string
  }
}
interface ProformaRecord extends Omit<Invoice,'customer'|'status'|'created_by'> {
  customer: ProformaCustomer
  status: DocumentStatus | 'converted'
  created_by: string | null
  igst_amount?: number
  lines?: ProformaLine[]
  project_name?: string
  payment_terms?: string
  freight_terms?: string
  billing_address?: string
  shipping_address?: string
  consignee_name?: string
}

interface FormLine {
  id: string
  item_id: string
  description: string
  unit: string
  qty: number | ''
  rate: number | ''
  gst_rate: number
}

// ─── Initial Seed Data ────────────────────────────────────────────────────────

const SEED_PROFORMAS: ProformaRecord[] = [
  {
    id: 'pi-seed-1',
    company_id: 'default',
    invoice_number: 'PI-2425-0041',
    type: 'proforma',
    customer_id: 'cust-metro',
    customer: {
      id: 'cust-metro',
      company_id: 'default',
      name: 'Metro Highway Infrastructure Ltd',
      gstin: '19AAACM4512A1ZX',
      phone: '9830112233',
      address: 'Plot 45, Salt Lake Sector V',
      city: 'Kolkata',
      state: 'West Bengal',
      pincode: '700091',
      is_active: true,
      credit_days: 0,
      credit_limit: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    date: '2026-11-20',
    due_date: '2026-12-05',
    taxable_amount: 180000,
    cgst_amount: 16200,
    sgst_amount: 16200,
    igst_amount: 0,
    total_amount: 212400,
    paid_amount: 0,
    status: 'submitted',
    notes: '100% advance against Proforma Invoice prior to factory batch loading. Delivery within 4 days of advance credit.',
    project_name: 'Barasat Flyover Ramp Pier-4',
    payment_terms: '100% Advance Payment',
    freight_terms: 'Extra at actuals',
    created_by: null,
    approved_by: null,
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    lines: [
      {
        id: 'pil-1-1',
        invoice_id: 'pi-seed-1',
        item_id: 'item-1',
        description: 'M-40 Grade Heavy Duty Paver Block 80mm (Grey)',
        qty: 3600,
        rate: 50,
        gst_rate: 18,
        taxable_amount: 180000,
        cgst_amount: 16200,
        sgst_amount: 16200,
        igst_amount: 0,
        line_total: 212400,
        item: {
          id: 'item-1',
          company_id: 'default',
          name: 'M-40 Heavy Duty Paver 80mm',
          sku: 'PB-80-M40-GRY',
          type: 'finished_good',
          is_active: true,
          selling_rate: 50,
          cost_price: 36,
          gst_rate: 18,
          hsn_code: '68101990',
          reorder_level: 500,
          created_at: '',
          updated_at: '',
          unit: { id: 'u-1', symbol: 'Sq.Ft' }
        }
      }
    ]
  },
  {
    id: 'pi-seed-2',
    company_id: 'default',
    invoice_number: 'PI-2425-0042',
    type: 'proforma',
    customer_id: 'cust-bengal',
    customer: {
      id: 'cust-bengal',
      company_id: 'default',
      name: 'Bengal Urban Projects Pvt Ltd',
      gstin: '19AABCB8819Q1ZP',
      phone: '9836004455',
      address: 'City Centre 2, Rajarhat',
      city: 'Kolkata',
      state: 'West Bengal',
      pincode: '700136',
      is_active: true,
      credit_days: 0,
      credit_limit: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    date: '2026-11-22',
    due_date: '2026-12-07',
    taxable_amount: 95000,
    cgst_amount: 8550,
    sgst_amount: 8550,
    igst_amount: 0,
    total_amount: 112100,
    paid_amount: 0,
    status: 'approved',
    notes: 'Commercial estimate approved by project manager. Advance payment of ₹50,000 committed.',
    project_name: 'New Town Commercial Complex Walkway',
    payment_terms: '50% Advance booking, 50% prior to dispatch',
    freight_terms: 'Included in rate',
    created_by: null,
    approved_by: null,
    created_at: '2026-11-22T11:30:00Z',
    updated_at: '2026-11-22T11:30:00Z',
    lines: [
      {
        id: 'pil-2-1',
        invoice_id: 'pi-seed-2',
        item_id: 'item-2',
        description: 'M-30 Zig-Zag Interlocking Paver Block 60mm (Red/Yellow)',
        qty: 2500,
        rate: 38,
        gst_rate: 18,
        taxable_amount: 95000,
        cgst_amount: 8550,
        sgst_amount: 8550,
        igst_amount: 0,
        line_total: 112100,
        item: {
          id: 'item-2',
          company_id: 'default',
          name: 'M-30 Zig-Zag Paver 60mm',
          sku: 'PB-60-M30-ZIG',
          type: 'finished_good',
          is_active: true,
          selling_rate: 38,
          cost_price: 26,
          gst_rate: 18,
          hsn_code: '68101990',
          reorder_level: 500,
          created_at: '',
          updated_at: '',
          unit: { id: 'u-1', symbol: 'Sq.Ft' }
        }
      }
    ]
  },
  {
    id: 'pi-seed-3',
    company_id: 'default',
    invoice_number: 'PI-2425-0038',
    type: 'proforma',
    customer_id: 'cust-durgapur',
    customer: {
      id: 'cust-durgapur',
      company_id: 'default',
      name: 'Durgapur Industrial Builders',
      gstin: '19AADCD9981K1Z2',
      phone: '9434012345',
      address: 'Muchipara GT Road Industrial Estate',
      city: 'Durgapur',
      state: 'West Bengal',
      pincode: '713212',
      is_active: true,
      credit_days: 0,
      credit_limit: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    date: '2026-11-15',
    due_date: '2026-11-30',
    taxable_amount: 320000,
    cgst_amount: 28800,
    sgst_amount: 28800,
    igst_amount: 0,
    total_amount: 377600,
    paid_amount: 377600,
    status: 'converted',
    notes: 'Advance received via RTGS (Ref: UTR2026111877). Converted to Tax Invoice INV-2425-0109.',
    project_name: 'Warehouse Logistics Paving Zone C',
    payment_terms: '100% Advance Received',
    freight_terms: 'Extra at actuals',
    created_by: null,
    approved_by: null,
    created_at: '2026-11-15T09:15:00Z',
    updated_at: '2026-11-18T16:00:00Z',
    lines: [
      {
        id: 'pil-3-1',
        invoice_id: 'pi-seed-3',
        item_id: 'item-3',
        description: 'M-50 Industrial Grade Paver 100mm for Heavy Vehicle Yard',
        qty: 4000,
        rate: 80,
        gst_rate: 18,
        taxable_amount: 320000,
        cgst_amount: 28800,
        sgst_amount: 28800,
        igst_amount: 0,
        line_total: 377600,
        item: {
          id: 'item-3',
          company_id: 'default',
          name: 'M-50 Industrial Paver 100mm',
          sku: 'PB-100-M50-IND',
          type: 'finished_good',
          is_active: true,
          selling_rate: 80,
          cost_price: 58,
          gst_rate: 18,
          hsn_code: '68101990',
          reorder_level: 200,
          created_at: '',
          updated_at: '',
          unit: { id: 'u-1', symbol: 'Sq.Ft' }
        }
      }
    ]
  }
]

function getStoredProformas(): ProformaRecord[] {
  try {
    const raw = localStorage.getItem(LS_PROFORMA_KEY)
    if (!raw) {
      localStorage.setItem(LS_PROFORMA_KEY, JSON.stringify(SEED_PROFORMAS))
      return SEED_PROFORMAS
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : SEED_PROFORMAS
  } catch {
    return SEED_PROFORMAS
  }
}

function saveStoredProformas(data: ProformaRecord[]) {
  try {
    localStorage.setItem(LS_PROFORMA_KEY, JSON.stringify(data))
  } catch (err) {
    console.error('Failed to save proformas to localStorage', err)
  }
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function ProformaInvoicesPage() {
  const navigate = useNavigate()
  const { user, isManager } = useAuth()
  const companyId = user?.company_id || ''
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [selectedProforma, setSelectedProforma] = useState<ProformaRecord | null>(null)
  const [printProforma, setPrintProforma] = useState<ProformaRecord | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)

  // Local storage state fallback
  const [localProformas, setLocalProformas] = useState<ProformaRecord[]>(getStoredProformas)

  // Fetch from Supabase where type = 'proforma'
  const { data: dbProformas } = useQuery({
    queryKey: ['proforma_invoices', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          customer:customers(*), lines:invoice_lines(*,item:items(*,unit:units(id,symbol)))
        `)
        .eq('company_id', companyId)
        .eq('type', 'proforma')
        .order('date', { ascending: false })

      if (error) {
        console.warn('Could not query supabase proformas, using local storage', error)
        return null
      }
      return (data || []) as ProformaRecord[]
    },
    enabled: !!companyId,
  })

  // Merged proformas: DB proformas + Local storage proformas (avoiding duplicates)
  const {data:bills = []} = useInvoices(companyId)
  const proformas = useMemo(() => {
    const ids = new Set(dbProformas?.map(p => p.id))
    const all = [...(dbProformas ?? []), ...localProformas.filter(p => !ids.has(p.id))]
    return all.map(p => bills.some(b => b.status !== 'cancelled' && b.allocations?.some(a => a.key.startsWith(p.id + ':')))
      ? {...p,status:'converted' as const} : p)
  }, [dbProformas, localProformas,bills])

  // Customers Query
  const { data: customers = [] } = useQuery({
    queryKey: ['customers_list', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('*')
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('name')

      if (error) return []
      return (data || []) as Customer[]
    },
    enabled: !!companyId,
  })

  // Items Query
  const { data: items = [] } = useQuery({
    queryKey: ['items_for_proforma', companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('items')
        .select(`
          *,
          unit:units(id, symbol)
        `)
        .eq('company_id', companyId)
        .eq('is_active', true)
        .order('name')

      if (error) return []
      return (data || []) as (Item & { unit?: { symbol: string } })[]
    },
    enabled: !!companyId,
  })

  // Filter proformas
  const filteredProformas = useMemo(() => {
    return proformas.filter(p => {
      const q = search.toLowerCase().trim()
      const matchesSearch =
        p.invoice_number.toLowerCase().includes(q) ||
        (p.customer?.name || '').toLowerCase().includes(q) ||
        (p.project_name || '').toLowerCase().includes(q) ||
        (p.notes || '').toLowerCase().includes(q)

      const matchesStatus = statusFilter === 'all' || p.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [proformas, search, statusFilter])

  // KPIs
  const metrics = useMemo(() => {
    const totalPipeline = proformas.reduce((sum, p) => p.status !== 'cancelled' ? sum + Number(p.total_amount) : sum, 0)
    const openCount = proformas.filter(p => p.status === 'draft' || p.status === 'submitted').length
    const approvedCount = proformas.filter(p => p.status === 'approved').length
    const approvedValue = proformas
      .filter(p => p.status === 'approved')
      .reduce((sum, p) => sum + Number(p.total_amount), 0)
    const convertedCount = proformas.filter(p => p.status === 'converted').length
    const convertedValue = proformas
      .filter(p => p.status === 'converted')
      .reduce((sum, p) => sum + Number(p.total_amount), 0)

    return { totalPipeline, openCount, approvedCount, approvedValue, convertedCount, convertedValue }
  }, [proformas])

  // Status update handler
  const handleUpdateStatus = async (id: string, newStatus: DocumentStatus) => {
    if (!isManager && (newStatus === 'approved' || newStatus === 'posted')) return
    // Update local state
    const updated = localProformas.map(p => p.id === id ? { ...p, status: newStatus } : p)
    setLocalProformas(updated)
    saveStoredProformas(updated)

    if (dbProformas?.some(p => p.id === id)) {
      const {error} = await (supabase.from('invoices') as any).update({status:newStatus}).eq('id',id)
      if (error) return toast.error(error.message)
      queryClient.invalidateQueries({queryKey:['proforma_invoices',companyId]})
    }

    toast.success(`Proforma status updated to "${newStatus}"`)
    if (selectedProforma && selectedProforma.id === id) {
      setSelectedProforma(prev => prev ? { ...prev, status: newStatus } : null)
    }
  }

  // Delete handler
  const handleDeleteProforma = async (id: string, number: string) => {
    if (!window.confirm(`Are you sure you want to delete Proforma Invoice ${number}?`)) return

    const updated = localProformas.filter(p => p.id !== id)
    setLocalProformas(updated)
    saveStoredProformas(updated)

    if (dbProformas?.some(p => p.id === id)) {
      const {error} = await supabase.from('invoices').delete().eq('id',id)
      if (error) return toast.error(error.message)
      queryClient.invalidateQueries({queryKey:['proforma_invoices',companyId]})
    }

    toast.success(`Proforma ${number} deleted`)
    if (selectedProforma?.id === id) setSelectedProforma(null)
  }

  // Convert to Tax Invoice handler
  const handleConvertToTaxInvoice = async (proforma: ProformaRecord) => {
    try {
      const now = new Date()
      const year = now.getFullYear() % 100
      const nextYear = year + 1
      const fy = `${year}${nextYear}`
      const invoiceSeq = Math.floor(1000 + Math.random() * 9000)
      const taxInvoiceNumber = `INV-${fy}-${invoiceSeq}`

      // Create new tax invoice in Supabase if possible
      const invoicePayload = {
        company_id: companyId || 'default',
        invoice_number: taxInvoiceNumber,
        type: 'gst' as const,
        customer_id: proforma.customer_id,
        date: new Date().toISOString().split('T')[0],
        due_date: proforma.due_date,
        taxable_amount: proforma.taxable_amount,
        cgst_amount: proforma.cgst_amount,
        sgst_amount: proforma.sgst_amount,
        igst_amount: proforma.igst_amount || 0,
        total_amount: proforma.total_amount,
        paid_amount: 0,
        status: 'draft' as const,
        notes: `Generated from Proforma Invoice ${proforma.invoice_number}. Project: ${proforma.project_name || 'N/A'}`
      }

      if (!proforma.lines?.length) throw new Error('This proforma has no lines to invoice.')
      const entries = proforma.lines.map(l => ({
        source_key:proforma.id + ':' + l.id, available_qty:l.qty,
        item_id:l.item_id, description:l.description, qty:l.qty, rate:l.rate, gst_rate:l.gst_rate,
      }))
      const { error } = await (supabase as any).rpc('convert_sales_document', {
        header:invoicePayload, entries, previous:entries.map(l => ({key:l.source_key,used:0})),
      })
      if (error) throw error
      queryClient.invalidateQueries({queryKey:['sales_invoices',companyId]})
      setSelectedProforma(null)

      toast.success(
        (t) => (
          <div className="flex items-center gap-3">
            <div>
              <p className="font-semibold text-sm">Converted to Tax Invoice {taxInvoiceNumber}!</p>
              <p className="text-xs text-slate-500">Ready in Sales Invoices register.</p>
            </div>
            <button
              onClick={() => {
                toast.dismiss(t.id)
                navigate('/sales/invoices')
              }}
              className="px-2.5 py-1 text-xs bg-indigo-600 text-white rounded-md font-semibold hover:bg-indigo-700"
            >
              View Invoice
            </button>
          </div>
        ),
        { duration: 6000 }
      )
    } catch (err: any) {
      toast.error(err.message || 'Failed to convert to Tax Invoice')
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <PageHeader
        title="Proforma Invoices"
        subtitle="Commercial estimates, advance billing requests & customer approval invoices prior to dispatch"
        icon={FileText}
        action={{label:'New Proforma Invoice',icon:Plus,onClick:() => setShowCreateModal(true)}}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Pipeline Value"
          value={formatCurrency(metrics.totalPipeline)}
          subtitle={`${proformas.length} total proforma quotes`}
          icon={IndianRupee}
          color="blue"
        />
        <KpiCard
          title="Awaiting Approval"
          value={String(metrics.openCount)}
          subtitle="Draft & sent to customers"
          icon={Clock}
          color="amber"
        />
        <KpiCard
          title="Approved / Advance Due"
          value={formatCurrency(metrics.approvedValue)}
          subtitle={`${metrics.approvedCount} approved by clients`}
          icon={CheckCircle2}
          color="emerald"
        />
        <KpiCard
          title="Converted to Tax Invoice"
          value={formatCurrency(metrics.convertedValue)}
          subtitle={`${metrics.convertedCount} invoices realized`}
          icon={FileCheck}
          color="purple"
        />
      </div>

      {/* Filters & Search */}
      <div className="bg-surface rounded-2xl border border-outline-variant p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search by Proforma #, Customer, Project..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-outline-variant rounded-xl text-sm bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
          <Filter className="h-4 w-4 text-outline shrink-0" />
          <span className="text-xs text-outline font-semibold uppercase tracking-wider shrink-0 mr-1">Status:</span>
          {['all', 'draft', 'submitted', 'approved', 'converted', 'cancelled'].map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={cn(
                'px-3 py-1.5 text-xs font-semibold rounded-lg capitalize whitespace-nowrap transition-colors',
                statusFilter === st
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-variant text-on-surface-variant hover:bg-outline-variant/30'
              )}
            >
              {st === 'submitted' ? 'Sent' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant overflow-hidden shadow-xs">
        {filteredProformas.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No Proforma Invoices Found"
            description={search || statusFilter !== 'all' ? 'Try adjusting your search query or filter.' : 'Create commercial estimates and proforma invoices for customers.'}
            action={
              <button
                onClick={() => setShowCreateModal(true)}
                className="mt-3 inline-flex items-center gap-2 px-4 py-2 bg-primary text-on-primary rounded-xl font-semibold text-sm hover:opacity-90 transition-all"
              >
                <Plus className="h-4 w-4" />
                Create First Proforma
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-variant/40 text-xs font-bold text-outline uppercase tracking-wider">
                  <th className="py-3 px-4">Proforma #</th>
                  <th className="py-3 px-4">Date / Valid Until</th>
                  <th className="py-3 px-4">Customer & Project</th>
                  <th className="py-3 px-4 text-right">Taxable Value</th>
                  <th className="py-3 px-4 text-right">GST Amount</th>
                  <th className="py-3 px-4 text-right">Total Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredProformas.map(pi => (
                  <tr
                    key={pi.id}
                    className="hover:bg-surface-variant/20 transition-colors cursor-pointer"
                    onClick={() => setSelectedProforma(pi)}
                  >
                    {/* Proforma Number */}
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-on-surface flex items-center gap-2">
                        <FileText className="h-4 w-4 text-primary shrink-0" />
                        <span className="font-mono text-primary hover:underline">{pi.invoice_number}</span>
                      </div>
                      <span className="text-[11px] text-outline block mt-0.5 font-medium">
                        {pi.lines?.length || 1} line item{(pi.lines?.length || 1) > 1 ? 's' : ''}
                      </span>
                    </td>

                    {/* Date / Validity */}
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-semibold text-on-surface">{formatDate(pi.date)}</div>
                      {pi.due_date && (
                        <div className="text-outline flex items-center gap-1 mt-0.5">
                          <span>Valid:</span>
                          <span className="font-medium text-amber-700">{formatDate(pi.due_date)}</span>
                        </div>
                      )}
                    </td>

                    {/* Customer & Project */}
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-on-surface">{pi.customer?.name || 'Customer'}</div>
                      {pi.project_name ? (
                        <div className="text-xs text-primary flex items-center gap-1 mt-0.5">
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[220px]">{pi.project_name}</span>
                        </div>
                      ) : (
                        <div className="text-xs text-outline font-mono mt-0.5">
                          {pi.customer?.gstin || 'Unregistered'}
                        </div>
                      )}
                    </td>

                    {/* Taxable */}
                    <td className="py-3.5 px-4 text-right font-medium text-on-surface-variant">
                      {formatCurrency(pi.taxable_amount)}
                    </td>

                    {/* GST */}
                    <td className="py-3.5 px-4 text-right text-xs text-outline font-medium">
                      {formatCurrency(Number(pi.cgst_amount) + Number(pi.sgst_amount) + Number(pi.igst_amount || 0))}
                    </td>

                    {/* Total Amount */}
                    <td className="py-3.5 px-4 text-right font-bold text-on-surface">
                      {formatCurrency(pi.total_amount)}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center" onClick={e => e.stopPropagation()}>
                      <span
                        className={cn(
                          'inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold capitalize tracking-wide',
                          pi.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : pi.status === 'converted'
                            ? 'bg-purple-100 text-purple-800 border border-purple-300'
                            : pi.status === 'submitted'
                            ? 'bg-blue-100 text-blue-800 border border-blue-300'
                            : pi.status === 'cancelled'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : 'bg-slate-100 text-slate-700 border border-slate-300'
                        )}
                      >
                        {pi.status === 'submitted' ? 'Sent' : pi.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedProforma(pi)}
                          title="View Details"
                          className="p-1.5 text-outline hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setPrintProforma(pi)}
                          title="Print / Share Proforma"
                          className="p-1.5 text-outline hover:text-primary hover:bg-primary/10 rounded-lg transition-colors"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {pi.status !== 'converted' && pi.status !== 'cancelled' && (
                          <button
                            onClick={() => handleConvertToTaxInvoice(pi)}
                            title="Convert to Tax Invoice"
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md border border-emerald-300 transition-colors"
                          >
                            <ArrowRight className="h-3 w-3" />
                            Tax Inv
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteProforma(pi.id, pi.invoice_number)}
                          title="Delete Proforma"
                          className="p-1.5 text-outline hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Proforma Details Drawer / Modal */}
      {selectedProforma && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-surface rounded-2xl shadow-2xl border border-outline-variant w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-on-surface flex items-center gap-2">
                    Proforma Invoice {selectedProforma.invoice_number}
                    <span className="text-xs px-2 py-0.5 rounded-full font-semibold uppercase bg-primary/10 text-primary">
                      {selectedProforma.status}
                    </span>
                  </h3>
                  <p className="text-xs text-outline mt-0.5">
                    Issued: {formatDate(selectedProforma.date)} · Valid Until: {selectedProforma.due_date ? formatDate(selectedProforma.due_date) : 'N/A'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedProforma(null)}
                className="p-2 text-outline hover:text-on-surface hover:bg-outline-variant/30 rounded-xl transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6 overflow-y-auto flex-1 text-sm">
              {/* Customer Box */}
              <div className="bg-surface-variant/40 rounded-xl p-4 border border-outline-variant/60 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span className="text-xs font-semibold text-outline uppercase tracking-wider block mb-1">
                    Customer / Buyer
                  </span>
                  <div className="font-bold text-on-surface text-base">{selectedProforma.customer?.name}</div>
                  <div className="text-xs text-on-surface-variant mt-0.5">{selectedProforma.customer?.address}</div>
                  <div className="text-xs text-on-surface-variant">
                    {selectedProforma.customer?.city}, {selectedProforma.customer?.state} - {selectedProforma.customer?.pincode}
                  </div>
                  {selectedProforma.customer?.phone && (
                    <div className="text-xs text-on-surface font-semibold mt-1">Phone: {selectedProforma.customer.phone}</div>
                  )}
                </div>
                <div>
                  <span className="text-xs font-semibold text-outline uppercase tracking-wider block mb-1">
                    Tax & Project Details
                  </span>
                  <div className="text-xs text-on-surface font-mono">
                    <span className="text-outline">GSTIN:</span> {selectedProforma.customer?.gstin || 'Unregistered'}
                  </div>
                  {selectedProforma.project_name && (
                    <div className="text-xs text-on-surface mt-1">
                      <span className="text-outline">Project:</span> {selectedProforma.project_name}
                    </div>
                  )}
                  {selectedProforma.payment_terms && (
                    <div className="text-xs text-on-surface mt-1">
                      <span className="text-outline">Terms:</span> {selectedProforma.payment_terms}
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-outline mb-2">
                  Quoted Paver Block & Concrete Items
                </h4>
                <div className="border border-outline-variant rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-variant/40 border-b border-outline-variant text-outline font-bold">
                      <tr>
                        <th className="py-2.5 px-3">Item Description</th>
                        <th className="py-2.5 px-3 text-right">Qty</th>
                        <th className="py-2.5 px-3 text-right">Rate</th>
                        <th className="py-2.5 px-3 text-right">GST %</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/60">
                      {(selectedProforma.lines || []).map((l, i) => (
                        <tr key={l.id || i}>
                          <td className="py-2.5 px-3 font-medium text-on-surface">
                            {l.description || l.item?.name || 'Concrete Paver'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold">
                            {l.qty} {l.item?.unit?.symbol || 'Pcs'}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(l.rate)}</td>
                          <td className="py-2.5 px-3 text-right">{l.gst_rate}%</td>
                          <td className="py-2.5 px-3 text-right font-bold text-on-surface">
                            {formatCurrency(l.line_total || (Number(l.qty) * Number(l.rate) * (1 + l.gst_rate / 100)))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Amount Breakdown */}
              <div className="flex justify-end">
                <div className="w-72 bg-surface-variant/30 rounded-xl p-3.5 border border-outline-variant/60 space-y-1.5 text-xs">
                  <div className="flex justify-between text-on-surface-variant">
                    <span>Taxable Amount:</span>
                    <span className="font-semibold">{formatCurrency(selectedProforma.taxable_amount)}</span>
                  </div>
                  <div className="flex justify-between text-on-surface-variant">
                    <span>CGST (9%):</span>
                    <span className="font-semibold">{formatCurrency(selectedProforma.cgst_amount)}</span>
                  </div>
                  <div className="flex justify-between text-on-surface-variant">
                    <span>SGST (9%):</span>
                    <span className="font-semibold">{formatCurrency(selectedProforma.sgst_amount)}</span>
                  </div>
                  <div className="pt-2 border-t border-outline-variant flex justify-between text-sm font-bold text-on-surface">
                    <span>Grand Total:</span>
                    <span className="text-primary">{formatCurrency(selectedProforma.total_amount)}</span>
                  </div>
                </div>
              </div>

              {/* Commercial Terms & Notes */}
              {selectedProforma.notes && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-amber-800 dark:text-amber-300 block uppercase">
                    Commercial Terms & Conditions
                  </span>
                  <p className="text-amber-900 dark:text-amber-200 leading-relaxed">{selectedProforma.notes}</p>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-3.5 border-t border-outline-variant bg-surface-variant/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs text-outline font-semibold">Status:</label>
                <select
                  value={selectedProforma.status}
                  onChange={e => handleUpdateStatus(selectedProforma.id, e.target.value as DocumentStatus)}
                  className="text-xs font-bold py-1.5 px-3 rounded-lg border border-outline-variant bg-surface text-on-surface"
                >
                  <option value="draft">Draft</option>
                  <option value="submitted">Sent / Submitted</option>
                  {isManager && <option value="approved">Approved</option>}
                  <option value="converted">Converted</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setPrintProforma(selectedProforma)
                    setSelectedProforma(null)
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-surface text-on-surface border border-outline-variant rounded-xl font-semibold text-xs hover:bg-surface-variant transition-colors"
                >
                  <Printer className="h-4 w-4" />
                  Print Proforma
                </button>
                {selectedProforma.status !== 'converted' && selectedProforma.status !== 'cancelled' && (
                  <button
                    onClick={() => {
                      handleConvertToTaxInvoice(selectedProforma)
                      setSelectedProforma(null)
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-xl font-semibold text-xs hover:bg-emerald-700 transition-colors shadow-xs"
                  >
                    <ArrowRight className="h-4 w-4" />
                    Convert to Tax Invoice
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Proforma Modal */}
      {showCreateModal && (
        <CreateProformaModal
          customers={customers}
          items={items}
          existingCount={proformas.length}
          onClose={() => setShowCreateModal(false)}
          onCreated={newProforma => {
            const updated = [newProforma, ...localProformas]
            setLocalProformas(updated)
            saveStoredProformas(updated)
            setShowCreateModal(false)
            toast.success(`Proforma Invoice ${newProforma.invoice_number} generated!`)
          }}
        />
      )}

      {/* Print Proforma Modal using DDInvoicePrintModal */}
      {printProforma && (
        <DDInvoicePrintModal
          invoice={printProforma as any}
          lines={(printProforma.lines || []) as any}
          onClose={() => setPrintProforma(null)}
          isManager={isManager}
        />
      )}
    </div>
  )
}

// ─── Create Proforma Modal Subcomponent ─────────────────────────────────────

interface CreateProformaModalProps {
  customers: ProformaCustomer[]
  items: (Item & { unit?: { symbol: string } })[]
  existingCount: number
  onClose: () => void
  onCreated: (proforma: ProformaRecord) => void
}

function CreateProformaModal({
  customers,
  items,
  existingCount,
  onClose,
  onCreated
}: CreateProformaModalProps) {
  const { user } = useAuth()
  const companyId = user?.company_id || 'default'

  // Proforma number sequence
  const now = new Date()
  const year = now.getFullYear() % 100
  const nextYear = year + 1
  const fy = `${year}${nextYear}`
  const initialNumber = `PI-${fy}-${String(existingCount + 1).padStart(4, '0')}`

  const [invoiceNumber, setInvoiceNumber] = useState(initialNumber)
  const [customerId, setCustomerId] = useState('')
  const [customCustomerName, setCustomCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerGstin, setCustomerGstin] = useState('')
  const [customerAddress, setCustomerAddress] = useState('')
  const [customerCity, setCustomerCity] = useState('Kolkata')
  const [customerState, setCustomerState] = useState('West Bengal')
  const [customerPincode, setCustomerPincode] = useState('')

  const [date, setDate] = useState(new Date().toISOString().split('T')[0])
  const [validUntil, setValidUntil] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() + 15)
    return d.toISOString().split('T')[0]
  })
  const [projectName, setProjectName] = useState('')
  const [paymentTerms, setPaymentTerms] = useState('100% advance against Proforma Invoice prior to dispatch')
  const [freightTerms, setFreightTerms] = useState('Extra at actuals')
  const [notes, setNotes] = useState('Material dispatch strictly subject to realization of advance payment. Rates valid for 15 days.')

  // Lines
  const finishedGoods = items.filter(i => i.type === 'finished_good')
  const defaultItem = finishedGoods[0] || items[0]

  const [lines, setLines] = useState<FormLine[]>([
    {
      id: 'l-1',
      item_id: defaultItem?.id || '',
      description: defaultItem?.name || 'M-40 Grade Heavy Duty Paver Block 80mm',
      unit: defaultItem?.unit?.symbol || 'Sq.Ft',
      qty: 1000,
      rate: defaultItem?.selling_rate || 45,
      gst_rate: 18,
    }
  ])

  // Customer selection change handler
  const handleCustomerChange = (cid: string) => {
    setCustomerId(cid)
    if (!cid) return
    const cust = customers.find(c => c.id === cid)
    if (cust) {
      setCustomCustomerName(cust.name)
      setCustomerPhone(cust.phone || '')
      setCustomerGstin(cust.gstin || '')
      setCustomerAddress(cust.address || '')
      setCustomerCity(cust.city || 'Kolkata')
      setCustomerState(cust.state || 'West Bengal')
      setCustomerPincode(cust.pincode || '')
    }
  }

  // Handle line changes
  const handleLineChange = (id: string, field: keyof FormLine, value: any) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l
        const updated = { ...l, [field]: value }
        if (field === 'item_id') {
          const item = items.find(i => i.id === value)
          if (item) {
            updated.description = item.name
            updated.rate = item.selling_rate || updated.rate
            updated.unit = item.unit?.symbol || updated.unit
            updated.gst_rate = item.gst_rate ?? 18
          }
        }
        return updated
      })
    )
  }

  const handleAddLine = () => {
    const item = finishedGoods[0] || items[0]
    setLines(prev => [
      ...prev,
      {
        id: `l-${Date.now()}-${Math.random()}`,
        item_id: item?.id || '',
        description: item?.name || 'Paver Block',
        unit: item?.unit?.symbol || 'Sq.Ft',
        qty: 500,
        rate: item?.selling_rate || 35,
        gst_rate: 18,
      }
    ])
  }

  const handleRemoveLine = (id: string) => {
    if (lines.length <= 1) {
      toast.error('At least one item line is required')
      return
    }
    setLines(prev => prev.filter(l => l.id !== id))
  }

  // Totals calculations
  const taxableAmount = lines.reduce((sum, l) => {
    const q = Number(l.qty) || 0
    const r = Number(l.rate) || 0
    return sum + q * r
  }, 0)

  const gstAmount = lines.reduce((sum, l) => {
    const q = Number(l.qty) || 0
    const r = Number(l.rate) || 0
    return sum + (q * r * l.gst_rate) / 100
  }, 0)

  const halfGst = gstAmount / 2
  const totalAmount = Math.round(taxableAmount + gstAmount)

  // Submit Handler
  const handleSubmit = (asDraft: boolean) => {
    const finalCustName = customerId ? customers.find(c => c.id === customerId)?.name || customCustomerName : customCustomerName
    if (!finalCustName.trim()) {
      toast.error('Please enter or select a customer name')
      return
    }

    const proformaId = `pi-${Date.now()}`
    const resolvedCustomer: ProformaCustomer = {
      id: customerId || `cust-${Date.now()}`,
      company_id: companyId,
      name: finalCustName,
      phone: customerPhone || '',
      gstin: customerGstin || null,
      address: customerAddress || '',
      city: customerCity || '',
      state: customerState || '',
      pincode: customerPincode || null,
      is_active: true,
      credit_days: 0,
      credit_limit: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    const resolvedLines: ProformaLine[] = lines.map(l => {
      const q = Number(l.qty) || 0
      const r = Number(l.rate) || 0
      const taxVal = q * r
      const gstVal = (taxVal * l.gst_rate) / 100
      return {
        id: `pil-${Date.now()}-${Math.random()}`,
        invoice_id: proformaId,
        item_id: l.item_id || 'item-custom',
        description: l.description,
        qty: q,
        rate: r,
        gst_rate: l.gst_rate,
        taxable_amount: taxVal,
        cgst_amount: gstVal / 2,
        sgst_amount: gstVal / 2,
        igst_amount: 0,
        line_total: taxVal + gstVal,
        item: {
          id: l.item_id || 'item-custom',
          company_id: companyId,
          name: l.description,
          sku: 'PB-CUSTOM',
          type: 'finished_good',
          is_active: true,
          selling_rate: r,
          cost_price: r * 0.7,
          gst_rate: l.gst_rate,
          hsn_code: '68101990',
          reorder_level: 0,
          created_at: '',
          updated_at: '',
          unit: { id: 'u-1', symbol: l.unit }
        }
      }
    })

    const newProforma: ProformaRecord = {
      id: proformaId,
      company_id: companyId,
      invoice_number: invoiceNumber,
      type: 'proforma',
      customer_id: resolvedCustomer.id,
      customer: resolvedCustomer,
      date,
      due_date: validUntil,
      taxable_amount: taxableAmount,
      cgst_amount: halfGst,
      sgst_amount: halfGst,
      igst_amount: 0,
      total_amount: totalAmount,
      paid_amount: 0,
      status: asDraft ? 'draft' : 'submitted',
      notes,
      project_name: projectName || undefined,
      payment_terms: paymentTerms,
      freight_terms: freightTerms,
      created_by: user?.id || null,
      approved_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      lines: resolvedLines
    }

    // Local proformas support free-text customers and products without database IDs.
    onCreated(newProforma)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-surface rounded-2xl shadow-2xl border border-outline-variant w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-variant/30">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">New Proforma Invoice</h3>
              <p className="text-xs text-outline mt-0.5">
                Generate advance commercial quote for client purchase order or prepayment
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-outline hover:text-on-surface hover:bg-outline-variant/30 rounded-xl transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Form */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {/* Top Section: Number & Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                Proforma Invoice # <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={invoiceNumber}
                onChange={e => setInvoiceNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono font-bold bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                Proforma Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                Valid Until Date
              </label>
              <input
                type="date"
                value={validUntil}
                onChange={e => setValidUntil(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>
          </div>

          {/* Customer Details Box */}
          <div className="bg-surface-variant/30 p-4 rounded-xl border border-outline-variant space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" />
              Customer & Consignee Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-outline mb-1">
                  Select Existing Customer (Optional)
                </label>
                <select
                  value={customerId}
                  onChange={e => handleCustomerChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                >
                  <option value="">-- Choose Existing Customer or Type Name Below --</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.gstin ? `(${c.gstin})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline mb-1">
                  Customer / Buyer Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Metro Highway Infra"
                  value={customCustomerName}
                  onChange={e => setCustomCustomerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline mb-1">Customer Phone</label>
                <input
                  type="tel"
                  placeholder="Mobile / Office Phone"
                  value={customerPhone}
                  onChange={e => setCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline mb-1">Customer GSTIN</label>
                <input
                  type="text"
                  placeholder="15-digit GSTIN (if registered)"
                  value={customerGstin}
                  onChange={e => setCustomerGstin(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-sm font-mono uppercase bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline mb-1">Project / Site Name</label>
                <input
                  type="text"
                  placeholder="e.g. Barasat Flyover Pier 4"
                  value={projectName}
                  onChange={e => setProjectName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-outline mb-1">Customer Billing / Site Address</label>
                <input
                  type="text"
                  placeholder="Address details, city, pin code..."
                  value={customerAddress}
                  onChange={e => setCustomerAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-surface border border-outline-variant rounded-xl focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                Paver Blocks & Concrete Products
              </h4>
              <button
                type="button"
                onClick={handleAddLine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-xs font-semibold hover:bg-primary/20 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item Line
              </button>
            </div>

            <div className="border border-outline-variant rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-variant/40 border-b border-outline-variant text-outline font-bold">
                  <tr>
                    <th className="py-2.5 px-3">Product / SKU</th>
                    <th className="py-2.5 px-3 w-24">Unit</th>
                    <th className="py-2.5 px-3 w-28 text-right">Quantity</th>
                    <th className="py-2.5 px-3 w-28 text-right">Rate (₹)</th>
                    <th className="py-2.5 px-3 w-24 text-right">GST %</th>
                    <th className="py-2.5 px-3 w-32 text-right">Total (₹)</th>
                    <th className="py-2.5 px-3 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {lines.map(l => {
                    const q = Number(l.qty) || 0
                    const r = Number(l.rate) || 0
                    const lineTaxable = q * r
                    const lineTotal = lineTaxable * (1 + l.gst_rate / 100)

                    return (
                      <tr key={l.id} className="hover:bg-surface-variant/10">
                        <td className="p-2.5">
                          <select
                            value={l.item_id}
                            onChange={e => handleLineChange(l.id, 'item_id', e.target.value)}
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg mb-1 focus:ring-1 focus:ring-primary"
                          >
                            <option value="">-- Choose from Master Catalog --</option>
                            {items.map(it => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.unit?.symbol || 'Pcs'})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Description / specification..."
                            value={l.description}
                            onChange={e => handleLineChange(l.id, 'description', e.target.value)}
                            className="w-full px-2 py-1 text-xs bg-surface border border-outline-variant rounded-lg text-on-surface"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={l.unit}
                            onChange={e => handleLineChange(l.id, 'unit', e.target.value)}
                            placeholder="Sq.Ft / Pcs"
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg text-center"
                          />
                        </td>
                        <td className="p-2.5 text-right">
                          <input
                            type="number"
                            min="1"
                            value={l.qty}
                            onChange={e =>
                              handleLineChange(l.id, 'qty', e.target.value === '' ? '' : Number(e.target.value))
                            }
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg text-right font-semibold"
                          />
                        </td>
                        <td className="p-2.5 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={l.rate}
                            onChange={e =>
                              handleLineChange(l.id, 'rate', e.target.value === '' ? '' : Number(e.target.value))
                            }
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg text-right font-mono"
                          />
                        </td>
                        <td className="p-2.5 text-right">
                          <select
                            value={l.gst_rate}
                            onChange={e => handleLineChange(l.id, 'gst_rate', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-outline-variant rounded-lg text-right"
                          >
                            <option value={18}>18%</option>
                            <option value={12}>12%</option>
                            <option value={5}>5%</option>
                            <option value={0}>0%</option>
                          </select>
                        </td>
                        <td className="p-2.5 text-right font-bold text-on-surface font-mono">
                          {formatCurrency(lineTotal)}
                        </td>
                        <td className="p-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveLine(l.id)}
                            className="p-1 text-outline hover:text-rose-600 rounded transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Grid: Commercial Terms & Totals Card */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Terms */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                  Payment Terms
                </label>
                <select
                  value={paymentTerms}
                  onChange={e => setPaymentTerms(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-xl focus:ring-1 focus:ring-primary"
                >
                  <option value="100% advance against Proforma Invoice prior to dispatch">
                    100% advance against Proforma Invoice prior to dispatch
                  </option>
                  <option value="50% advance booking, 50% prior to dispatch">
                    50% advance booking, 50% prior to dispatch
                  </option>
                  <option value="30% advance, balance against LR copy">
                    30% advance, balance against LR copy
                  </option>
                  <option value="Immediate on delivery">Immediate on delivery</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                  Freight & Transportation Scope
                </label>
                <select
                  value={freightTerms}
                  onChange={e => setFreightTerms(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-xl focus:ring-1 focus:ring-primary"
                >
                  <option value="Extra at actuals">Extra at actuals (Buyer scope)</option>
                  <option value="Included in rate">Included in rate (Seller scope)</option>
                  <option value="Ex-factory / Amdanga Plant pickup">Ex-factory / Amdanga Plant pickup</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-outline uppercase tracking-wider mb-1">
                  Special Notes & Bank Details Instructions
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Material specifications, test reports, unloading responsibilities..."
                  className="w-full px-3 py-2 text-xs bg-surface border border-outline-variant rounded-xl focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            {/* Totals Summary */}
            <div className="bg-surface-variant/40 rounded-xl p-4 border border-outline-variant flex flex-col justify-between">
              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-on-surface-variant">
                  <span>Taxable Subtotal:</span>
                  <span className="font-semibold font-mono">{formatCurrency(taxableAmount)}</span>
                </div>
                <div className="flex justify-between text-on-surface-variant">
                  <span>CGST (9%):</span>
                  <span className="font-semibold font-mono">{formatCurrency(halfGst)}</span>
                </div>
                <div className="flex justify-between text-on-surface-variant">
                  <span>SGST (9%):</span>
                  <span className="font-semibold font-mono">{formatCurrency(halfGst)}</span>
                </div>
                <div className="pt-2 border-t border-outline-variant flex justify-between text-base font-bold text-on-surface">
                  <span>Total Proforma Value:</span>
                  <span className="text-primary font-mono">{formatCurrency(totalAmount)}</span>
                </div>
                <div className="text-[11px] text-outline italic pt-1 border-t border-outline-variant/40">
                  {amountInWords(totalAmount)}
                </div>
              </div>

              <div className="mt-4 p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-lg text-xs text-blue-900 dark:text-blue-200">
                <span className="font-semibold">Advance Payment Note:</span> Bank details will be embedded automatically on the printed document for direct RTGS/NEFT remittance.
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-outline-variant bg-surface-variant/20 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-outline hover:text-on-surface hover:bg-surface-variant rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            className="px-4 py-2 text-xs font-semibold bg-surface border border-outline-variant text-on-surface hover:bg-surface-variant rounded-xl transition-colors"
          >
            Save as Draft
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-primary text-on-primary hover:opacity-90 rounded-xl transition-all shadow-sm"
          >
            <Send className="h-3.5 w-3.5" />
            Generate & Mark Sent
          </button>
        </div>
      </div>
    </div>
  )
}
