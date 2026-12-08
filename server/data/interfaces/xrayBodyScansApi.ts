import type { PageRequest } from './pagination'

export const justifications = ['INTELLIGENCE', 'REASONABLE_SUSPICION'] as const
export type Justification = (typeof justifications)[number]

export const outcomes = ['NEGATIVE', 'INCONCLUSIVE', 'POSITIVE'] as const
export type Outcome = (typeof outcomes)[number]

export interface ListScansRequest extends PageRequest<'scanDate'> {
  fromScanDate?: Temporal.PlainDate | undefined
  toScanDate?: Temporal.PlainDate | undefined
}

export interface CreateScanRequest extends Record<string, unknown> {
  scanDate: string
  prisonId: string
  justification: Justification
  outcome: Outcome
  createdBy: string
}

export interface UnifiedScanResponse {
  source: 'DPS' | 'NOMIS'
  id: string
  prisonerNumber: string
  scanDate: Temporal.PlainDate | null
}

export interface ScanResponse extends UnifiedScanResponse {
  source: 'DPS'
  id: string
  prisonerNumber: string
  prisonId: string
  scanDate: Temporal.PlainDate
  justification: Justification
  justificationDescription: string
  outcome: Outcome
  outcomeDescription: string
  caseNoteId: string | null
  mergedFromPrisonerNumber: string | null
  mergedAt: Temporal.PlainDateTime | null
  createdAt: Temporal.PlainDateTime
  createdBy: string
  lastModifiedAt: Temporal.PlainDateTime
  lastModifiedBy: string
}

export interface LegacyScanResponse extends UnifiedScanResponse {
  source: 'NOMIS'
  id: string
  prisonerNumber: string
  scanDate: Temporal.PlainDate | null
  scanDetails: string | null
}

export interface ScanSummaryRequest {
  includeLatestScan?: boolean
  includeAlerts?: boolean
}

export interface ScanSummaryResponse {
  prisonerNumber: string
  nomisCount: number
  dpsCount: number
  totalCount: number
  positiveCount: number
  negativeCount: number
  inconclusiveCount: number
  annualLimit: number
  remainingScans: number
  nearingScanLimit: boolean
  atScanLimit: boolean
  latestScan: ScanResponse | LegacyScanResponse | null
  relevantAlerts: AlertResponse[] | null
  fromScanDate: Temporal.PlainDate
  toScanDate: Temporal.PlainDate
}

export interface ScanSummaryResponseWithoutAlerts extends ScanSummaryResponse {
  relevantAlerts: null
}

export interface ScanSummaryResponseWithAlerts extends ScanSummaryResponse {
  relevantAlerts: AlertResponse[]
}

export interface AlertResponse {
  id: string
  type: string
  typeDescription: string
  code: string
  codeDescription: string
}

export interface CreateScanCaseNoteRequest extends Record<string, unknown> {
  text: string
  prisonId: string
}

export interface ScanCaseNoteResponse {
  id: string
  typeDescription: string
  subTypeDescription: string
  createdBy: string
  createdAt: Temporal.PlainDateTime
  occurredAt: Temporal.PlainDateTime
  text: string
  amendments: ScanCaseNoteAmendmentResponse[]
}

export interface ScanCaseNoteAmendmentResponse {
  text: string
  createdBy: string
  createdAt: Temporal.PlainDateTime
}
