import type { DailyAttendanceRecord, Worker, ByThickness } from '../types/hr.types.ts'

export const sizes = [60, 80, 100] as const

export function validRate(value: number | undefined): value is number {
  return value != null && value > 0 && Number.isSafeInteger(Math.round(value * 100))
    && Math.round(value * 100) / 100 === value
}

export function pieceCount(row: DailyAttendanceRecord) {
  return row.status === 'absent' ? 0 : sizes.reduce((n, size) => n + (row.pieces?.[size] ?? 0), 0)
}

export function updateWages(row: DailyAttendanceRecord, worker: Worker, updates: Partial<DailyAttendanceRecord>) {
  const next = { ...row, ...updates }
  if (next.pieces) {
    const rates: ByThickness = {}
    let paise = 0
    for (const size of sizes) {
      const count = next.pieces[size] ?? 0
      if (count === 0) continue
      const rate = row.piece_rates?.[size] ?? worker.piece_rates?.[size]
      if (!Number.isSafeInteger(count) || count < 0) throw new Error('Enter a whole number of pieces.')
      if (!validRate(rate)) throw new Error(`Set the ${size} mm piece rate first.`)
      // Keep the agreed price with counted output, independently of later profile changes.
      rates[size] = rate
      paise += count * Math.round(rate * 100)
      if (!Number.isSafeInteger(paise)) throw new Error('Piece total is too large.')
    }
    return { ...next, labour_type: 'craftsmen' as const, piece_rates: rates, daily_wage: 0,
      ot_hours: 0, ot_amount: 0, total_earned: next.status === 'absent' ? 0 : paise / 100 }
  }

  // Pre-piecework entries stay on their recorded daily basis until explicitly converted.
  if (updates.status === undefined && updates.ot_hours === undefined) return next
  const base = row.daily_wage
  const earned = next.status === 'present' ? base : next.status === 'half_day' ? Math.round(base / 2) : 0
  const ot = updates.ot_hours === undefined ? row.ot_amount : Math.round(next.ot_hours * worker.hourly_ot_rate)
  return { ...next, ot_amount: ot, total_earned: earned + ot }
}
