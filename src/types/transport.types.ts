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

export interface ChallanLine {
  id: string
  item_id: string
  item_name: string
  item_sku: string
  item_unit: string
  hsn_code?: string
  dispatch_qty: number
  packages?: string
  weight_mt?: number
  remarks?: string
}

export interface DeliveryChallanRecord {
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
  transporter_id?: string
  transporter_name?: string
  vehicle_number: string
  driver_name?: string
  driver_phone?: string
  lr_number?: string
  eway_bill_number?: string
  lines: ChallanLine[]
  total_qty: number
  total_weight_mt?: number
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
    transporter_id: 'trans-1',
    transporter_name: 'Maa Tara Roadways',
    vehicle_number: 'WB-25-D-4521',
    driver_name: 'Bapi Mondal',
    driver_phone: '9831998877',
    lr_number: 'LR-8921',
    eway_bill_number: '281982736410',
    lines: [
      {
        id: 'cl-1',
        item_id: 'fg-1',
        item_name: 'Zig-Zag Concrete Paver Block 60mm (Grey)',
        item_sku: 'ZZ-60-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1500,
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
        packages: '2 Pallets',
        weight_mt: 2.8,
        remarks: 'Red Synthetic Iron Oxide Pigment',
      }
    ],
    total_qty: 2000,
    total_weight_mt: 11.3,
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
    transporter_id: 'trans-2',
    transporter_name: 'National Lorry Transport',
    vehicle_number: 'WB-23-C-1122',
    driver_name: 'Jaswant Singh',
    driver_phone: '9830554433',
    lr_number: 'LR-9014',
    eway_bill_number: '281982736522',
    lines: [
      {
        id: 'cl-3',
        item_id: 'fg-3',
        item_name: 'I-Shape Paver Block 80mm (Grey)',
        item_sku: 'ISH-80-GRY',
        item_unit: 'Sq.Ft',
        hsn_code: '6810',
        dispatch_qty: 1200,
        packages: '5 Pallets',
        weight_mt: 9.6,
        remarks: 'M-40 Heavy Vehicle Road Paver',
      }
    ],
    total_qty: 1200,
    total_weight_mt: 9.6,
    status: 'dispatched',
    notes: 'Delivery window 09:00 AM - 01:00 PM',
    created_at: new Date(Date.now() - 1 * 86400000).toISOString(),
  }
]
