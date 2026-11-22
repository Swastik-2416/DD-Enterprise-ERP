import { CustomerReceiptsPage } from './CustomerReceiptsPage'
import { VendorPaymentsPage } from './VendorPaymentsPage'
import type { PaymentType } from '@/types/database.types'

export { CustomerReceiptsPage } from './CustomerReceiptsPage'
export { VendorPaymentsPage } from './VendorPaymentsPage'

interface PaymentsPageProps {
  defaultType?: PaymentType | 'all'
}

export function PaymentsPage({ defaultType = 'inward' }: PaymentsPageProps) {
  if (defaultType === 'outward') {
    return <VendorPaymentsPage />
  }
  return <CustomerReceiptsPage />
}
