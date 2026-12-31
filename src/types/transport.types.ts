export interface Transporter {
  id: string
  name: string
  contact_person?: string
  phone: string
  alt_phone?: string
  city?: string
  address?: string
  gstin?: string
  pan?: string
  vehicle_numbers?: string[]
  is_active: boolean
  created_at: string
}

export function transporterRegistration(transporter?: Pick<Transporter, 'gstin'>) {
  return transporter?.gstin?.trim() ? 'Registered' : 'Unregistered'
}

export interface FreightTrip {
  id: string
  trip_number: string
  date: string
  transporter_id: string
  transporter_name: string
  vehicle_number: string
  driver_name?: string
  driver_phone?: string
  trip_type: 'sales_dispatch' | 'raw_material_inward' | 'plant_transfer' | 'other'
  challan_ref?: string
  lr_number?: string
  origin: string
  destination: string
  material_description: string
  quantity: number
  unit: string
  rate_type: 'per_trip' | 'per_ton' | 'per_sqft' | 'fixed'
  freight_rate: number
  base_freight: number
  toll_charges: number
  loading_unloading: number
  other_charges: number
  total_freight: number
  advance_paid: number
  balance_payable: number
  status: 'in_transit' | 'delivered' | 'settled' | 'cancelled'
  notes?: string
  created_at: string
}

export interface TransporterPaymentRecord {
  id: string
  payment_number: string
  date: string
  transporter_id: string
  transporter_name: string
  amount: number
  payment_mode: 'Cash' | 'Bank Transfer (NEFT/RTGS)' | 'UPI' | 'Cheque'
  reference_no?: string
  linked_trip_numbers?: string[]
  notes?: string
  created_at: string
}

export interface VehicleEntry {
  id: string
  vehicle_number: string
  transporter_id?: string
  transporter_name?: string
  driver_name?: string
  driver_phone?: string
  lr_number?: string
  eway_bill_number?: string
  allocated_qty?: number
  allocated_weight_mt?: number
  remarks?: string
}

export interface ChallanLine {
  source_line_id?: string
  id: string
  item_id: string
  item_name: string
  item_sku: string
  item_unit: string
  hsn_code?: string
  dispatch_qty: number
  unit_rate?: number
  tax_rate?: number
  taxable_amount?: number
  total_amount?: number
  packages?: string
  weight_mt?: number
  remarks?: string
}

export type ChallanType =
  | 'batch_dispatch_skd_ckd'
  | 'supply_on_approval'
  | 'job_work'
  | 'supply_own_branch'
  | 'line_sale'
  | 'taxable_goods_movement'
  | 'other'

export interface DeliveryChallanRecord {
  prebill_return?: { date: string; reason: string; quantities: Record<string, number> }
  billing_address?: string
  billing_name?: string
  consignee_name?: string
  source_id?: string
  id: string
  challan_number: string
  date: string
  customer_id: string
  customer_name: string
  customer_phone?: string | null
  customer_gstin?: string | null
  site_address: string
  invoice_ref?: string
  order_ref?: string
  challan_type?: ChallanType
  place_of_supply?: string
  dispatch_mode?: 'single' | 'multi_vehicle' | 'hand_delivery'
  transporter_id?: string
  transporter_name?: string
  vehicle_number: string
  driver_name?: string
  driver_phone?: string
  lr_number?: string
  eway_bill_number?: string
  vehicles?: VehicleEntry[]
  lines: ChallanLine[]
  total_qty: number
  total_weight_mt?: number
  total_taxable_value?: number
  total_invoice_value?: number
  status: 'draft' | 'dispatched' | 'delivered' | 'signed_pod' | 'cancelled'
  receiver_name?: string
  received_date?: string
  notes?: string
  created_at: string
}

export const SEED_TRANSPORTERS: Transporter[] = [
  {
    id: 'trans-1',
    name: 'Maa Tara Roadways',
    contact_person: 'Subrata Ghosh',
    phone: '9832104567',
    city: 'Barasat',
    address: 'NH-34 Truck Terminal, Barasat, North 24 Parganas',
    gstin: '19AABCM1234T1Z2',
    vehicle_numbers: ['WB-25-D-4521', 'WB-25-E-8902'],
    is_active: true,
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
  },
  {
    id: 'trans-2',
    name: 'National Lorry Transport',
    contact_person: 'Harpreet Singh',
    phone: '9433221100',
    city: 'Amdanga',
    address: 'Beside Toll Plaza, NH-34, Amdanga',
    gstin: '19AAECN9988H1Z8',
    vehicle_numbers: ['WB-23-C-1122', 'WB-25-F-3344'],
    is_active: true,
    created_at: new Date(Date.now() - 25 * 86400000).toISOString(),
  },
  {
    id: 'trans-3',
    name: 'Bengal Dumper Syndicate',
    contact_person: 'Ramesh Mondal',
    phone: '9836655443',
    city: 'Madhyamgram',
    address: 'Jessore Road, Madhyamgram',
    vehicle_numbers: ['WB-25-G-7788', 'WB-25-H-9900'],
    is_active: true,
    created_at: new Date(Date.now() - 20 * 86400000).toISOString(),
  },
]

export const SEED_CHALLANS: DeliveryChallanRecord[] = [
  {
    id: 'dc-seed-1',
    challan_number: 'DC-2425-0001',
    date: new Date(Date.now() - 3 * 86400000).toISOString().split('T')[0],
    customer_id: 'cust-1',
    customer_name: 'Metro Highway Infrastructure Ltd',
    customer_phone: '9830011223',
    customer_gstin: '19AAACM4512D1Z0',
    site_address: 'Kalyani Expressway Flyover Site, Near Madanpur, Nadia',
    invoice_ref: 'DDE/2425-0021',
    order_ref: 'SO-2425-0012',
    challan_type: 'taxable_goods_movement',
    place_of_supply: '19 - West Bengal',
    dispatch_mode: 'single',
    transporter_id: 'trans-1',
    transporter_name: 'Maa Tara Roadways',
    vehicle_number: 'WB-25-D-4521',
    driver_name: 'Bapi Mondal',
    driver_phone: '9831998877',
    lr_number: 'LR-8921',
    eway_bill_number: '281982736410',
    vehicles: [
      {
        id: 'v-1',
        vehicle_number: 'WB-25-D-4521',
        transporter_name: 'Maa Tara Roadways',
        driver_name: 'Bapi Mondal',
        driver_phone: '9831998877',
        lr_number: 'LR-8921',
        eway_bill_number: '281982736410',
        allocated_qty: 2000,
        allocated_weight_mt: 11.3,
        remarks: 'Direct delivery to pier 4',
      },
    ],
    lines: [
      {
        id: 'cl-1',
        item_id: 'fg-1',
        item_name: 'Zig-Zag Concrete Paver Block 60mm (Grey)',
        item_sku: 'ZZ-60-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1500,
        unit_rate: 38,
        tax_rate: 18,
        taxable_amount: 57000,
        total_amount: 67260,
        packages: '6 Pallets (Shrink Wrapped)',
        weight_mt: 8.5,
        remarks: 'M-35 Grade Heavy Duty',
      },
      {
        id: 'cl-2',
        item_id: 'fg-2',
        item_name: 'Zig-Zag Concrete Paver Block 60mm (Red)',
        item_sku: 'ZZ-60-RED',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 500,
        unit_rate: 42,
        tax_rate: 18,
        taxable_amount: 21000,
        total_amount: 24780,
        packages: '2 Pallets',
        weight_mt: 2.8,
        remarks: 'Red Synthetic Iron Oxide Pigment',
      },
    ],
    total_qty: 2000,
    total_weight_mt: 11.3,
    total_taxable_value: 78000,
    total_invoice_value: 92040,
    status: 'delivered',
    receiver_name: 'Anirban Sen (Site Engineer)',
    notes: 'Forklift required for offloading pallets.',
    created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'dc-seed-2',
    challan_number: 'DC-2425-0002',
    date: new Date(Date.now() - 1 * 86400000).toISOString().split('T')[0],
    customer_id: 'cust-2',
    customer_name: 'Sunrise Builders & Developers',
    customer_phone: '9836644221',
    customer_gstin: '19AABCS8899K1Z3',
    site_address: 'Sunrise Greens Housing Project, Rajarhat Action Area II, Kolkata',
    invoice_ref: 'DDE/2425-0023',
    challan_type: 'supply_on_approval',
    place_of_supply: '19 - West Bengal',
    dispatch_mode: 'single',
    transporter_id: 'trans-2',
    transporter_name: 'National Lorry Transport',
    vehicle_number: 'WB-23-C-1122',
    driver_name: 'Jaswant Singh',
    driver_phone: '9830554433',
    lr_number: 'LR-9014',
    eway_bill_number: '281982736522',
    vehicles: [
      {
        id: 'v-2',
        vehicle_number: 'WB-23-C-1122',
        transporter_name: 'National Lorry Transport',
        driver_name: 'Jaswant Singh',
        driver_phone: '9830554433',
        lr_number: 'LR-9014',
        eway_bill_number: '281982736522',
        allocated_qty: 1200,
        allocated_weight_mt: 9.6,
      },
    ],
    lines: [
      {
        id: 'cl-3',
        item_id: 'fg-3',
        item_name: 'I-Shape Paver Block 80mm (Grey)',
        item_sku: 'ISH-80-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1200,
        unit_rate: 45,
        tax_rate: 18,
        taxable_amount: 54000,
        total_amount: 63720,
        packages: '5 Pallets',
        weight_mt: 9.6,
        remarks: 'M-40 Heavy Vehicle Road Paver',
      },
    ],
    total_qty: 1200,
    total_weight_mt: 9.6,
    total_taxable_value: 54000,
    total_invoice_value: 63720,
    status: 'dispatched',
    notes: 'Delivery window 09:00 AM - 01:00 PM',
    created_at: new Date(Date.now() - 1 * 86400000).toISOString(),
  },
  {
    id: 'dc-seed-3',
    challan_number: 'DC-2425-0003',
    date: new Date().toISOString().split('T')[0],
    customer_id: 'cust-1',
    customer_name: 'Metro Highway Infrastructure Ltd',
    customer_phone: '9830011223',
    customer_gstin: '19AAACM4512D1Z0',
    site_address: 'Kalyani Expressway Flyover Site, Near Madanpur, Nadia',
    order_ref: 'SO-2425-0012',
    challan_type: 'batch_dispatch_skd_ckd',
    place_of_supply: '19 - West Bengal',
    dispatch_mode: 'multi_vehicle',
    transporter_name: 'Maa Tara Roadways & Fleet',
    vehicle_number: 'WB-25-D-4521 (+1 vehicle)',
    driver_name: 'Bapi Mondal & Subhas Roy',
    driver_phone: '9831998877',
    lr_number: 'LR-9102 / LR-9103',
    eway_bill_number: '281982737890',
    vehicles: [
      {
        id: 'v-3a',
        vehicle_number: 'WB-25-D-4521',
        transporter_name: 'Maa Tara Roadways',
        driver_name: 'Bapi Mondal',
        driver_phone: '9831998877',
        lr_number: 'LR-9102',
        eway_bill_number: '281982737890',
        allocated_qty: 2000,
        allocated_weight_mt: 12.0,
        remarks: 'Truck #1 - Lead vehicle carrying 60mm Zig-Zag',
      },
      {
        id: 'v-3b',
        vehicle_number: 'WB-25-E-8902',
        transporter_name: 'Maa Tara Roadways',
        driver_name: 'Subhas Roy',
        driver_phone: '9832887766',
        lr_number: 'LR-9103',
        eway_bill_number: '281982737891',
        allocated_qty: 1500,
        allocated_weight_mt: 9.0,
        remarks: 'Truck #2 - Trailing vehicle carrying 80mm I-Shape',
      },
    ],
    lines: [
      {
        id: 'cl-4',
        item_id: 'fg-1',
        item_name: 'Zig-Zag Concrete Paver Block 60mm (Grey)',
        item_sku: 'ZZ-60-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 2000,
        unit_rate: 38,
        tax_rate: 18,
        taxable_amount: 76000,
        total_amount: 89680,
        packages: '8 Pallets',
        weight_mt: 12.0,
        remarks: 'M-35 High Traffic Grade',
      },
      {
        id: 'cl-5',
        item_id: 'fg-3',
        item_name: 'I-Shape Paver Block 80mm (Grey)',
        item_sku: 'ISH-80-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1500,
        unit_rate: 45,
        tax_rate: 18,
        taxable_amount: 67500,
        total_amount: 79650,
        packages: '6 Pallets',
        weight_mt: 9.0,
        remarks: 'M-40 Heavy Vehicle Road Paver',
      },
    ],
    total_qty: 3500,
    total_weight_mt: 21.0,
    total_taxable_value: 143500,
    total_invoice_value: 169330,
    status: 'dispatched',
    notes: '2-truck convoy dispatch under Rule 55 SKD/CKD batch movement.',
    created_at: new Date().toISOString(),
  },
]
