import type { ExpenseRecord, ExpenseType } from '../types/finance.types.ts'

// Older vouchers only recorded the GST amount.
export function expenseType(expense: Pick<ExpenseRecord, 'expense_type' | 'gst_paid'>): ExpenseType {
  return expense.expense_type ?? (expense.gst_paid > 0 ? 'Registered' : 'Unregistered')
}

function positiveAmount(value: number) {
  const paise = Math.round(value * 100)
  return value > 0 && Number.isSafeInteger(paise) && paise / 100 === value
}

export function expenseError(type: ExpenseType, total: number, gst: number) {
  if (!positiveAmount(total)) return 'Enter a positive total with up to two decimal places.'
  if (type === 'Registered' && (!positiveAmount(gst) || gst >= total)) {
    return 'Enter the GST included in the total. It must be positive and less than the amount paid.'
  }
}
