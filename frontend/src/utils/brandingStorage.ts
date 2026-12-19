export interface ContractorBranding {
  companyName: string
  clientName: string
  projectManager: string
  supervisorName: string
  contractNumber: string
}

const STORAGE_KEY = 'ahsp_contractor_branding_v1'

export const DEFAULT_BRANDING: ContractorBranding = {
  companyName: 'PT Konstruksi Presisi Nusantara',
  clientName: 'Pemilik Proyek',
  projectManager: 'Ir. Budi Santoso',
  supervisorName: 'CV Konsultan Pengawas Mandiri',
  contractNumber: 'SPK/2026/001',
}

export function loadContractorBranding(): ContractorBranding {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...DEFAULT_BRANDING }
    const parsed = JSON.parse(raw) as Partial<ContractorBranding>
    return {
      companyName: parsed.companyName?.trim() || DEFAULT_BRANDING.companyName,
      clientName: parsed.clientName?.trim() || DEFAULT_BRANDING.clientName,
      projectManager: parsed.projectManager?.trim() || DEFAULT_BRANDING.projectManager,
      supervisorName: parsed.supervisorName?.trim() || DEFAULT_BRANDING.supervisorName,
      contractNumber: parsed.contractNumber?.trim() || DEFAULT_BRANDING.contractNumber,
    }
  } catch {
    return { ...DEFAULT_BRANDING }
  }
}

export function saveContractorBranding(partial: Partial<ContractorBranding>): ContractorBranding {
  const current = loadContractorBranding()
  const next: ContractorBranding = {
    companyName: partial.companyName?.trim() || current.companyName,
    clientName: partial.clientName?.trim() || current.clientName,
    projectManager: partial.projectManager?.trim() || current.projectManager,
    supervisorName: partial.supervisorName?.trim() || current.supervisorName,
    contractNumber: partial.contractNumber?.trim() || current.contractNumber,
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore storage quota errors
  }
  return next
}
