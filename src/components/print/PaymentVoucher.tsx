import { amountInWords, formatCurrency, formatDate } from '@/lib/formatters'
import type { Payment } from '@/types/database.types'
import { Letterhead } from './PrintBrand'

export function PaymentVoucher({ payment, bill }: { payment: Payment; bill?: string }) {
  const outgoing = payment.party_type === 'supplier'
  const party = outgoing ? payment.supplier : payment.customer
  return (
    <section data-paper="voucher" className="hidden">
      <Letterhead compact title={outgoing ? 'Payment Made' : 'Payment Received'} copy={payment.status.toUpperCase()} />
      <div className="voucher-parties">
        <div>
          <b>{outgoing ? 'Supplier' : 'Customer'} details</b>
          <div>{party?.name || '—'}</div>
          {party?.city && <div>{party.city}</div>}
          {party?.phone && <div>Phone　{party.phone}</div>}
          {party?.gstin && <div>GSTIN　{party.gstin}</div>}
        </div>
        <div>
          <div><b>Voucher no.</b>　{payment.payment_number}</div>
          <div><b>Date</b>　{formatDate(payment.date)}</div>
          {bill && <div>{payment.purchase_invoice_id ? 'Against invoice　' : ''}{bill}</div>}
        </div>
      </div>
      <table>
        <thead>
          <tr><th className="w-10">No.</th><th>Particulars</th><th className="w-40">Amount (₹)</th></tr>
        </thead>
        <tbody>
          <tr className="align-top">
            <td className="text-center">1</td>
            <td>
              <b>Account</b>
              <div className="ml-4 uppercase">{party?.name || '—'}</div>
              {payment.notes && <p className="mt-2 whitespace-pre-line"><b>Remarks</b><br />{payment.notes}</p>}
              <div className="mt-2 capitalize"><b>Through</b><br />{payment.mode.replaceAll('_', ' ')}</div>
              {payment.reference && <div>Reference　{payment.reference}</div>}
            </td>
            <td className="text-right">{formatCurrency(payment.amount)}</td>
          </tr>
        </tbody>
      </table>
      <footer>
        <div><b>Total in words</b><br />{amountInWords(payment.amount)}</div>
        <div className="flex justify-between"><b>Total</b><b>{formatCurrency(payment.amount)}</b></div>
        <div>Receiver’s signature</div>
        <div className="text-center">Authorised signatory</div>
      </footer>
    </section>
  )
}
