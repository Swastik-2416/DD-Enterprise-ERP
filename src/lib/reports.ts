// Offset zero is April. Use UTC throughout to avoid shifting the date at midnight.
export function fiscalRange(year: number, offset: number, months: number) {
  return [
    new Date(Date.UTC(year, 3 + offset, 1)).toISOString().slice(0, 10),
    new Date(Date.UTC(year, 3 + offset + months, 0)).toISOString().slice(0, 10),
  ]
}

type CsvRow = (string | number | null | undefined)[]

export function csvText(rows: CsvRow[]) {
  return rows.map(row => row.map(value => {
    if (typeof value === 'number') return String(value)
    const text = (value ?? '').replace(/"/g, '""')
    return `"${/^\s*[=+@-]/.test(text) ? "'" : ''}${text}"`
  }).join(',')).join('\r\n')
}

export function downloadCsv(filename: string, rows: CsvRow[]) {
  const blob = new Blob(['\uFEFF', csvText(rows)], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
