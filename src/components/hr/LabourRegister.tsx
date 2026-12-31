import { PrintLogo } from '@/components/print/PrintBrand'
import { pdfLogo } from '@/components/print/pdfLogo'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, Printer } from 'lucide-react'
import toast from 'react-hot-toast'
import { useCompany } from '@/contexts/CompanyContext'
import { sizes } from '@/lib/wages'
import type { Worker } from '@/types/hr.types'

const columns = ['Worker / code', 'Phone / address', 'Category / skill', 'Joined / status', 'Daily (INR)', 'OT / hr (INR)', 'ID / last four', 'Piece rates\n(INR/block)']
const widths = [15, 20, 15, 11, 8, 8, 12, 11]
const money = (value?: number) => value == null ? '-' : value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const lines = (...values: (string | undefined)[]) => values.filter(Boolean).join('\n') || '-'

function registerRow(w: Worker, category: string, skill: string) {
  const id = (w.govt_id?.id_number || w.aadhaar_last4 || '').replace(/[\s-]/g, '')
  const piecework = w.labour_type === 'craftsmen'
  return [
    lines(w.name, w.worker_code),
    lines(w.phone, w.address),
    lines(category, skill, w.department),
    lines(w.joined_date?.split('-').reverse().join('/'), w.is_active === false ? 'Inactive' : 'Active'),
    piecework ? '-' : money(w.daily_wage_rate),
    piecework ? '-' : money(w.hourly_ot_rate),
    lines(w.govt_id?.id_type || (id ? 'Aadhaar Card' : undefined),
      id ? '**** ' + id.slice(-4) : 'No number', w.govt_id?.scanned_id_photo ? 'Scan on file' : 'Scan pending'),
    !piecework ? '-' : !w.piece_rates ? 'Set rates' : lines(...sizes.map(size =>
      w.piece_rates?.[size] ? `${size} mm   ${money(w.piece_rates[size])}` : undefined)),
  ]
}

interface Props {
  workers: Worker[]
  total: number
  categories: Record<string, string>
  skills: Record<string, string>
}

export function LabourRegister({ workers, total, categories, skills }: Props) {
  const { company } = useCompany()
  const [busy, setBusy] = useState(false)
  const name = company.name.toUpperCase()
  const date = new Date()
  const stamp = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  const file = 'Labour_Register_' + stamp.replaceAll(' ', '_')
  const rows = workers.map(w => registerRow(w, categories[w.labour_type || 'general'], skills[w.skill_level || 'semi']))
  const scans = workers.filter(w => w.govt_id?.scanned_id_photo).length
  const summary = `${rows.length} of ${total} workers    |    ${scans} ID scans on file    |    ${rows.length - scans} pending`
  const signatures = ['Prepared by', 'Checked by', 'Authorised signatory']
  // Browser printing supports local scripts that the built-in PDF fonts cannot render.
  const nativeOnly = /[^\x20-\x7e\n\r]/.test(name + rows.flat().join(''))

  function print() {
    const original = document.title
    document.title = file
    try { window.print() } finally { document.title = original }
  }

  async function download() {
    setBusy(true)
    try {
      const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
      const doc = new jsPDF({ orientation: 'landscape', format: 'a4', compress: true })
      doc.setProperties({ title: 'Labour register - ' + name })
      const logo = await pdfLogo(company.logo_url)
      const right = 285
      autoTable(doc, {
        head: [columns], body: rows, theme: 'grid',
        margin: { top: 34, left: 12, right: 12, bottom: 37 },
        rowPageBreak: 'avoid',
        styles: { fontSize: 8.5, textColor: '#111111', cellPadding: 1.25, valign: 'middle',
          lineColor: '#222222', lineWidth: 0.18 },
        headStyles: { fillColor: '#f3f3f3', textColor: '#111111', fontSize: 8 },
        columnStyles: Object.fromEntries(widths.map((width, i) => [i, {
          cellWidth: 273 * width / 100, halign: i === 4 || i === 5 ? 'right' : 'left',
          fontStyle: i === 0 ? 'bold' : 'normal',
        }])),
      })
      const pages = doc.getNumberOfPages()
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page)
        doc.addImage(logo, 'PNG', 12, 6, 21, 14, 'brand')
        doc.setTextColor('#111111').setFont('helvetica', 'bold').setFontSize(16)
        doc.text(name, 37, 15, { maxWidth: 155 })
        doc.setFontSize(13).text('LABOUR REGISTER', right, 16, { align: 'right' })
        doc.setFont('helvetica', 'normal').setFontSize(9.5)
        doc.text(summary, 12, 26)
        doc.text(stamp, right, 26, { align: 'right' })
        doc.setDrawColor('#222222').setFontSize(9)
        signatures.forEach((label, i) => {
          const x = 12 + i * 106
          doc.line(x, 185, x + 61, 185)
          doc.text(label, x, 190)
        })
        doc.line(12, 195, right, 195)
        doc.setFontSize(8).text('CONFIDENTIAL    /    Internal use only', 12, 201)
        doc.text(`Page ${page} of ${pages}`, right, 201, { align: 'right' })
      }
      doc.save(file + '.pdf')
    } catch {
      toast.error('PDF download failed. Choose Print and select Save as PDF.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" disabled={!rows.length} onClick={print}
        className="inline-flex items-center gap-2 rounded-lg border border-outline-variant px-3 py-2 text-xs font-semibold hover:bg-background disabled:opacity-50">
        <Printer size={16} /> {nativeOnly ? 'Print / Save as PDF' : 'Print'}
      </button>
      {!nativeOnly && (
        <button type="button" disabled={!rows.length || busy} onClick={download}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50">
          <Download size={16} /> {busy ? 'Preparing…' : 'Download PDF'}
        </button>
      )}
      {createPortal(
        <section id="labour-register" className="hidden">
          <style>{`
            @media print {
              @page { size: A4 landscape; margin: 12mm;
                @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8pt Arial; }
                @bottom-left { content: "CONFIDENTIAL    /    Internal use only"; font: 8pt Arial; }
              }
              html, body { display:block!important; height:auto!important; overflow:visible!important; background:white!important; margin:0!important; }
              body > :not(#labour-register) { display:none!important }
              #labour-register { display:block!important; font:8pt/1.12 Arial,sans-serif; color:#111; }
              #labour-register table { width:100%; table-layout:fixed; border-collapse:collapse; }
              #labour-register tr, #labour-register footer { break-inside:avoid; }
              #labour-register td, #labour-register th { padding:1mm; white-space:pre-line; overflow-wrap:anywhere; border:0.2mm solid #222; text-align:left; }
              #labour-register th { font-size:8pt; background:#f3f3f3; }
              #labour-register thead tr:first-child td, #labour-register tfoot td { border:none; padding:0; }
              #labour-register tbody td:first-child { font-weight:bold; }
              #labour-register td:nth-child(5), #labour-register td:nth-child(6) { text-align:right; }
              #labour-register header, #labour-register footer { display:flex; justify-content:space-between; gap:5mm; }
              #labour-register header { font-size:14pt; align-items:center; margin-bottom:1mm; }
              #labour-register footer { padding-top:8mm; }
              #labour-register footer span { border-top:0.2mm solid; padding-top:2mm; width:60mm; }
            }
          `}</style>
          <table>
            <colgroup>{widths.map((width, i) => <col key={i} style={{ width: width + '%' }} />)}</colgroup>
            <thead>
              <tr><td colSpan={columns.length}>
                <header><PrintLogo /><strong className="mr-auto">{name}</strong><strong>LABOUR REGISTER</strong></header>
                <div className="flex justify-between"><span>{summary}</span><span>{stamp}</span></div>
              </td></tr>
              <tr>{columns.map(c => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>{rows.map((row, i) => <tr key={workers[i].id}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
            <tfoot><tr><td colSpan={columns.length}>
              <footer>{signatures.map(label => <span key={label}>{label}</span>)}</footer>
            </td></tr></tfoot>
          </table>
        </section>, document.body,
      )}
    </>
  )
}
