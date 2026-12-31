import { useCompany } from '@/contexts/CompanyContext'

export function PrintLogo() {
  const { company } = useCompany()
  return <img className="print-logo" src={company.logo_url || '/logo.png'} alt=""
    onError={event => {
      const img = event.currentTarget
      if (img.getAttribute('src') !== '/logo.png') img.src = '/logo.png'
    }} />
}

export function PrintBrand({ title, detail }: { title: string; detail?: string }) {
  const { company } = useCompany()
  return (
    <header className="print-brand">
      <PrintLogo />
      <div>
        <strong>{company.name.toUpperCase()}</strong>
        <div>{[company.address, company.city, company.pincode].filter(Boolean).join(', ')}</div>
        {company.gstin && <div>GSTIN {company.gstin}</div>}
      </div>
      <div className="text-right">
        <strong>{title}</strong>
        {detail && <div>{detail}</div>}
      </div>
    </header>
  )
}

export function Letterhead({ title, copy, compact = false }: {
  title: string; copy?: string; compact?: boolean
}) {
  const { company } = useCompany()
  return <>
    <header className={compact ? 'letterhead compact' : 'letterhead'}>
      <PrintLogo />
      <div>
        <h2>{company.name}</h2>
        <div>{company.address}</div>
        <div>{[company.city, company.state, company.pincode].filter(Boolean).join(', ')}</div>
        {!compact && company.udyam_reg && <div>UDYAM Registration No. {company.udyam_reg}</div>}
        {!compact && company.bis_license && <div>BIS Licence No. {company.bis_license}</div>}
      </div>
      <div className="text-right">
        {company.contact_person && <div><b>Name</b> {company.contact_person}</div>}
        {company.phone && <div><b>Phone</b> {company.phone}</div>}
        {company.email && <div><b>Email</b> {company.email}</div>}
        {company.website && <div><b>Website</b> {company.website.replace(/^https?:\/\//, '')}</div>}
      </div>
    </header>
    <div className="document-title">
      <span><b>GSTIN</b> {company.gstin}</span>
      <h1>{title}</h1>
      <b className="text-right">{copy}</b>
    </div>
  </>
}

export function Issuer() {
  const { company } = useCompany()
  return (
    <header className="issuer">
      <PrintLogo />
      <div>
        <h2>{company.name}</h2>
        <div>{company.address}</div>
        <div>{[company.city, company.state, company.pincode].filter(Boolean).join(', ')}</div>
        <div><b>GSTIN</b> {company.gstin}</div>
        {company.udyam_reg && <div>UDYAM Registration No. {company.udyam_reg}</div>}
        {company.bis_license && <div>BIS Licence No. {company.bis_license}</div>}
        {company.contact_person && <div><b>Name</b> {company.contact_person}</div>}
        {company.phone && <div><b>Phone</b> {company.phone}</div>}
        {company.email && <div><b>Email</b> {company.email}</div>}
        {company.website && <div><b>Website</b> {company.website.replace(/^https?:\/\//, '')}</div>}
      </div>
    </header>
  )
}
