export type WorkerSkill = 'unskilled' | 'semi' | 'highly' | 'Skilled' | 'Semi-Skilled' | 'Unskilled'

export type LabourType = 'craftsmen' | 'general' | 'security' | 'loader_unloader'

export type GovtIdType = 'Aadhaar Card' | 'Voter ID' | 'PAN Card' | 'Driving License' | 'Ration Card' | 'Other'

export interface GovtId {
  id_type: GovtIdType
  id_number: string
  scanned_id_photo?: string
}

export interface CraftsmenThicknessRates {
  rate_60mm?: number
  rate_80mm?: number
  rate_100mm?: number
  uniform_rate?: number
}

export type FactoryDepartment =
  | 'Vibro Press Machine Line'
  | 'Batching Plant & Mixing'
  | 'Forklift & Yard Tractor'
  | 'Curing Sheds & Mist Spraying'
  | 'Stacking, Palletizing & Loading'
  | 'Plant Maintenance & Welding'
  | 'Factory Security & Gate'

export type ByThickness = Partial<Record<60 | 80 | 100, number>>

export interface Worker {
  id: string
  worker_code: string
  name: string
  address?: string
  phone?: string
  govt_id?: GovtId
  department?: FactoryDepartment
  skill_level: WorkerSkill
  labour_type: LabourType
  daily_wage_rate: number
  hourly_ot_rate: number
  piece_rates?: ByThickness
  craftsmen_thickness_rate?: CraftsmenThicknessRates
  aadhaar_last4?: string
  is_active: boolean
  joined_date: string
}

export type AttendanceStatus = 'present' | 'half_day' | 'absent'

export interface DailyAttendanceRecord {
  id: string
  date: string
  shift: 'General Shift (9 AM - 6 PM)' | 'Morning Shift (6 AM - 2 PM)' | 'Evening Shift (2 PM - 10 PM)'
  worker_id: string
  worker_name: string
  department?: FactoryDepartment
  labour_type?: LabourType
  skill_level?: WorkerSkill
  status: AttendanceStatus
  ot_hours: number
  pieces?: ByThickness
  piece_rates?: ByThickness
  daily_wage: number
  ot_amount: number
  total_earned: number
  notes?: string
}

export const SEED_WORKERS: Worker[] = [
  {
    id: 'wkr-1',
    worker_code: 'WKR-001',
    name: 'Ramesh Mondal',
    phone: '9832104561',
    address: 'Vill. Amdanga, P.O. Amdanga, North 24 Parganas, WB',
    labour_type: 'craftsmen',
    skill_level: 'highly',
    daily_wage_rate: 850,
    hourly_ot_rate: 110,
    craftsmen_thickness_rate: {
      rate_60mm: 3.5,
      rate_80mm: 4.5,
      rate_100mm: 5.5,
      uniform_rate: 4.0
    },
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '7821 4452 4120'
    },
    aadhaar_last4: '4120',
    is_active: true,
    joined_date: '2023-04-10'
  },
  {
    id: 'wkr-2',
    worker_code: 'WKR-002',
    name: 'Subhasish Ghosh',
    phone: '9832104562',
    address: 'Vill. Bodai, P.S. Amdanga, North 24 Parganas',
    labour_type: 'craftsmen',
    skill_level: 'semi',
    daily_wage_rate: 700,
    hourly_ot_rate: 90,
    craftsmen_thickness_rate: {
      rate_60mm: 3.5,
      rate_80mm: 4.5,
      rate_100mm: 5.5,
      uniform_rate: 4.0
    },
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '6219 9031 8831'
    },
    aadhaar_last4: '8831',
    is_active: true,
    joined_date: '2023-05-15'
  },
  {
    id: 'wkr-3',
    worker_code: 'WKR-003',
    name: 'Bapi Roy',
    phone: '9832104563',
    address: 'Vill. Sadhanpur, Barasat, North 24 Parganas',
    labour_type: 'general',
    skill_level: 'semi',
    daily_wage_rate: 800,
    hourly_ot_rate: 100,
    govt_id: {
      id_type: 'Voter ID',
      id_number: 'WB/14/098/719211'
    },
    aadhaar_last4: '7192',
    is_active: true,
    joined_date: '2023-03-01'
  },
  {
    id: 'wkr-4',
    worker_code: 'WKR-004',
    name: 'Dulal Das',
    phone: '9832104564',
    address: 'Vill. Kazipara, Barasat, North 24 Parganas',
    labour_type: 'loader_unloader',
    skill_level: 'unskilled',
    daily_wage_rate: 800,
    hourly_ot_rate: 100,
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '3109 4410 6219'
    },
    aadhaar_last4: '6219',
    is_active: true,
    joined_date: '2023-06-20'
  },
  {
    id: 'wkr-5',
    worker_code: 'WKR-005',
    name: 'Prabir Sarkar',
    phone: '9832104565',
    address: 'Vill. Jagannathpur, Habra, North 24 Parganas',
    labour_type: 'general',
    skill_level: 'unskilled',
    daily_wage_rate: 550,
    hourly_ot_rate: 70,
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '8812 3409 9012'
    },
    aadhaar_last4: '9012',
    is_active: true,
    joined_date: '2023-08-01'
  },
  {
    id: 'wkr-6',
    worker_code: 'WKR-006',
    name: 'Tapan Biswas',
    phone: '9832104566',
    address: 'Vill. Maslandapur, North 24 Parganas',
    labour_type: 'loader_unloader',
    skill_level: 'unskilled',
    daily_wage_rate: 550,
    hourly_ot_rate: 70,
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '4310 9982 5532'
    },
    aadhaar_last4: '5532',
    is_active: true,
    joined_date: '2023-08-15'
  },
  {
    id: 'wkr-7',
    worker_code: 'WKR-007',
    name: 'Gouranga Halder',
    phone: '9832104567',
    address: 'Vill. Madhyamgram, Jessore Road, Kolkata 700129',
    labour_type: 'security',
    skill_level: 'semi',
    daily_wage_rate: 650,
    hourly_ot_rate: 80,
    govt_id: {
      id_type: 'Aadhaar Card',
      id_number: '9011 2341 3341'
    },
    aadhaar_last4: '3341',
    is_active: true,
    joined_date: '2023-09-01'
  },
  {
    id: 'wkr-8',
    worker_code: 'WKR-008',
    name: 'Anup Pramanik',
    phone: '9832104568',
    address: 'Vill. Deganga, North 24 Parganas',
    labour_type: 'craftsmen',
    skill_level: 'highly',
    daily_wage_rate: 900,
    hourly_ot_rate: 120,
    craftsmen_thickness_rate: {
      rate_60mm: 3.5,
      rate_80mm: 4.5,
      rate_100mm: 5.5,
      uniform_rate: 4.0
    },
    govt_id: {
      id_type: 'PAN Card',
      id_number: 'BKWPP1928K'
    },
    aadhaar_last4: '1928',
    is_active: true,
    joined_date: '2023-02-15'
  }
]
