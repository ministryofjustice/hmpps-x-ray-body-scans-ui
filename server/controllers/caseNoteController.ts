import type { Request, Response } from 'express'
import { NotFound } from 'http-errors'
import * as z from 'zod'
import logger from '../../logger'
import type { XrayBodyScansApiClient } from '../data/xrayBodyScansApiClient'
import type { CreateScanCaseNoteRequest, ScanResponse } from '../data/interfaces/xrayBodyScansApi'
import { type AddScanCaseNoteForm, addScanCaseNoteForm } from '../forms/addScanCaseNoteForm'
import type { ZodErrorTree } from '../forms/formErrors'
import type AuditService from '../services/auditService'
import { Page } from '../services/auditService'

export default class CaseNoteController {
  constructor(
    private readonly auditService: AuditService,
    private readonly xrayBodyScansApiClient: XrayBodyScansApiClient,
  ) {}

  async getScanCaseNote(req: Request, res: Response): Promise<void> {
    const { prisoner, scan } = res.locals
    const { username } = res.locals.user

    if (!this.scanHasCaseNote(scan)) {
      throw new NotFound()
    }
    const caseNote = await this.xrayBodyScansApiClient.getScanCaseNote(scan.id, username)
    if (!scan || !caseNote || scan.caseNoteId !== caseNote.id) {
      throw new NotFound()
    }

    this.auditService
      .logPageView(Page.VIEW_SCAN_CASE_NOTE, {
        who: username,
        subjectId: prisoner.prisonerNumber,
        subjectType: 'PRISONER_ID',
        correlationId: req.id,
      })
      .catch(error => logger.error(error))

    res.render('pages/scanCaseNote', { caseNote })
  }

  async getAddScanCaseNote(req: Request, res: Response): Promise<void> {
    const { prisoner, scan } = res.locals
    const { username } = res.locals.user

    if (!this.scanHasNoCaseNote(scan)) {
      throw new NotFound()
    }

    this.auditService
      .logPageView(Page.ADD_SCAN_CASE_NOTE, {
        who: username,
        subjectId: prisoner.prisonerNumber,
        subjectType: 'PRISONER_ID',
        correlationId: req.id,
      })
      .catch(error => logger.error(error))

    this.renderAddScanCaseNoteForm(req, res, scan)
  }

  async postAddScanCaseNote(req: Request, res: Response): Promise<void> {
    const { prisoner, scan, user } = res.locals

    const auditBase = {
      who: user.username,
      subjectId: prisoner.prisonerNumber,
      subjectType: 'PRISONER_ID',
      correlationId: req.id,
    }

    if (!this.scanHasNoCaseNote(scan)) {
      throw new NotFound()
    }

    const result = addScanCaseNoteForm.safeParse(req.body)
    if (!result.success) {
      const errors = z.treeifyError(result.error)
      this.renderAddScanCaseNoteForm(req, res, scan, false, errors)
      return
    }

    const text = this.buildCaseNoteText(scan, result.data.additionalDetails)

    try {
      this.auditService
        .logAuditEvent({
          ...auditBase,
          what: 'CREATE_XRAY_BODY_SCAN_CASE_NOTE_ATTEMPT',
          details: { scanId: scan.id },
        })
        .catch(error => logger.error(error))

      // TODO: should scan.prisonId be used instead of user.activeCaseLoadId?? ie. case note is forced into location of scan irrespective of user
      const request: CreateScanCaseNoteRequest = { text, prisonId: user.activeCaseLoadId! }
      const caseNote = await this.xrayBodyScansApiClient.createScanCaseNote(scan.id, request, user.username)
      logger.info(`Created case note ${caseNote.id} for scan ${scan.id}`)

      this.auditService
        .logAuditEvent({
          ...auditBase,
          what: 'CREATE_XRAY_BODY_SCAN_CASE_NOTE_SUCCESS',
          details: { scanId: scan.id },
        })
        .catch(error => logger.error(error))

      const queryParameters = new URLSearchParams(req.originalUrl.split('?', 2)[1] ?? '')
      const returnParameters = queryParameters.size ? `?${queryParameters}` : ''
      req.session.addedCaseNoteToScan = scan.id

      res.redirect(`/prisoner/${prisoner.prisonerNumber}/scan-overview${returnParameters}#scan-history`)
    } catch (error) {
      logger.error(error)
      this.auditService
        .logAuditEvent({
          ...auditBase,
          what: 'CREATE_XRAY_BODY_SCAN_CASE_NOTE_FAILURE',
          details: { scanId: scan.id },
        })
        .catch(auditError => logger.error(auditError))
      this.renderAddScanCaseNoteForm(req, res, scan, true)
    }
  }

  private scanHasCaseNote(scan: ScanResponse | undefined): scan is ScanResponse {
    return Boolean(scan && scan.source === 'DPS' && scan.caseNoteId)
  }

  private scanHasNoCaseNote(scan: ScanResponse | undefined): scan is ScanResponse {
    return Boolean(scan && scan.source === 'DPS' && !scan.caseNoteId)
  }

  private renderAddScanCaseNoteForm(
    req: Request,
    res: Response,
    scan: ScanResponse,
    createCallFailed = false,
    errors?: ZodErrorTree<AddScanCaseNoteForm>,
  ): void {
    const autoText = this.buildCaseNoteText(scan)

    res.render('pages/addScanCaseNote', {
      scan,
      autoText,
      createCallFailed,
      errors,
      formValues: errors ? req.body : undefined,
    })
  }

  private buildCaseNoteText(scan: ScanResponse, additionalDetails?: string): string {
    const lines = [`Reason: ${scan.justificationDescription}`, `Result: ${scan.outcomeDescription}`]
    if (additionalDetails) {
      lines.push('--', additionalDetails)
    }
    return lines.join('\n')
  }
}
