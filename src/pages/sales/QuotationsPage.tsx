import { quotationAddress, invoiceDependency, available } from '@/lib/workflows'
import { SalesSync, useSalesDocuments } from '@/lib/salesDocuments'
import { useInvoices, LinkedInvoice } from './InvoicesPage'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import {
  ShoppingBag, Plus, Search, Eye, Filter,
  Calendar, CheckCircle2, Clock,
  Trash2, Edit3, ArrowRight,
  TrendingUp, FileText, Check, X, Building2, Package, Truck
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { formatCurrency, formatDate, toInputDate } from '@/lib/formatters'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/cn'
import { QuotationPrintModal } from '@/components/quotations/QuotationPrintModal'
import {
  type QuotationRecord,
  type QuoteLine,
  type SalesOrderRecord,
} from '@/types/sales.types'
import type { Customer, Item } from '@/types/database.types'


export function QuotationsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const companyId = user?.company_id || ''

  const sales = useSalesDocuments()
  const {quotes,challans,orders} = sales
  const [billing,setBilling] = useState<QuotationRecord | null>(null)
  const { data:bills = [], isSuccess:loaded } = useInvoices(companyId)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedQuote, setSelectedQuote] = useState<QuotationRecord | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingQuote, setEditingQuote] = useState<QuotationRecord | null>(null)

  // Fetch Customers
  const { data: customers = [] } = useQuery({
    queryKey: ['customers_for_quotes', companyId],
    queryFn: async () => {
      let query = supabase.from('customers').select('*').order('name')
      if (companyId && companyId !== 'co-1') {
        query = query.eq('company_id', companyId)
      }
      const { data, error } = await query
      if (error) return []
      return (data || []) as Customer[]
    },
  })

  // Fetch Finished Goods
  const { data: items = [] } = useQuery({
    queryKey: ['fg_items_for_quotes', companyId],
    queryFn: async () => {
      let query = supabase
        .from('items')
        .select('id, name, sku, purchase_rate, selling_rate, gst_rate, hsn_code, unit:units(symbol)')
        .order('name')
      if (companyId && companyId !== 'co-1') {
        query = query.eq('company_id', companyId)
      }
      const { data, error } = await query
      if (error) return []
      return (data || []) as unknown as (Pick<Item, 'id' | 'name' | 'sku' | 'selling_rate' | 'gst_rate' | 'hsn_code'> & {
        unit?: { symbol: string }
      })[]
    },
  })

  // Filtered quotes
  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      const matchSearch =
        q.quote_number.toLowerCase().includes(search.toLowerCase()) ||
        q.customer_name.toLowerCase().includes(search.toLowerCase()) ||
        (q.project_name && q.project_name.toLowerCase().includes(search.toLowerCase())) ||
        q.lines.some(l => l.item_name.toLowerCase().includes(search.toLowerCase()))

      const matchStatus = statusFilter === 'all' || q.status === statusFilter
      return matchSearch && matchStatus
    })
  }, [quotes, search, statusFilter])

  // Summary Metrics
  const metrics = useMemo(() => {
    const totalCount = quotes.length
    const totalPipeline = quotes.reduce((sum, q) => sum + (q.status !== 'declined' ? q.total_amount : 0), 0)
    const activeSent = quotes.filter(q => q.status === 'sent').length
    const acceptedCount = quotes.filter(q => q.status === 'accepted' || q.status === 'converted').length
    return { totalCount, totalPipeline, activeSent, acceptedCount }
  }, [quotes])

  const handleUpdateStatus = async (id: string, status: QuotationRecord['status']) => {
    const quote = quotes.find(q => q.id === id)
    if (quote && await sales.save({...quote,status})) toast.success('Quotation updated')
  }

  const handleDelete = async (id: string) => {
    const quote = quotes.find(q => q.id === id)
    if (quote && window.confirm('Archive this price quotation?') && await sales.save({...quote,_archive:true})) {
      toast.success('Quotation archived')
    }
  }

  const handleSaveQuote = async (record: QuotationRecord) => {
    if (!await sales.save({...editingQuote,...record})) return
    setIsFormOpen(false)
    setEditingQuote(null)
    toast.success(editingQuote ? 'Quotation updated' : 'Price quotation generated successfully')
  }

  // Convert Quotation into Confirmed Sales Order
  const handleConvertToSalesOrder = async (quote: QuotationRecord) => {
    const soNumber = sales.nextNumber('SO')
    const newSalesOrder: SalesOrderRecord = {
      id: crypto.randomUUID(),
      order_number: soNumber,
      quote_ref: quote.quote_number,
      customer_po_ref: quote.project_name ? `Project: ${quote.project_name}` : undefined,
      date: toInputDate(new Date()),
      promised_delivery_date: toInputDate(new Date(Date.now() + 7 * 86400000)),
      customer_id: quote.customer_id || '',
      customer_name: quote.customer_name,
      customer_phone: quote.customer_phone,
      customer_gstin: quote.customer_gstin,
      site_address: quotationAddress(quote,'shipping') || quote.site_address || '',
      payment_terms: quote.payment_terms,
      advance_received: 0,
      balance_receivable: quote.total_amount,
      dispatch_mode: quote.freight_terms === 'Included in rate' ? 'Factory Arranged Transport' : 'Ex-Factory / Buyer Scope',
      status: 'confirmed',
      lines: quote.lines.map(l => ({
        id: crypto.randomUUID(),
        item_id: l.item_id,
        item_name: l.item_name,
        item_sku: l.item_sku,
        item_unit: l.item_unit,
        hsn_code: l.hsn_code,
        ordered_qty: l.qty,
        dispatched_qty: 0,
        pending_qty: l.qty,
        rate: l.rate,
        taxable_amount: l.taxable_amount,
        gst_rate: l.gst_rate,
        cgst_amount: l.cgst_amount,
        sgst_amount: l.sgst_amount,
        total_amount: l.total_amount,
        production_status: 'pending',
        remarks: l.remarks,
      })),
      total_qty: quote.total_qty,
      total_dispatched_qty: 0,
      taxable_amount: quote.taxable_amount,
      cgst_amount: quote.cgst_amount,
      sgst_amount: quote.sgst_amount,
      total_amount: quote.total_amount,
      created_at: new Date().toISOString(),
    }

    if (!await sales.save({...quote,status:'converted'},newSalesOrder)) return
    toast.success(`Converted ${quote.quote_number} to Sales Order ${soNumber}!`)
    navigate('/sales/orders')
  }

  if (sales.notice) return sales.notice
  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <SalesSync sales={sales} />
      <PageHeader
        title="Sales Quotations"
        subtitle="Prepare quotes and convert them to orders, challans or invoices."
        icon={ShoppingBag}
        action={{
          label: 'Create Quotation',
          icon: Plus,
          onClick: () => {
            setEditingQuote(null)
            setIsFormOpen(true)
          },
        }}
      />

      {/* Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4">
        <KpiCard
          title="Total Quotations Issued"
          category="Estimates Issued"
          numericValue={metrics.totalCount}
          value={String(metrics.totalCount)}
          subtitle="Proposals generated"
          icon={ShoppingBag}
          color="blue"
        />

        <KpiCard
          title="Sent & Awaiting Response"
          category="Client Review"
          numericValue={metrics.activeSent}
          value={String(metrics.activeSent)}
          subtitle="Pending buyer decision"
          icon={Clock}
          color="amber"
        />

        <KpiCard
          title="Accepted / Confirmed"
          category="Conversion"
          numericValue={metrics.acceptedCount}
          value={String(metrics.acceptedCount)}
          subtitle="Converted to active orders"
          icon={CheckCircle2}
          color="green"
        />

        <KpiCard
          title="Quoted Pipeline Value"
          category="Estimated Pipeline"
          numericValue={metrics.totalPipeline}
          prefix="₹"
          value={`₹${metrics.totalPipeline.toLocaleString('en-IN')}`}
          subtitle="Active proposal values"
          icon={TrendingUp}
          color="purple"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface rounded-xl p-4 border border-outline-variant shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-outline" />
          <input
            type="text"
            placeholder="Search quote#, client, project, product..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
          />
        </div>

        <label className="flex items-center gap-2 w-full sm:w-auto text-xs text-on-surface-variant">
          <Filter className="h-4 w-4" /> Status
          <select
            value={statusFilter}
            onChange={event => setStatusFilter(event.target.value)}
            className="flex-1 rounded-lg border border-outline-variant bg-surface p-2 text-sm capitalize"
          >
            {['all', 'draft', 'sent', 'accepted', 'converted', 'declined'].map(st => (
              <option key={st} value={st}>{st.replaceAll('_', ' ').replace('pod', 'POD')}</option>
            ))}
          </select>
        </label>
      </div>

      {/* Table */}
      <div className="bg-surface rounded-xl border border-outline-variant shadow-xs overflow-hidden">
        {filteredQuotes.length === 0 ? (
          <EmptyState
            title="No Price Quotations found"
            description={
              search
                ? `No quotations matching "${search}"`
                : 'Create your first commercial quotation proposal for contractors or builders.'
            }
            icon={ShoppingBag}
            action={{
              label: 'Create Quotation',
              onClick: () => {
                setEditingQuote(null)
                setIsFormOpen(true)
              },
            }}
          />
        ) : (
          <div className="register-scroll overflow-x-auto">
            <table className="sales-register w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container/50 text-xs font-semibold text-outline uppercase tracking-wider">
                  <th className="py-3 px-4">Quote No &amp; Date</th>
                  <th className="py-3 px-4">Client &amp; Project</th>
                  <th className="py-3 px-4">Products &amp; Volume</th>
                  <th className="hidden 2xl:table-cell py-3 px-4">Commercial Terms</th>
                  <th className="py-3 px-4 text-right">Quoted Value</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {filteredQuotes.map(quote => {
                  const remaining = available(quote,bills,challans)
                  const child = orders.find(o => o.quote_ref === quote.quote_number)?.order_number
                    || challans.find(c => c.source_id === quote.id || c.order_ref === quote.quote_number)?.challan_number
                    || invoiceDependency(quote.id, bills)
                  const linked = !!child
                  return (
                  <tr key={quote.id} className="hover:bg-surface-container/30 transition-colors">
                    {/* Quote No */}
                    <td data-label="Quote" className="py-3 px-4">
                      <div className="font-semibold text-primary font-mono">{quote.quote_number}</div>
                      <div className="text-xs text-outline flex items-center gap-1 mt-0.5">
                        <Calendar className="h-3 w-3" />
                        {formatDate(quote.date)}
                      </div>
                      <div className="text-[10px] text-amber-600 mt-0.5">
                        Valid till: {formatDate(quote.valid_until)}
                      </div>
                    </td>

                    {/* Client & Project */}
                    <td data-label="Client" className="py-3 px-4 max-w-48 2xl:max-w-xs">
                      <div className="font-semibold text-on-surface truncate">{quote.customer_name}</div>
                      {quote.project_name && (
                        <div className="text-xs text-outline truncate mt-0.5 font-medium">
                          {quote.project_name}
                        </div>
                      )}
                      {quote.customer_phone && (
                        <div className="text-[11px] text-outline mt-0.5">
                          Phone: {quote.customer_phone}
                        </div>
                      )}
                    </td>

                    {/* Products */}
                    <td data-label="Products" className="py-3 px-4 max-w-48 2xl:max-w-xs">
                      <div className="text-xs text-on-surface truncate">
                        {quote.lines.map(l => `${l.item_name} (${l.qty} ${l.item_unit})`).join(', ')}
                      </div>
                      <div className="text-[11px] text-outline mt-0.5">
                        {loaded && linked ? remaining.map(l => <div key={l.id}>Remaining {l.qty} {l.unit} · {l.description}</div>) :
                          quote.lines.length + ' product line(s)'}
                      </div>
                    </td>

                    {/* Terms */}
                    <td data-label="Terms" className="hidden 2xl:table-cell py-3 px-4">
                      <div className="text-xs text-on-surface">
                        <span className="font-semibold">Freight: </span>{quote.freight_terms}
                      </div>
                      <div className="text-[11px] text-outline mt-0.5">
                        {quote.laying_terms}
                      </div>
                    </td>

                    {/* Value */}
                    <td data-label="Quoted value" className="py-3 px-4 text-right">
                      <div className="font-bold text-on-surface font-mono">
                        {formatCurrency(quote.total_amount)}
                      </div>
                      <div className="text-[11px] text-outline">GST Included</div>
                    </td>

                    {/* Status */}
                    <td data-label="Status" className="py-3 px-4 text-center">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${
                        quote.status === 'accepted' || quote.status === 'converted'
                          ? 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-300'
                          : quote.status === 'sent'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                          : quote.status === 'declined'
                          ? 'bg-red-100 text-error'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}>
                        {quote.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td data-label="" className="py-3 px-4 text-right">
                      <div className="flex flex-wrap min-w-40 max-w-56 items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedQuote(quote)}
                          className="p-1.5 text-primary hover:bg-primary/10 rounded-md transition-colors"
                          title="Print / View Quotation Proposal"
                        >
                          <Eye className="h-4 w-4" />
                        </button>

                        {/* Status progression */}
                        {loaded && !linked && quote.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(quote.id, 'sent')}
                            className="px-2 py-1 text-xs font-semibold bg-blue-500/10 text-blue-700 hover:bg-blue-500/20 rounded-md transition-colors"
                            title="Mark as Sent to Client"
                          >
                            Mark Sent
                          </button>
                        )}

                        {loaded && !linked && quote.status === 'sent' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(quote.id, 'accepted')}
                            className="px-2 py-1 text-xs font-semibold bg-green-500/10 text-green-700 hover:bg-green-500/20 rounded-md transition-colors flex items-center gap-1"
                            title="Mark Accepted by Client"
                          >
                            <Check className="h-3 w-3" />
                            Accept
                          </button>
                        )}

                        {loaded && ['sent','accepted'].includes(quote.status) && (
                          remaining.length ? <>
                            <button className="doc-action" onClick={() => navigate('/sales/delivery-challans?from=' + encodeURIComponent(quote.id))}>Challan</button>
                            <button className="doc-action" onClick={() => setBilling(quote)}>Invoice</button>
                          </> : <span className="text-xs text-emerald-800">Fully allocated</span>
                        )}
                        {child && <span className="text-xs text-outline">Remove {child} first to edit or delete</span>}
                        {/* Convert to Sales Order */}
                        {loaded && !linked && (quote.status === 'accepted' || quote.status === 'sent') && (
                          <button
                            type="button"
                            onClick={() => handleConvertToSalesOrder(quote)}
                            className="px-2.5 py-1 text-xs font-bold bg-primary text-white hover:bg-primary/90 rounded-md transition-colors flex items-center gap-1 shadow-xs"
                            title="Convert into Confirmed Sales Order"
                          >
                            <ArrowRight className="h-3 w-3" />
                            Make Order
                          </button>
                        )}

                        {loaded && !linked && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuote(quote)
                              setIsFormOpen(true)
                            }}
                            className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-container rounded-md transition-colors"
                            title="Edit Quotation"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}

                        {loaded && !linked && (
                          <button
                            type="button"
                            onClick={() => handleDelete(quote.id)}
                            className="p-1.5 text-error hover:bg-error-container/20 rounded-md transition-colors"
                            title="Delete Quotation"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )})}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {billing && <LinkedInvoice docs={[billing]} bills={bills} challans={challans} onClose={() => setBilling(null)} />}
      {/* Quotation Form Modal */}
      {isFormOpen && (
        <QuotationFormModal
          existingQuote={editingQuote}
          customers={customers}
          items={items}
          nextNumber={sales.nextNumber('QT')}
          onSave={handleSaveQuote}
          onClose={() => {
            setIsFormOpen(false)
            setEditingQuote(null)
          }}
        />
      )}

      {/* Official Print Modal */}
      {selectedQuote && (
        <QuotationPrintModal
          quotation={selectedQuote}
          onClose={() => setSelectedQuote(null)}
        />
      )}
    </div>
  )
}

// ─── Quotation Form Modal ──────────────────────────────────────────────────────────

interface QuoteFormModalProps {
  existingQuote: QuotationRecord | null
  customers: Customer[]
  items: (Pick<Item, 'id' | 'name' | 'sku' | 'selling_rate' | 'gst_rate' | 'hsn_code'> & {
    unit?: { symbol: string }
  })[]
  nextNumber: string
  onSave: (record: QuotationRecord) => void
  onClose: () => void
}

function QuotationFormModal({
  existingQuote,
  customers,
  items,
  nextNumber,
  onSave,
  onClose,
}: QuoteFormModalProps) {
  const [customerId, setCustomerId] = useState(existingQuote?.customer_id || '')
  const [customerName, setCustomerName] = useState(existingQuote?.customer_name || '')
  const [customerPhone, setCustomerPhone] = useState(existingQuote?.customer_phone || '')
  const [customerEmail, setCustomerEmail] = useState(existingQuote?.customer_email || '')
  const [customerGstin, setCustomerGstin] = useState(existingQuote?.customer_gstin || '')
  const [projectName, setProjectName] = useState(existingQuote?.project_name || '')
  const [siteAddress, setSiteAddress] = useState(existingQuote?.site_address || '')

  // Billing Details
  const [billingName, setBillingName] = useState(existingQuote?.billing_name || existingQuote?.customer_name || '')
  const [billingAddress, setBillingAddress] = useState(existingQuote?.billing_address || existingQuote?.site_address || '')
  const [billingCity, setBillingCity] = useState(existingQuote?.billing_city || '')
  const [billingState, setBillingState] = useState(existingQuote?.billing_state || 'West Bengal')
  const [billingPincode, setBillingPincode] = useState(existingQuote?.billing_pincode || '')
  const [billingGstin, setBillingGstin] = useState(existingQuote?.billing_gstin || existingQuote?.customer_gstin || '')

  // Shipping Details
  const [sameAsBilling, setSameAsBilling] = useState(existingQuote?.same_as_billing ?? true)
  const [shippingName, setShippingName] = useState(existingQuote?.shipping_name || existingQuote?.project_name || existingQuote?.customer_name || '')
  const [shippingAddress, setShippingAddress] = useState(existingQuote?.shipping_address || existingQuote?.site_address || '')
  const [shippingCity, setShippingCity] = useState(existingQuote?.shipping_city || '')
  const [shippingState, setShippingState] = useState(existingQuote?.shipping_state || 'West Bengal')
  const [shippingPincode, setShippingPincode] = useState(existingQuote?.shipping_pincode || '')
  const [shippingContactPerson, setShippingContactPerson] = useState(existingQuote?.shipping_contact_person || '')
  const [shippingContactPhone, setShippingContactPhone] = useState(existingQuote?.shipping_contact_phone || '')

  const [date, setDate] = useState(existingQuote?.date || toInputDate(new Date()))
  const [validUntil, setValidUntil] = useState(
    existingQuote?.valid_until || toInputDate(new Date(Date.now() + 15 * 86400000))
  )
  const [freightTerms, setFreightTerms] = useState<QuotationRecord['freight_terms']>(
    existingQuote?.freight_terms || 'Extra at actuals'
  )
  const [unloadingTerms, setUnloadingTerms] = useState<QuotationRecord['unloading_terms']>(
    existingQuote?.unloading_terms || 'At Customer scope'
  )
  const [layingTerms, setLayingTerms] = useState<QuotationRecord['laying_terms']>(
    existingQuote?.laying_terms || 'Supply Only'
  )
  const [paymentTerms, setPaymentTerms] = useState(
    existingQuote?.payment_terms || '50% Advance booking, 50% prior to dispatch'
  )
  const [notes, setNotes] = useState(existingQuote?.notes || '')

  // Handle customer dropdown select
  const handleSelectCustomer = (id: string) => {
    setCustomerId(id)
    const cust = customers.find(c => c.id === id)
    if (cust) {
      setCustomerName(cust.name)
      setCustomerPhone(cust.phone || '')
      setCustomerGstin(cust.gstin || '')
      setBillingName(cust.name)
      setBillingAddress(cust.address || '')
      setBillingCity(cust.city || '')
      setBillingState(cust.state || 'West Bengal')
      setBillingGstin(cust.gstin || '')

      if (sameAsBilling) {
        setShippingName(cust.name)
        setShippingAddress(cust.address || '')
        setShippingCity(cust.city || '')
        setShippingState(cust.state || 'West Bengal')
      }
      if (cust.address) setSiteAddress(`${cust.address}, ${cust.city} ${cust.state}`)
    }
  }

  const handleToggleSameAsBilling = (checked: boolean) => {
    setSameAsBilling(checked)
    if (checked) {
      setShippingName(billingName || customerName)
      setShippingAddress(billingAddress)
      setShippingCity(billingCity)
      setShippingState(billingState)
      setShippingPincode(billingPincode)
    }
  }

  // Lines
  const [lines, setLines] = useState<QuoteLine[]>(
    existingQuote?.lines || [
      {
        id: crypto.randomUUID(),
        item_id: '',
        item_name: '',
        item_sku: '',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        qty: 1000,
        rate: 35,
        taxable_amount: 35000,
        gst_rate: 18,
        cgst_amount: 3150,
        sgst_amount: 3150,
        total_amount: 41300,
        remarks: 'M-35 Grade Hydraulic Pressed',
      },
    ]
  )

  const handleSelectItem = (lineId: string, itemId: string) => {
    const item = items.find(i => i.id === itemId)
    if (!item) return
    const rate = Number(item.selling_rate) || 35
    const gstRate = Number(item.gst_rate) || 18
    const unit = item.unit?.symbol || 'Sq.Ft'

    setLines(prev =>
      prev.map(l => {
        if (l.id !== lineId) return l
        const qty = l.qty || 1000
        const taxable = qty * rate
        const halfGst = (taxable * (gstRate / 2)) / 100
        const total = taxable + halfGst * 2

        return {
          ...l,
          item_id: item.id,
          item_name: item.name,
          item_sku: item.sku,
          item_unit: unit,
          hsn_code: item.hsn_code || '6810',
          rate,
          gst_rate: gstRate,
          taxable_amount: Math.round(taxable * 100) / 100,
          cgst_amount: Math.round(halfGst * 100) / 100,
          sgst_amount: Math.round(halfGst * 100) / 100,
          total_amount: Math.round(total * 100) / 100,
        }
      })
    )
  }

  const updateLine = (id: string, field: keyof QuoteLine, value: string | number) => {
    setLines(prev =>
      prev.map(l => {
        if (l.id !== id) return l
        const updated = { ...l, [field]: value }

        const qty = Number(field === 'qty' ? value : l.qty) || 0
        const rate = Number(field === 'rate' ? value : l.rate) || 0
        const gstRate = Number(field === 'gst_rate' ? value : l.gst_rate) || 0

        const taxable = qty * rate
        const halfGst = (taxable * (gstRate / 2)) / 100
        const total = taxable + halfGst * 2

        return {
          ...updated,
          taxable_amount: Math.round(taxable * 100) / 100,
          cgst_amount: Math.round(halfGst * 100) / 100,
          sgst_amount: Math.round(halfGst * 100) / 100,
          total_amount: Math.round(total * 100) / 100,
        }
      })
    )
  }

  const addLine = () => {
    setLines(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        item_id: '',
        item_name: '',
        item_sku: '',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        qty: 500,
        rate: 35,
        taxable_amount: 17500,
        gst_rate: 18,
        cgst_amount: 1575,
        sgst_amount: 1575,
        total_amount: 20650,
        remarks: '',
      },
    ])
  }

  const removeLine = (id: string) => {
    if (lines.length === 1) {
      toast.error('Quotation must contain at least one line item')
      return
    }
    setLines(prev => prev.filter(l => l.id !== id))
  }

  const totalQty = useMemo(() => lines.reduce((s, l) => s + (Number(l.qty) || 0), 0), [lines])
  const taxableTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.taxable_amount) || 0), 0), [lines])
  const cgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.cgst_amount) || 0), 0), [lines])
  const sgstTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.sgst_amount) || 0), 0), [lines])
  const grandTotal = useMemo(() => lines.reduce((s, l) => s + (Number(l.total_amount) || 0), 0), [lines])

  const handleSubmit = (targetStatus: QuotationRecord['status']) => {
    if (!customerName.trim()) {
      toast.error('Customer / Client Name is required')
      return
    }
    const invalidLine = lines.find(l => !l.item_id || Number(l.qty) <= 0 || Number(l.rate) < 0)
    if (invalidLine) {
      toast.error('Please select an item and valid rate for each product line')
      return
    }

    const quoteNumber = existingQuote?.quote_number || nextNumber

    const finalBillingAddress = billingAddress.trim()
    const finalShippingAddress = sameAsBilling ? finalBillingAddress : shippingAddress.trim()
    const finalShippingCity = sameAsBilling ? billingCity.trim() : shippingCity.trim()
    const finalShippingState = sameAsBilling ? billingState.trim() : shippingState.trim()
    const finalSiteAddress = finalShippingAddress || siteAddress.trim() || finalBillingAddress

    const finalRecord: QuotationRecord = {
      id: existingQuote?.id || crypto.randomUUID(),
      quote_number: quoteNumber,
      date,
      valid_until: validUntil,
      customer_id: customerId || undefined,
      customer_name: customerName,
      customer_phone: customerPhone || undefined,
      customer_email: customerEmail || undefined,
      customer_gstin: customerGstin || billingGstin || undefined,
      project_name: projectName || undefined,

      // Billing Details
      billing_name: billingName.trim() || customerName,
      billing_address: finalBillingAddress || undefined,
      billing_city: billingCity.trim() || undefined,
      billing_state: billingState.trim() || undefined,
      billing_pincode: billingPincode.trim() || undefined,
      billing_gstin: (billingGstin.trim() || customerGstin.trim() || undefined)?.toUpperCase(),

      // Shipping Details
      same_as_billing: sameAsBilling,
      shipping_name: (sameAsBilling ? billingName.trim() || customerName : shippingName.trim()) || undefined,
      shipping_address: finalShippingAddress || undefined,
      shipping_city: finalShippingCity || undefined,
      shipping_state: finalShippingState || undefined,
      shipping_pincode: (sameAsBilling ? billingPincode.trim() : shippingPincode.trim()) || undefined,
      shipping_contact_person: shippingContactPerson.trim() || undefined,
      shipping_contact_phone: shippingContactPhone.trim() || undefined,

      site_address: finalSiteAddress || undefined,
      freight_terms: freightTerms,
      unloading_terms: unloadingTerms,
      laying_terms: layingTerms,
      payment_terms: paymentTerms,
      notes: notes || undefined,
      status: targetStatus,
      lines,
      total_qty: totalQty,
      taxable_amount: taxableTotal,
      cgst_amount: cgstTotal,
      sgst_amount: sgstTotal,
      total_amount: grandTotal,
      created_at: existingQuote?.created_at || new Date().toISOString(),
    }

    onSave(finalRecord)
  }

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 z-50 overflow-hidden">
      <div className="bg-surface rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-outline-variant overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <div>
            <h3 className="text-base font-bold text-on-surface">
              {existingQuote ? `Edit Price Quotation (${existingQuote.quote_number})` : 'New Price Quotation'}
            </h3>
            <p className="text-xs text-outline mt-0.5">
              Draft commercial estimate and technical specifications for paver blocks
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container rounded-lg transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Client & Project Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-surface-container/30 p-4 rounded-xl border border-outline-variant">
            {/* Customer select or text */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Select Registered Customer (Optional)
              </label>
              <select
                value={customerId}
                onChange={e => handleSelectCustomer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold"
              >
                <option value="">-- Choose Existing Customer or Type Name Below --</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.city})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Quote Date <span className="text-error">*</span>
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Client / Contractor Name <span className="text-error">*</span>
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="e.g. Metro Highway Infrastructure"
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
                placeholder="Mobile / Office Phone"
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Valid Until Date <span className="text-error">*</span>
              </label>
              <input
                type="date"
                required
                value={validUntil}
                onChange={e => setValidUntil(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Project / Site Name
              </label>
              <input
                type="text"
                value={projectName}
                onChange={e => setProjectName(e.target.value)}
                placeholder="e.g. Kalyani Expressway Flyover Paving Project"
                className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Client GSTIN (If any)
              </label>
              <input
                type="text"
                value={customerGstin}
                onChange={e => setCustomerGstin(e.target.value.toUpperCase())}
                placeholder="15-digit GSTIN"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-outline-variant rounded-lg bg-surface"
              />
            </div>

          </div>

          {/* ─── Billing & Shipping Details Section ─── */}
          <div className="bg-surface rounded-xl border border-outline-variant p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant pb-2.5">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface">
                  Billing &amp; Shipping Details
                </h4>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-primary select-none">
                <input
                  type="checkbox"
                  checked={sameAsBilling}
                  onChange={e => handleToggleSameAsBilling(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4 border-outline-variant"
                />
                <span>Shipping address is same as Billing address</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Bill To Column */}
              <div className="p-3.5 bg-surface-container/20 rounded-xl border border-outline-variant space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    Bill To (Billing Address)
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-on-surface mb-1">
                    Billing Client / Company Name
                  </label>
                  <input
                    type="text"
                    value={billingName}
                    onChange={e => {
                      setBillingName(e.target.value)
                      if (sameAsBilling) setShippingName(e.target.value)
                    }}
                    placeholder="Client legal entity / name"
                    className="w-full px-2.5 py-1.5 text-xs border border-outline-variant rounded-lg bg-surface font-medium"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-on-surface mb-1">
                    Billing Address (Street / Office / Premises)
                  </label>
                  <textarea
                    rows={2}
                    value={billingAddress}
                    onChange={e => {
                      setBillingAddress(e.target.value)
                      if (sameAsBilling) setShippingAddress(e.target.value)
                    }}
                    placeholder="Registered office or commercial billing address"
                    className="w-full px-2.5 py-1.5 text-xs border border-outline-variant rounded-lg bg-surface resize-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">City</label>
                    <input
                      type="text"
                      value={billingCity}
                      onChange={e => {
                        setBillingCity(e.target.value)
                        if (sameAsBilling) setShippingCity(e.target.value)
                      }}
                      placeholder="e.g. Kolkata"
                      className="w-full px-2 py-1 text-xs border border-outline-variant rounded-md bg-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">State</label>
                    <input
                      type="text"
                      value={billingState}
                      onChange={e => {
                        setBillingState(e.target.value)
                        if (sameAsBilling) setShippingState(e.target.value)
                      }}
                      placeholder="West Bengal"
                      className="w-full px-2 py-1 text-xs border border-outline-variant rounded-md bg-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">PIN Code</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={billingPincode}
                      onChange={e => {
                        setBillingPincode(e.target.value)
                        if (sameAsBilling) setShippingPincode(e.target.value)
                      }}
                      placeholder="700001"
                      className="w-full px-2 py-1 text-xs font-mono border border-outline-variant rounded-md bg-surface"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-outline mb-1">
                    Billing GSTIN
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={billingGstin}
                    onChange={e => {
                      const v = e.target.value.toUpperCase()
                      setBillingGstin(v)
                      setCustomerGstin(v)
                    }}
                    placeholder="15-digit GSTIN"
                    className="w-full px-2.5 py-1 text-xs font-mono uppercase border border-outline-variant rounded-md bg-surface"
                  />
                </div>
              </div>

              {/* Ship To Column */}
              <div className="p-3.5 bg-surface-container/20 rounded-xl border border-outline-variant space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                    <Truck className="h-3.5 w-3.5 text-emerald-600" />
                    Ship To (Delivery Site / Destination)
                  </span>
                  {sameAsBilling && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                      Mirrored from Billing
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-on-surface mb-1">
                    Consignee / Site Delivery Name
                  </label>
                  <input
                    type="text"
                    value={sameAsBilling ? billingName : shippingName}
                    disabled={sameAsBilling}
                    onChange={e => setShippingName(e.target.value)}
                    placeholder="e.g. Metro Highway Project Site Office"
                    className={cn(
                      "w-full px-2.5 py-1.5 text-xs border border-outline-variant rounded-lg font-medium",
                      sameAsBilling ? "bg-surface-variant/40 text-outline cursor-not-allowed" : "bg-surface"
                    )}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-on-surface mb-1">
                    Delivery Site Address (Street / Landmark / Unloading Location)
                  </label>
                  <textarea
                    rows={2}
                    value={sameAsBilling ? billingAddress : shippingAddress}
                    disabled={sameAsBilling}
                    onChange={e => setShippingAddress(e.target.value)}
                    placeholder="Exact site address, flyover pier#, or unloading landmark"
                    className={cn(
                      "w-full px-2.5 py-1.5 text-xs border border-outline-variant rounded-lg resize-none",
                      sameAsBilling ? "bg-surface-variant/40 text-outline cursor-not-allowed" : "bg-surface"
                    )}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">Site City</label>
                    <input
                      type="text"
                      value={sameAsBilling ? billingCity : shippingCity}
                      disabled={sameAsBilling}
                      onChange={e => setShippingCity(e.target.value)}
                      placeholder="e.g. Kalyani"
                      className={cn(
                        "w-full px-2 py-1 text-xs border border-outline-variant rounded-md",
                        sameAsBilling ? "bg-surface-variant/40 text-outline cursor-not-allowed" : "bg-surface"
                      )}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">Site State</label>
                    <input
                      type="text"
                      value={sameAsBilling ? billingState : shippingState}
                      disabled={sameAsBilling}
                      onChange={e => setShippingState(e.target.value)}
                      placeholder="West Bengal"
                      className={cn(
                        "w-full px-2 py-1 text-xs border border-outline-variant rounded-md",
                        sameAsBilling ? "bg-surface-variant/40 text-outline cursor-not-allowed" : "bg-surface"
                      )}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">Site PIN</label>
                    <input
                      type="text"
                      maxLength={6}
                      value={sameAsBilling ? billingPincode : shippingPincode}
                      disabled={sameAsBilling}
                      onChange={e => setShippingPincode(e.target.value)}
                      placeholder="741235"
                      className={cn(
                        "w-full px-2 py-1 text-xs font-mono border border-outline-variant rounded-md",
                        sameAsBilling ? "bg-surface-variant/40 text-outline cursor-not-allowed" : "bg-surface"
                      )}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">
                      Site In-Charge / Contact Person
                    </label>
                    <input
                      type="text"
                      value={shippingContactPerson}
                      onChange={e => setShippingContactPerson(e.target.value)}
                      placeholder="e.g. Er. Subhash Ghosh"
                      className="w-full px-2.5 py-1 text-xs border border-outline-variant rounded-md bg-surface"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-outline mb-1">
                      Site Mobile / Phone
                    </label>
                    <input
                      type="tel"
                      value={shippingContactPhone}
                      onChange={e => setShippingContactPhone(e.target.value)}
                      placeholder="e.g. 9830012345"
                      className="w-full px-2.5 py-1 text-xs border border-outline-variant rounded-md bg-surface"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Commercial Terms Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-surface-container/20 p-3 rounded-xl border border-outline-variant text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-on-surface mb-1">Freight Basis</label>
              <select
                value={freightTerms}
                onChange={e => setFreightTerms(e.target.value as QuotationRecord['freight_terms'])}
                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface font-medium"
              >
                <option value="Extra at actuals">Extra at actuals</option>
                <option value="Included in rate">Included in rate</option>
                <option value="Ex-factory / Buyer scope">Ex-factory / Buyer scope</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-on-surface mb-1">Unloading Scope</label>
              <select
                value={unloadingTerms}
                onChange={e => setUnloadingTerms(e.target.value as QuotationRecord['unloading_terms'])}
                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface font-medium"
              >
                <option value="At Customer scope">At Customer scope</option>
                <option value="Included by Supplier">Included by Supplier</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-on-surface mb-1">Laying / Fitting Scope</label>
              <select
                value={layingTerms}
                onChange={e => setLayingTerms(e.target.value as QuotationRecord['laying_terms'])}
                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface font-medium"
              >
                <option value="Supply Only">Supply Only</option>
                <option value="Supply & Laying with sand bed">Supply & Laying (Sand bed)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-on-surface mb-1">Payment Terms</label>
              <input
                type="text"
                value={paymentTerms}
                onChange={e => setPaymentTerms(e.target.value)}
                placeholder="Payment terms"
                className="w-full px-2 py-1.5 text-xs border border-outline-variant rounded-md bg-surface"
              />
            </div>
          </div>

          {/* Product Lines */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                <Package className="h-4 w-4 text-primary" />
                Quoted Paver Block &amp; Concrete Products
              </h4>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item Line
              </button>
            </div>

            <div className="border border-outline-variant rounded-xl overflow-hidden shadow-xs">
              <div className="register-scroll overflow-x-auto">
                <table className="sales-register entry-lines w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-outline-variant bg-surface-container/60 text-outline font-semibold uppercase">
                      <th className="py-2.5 px-3">Product Description</th>
                      <th className="py-2.5 px-2 w-20 text-center">Unit</th>
                      <th className="py-2.5 px-2 w-24 text-right">Quantity</th>
                      <th className="py-2.5 px-2 w-24 text-right">Rate (₹)</th>
                      <th className="py-2.5 px-2 w-20 text-center">GST %</th>
                      <th className="py-2.5 px-3 w-32 text-right">Total (₹)</th>
                      <th className="py-2.5 px-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant">
                    {lines.map((line, idx) => (
                      <tr key={line.id} className="hover:bg-surface-container/20">
                        <td data-label="Product Description" className="py-2.5 px-3">
                          <select aria-label="Product Description"
                            required
                            value={line.item_id}
                            onChange={e => handleSelectItem(line.id, e.target.value)}
                            className="w-full px-2 py-1.5 text-xs font-semibold border border-outline-variant rounded-md bg-surface"
                          >
                            <option value="">-- Choose Product --</option>
                            {items.map(i => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.sku})
                              </option>
                            ))}
                          </select>
                          <input aria-label="Product specifications"
                            type="text"
                            placeholder="Specifications e.g. M-35 Grade Heavy Duty (optional)"
                            value={line.remarks || ''}
                            onChange={e => updateLine(line.id, 'remarks', e.target.value)}
                            className="w-full mt-1 px-2 py-0.5 text-[11px] border border-outline-variant/60 rounded bg-surface/50"
                          />
                        </td>

                        <td data-label="Unit" className="py-2.5 px-2 text-center font-semibold text-outline">
                          {line.item_unit}
                        </td>

                        <td data-label="Quantity" className="py-2.5 px-2 text-right">
                          <input aria-label="Quantity"
                            type="number"
                            min="1"
                            required
                            value={line.qty || ''}
                            onChange={e => updateLine(line.id, 'qty', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono font-bold text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        <td data-label="Rate (₹)" className="py-2.5 px-2 text-right">
                          <input aria-label="Rate (₹)"
                            type="number"
                            step="any"
                            min="0"
                            required
                            value={line.rate || ''}
                            onChange={e => updateLine(line.id, 'rate', Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono font-semibold text-right border border-outline-variant rounded-md bg-surface"
                          />
                        </td>

                        <td data-label="GST %" className="py-2.5 px-2 text-center">
                          <select aria-label="GST %"
                            value={line.gst_rate}
                            onChange={e => updateLine(line.id, 'gst_rate', Number(e.target.value))}
                            className="px-1.5 py-1.5 text-xs border border-outline-variant rounded-md bg-surface text-center font-mono"
                          >
                            <option value={0}>0%</option>
                            <option value={5}>5%</option>
                            <option value={12}>12%</option>
                            <option value={18}>18%</option>
                            <option value={28}>28%</option>
                          </select>
                        </td>

                        <td data-label="Total (₹)" className="py-2.5 px-3 text-right font-mono font-bold text-on-surface">
                          ₹{Number(line.total_amount).toFixed(2)}
                        </td>

                        <td data-label="" className="py-2.5 px-2 text-center">
                          <button aria-label="Remove line"
                            type="button"
                            onClick={() => removeLine(line.id)}
                            className="text-error/70 hover:text-error p-1 hover:bg-error-container/20 rounded transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Bottom Notes & Calculations */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface mb-1">
                Proposal Terms &amp; Special Conditions
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="e.g. Tested as per IS 15658 standards. Supply schedule within 5 days of booking advance..."
                className="w-full px-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface"
              />
            </div>

            <div className="bg-surface-container/40 p-4 rounded-xl border border-outline-variant space-y-2 text-xs">
              <div className="flex justify-between text-outline">
                <span>Total Quantity:</span>
                <span className="font-mono font-semibold text-on-surface">{totalQty} Sq.Ft / Pcs</span>
              </div>
              <div className="flex justify-between text-outline">
                <span>Taxable Value:</span>
                <span className="font-mono font-semibold text-on-surface">₹{taxableTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-outline">
                <span>GST (CGST + SGST):</span>
                <span className="font-mono font-semibold text-on-surface">₹{(cgstTotal + sgstTotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-outline-variant text-sm font-bold text-on-surface">
                <span>Total Estimate:</span>
                <span className="font-mono text-primary text-base font-black">
                  ₹{grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-outline-variant flex items-center justify-between bg-surface shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-on-surface-variant hover:bg-surface-container rounded-lg border border-outline-variant transition-colors"
          >
            Cancel
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSubmit('draft')}
              className="px-4 py-2 text-xs font-semibold text-on-surface bg-surface-container hover:bg-surface-container-high rounded-lg transition-colors border border-outline-variant"
            >
              Save as Draft
            </button>
            <button
              type="button"
              onClick={() => handleSubmit('sent')}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-primary hover:bg-primary/90 rounded-lg shadow-sm transition-colors"
            >
              <CheckCircle2 className="h-4 w-4" />
              Generate &amp; Mark Sent
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
