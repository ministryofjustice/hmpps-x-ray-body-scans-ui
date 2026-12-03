import HmppsAuditClient, { type AuditEvent } from '../data/hmppsAuditClient'

export enum Page {
  SCAN_LIST = 'XRAY_BODY_SCAN_LIST',
  CREATE_SCAN = 'CREATE_XRAY_BODY_SCAN_FORM',
  CREATE_SCAN_SUCCESS = 'CREATE_XRAY_BODY_SCAN_CONFIRMATION',
  ADD_SCAN_CASE_NOTE = 'ADD_XRAY_BODY_SCAN_CASE_NOTE_FORM',
  VIEW_SCAN_CASE_NOTE = 'XRAY_BODY_SCAN_CASE_NOTE',
}

export interface PageViewEventDetails {
  who: string
  subjectId?: string
  subjectType?: string
  correlationId?: string
  details?: object
}

export default class AuditService {
  constructor(private readonly hmppsAuditClient: HmppsAuditClient) {}

  async logAuditEvent(event: AuditEvent) {
    await this.hmppsAuditClient.sendMessage(event)
  }

  async logPageView(page: Page, eventDetails: PageViewEventDetails) {
    const event: AuditEvent = {
      ...eventDetails,
      what: `VIEW_${page}`,
    }
    await this.hmppsAuditClient.sendMessage(event)
  }
}
