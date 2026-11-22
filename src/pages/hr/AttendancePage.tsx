import { useState, useMemo } from 'react'
import {
  UserCheck, Plus, Search,
  CheckCircle2, Clock, Users,
  Printer, Edit3, Download,
  X, IndianRupee,
  UserX, Factory, Award, Camera,
  MapPin, Phone, CreditCard, Eye,
  FileText, ExternalLink, Image as ImageIcon
} from 'lucide-react'
import toast from 'react-hot-toast'
import { PageHeader, KpiCard } from '@/components/shared/PageHeader'
import { EmptyState } from '@/components/shared/EmptyState'
import { toInputDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { DailyMusterPrintModal } from '@/components/hr/DailyMusterPrintModal'
import {
  type Worker,
  type DailyAttendanceRecord,
  type WorkerSkill,
  type LabourType,
  type GovtIdType,
  type AttendanceStatus,
  SEED_WORKERS
} from '@/types/hr.types'

const LS_WORKERS_KEY = 'dd_workers_roster'
const LS_ATTENDANCE_KEY = 'dd_attendance_records'

const LABOUR_TYPE_LABELS: Record<LabourType, string> = {
  craftsmen: 'Craftsmen',
  general: 'General',
  security: 'Security Personnel',
  loader_unloader: 'Loader-Unloader'
}

const SKILL_LEVEL_LABELS: Record<string, string> = {
  unskilled: 'Unskilled',
  Unskilled: 'Unskilled',
  semi: 'Semi-Skilled',
  'Semi-Skilled': 'Semi-Skilled',
  highly: 'Highly Skilled',
  Skilled: 'Highly Skilled'
}

const GOVT_ID_TYPES: GovtIdType[] = [
  'Aadhaar Card',
  'Voter ID',
  'PAN Card',
  'Driving License',
  'Ration Card',
  'Other'
]

function loadStoredWorkers(): Worker[] {
  try {
    const raw = localStorage.getItem(LS_WORKERS_KEY)
    if (!raw) {
      localStorage.setItem(LS_WORKERS_KEY, JSON.stringify(SEED_WORKERS))
      return SEED_WORKERS
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : SEED_WORKERS
  } catch {
    return SEED_WORKERS
  }
}

function saveStoredWorkers(workers: Worker[]) {
  try {
    localStorage.setItem(LS_WORKERS_KEY, JSON.stringify(workers))
  } catch {}
}

function loadStoredAttendance(): DailyAttendanceRecord[] {
  try {
    const raw = localStorage.getItem(LS_ATTENDANCE_KEY)
    if (!raw) return []
    return JSON.parse(raw) || []
  } catch {
    return []
  }
}

function saveStoredAttendance(records: DailyAttendanceRecord[]) {
  try {
    localStorage.setItem(LS_ATTENDANCE_KEY, JSON.stringify(records))
  } catch {}
}

export function AttendancePage() {
  const { isManager } = useAuth()
  const [workers, setWorkers] = useState<Worker[]>(loadStoredWorkers)
  const [allAttendance, setAllAttendance] = useState<DailyAttendanceRecord[]>(loadStoredAttendance)

  const [selectedDate, setSelectedDate] = useState<string>(toInputDate(new Date()))
  const [selectedShift, setSelectedShift] = useState<DailyAttendanceRecord['shift']>('General Shift (9 AM - 6 PM)')
  const [labourTypeFilter, setLabourTypeFilter] = useState<string>('all')
  const [skillFilter, setSkillFilter] = useState<string>('all')
  const [search, setSearch] = useState('')

  // Modals & Image Lightbox
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false)
  const [isWorkerModalOpen, setIsWorkerModalOpen] = useState(false)
  const [isRosterModalOpen, setIsRosterModalOpen] = useState(false)
  const [rosterSearch, setRosterSearch] = useState('')
  const [rosterIdFilter, setRosterIdFilter] = useState<'all' | 'with_photo' | 'missing_photo'>('all')
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null)
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string
    title: string
    idType?: string
    idNumber?: string
    workerName?: string
    phone?: string
    address?: string
  } | null>(null)

  // Worker Form Fields (NO DEPARTMENT)
  const [workerName, setWorkerName] = useState('')
  const [workerAddress, setWorkerAddress] = useState('')
  const [workerPhone, setWorkerPhone] = useState('')
  const [workerLabourType, setWorkerLabourType] = useState<LabourType>('general')
  const [workerSkill, setWorkerSkill] = useState<WorkerSkill>('semi')
  const [workerGovtIdType, setWorkerGovtIdType] = useState<GovtIdType>('Aadhaar Card')
  const [workerGovtIdNumber, setWorkerGovtIdNumber] = useState('')
  const [workerGovtPhoto, setWorkerGovtPhoto] = useState<string>('')
  const [workerWage, setWorkerWage] = useState<number>(700)
  const [workerOtRate, setWorkerOtRate] = useState<number>(90)

  // Craftsmen Thickness Rates (Same rate per thickness)
  const [craftsmenRate60, setCraftsmenRate60] = useState<number>(3.5)
  const [craftsmenRate80, setCraftsmenRate80] = useState<number>(4.5)
  const [craftsmenRate100, setCraftsmenRate100] = useState<number>(5.5)

  // 1. Get or Initialize Attendance Records for Selected Date and Shift
  const currentRecords = useMemo(() => {
    const existingForSlot = allAttendance.filter(
      a => a.date === selectedDate && a.shift === selectedShift
    )

    // Build map of existing records
    const map = new Map<string, DailyAttendanceRecord>()
    existingForSlot.forEach(r => map.set(r.worker_id, r))

    // For active workers not yet logged for this date/shift, initialize default records
    const activeWorkers = workers.filter(w => w.is_active)
    const result: DailyAttendanceRecord[] = activeWorkers.map(w => {
      if (map.has(w.id)) {
        return map.get(w.id)!
      }

      // Default to present
      const baseWage = w.daily_wage_rate
      return {
        id: `att-${selectedDate}-${w.id}-${selectedShift.slice(0, 3)}`,
        date: selectedDate,
        shift: selectedShift,
        worker_id: w.id,
        worker_name: w.name,
        labour_type: w.labour_type,
        skill_level: w.skill_level,
        status: 'present',
        ot_hours: 0,
        daily_wage: baseWage,
        ot_amount: 0,
        total_earned: baseWage,
        notes: ''
      }
    })

    return result
  }, [allAttendance, workers, selectedDate, selectedShift])

  // Update a single worker's attendance in the muster
  const handleUpdateRecord = (workerId: string, updates: Partial<DailyAttendanceRecord>) => {
    const updatedSlot = currentRecords.map(rec => {
      if (rec.worker_id !== workerId) return rec

      const newStatus = updates.status !== undefined ? updates.status : rec.status
      const newOtHours = updates.ot_hours !== undefined ? updates.ot_hours : rec.ot_hours
      const worker = workers.find(w => w.id === workerId)
      const baseDailyRate = worker ? worker.daily_wage_rate : rec.daily_wage
      const hourlyOtRate = worker ? worker.hourly_ot_rate : 100

      let earnedDaily = 0
      if (newStatus === 'present') earnedDaily = baseDailyRate
      else if (newStatus === 'half_day') earnedDaily = Math.round(baseDailyRate / 2)
      else earnedDaily = 0

      const otAmount = Math.round(newOtHours * hourlyOtRate)
      const totalEarned = earnedDaily + otAmount

      return {
        ...rec,
        ...updates,
        status: newStatus,
        ot_hours: newOtHours,
        daily_wage: baseDailyRate,
        ot_amount: otAmount,
        total_earned: totalEarned
      }
    })

    // Merge into allAttendance
    const otherRecords = allAttendance.filter(
      a => !(a.date === selectedDate && a.shift === selectedShift)
    )
    const newAll = [...otherRecords, ...updatedSlot]
    setAllAttendance(newAll)
    saveStoredAttendance(newAll)
  }

  // Quick Action: Mark All Present
  const handleMarkAll = (status: AttendanceStatus) => {
    const updatedSlot = currentRecords.map(rec => {
      const worker = workers.find(w => w.id === rec.worker_id)
      const baseDailyRate = worker ? worker.daily_wage_rate : rec.daily_wage
      const hourlyOtRate = worker ? worker.hourly_ot_rate : 100

      let earnedDaily = 0
      if (status === 'present') earnedDaily = baseDailyRate
      else if (status === 'half_day') earnedDaily = Math.round(baseDailyRate / 2)
      else earnedDaily = 0

      const otAmount = Math.round(rec.ot_hours * hourlyOtRate)
      const totalEarned = earnedDaily + otAmount

      return {
        ...rec,
        status,
        daily_wage: baseDailyRate,
        ot_amount: otAmount,
        total_earned: totalEarned
      }
    })

    const otherRecords = allAttendance.filter(
      a => !(a.date === selectedDate && a.shift === selectedShift)
    )
    const newAll = [...otherRecords, ...updatedSlot]
    setAllAttendance(newAll)
    saveStoredAttendance(newAll)
    toast.success(`Marked all active workers as ${status.replace('_', ' ')}`)
  }

  // Photo Upload Handler (base64)
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Scanned ID photo must be less than 2MB')
      return
    }
    const reader = new FileReader()
    reader.onload = (event) => {
      setWorkerGovtPhoto(event.target?.result as string)
      toast.success('ID photo attached')
    }
    reader.readAsDataURL(file)
  }

  // Worker Form Handlers
  const handleOpenNewWorker = () => {
    setEditingWorker(null)
    setWorkerName('')
    setWorkerAddress('')
    setWorkerPhone('')
    setWorkerLabourType('general')
    setWorkerSkill('semi')
    setWorkerGovtIdType('Aadhaar Card')
    setWorkerGovtIdNumber('')
    setWorkerGovtPhoto('')
    setWorkerWage(700)
    setWorkerOtRate(90)
    setCraftsmenRate60(3.5)
    setCraftsmenRate80(4.5)
    setCraftsmenRate100(5.5)
    setIsWorkerModalOpen(true)
  }

  const handleEditWorker = (w: Worker) => {
    setEditingWorker(w)
    setWorkerName(w.name)
    setWorkerAddress(w.address || '')
    setWorkerPhone(w.phone || '')
    setWorkerLabourType(w.labour_type || 'general')
    setWorkerSkill(
      w.skill_level === 'highly' || w.skill_level === 'Skilled'
        ? 'highly'
        : w.skill_level === 'unskilled' || w.skill_level === 'Unskilled'
        ? 'unskilled'
        : 'semi'
    )
    setWorkerGovtIdType(w.govt_id?.id_type || 'Aadhaar Card')
    setWorkerGovtIdNumber(w.govt_id?.id_number || w.aadhaar_last4 || '')
    setWorkerGovtPhoto(w.govt_id?.scanned_id_photo || '')
    setWorkerWage(w.daily_wage_rate)
    setWorkerOtRate(w.hourly_ot_rate)
    setCraftsmenRate60(w.craftsmen_thickness_rate?.rate_60mm || 3.5)
    setCraftsmenRate80(w.craftsmen_thickness_rate?.rate_80mm || 4.5)
    setCraftsmenRate100(w.craftsmen_thickness_rate?.rate_100mm || 5.5)
    setIsWorkerModalOpen(true)
  }

  const handleSaveWorker = () => {
    if (!workerName.trim()) {
      toast.error('Worker full name is required')
      return
    }
    if (workerWage <= 0) {
      toast.error('Daily wage rate must be greater than 0')
      return
    }

    const craftsmenThicknessRate =
      workerLabourType === 'craftsmen'
        ? {
            rate_60mm: Number(craftsmenRate60) || 3.5,
            rate_80mm: Number(craftsmenRate80) || 4.5,
            rate_100mm: Number(craftsmenRate100) || 5.5,
            uniform_rate: Number(craftsmenRate60) || 3.5
          }
        : undefined

    const govtIdData =
      workerGovtIdNumber.trim() || workerGovtPhoto
        ? {
            id_type: workerGovtIdType,
            id_number: workerGovtIdNumber.trim(),
            scanned_id_photo: workerGovtPhoto || undefined
          }
        : undefined

    if (editingWorker) {
      const updated: Worker = {
        ...editingWorker,
        name: workerName.trim(),
        address: workerAddress.trim() || undefined,
        phone: workerPhone.trim() || undefined,
        labour_type: workerLabourType,
        skill_level: workerSkill,
        daily_wage_rate: Number(workerWage) || 0,
        hourly_ot_rate: Number(workerOtRate) || 0,
        craftsmen_thickness_rate: craftsmenThicknessRate,
        govt_id: govtIdData,
        aadhaar_last4: workerGovtIdNumber.trim().slice(-4) || undefined
      }
      const newWorkers = workers.map(w => (w.id === editingWorker.id ? updated : w))
      setWorkers(newWorkers)
      saveStoredWorkers(newWorkers)
      toast.success(`Worker ${updated.name} profile updated`)
    } else {
      const seq = workers.length + 1
      const newCode = `WKR-${String(seq).padStart(3, '0')}`
      const newWorker: Worker = {
        id: crypto.randomUUID(),
        worker_code: newCode,
        name: workerName.trim(),
        address: workerAddress.trim() || undefined,
        phone: workerPhone.trim() || undefined,
        labour_type: workerLabourType,
        skill_level: workerSkill,
        daily_wage_rate: Number(workerWage) || 0,
        hourly_ot_rate: Number(workerOtRate) || 0,
        craftsmen_thickness_rate: craftsmenThicknessRate,
        govt_id: govtIdData,
        aadhaar_last4: workerGovtIdNumber.trim().slice(-4) || undefined,
        is_active: true,
        joined_date: toInputDate(new Date())
      }
      const newWorkers = [...workers, newWorker]
      setWorkers(newWorkers)
      saveStoredWorkers(newWorkers)
      toast.success(`Worker ${newWorker.name} registered`)
    }

    setIsWorkerModalOpen(false)
    setEditingWorker(null)
  }

  // Filtered view by Labour Type, Skill, and Search
  const filteredMuster = useMemo(() => {
    return currentRecords.filter(rec => {
      const worker = workers.find(w => w.id === rec.worker_id)
      const q = search.toLowerCase()

      const matchesSearch =
        rec.worker_name.toLowerCase().includes(q) ||
        (worker?.phone && worker.phone.includes(q)) ||
        (worker?.address && worker.address.toLowerCase().includes(q)) ||
        (worker?.labour_type && worker.labour_type.toLowerCase().includes(q)) ||
        (worker?.govt_id?.id_number && worker.govt_id.id_number.toLowerCase().includes(q)) ||
        (rec.notes && rec.notes.toLowerCase().includes(q))

      const matchesLabourType =
        labourTypeFilter === 'all' ||
        rec.labour_type === labourTypeFilter ||
        worker?.labour_type === labourTypeFilter

      const matchesSkill =
        skillFilter === 'all' ||
        worker?.skill_level === skillFilter

      return matchesSearch && matchesLabourType && matchesSkill
    })
  }, [currentRecords, workers, search, labourTypeFilter, skillFilter])

  // Filtered workers in Roster & ID Gallery
  const filteredRoster = useMemo(() => {
    return workers.filter(w => {
      const q = rosterSearch.toLowerCase()
      const matchesSearch =
        w.name.toLowerCase().includes(q) ||
        w.worker_code.toLowerCase().includes(q) ||
        (w.phone && w.phone.includes(q)) ||
        (w.address && w.address.toLowerCase().includes(q)) ||
        (w.labour_type && w.labour_type.toLowerCase().includes(q)) ||
        (w.govt_id?.id_number && w.govt_id.id_number.toLowerCase().includes(q))

      if (!matchesSearch) return false

      if (rosterIdFilter === 'with_photo') return !!w.govt_id?.scanned_id_photo
      if (rosterIdFilter === 'missing_photo') return !w.govt_id?.scanned_id_photo

      return true
    })
  }, [workers, rosterSearch, rosterIdFilter])

  // Aggregate Metrics for this Shift
  const metrics = useMemo(() => {
    const totalWorkers = currentRecords.length
    const present = currentRecords.filter(r => r.status === 'present').length
    const halfDay = currentRecords.filter(r => r.status === 'half_day').length
    const absent = currentRecords.filter(r => r.status === 'absent').length
    const totalOtHours = currentRecords.reduce((s, r) => s + (Number(r.ot_hours) || 0), 0)
    const totalWages = currentRecords.reduce((s, r) => s + (Number(r.total_earned) || 0), 0)
    const attendancePct = totalWorkers > 0 ? Math.round(((present + halfDay * 0.5) / totalWorkers) * 100) : 0

    return {
      totalWorkers,
      present,
      halfDay,
      absent,
      totalOtHours,
      totalWages,
      attendancePct
    }
  }, [currentRecords])

  // CSV Export
  const handleExportCSV = () => {
    const headers = [
      'Date',
      'Shift',
      'Worker Name',
      'Labour Type',
      'Skill Level',
      'Mobile Phone',
      'Govt ID',
      'Attendance Status',
      'Base Daily Wage',
      'OT Hours',
      'OT Amount',
      'Total Earned Today',
      'Notes'
    ]

    const rows = filteredMuster.map(r => {
      const w = workers.find(x => x.id === r.worker_id)
      return [
        r.date,
        `"${r.shift}"`,
        `"${r.worker_name}"`,
        `"${w?.labour_type ? LABOUR_TYPE_LABELS[w.labour_type] : 'General'}"`,
        `"${w?.skill_level ? SKILL_LEVEL_LABELS[w.skill_level] || w.skill_level : 'Semi-Skilled'}"`,
        `"${w?.phone || ''}"`,
        `"${w?.govt_id ? `${w.govt_id.id_type} - ${w.govt_id.id_number}` : ''}"`,
        r.status.toUpperCase(),
        r.daily_wage,
        r.ot_hours,
        r.ot_amount,
        r.total_earned,
        `"${(r.notes || '').replace(/"/g, '""')}"`
      ]
    })

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `labour_muster_${selectedDate}_${selectedShift.slice(0, 7)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success('Muster roll downloaded as CSV')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daily Labour Attendance & Muster"
        subtitle="Workforce attendance muster, shift logging, overtime tracking & daily wage calculations"
        icon={Factory}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsRosterModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-surface hover:bg-surface-variant text-on-surface text-xs font-semibold rounded-xl border border-outline-variant shadow-xs transition-colors"
            >
              <FileText className="h-4 w-4 text-primary" />
              <span>Labour Directory &amp; IDs</span>
              <span className="px-1.5 py-0.5 bg-primary/10 text-primary font-mono text-[10px] rounded-full font-bold">
                {workers.filter(w => !!w.govt_id?.scanned_id_photo).length}/{workers.length} IDs
              </span>
            </button>

            {isManager && (
              <button
                onClick={handleOpenNewWorker}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-primary text-white text-xs font-semibold rounded-xl hover:bg-primary/90 shadow-xs transition-colors"
              >
                <Plus className="h-4 w-4" />
                Register Worker
              </button>
            )}
          </div>
        }
      />

      {/* Date & Shift Control Bar */}
      <div className="bg-surface rounded-2xl p-4 border border-outline-variant shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
                Muster Date
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={e => setSelectedDate(e.target.value)}
                className="px-3 py-1.5 text-sm font-semibold border border-outline-variant rounded-lg bg-surface text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-outline mb-1">
                Operating Shift
              </label>
              <select
                value={selectedShift}
                onChange={e => setSelectedShift(e.target.value as any)}
                className="px-3 py-1.5 text-sm font-semibold border border-outline-variant rounded-lg bg-surface text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
              >
                <option value="General Shift (9 AM - 6 PM)">General Shift (9 AM - 6 PM)</option>
                <option value="Morning Shift (6 AM - 2 PM)">Morning Shift (6 AM - 2 PM)</option>
                <option value="Evening Shift (2 PM - 10 PM)">Evening Shift (2 PM - 10 PM)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2 sm:pt-0">
            <button
              onClick={() => handleMarkAll('present')}
              className="px-3 py-1.5 bg-emerald-600/10 text-emerald-700 border border-emerald-300 text-xs font-semibold rounded-lg hover:bg-emerald-600/20 transition-colors"
            >
              Mark All Present
            </button>
            <button
              onClick={() => handleMarkAll('absent')}
              className="px-3 py-1.5 bg-red-600/10 text-red-700 border border-red-300 text-xs font-semibold rounded-lg hover:bg-red-600/20 transition-colors"
            >
              Reset / Mark Absent
            </button>
            <button
              onClick={() => setIsPrintModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors shadow-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Muster
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Workforce Present"
          numericValue={metrics.present}
          category="Workforce"
          subtitle={`${metrics.attendancePct}% Attendance Rate`}
          suffix={` / ${metrics.totalWorkers}`}
          icon={Users}
          color="blue"
        />
        <KpiCard
          title="Overtime (OT) Logged"
          numericValue={metrics.totalOtHours}
          category="Overtime"
          subtitle="Extra Plant Production Hours"
          suffix=" Hours"
          icon={Clock}
          color="amber"
        />
        <KpiCard
          title="Absentees Today"
          numericValue={metrics.absent}
          category="Absence"
          subtitle={metrics.halfDay > 0 ? `(${metrics.halfDay} Half Day Recorded)` : 'Zero Full Absenteeism'}
          suffix=" Workers"
          icon={UserX}
          color="red"
        />
        <KpiCard
          title="Estimated Daily Wage Bill"
          numericValue={metrics.totalWages}
          category="Payroll Accrual"
          subtitle="Base Wages + OT Disbursement"
          prefix="₹"
          icon={IndianRupee}
          color="green"
        />
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface rounded-xl p-4 border border-outline-variant shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-outline" />
            <input
              type="text"
              placeholder="Search by worker, mobile, ID..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
            />
          </div>

          <button
            onClick={handleExportCSV}
            title="Download Muster CSV"
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-outline-variant rounded-lg text-outline hover:text-on-surface hover:bg-surface-variant transition-colors shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
          {/* Labour Type Filter */}
          <select
            value={labourTypeFilter}
            onChange={e => setLabourTypeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-outline-variant bg-surface text-on-surface focus:outline-hidden"
          >
            <option value="all">All Labour Types</option>
            <option value="craftsmen">Craftsmen</option>
            <option value="general">General</option>
            <option value="security">Security Personnel</option>
            <option value="loader_unloader">Loader-Unloader</option>
          </select>

          {/* Skill Filter */}
          <select
            value={skillFilter}
            onChange={e => setSkillFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-outline-variant bg-surface text-on-surface focus:outline-hidden"
          >
            <option value="all">All Skills</option>
            <option value="highly">Highly Skilled</option>
            <option value="semi">Semi-Skilled</option>
            <option value="unskilled">Unskilled</option>
          </select>
        </div>
      </div>

      {/* Muster Table */}
      {filteredMuster.length === 0 ? (
        <EmptyState
          title="No Workers Found"
          description="Add factory workers to start recording daily attendance muster."
          icon={UserCheck}
          action={{
            label: 'Add Factory Worker',
            onClick: handleOpenNewWorker,
          }}
        />
      ) : (
        <div className="bg-surface rounded-xl border border-outline-variant shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-surface-variant/40 text-xs uppercase font-semibold text-outline border-b border-outline-variant">
                <tr>
                  <th className="px-4 py-3">Worker Details</th>
                  <th className="px-4 py-3 text-right">Daily Rate</th>
                  <th className="px-4 py-3 text-center">Attendance Status</th>
                  <th className="px-4 py-3 text-center">Overtime (OT)</th>
                  <th className="px-4 py-3 text-right">Earned Today</th>
                  <th className="px-4 py-3">Task / Production Notes</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {filteredMuster.map(rec => {
                  const workerObj = workers.find(w => w.id === rec.worker_id)
                  const lType = workerObj?.labour_type || 'general'
                  const sLevel = workerObj?.skill_level || 'semi'
                  const hasPhoto = !!workerObj?.govt_id?.scanned_id_photo

                  return (
                    <tr key={rec.id} className="hover:bg-surface-variant/20 transition-colors">
                      {/* Worker Details (Name, Phone, Labour Type, Skill, Govt ID) */}
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-start gap-3">
                          {/* Photo Thumbnail or Avatar */}
                          {hasPhoto ? (
                            <img
                              src={workerObj!.govt_id!.scanned_id_photo}
                              alt="ID"
                              onClick={() => {
                                setPreviewPhoto({
                                  url: workerObj!.govt_id!.scanned_id_photo!,
                                  title: `${rec.worker_name} — Scanned ${workerObj?.govt_id?.id_type}`,
                                  idType: workerObj?.govt_id?.id_type,
                                  idNumber: workerObj?.govt_id?.id_number,
                                  workerName: rec.worker_name,
                                  phone: workerObj?.phone,
                                  address: workerObj?.address
                                })
                              }}
                              className="h-10 w-10 rounded-lg object-cover border border-outline-variant shrink-0 cursor-pointer hover:scale-105 transition-transform shadow-2xs"
                              title="Click to view Scanned ID"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 font-bold text-xs uppercase">
                              {rec.worker_name.slice(0, 2)}
                            </div>
                          )}

                          <div className="min-w-0">
                            <div className="font-semibold text-on-surface flex items-center gap-2 flex-wrap">
                              <span>{rec.worker_name}</span>
                              {workerObj?.phone && (
                                <span className="text-xs text-outline font-mono flex items-center gap-1 font-normal">
                                  <Phone className="h-3 w-3" />
                                  {workerObj.phone}
                                </span>
                              )}
                            </div>

                            {/* Tags: Labour Type & Skill Level */}
                            <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                              {/* Labour Type Pill */}
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                  lType === 'craftsmen'
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : lType === 'security'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : lType === 'loader_unloader'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                {LABOUR_TYPE_LABELS[lType] || lType}
                              </span>

                              {/* Skill Level Pill */}
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-variant text-outline">
                                {SKILL_LEVEL_LABELS[sLevel] || sLevel}
                              </span>

                              {/* Govt ID */}
                              {workerObj?.govt_id?.id_number && (
                                <span
                                  onClick={() => {
                                    if (hasPhoto) {
                                      setPreviewPhoto({
                                        url: workerObj!.govt_id!.scanned_id_photo!,
                                        title: `${rec.worker_name} — Scanned ${workerObj.govt_id?.id_type}`,
                                        idType: workerObj.govt_id?.id_type,
                                        idNumber: workerObj.govt_id?.id_number,
                                        workerName: rec.worker_name,
                                        phone: workerObj.phone,
                                        address: workerObj.address
                                      })
                                    } else {
                                      handleEditWorker(workerObj!)
                                    }
                                  }}
                                  className={`text-[10px] font-mono px-2 py-0.5 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
                                    hasPhoto
                                      ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                      : 'bg-background text-outline border-outline-variant hover:bg-surface-variant'
                                  }`}
                                  title={hasPhoto ? 'Click to view scanned ID' : 'Click to attach scanned photo'}
                                >
                                  <CreditCard className="h-3 w-3" />
                                  <span>{workerObj.govt_id.id_type}: {workerObj.govt_id.id_number}</span>
                                  {hasPhoto && <Eye className="h-3 w-3 ml-0.5" />}
                                </span>
                              )}
                            </div>

                            {/* Address */}
                            {workerObj?.address && (
                              <p className="text-[11px] text-outline mt-1 flex items-center gap-1 line-clamp-1">
                                <MapPin className="h-3 w-3 shrink-0" />
                                {workerObj.address}
                              </p>
                            )}

                            {/* Craftsmen Same Rate per Thickness Notice */}
                            {lType === 'craftsmen' && workerObj?.craftsmen_thickness_rate && (
                              <div className="text-[10px] font-medium text-indigo-600 mt-0.5 flex items-center gap-1">
                                <Award className="h-3 w-3 shrink-0" />
                                <span>Thickness Rate: 60mm: ₹{workerObj.craftsmen_thickness_rate.rate_60mm || 3.5} · 80mm: ₹{workerObj.craftsmen_thickness_rate.rate_80mm || 4.5} · 100mm: ₹{workerObj.craftsmen_thickness_rate.rate_100mm || 5.5}/sq.ft</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Daily Rate */}
                      <td className="px-4 py-3 align-top text-right font-mono text-outline">
                        ₹{rec.daily_wage}
                        <span className="block text-[10px] text-outline">
                          OT: ₹{workerObj?.hourly_ot_rate || 90}/h
                        </span>
                      </td>

                      {/* Attendance Status */}
                      <td className="px-4 py-3 align-top text-center">
                        <div className="inline-flex rounded-lg border border-outline-variant overflow-hidden">
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.worker_id, { status: 'present' })}
                            className={`px-3 py-1 text-xs font-bold transition-colors ${
                              rec.status === 'present'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-surface text-outline hover:text-on-surface hover:bg-surface-variant'
                            }`}
                          >
                            P
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.worker_id, { status: 'half_day' })}
                            className={`px-3 py-1 text-xs font-bold transition-colors border-x border-outline-variant ${
                              rec.status === 'half_day'
                                ? 'bg-amber-500 text-white'
                                : 'bg-surface text-outline hover:text-on-surface hover:bg-surface-variant'
                            }`}
                          >
                            HD
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateRecord(rec.worker_id, { status: 'absent' })}
                            className={`px-3 py-1 text-xs font-bold transition-colors ${
                              rec.status === 'absent'
                                ? 'bg-red-600 text-white'
                                : 'bg-surface text-outline hover:text-on-surface hover:bg-surface-variant'
                            }`}
                          >
                            A
                          </button>
                        </div>
                        <div className="text-[10px] text-outline mt-0.5 capitalize">
                          {rec.status.replace('_', ' ')}
                        </div>
                      </td>

                      {/* Overtime (OT) */}
                      <td className="px-4 py-3 align-top text-center">
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            min="0"
                            max="12"
                            step="0.5"
                            value={rec.ot_hours || ''}
                            placeholder="0"
                            onChange={e => handleUpdateRecord(rec.worker_id, { ot_hours: parseFloat(e.target.value) || 0 })}
                            className="w-16 px-2 py-1 text-xs font-mono font-bold text-center border border-outline-variant rounded-md bg-surface text-on-surface focus:outline-hidden focus:ring-1 focus:ring-primary"
                          />
                          <span className="text-xs text-outline">hrs</span>
                        </div>
                        {rec.ot_hours > 0 && (
                          <span className="text-[10px] text-amber-700 font-mono mt-0.5 block">
                            +₹{rec.ot_amount}
                          </span>
                        )}
                      </td>

                      {/* Earned Today */}
                      <td className="px-4 py-3 align-top text-right font-mono">
                        <div className="font-bold text-on-surface text-sm">
                          ₹{rec.total_earned.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10px] text-outline">
                          {rec.status === 'present' ? 'Full Day' : rec.status === 'half_day' ? 'Half Day' : 'Unpaid'}
                        </div>
                      </td>

                      {/* Notes / Task */}
                      <td className="px-4 py-3 align-top">
                        <input
                          type="text"
                          placeholder="e.g. Operated Press #1 / Pallet Stacking"
                          value={rec.notes || ''}
                          onChange={e => handleUpdateRecord(rec.worker_id, { notes: e.target.value })}
                          className="w-full px-2.5 py-1 text-xs border border-outline-variant/60 rounded-md bg-surface text-on-surface focus:outline-hidden focus:ring-1 focus:ring-primary"
                        />
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3 align-top text-right">
                        {workerObj && (
                          <div className="flex items-center justify-end gap-1">
                            {/* View ID Photo Button */}
                            {hasPhoto ? (
                              <button
                                onClick={() =>
                                  setPreviewPhoto({
                                    url: workerObj.govt_id!.scanned_id_photo!,
                                    title: `${rec.worker_name} — Scanned ${workerObj.govt_id?.id_type}`,
                                    idType: workerObj.govt_id?.id_type,
                                    idNumber: workerObj.govt_id?.id_number,
                                    workerName: rec.worker_name,
                                    phone: workerObj.phone,
                                    address: workerObj.address
                                  })
                                }
                                title="View Scanned Govt ID Photo"
                                className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-md transition-colors"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            ) : (
                              <button
                                onClick={() => handleEditWorker(workerObj)}
                                title="Attach Scanned ID Document"
                                className="p-1.5 text-slate-400 hover:text-primary hover:bg-surface-variant rounded-md transition-colors"
                              >
                                <Camera className="h-4 w-4" />
                              </button>
                            )}

                            {/* Edit Worker Profile */}
                            <button
                              onClick={() => handleEditWorker(workerObj)}
                              title="Edit Worker Profile & Rates"
                              className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-variant rounded-md transition-colors"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Workforce Directory & ID Documents Gallery Modal */}
      {isRosterModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-surface rounded-2xl w-full max-w-5xl max-h-[90vh] shadow-2xl flex flex-col border border-outline-variant overflow-hidden">
            {/* Header */}
            <div className="p-6 border-b border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold">
                  <FileText className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-on-surface">
                    Factory Workforce Directory &amp; ID Records
                  </h2>
                  <p className="text-xs text-outline mt-0.5">
                    Browse all registered labourers, view scanned identity documents, verify ID cards &amp; wage rates
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsRosterModalOpen(false)}
                className="p-2 text-outline hover:text-on-surface hover:bg-surface-variant rounded-lg transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="p-4 bg-background border-b border-outline-variant flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-outline" />
                <input
                  type="text"
                  placeholder="Search by worker name, phone, ID number..."
                  value={rosterSearch}
                  onChange={e => setRosterSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="flex items-center gap-1.5 w-full sm:w-auto">
                <button
                  onClick={() => setRosterIdFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    rosterIdFilter === 'all'
                      ? 'bg-primary text-white'
                      : 'bg-surface text-outline hover:bg-surface-variant'
                  }`}
                >
                  All ({workers.length})
                </button>
                <button
                  onClick={() => setRosterIdFilter('with_photo')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                    rosterIdFilter === 'with_photo'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-surface text-outline hover:bg-surface-variant'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  ID Photo Attached ({workers.filter(w => !!w.govt_id?.scanned_id_photo).length})
                </button>
                <button
                  onClick={() => setRosterIdFilter('missing_photo')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 ${
                    rosterIdFilter === 'missing_photo'
                      ? 'bg-amber-600 text-white'
                      : 'bg-surface text-outline hover:bg-surface-variant'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  Pending ID Photo ({workers.filter(w => !w.govt_id?.scanned_id_photo).length})
                </button>
              </div>
            </div>

            {/* Grid of Worker ID Cards */}
            <div className="flex-1 overflow-y-auto p-6">
              {filteredRoster.length === 0 ? (
                <div className="text-center py-12 text-outline">
                  <p className="text-sm font-semibold">No workers match your filter</p>
                  <p className="text-xs mt-1">Try searching for a different name or changing the ID photo filter.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredRoster.map(w => {
                    const lType = w.labour_type || 'general'
                    const sLevel = w.skill_level || 'semi'
                    const hasPhoto = !!w.govt_id?.scanned_id_photo

                    return (
                      <div
                        key={w.id}
                        className="bg-surface rounded-2xl border border-outline-variant p-4.5 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
                      >
                        <div>
                          {/* Worker Top Row */}
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <h3 className="font-bold text-on-surface text-sm">{w.name}</h3>
                                <span className="font-mono text-[10px] text-outline font-semibold">
                                  {w.worker_code}
                                </span>
                              </div>
                              {w.phone && (
                                <p className="text-xs text-outline font-mono mt-0.5 flex items-center gap-1">
                                  <Phone className="h-3 w-3" />
                                  {w.phone}
                                </p>
                              )}
                            </div>

                            <button
                              onClick={() => {
                                setIsRosterModalOpen(false)
                                handleEditWorker(w)
                              }}
                              className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-variant rounded-lg transition-colors"
                              title="Edit Worker Profile"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          {/* Pills */}
                          <div className="flex flex-wrap items-center gap-1.5 mb-3">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                lType === 'craftsmen'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : lType === 'security'
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : lType === 'loader_unloader'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {LABOUR_TYPE_LABELS[lType] || lType}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-variant text-outline">
                              {SKILL_LEVEL_LABELS[sLevel] || sLevel}
                            </span>
                            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                              ₹{w.daily_wage_rate}/day
                            </span>
                          </div>

                          {/* Address */}
                          {w.address && (
                            <p className="text-[11px] text-outline flex items-center gap-1 mb-3 line-clamp-1">
                              <MapPin className="h-3 w-3 shrink-0" />
                              {w.address}
                            </p>
                          )}

                          {/* Govt ID & Scanned Photo Preview */}
                          <div className="p-3 bg-surface-variant/20 rounded-xl border border-outline-variant space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-outline font-medium flex items-center gap-1">
                                <CreditCard className="h-3.5 w-3.5" />
                                {w.govt_id?.id_type || 'Aadhaar Card'}
                              </span>
                              <span className="font-mono font-semibold text-on-surface">
                                {w.govt_id?.id_number || w.aadhaar_last4 || 'Not entered'}
                              </span>
                            </div>

                            {/* Scanned ID Thumbnail & Action */}
                            {hasPhoto ? (
                              <div
                                onClick={() =>
                                  setPreviewPhoto({
                                    url: w.govt_id!.scanned_id_photo!,
                                    title: `${w.name} — Scanned ${w.govt_id?.id_type}`,
                                    idType: w.govt_id?.id_type,
                                    idNumber: w.govt_id?.id_number,
                                    workerName: w.name,
                                    phone: w.phone,
                                    address: w.address
                                  })
                                }
                                className="group/thumb relative h-24 w-full rounded-lg overflow-hidden border border-outline-variant cursor-pointer bg-black/5"
                              >
                                <img
                                  src={w.govt_id!.scanned_id_photo}
                                  alt="ID Document"
                                  className="h-full w-full object-cover group-hover/thumb:scale-105 transition-transform"
                                />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1.5">
                                  <Eye className="h-4 w-4" />
                                  <span>View Full ID Document</span>
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => {
                                  setIsRosterModalOpen(false)
                                  handleEditWorker(w)
                                }}
                                className="w-full py-3 border border-dashed border-outline-variant rounded-lg text-xs text-outline hover:text-primary hover:border-primary hover:bg-primary/5 transition-all flex items-center justify-center gap-1.5"
                              >
                                <Camera className="h-3.5 w-3.5" />
                                <span>No Photo Attached — Upload ID</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Bottom Actions */}
                        {hasPhoto && (
                          <div className="flex items-center gap-2 pt-1 border-t border-outline-variant/60">
                            <button
                              onClick={() =>
                                setPreviewPhoto({
                                  url: w.govt_id!.scanned_id_photo!,
                                  title: `${w.name} — Scanned ${w.govt_id?.id_type}`,
                                  idType: w.govt_id?.id_type,
                                  idNumber: w.govt_id?.id_number,
                                  workerName: w.name,
                                  phone: w.phone,
                                  address: w.address
                                })
                              }
                              className="flex-1 py-1.5 bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View Scanned ID
                            </button>
                            <a
                              href={w.govt_id!.scanned_id_photo}
                              download={`${w.name.replace(/\s+/g, '_')}_${w.govt_id?.id_type || 'ID'}.png`}
                              className="p-1.5 border border-outline-variant hover:bg-surface-variant rounded-lg text-outline hover:text-on-surface transition-colors"
                              title="Download Scanned ID Copy"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <p className="text-xs text-outline">
                Showing {filteredRoster.length} of {workers.length} workers in factory register
              </p>
              <button
                onClick={() => setIsRosterModalOpen(false)}
                className="px-4 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors"
              >
                Close Directory
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Worker Drawer Modal (NO DEPARTMENT) */}
      {isWorkerModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex justify-end z-50">
          <div className="bg-surface w-full max-w-lg h-full shadow-2xl flex flex-col overflow-hidden border-l border-outline-variant animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <div>
                <h2 className="text-lg font-bold text-on-surface flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-primary" />
                  {editingWorker ? `Edit Worker: ${editingWorker.name}` : 'Register Factory Worker'}
                </h2>
                <p className="text-xs text-outline mt-0.5">
                  Worker personal information, skill, labour category &amp; identity verification
                </p>
              </div>
              <button
                onClick={() => {
                  setIsWorkerModalOpen(false)
                  setEditingWorker(null)
                }}
                className="p-1.5 text-outline hover:text-on-surface hover:bg-surface-variant rounded-lg transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {/* Worker Full Name */}
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Worker Full Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ramesh Mondal / Subhasish Ghosh"
                  value={workerName}
                  onChange={e => setWorkerName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                />
              </div>

              {/* Mobile Phone & Address */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="tel"
                    placeholder="e.g. 9832104561"
                    value={workerPhone}
                    onChange={e => setWorkerPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Address / Village
                  </label>
                  <input
                    type="text"
                    placeholder="Village, PO, District..."
                    value={workerAddress}
                    onChange={e => setWorkerAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>

              {/* Labour Type & Skill Level (NO DEPARTMENT) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Labour Type *
                  </label>
                  <select
                    value={workerLabourType}
                    onChange={e => setWorkerLabourType(e.target.value as LabourType)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-medium"
                  >
                    <option value="craftsmen">Craftsmen</option>
                    <option value="general">General</option>
                    <option value="security">Security Personnel</option>
                    <option value="loader_unloader">Loader-Unloader</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Skill Level *
                  </label>
                  <select
                    value={workerSkill}
                    onChange={e => setWorkerSkill(e.target.value as WorkerSkill)}
                    className="w-full px-3 py-2 text-sm border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-medium"
                  >
                    <option value="unskilled">Unskilled</option>
                    <option value="semi">Semi-Skilled</option>
                    <option value="highly">Highly Skilled</option>
                  </select>
                </div>
              </div>

              {/* Government ID Section */}
              <div className="p-4 bg-surface-variant/20 rounded-xl border border-outline-variant space-y-3">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-primary" />
                  <span className="text-xs font-bold text-on-surface uppercase tracking-wide">
                    Government ID Verification
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-on-surface mb-1">
                      ID Type
                    </label>
                    <select
                      value={workerGovtIdType}
                      onChange={e => setWorkerGovtIdType(e.target.value as GovtIdType)}
                      className="w-full px-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-medium"
                    >
                      {GOVT_ID_TYPES.map(type => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-on-surface mb-1">
                      ID Number
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 7821 4452 4120"
                      value={workerGovtIdNumber}
                      onChange={e => setWorkerGovtIdNumber(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-outline-variant rounded-lg bg-surface focus:outline-hidden focus:ring-2 focus:ring-primary font-mono"
                    />
                  </div>
                </div>

                {/* Scanned ID Photo */}
                <div>
                  <label className="block text-xs font-medium text-on-surface mb-1 flex items-center justify-between">
                    <span>Scanned ID Document / Photo</span>
                    {workerGovtPhoto && (
                      <button
                        type="button"
                        onClick={() => setWorkerGovtPhoto('')}
                        className="text-[11px] text-rose-600 hover:underline"
                      >
                        Remove Photo
                      </button>
                    )}
                  </label>

                  {workerGovtPhoto ? (
                    <div className="flex items-center gap-3 p-2 bg-background rounded-lg border border-outline-variant">
                      <img
                        src={workerGovtPhoto}
                        alt="Scanned ID"
                        onClick={() =>
                          setPreviewPhoto({
                            url: workerGovtPhoto,
                            title: `Scanned ${workerGovtIdType}`
                          })
                        }
                        className="h-14 w-20 object-cover rounded-md border border-outline-variant shadow-xs cursor-pointer hover:opacity-90"
                      />
                      <div>
                        <p className="text-xs font-semibold text-on-surface">Photo Attached</p>
                        <p className="text-[11px] text-outline">Click thumbnail to view full image</p>
                      </div>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center p-3.5 border-2 border-dashed border-outline-variant rounded-xl cursor-pointer hover:border-primary hover:bg-primary/5 transition-all text-center">
                      <Camera className="h-5 w-5 text-outline mb-1" />
                      <span className="text-xs font-semibold text-primary">Upload Scanned ID Photo</span>
                      <span className="text-[10px] text-outline">PNG or JPG up to 2MB</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Craftsmen: Same Rate per Thickness Box */}
              {workerLabourType === 'craftsmen' && (
                <div className="p-4 bg-indigo-50/70 rounded-xl border border-indigo-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Award className="h-4 w-4 text-indigo-700" />
                      <span className="text-xs font-bold text-indigo-900 uppercase tracking-wide">
                        Craftsmen: Same Rate per Thickness
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 bg-indigo-100 text-indigo-800 rounded-full border border-indigo-200">
                      Uniform Piece Rate
                    </span>
                  </div>
                  <p className="text-xs text-indigo-700">
                    Standard uniform piece-rate per paver block thickness for all craftsmen.
                  </p>

                  <div className="grid grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                        60mm (₹/sq.ft)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={craftsmenRate60}
                        onChange={e => setCraftsmenRate60(parseFloat(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-indigo-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                        80mm (₹/sq.ft)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={craftsmenRate80}
                        onChange={e => setCraftsmenRate80(parseFloat(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-indigo-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                        100mm (₹/sq.ft)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={craftsmenRate100}
                        onChange={e => setCraftsmenRate100(parseFloat(e.target.value) || 0)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono font-bold border border-indigo-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Wage & Overtime Rates */}
              <div className="grid grid-cols-2 gap-4 p-4 bg-surface-variant/30 rounded-xl border border-outline-variant/60">
                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Daily Base Wage Rate (₹) *
                  </label>
                  <input
                    type="number"
                    min="100"
                    step="50"
                    value={workerWage}
                    onChange={e => setWorkerWage(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-outline-variant rounded-lg bg-surface text-on-surface focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-[10px] text-outline mt-0.5 block">Full 8-hour shift rate</span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-on-surface mb-1">
                    Hourly Overtime Rate (₹/hr) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={workerOtRate}
                    onChange={e => setWorkerOtRate(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-outline-variant rounded-lg bg-surface text-amber-700 focus:outline-hidden focus:ring-2 focus:ring-primary"
                  />
                  <span className="text-[10px] text-outline mt-0.5 block">Hourly compensation</span>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-outline-variant flex items-center justify-between bg-surface-variant/30">
              <button
                type="button"
                onClick={() => {
                  setIsWorkerModalOpen(false)
                  setEditingWorker(null)
                }}
                className="px-4 py-2 border border-outline-variant rounded-lg text-sm font-medium text-outline hover:text-on-surface transition-colors"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSaveWorker}
                className="flex items-center gap-2 px-5 py-2 bg-primary text-white text-sm font-semibold rounded-lg hover:bg-primary/90 transition-colors shadow-xs"
              >
                <CheckCircle2 className="h-4 w-4" />
                {editingWorker ? 'Update Worker' : 'Save to Muster'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scanned ID Lightbox / Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-xl w-full overflow-hidden shadow-2xl p-5 space-y-4"
            onClick={e => e.stopPropagation()}
          >
            {/* Header info */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-bold text-base text-slate-900">{previewPhoto.title}</h3>
                {previewPhoto.idNumber && (
                  <p className="text-xs font-mono text-slate-500 mt-0.5">
                    {previewPhoto.idType}: <span className="font-bold text-slate-800">{previewPhoto.idNumber}</span>
                  </p>
                )}
                {previewPhoto.address && (
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {previewPhoto.address}
                  </p>
                )}
              </div>
              <button
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Document Image */}
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center max-h-[65vh]">
              <img
                src={previewPhoto.url}
                alt="Government ID"
                className="max-h-[60vh] w-auto object-contain"
              />
            </div>

            {/* Footer Actions */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">Government Identity Record</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewPhoto.url}
                  download={`${(previewPhoto.workerName || 'Labour').replace(/\s+/g, '_')}_ID.png`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors border border-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Copy
                </a>
                <button
                  onClick={() => setPreviewPhoto(null)}
                  className="px-4 py-1.5 bg-primary text-white text-xs font-semibold rounded-lg hover:bg-primary/90 transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Daily Muster Print Modal */}
      {isPrintModalOpen && (
        <DailyMusterPrintModal
          date={selectedDate}
          shift={selectedShift}
          records={filteredMuster}
          onClose={() => setIsPrintModalOpen(false)}
        />
      )}
    </div>
  )
}
