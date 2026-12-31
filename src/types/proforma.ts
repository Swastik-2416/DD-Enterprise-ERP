import type { Customer, InvoiceLine, Item, Invoice, DocumentStatus } from './database.types'

export type ProformaCustomer = Pick<Customer,'id'|'company_id'|'name'|'gstin'|'phone'|'address'|'city'|'state'|'is_active'|'credit_limit'|'created_at'> & {
  pincode?: string | null; credit_days?: number; updated_at?: string
}
export type ProformaLine = Omit<InvoiceLine,'item'> & {
  igst_amount?:number
  item?: Omit<Partial<Item>,'unit'> & {
    unit?: {id:string;symbol:string}; cost_price?:number; reorder_level?:number; updated_at?:string
  }
}
export interface ProformaRecord extends Omit<Invoice,'customer'|'status'|'created_by'> {
  order_id?: string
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

