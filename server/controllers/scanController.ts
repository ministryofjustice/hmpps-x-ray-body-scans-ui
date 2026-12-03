import type { Request, Response } from 'express'
import {
  type AlertFlagLabel,
  AlertType,
  getAlertFlagCssClasses,
  getAlertTypeForCode,
} from '@ministryofjustice/hmpps-connect-dps-shared-items'
import logger from '../../logger'
import { formatDisplayDate } from '../utils/dates'
import { paginate, sortable } from '../utils/paginate'
import { type CreateScanFormErrors, createScanForm, treeifyCreateScanFormErrors } from '../forms/createScanForm'
import { listScansForm } from '../forms/listScansForm'
import { internalSecretorCode } from '../data/interfaces/alertsApi'
import type { XrayBodyScansApiClient } from '../data/xrayBodyScansApiClient'
import type { CreateScanRequest, ListScansRequest, ScanResponse } from '../data/interfaces/xrayBodyScansApi'
import type AuditService from '../services/auditService'
import { Page } from '../services/auditService'
import { PrisonService } from '../services/prisonService'

const dayMillis = 24 * 60 * 60 * 1000

export default class ScanController {
  constructor(
    private readonly auditService: AuditService,
    private readonly prisonService: PrisonService,
    private readonly xrayBodyScansApiClient: XrayBodyScansApiClient,
  ) {}

  async getScanList(req: Request, res: Response): Promise<void> {
    const { prisonerNumber } = res.locals.prisoner
    const { username } = res.locals.user

    this.auditService
      .logPageView(Page.SCAN_LIST, {
        who: username,
        subjectId: prisonerNumber,
        subjectType: 'PRISONER_ID',
        correlationId: req.id,
      })
      .catch(error => logger.error(error))

    const result = listScansForm.safeParse(req.query)
    const historicYears = result.data?.historicYears ?? []
    const yearFilter = result.data?.yearFilter
    const listScansRequest: ListScansRequest = result.data?.listScansRequest ?? {}

    const [scanSummaryResult, scansResult] = await Promise.allSettled([
      this.xrayBodyScansApiClient.getScanSummary(prisonerNumber, { includeAlerts: true }, username),
      this.xrayBodyScansApiClient.listScans(prisonerNumber, listScansRequest, username),
    ])
    if (scanSummaryResult.status !== 'fulfilled' || scansResult.status !== 'fulfilled') {
      res.render('pages/scanListError')
      return
    }

    const scanSummary = scanSummaryResult.value
    const scans = scansResult.value

    const sorter = sortable(listScansRequest, req.originalUrl)
    const pagination = paginate(scans, req.originalUrl, yearFilter !== 'all')

    const prisonIds = Array.from(
      new Set(scans.content.map(scan => ('prisonId' in scan ? scan.prisonId : undefined)).filter(Boolean) as string[]),
    )
    const prisonNames =
      prisonIds.length > 0 ? await this.prisonService.getPrisonNames(prisonIds) : new Map<string, string>()

    const queryParameters = new URLSearchParams(req.originalUrl.split('?', 2)[1] ?? '')
    const returnParameters = queryParameters.size ? `?${queryParameters}` : ''
    const { addedCaseNoteToScan } = req.session
    if (addedCaseNoteToScan) {
      delete req.session.addedCaseNoteToScan
    }

    const scanRows = scans.content.map(scan =>
      scan.source === 'NOMIS'
        ? {
            ...scan,
            scanDateDescription: scan.scanDate ? formatDisplayDate(scan.scanDate) : 'Not recorded',
          }
        : {
            ...scan,
            scanDateDescription: formatDisplayDate(scan.scanDate),
            prisonDescription: prisonNames.get(scan.prisonId),
            highlightedRow: scan.id === addedCaseNoteToScan,
          },
    )

    const alertFlags: AlertFlagLabel[] = scanSummary.relevantAlerts.map(alert => ({
      alertCodes: [alert.code],
      classes: getAlertFlagCssClasses(getAlertTypeForCode(alert.type) ?? AlertType.Security),
      label:
        {
          XIS: 'Internal secretor',
          XXRAY: 'Do not X-ray body scan',
        }[alert.code] ?? alert.codeDescription,
    }))

    res.render('pages/scanList', {
      prisonerNumber,
      scanSummary,
      alertFlags,
      yearFilter,
      historicYears,
      sorter,
      pagination,
      scanRows,
      returnParameters,
      addedCaseNoteToScan,
    })
  }

  async getCreateScan(req: Request, res: Response): Promise<void> {
    const { prisoner, user } = res.locals

    this.auditService
      .logPageView(Page.CREATE_SCAN, {
        who: user.username,
        subjectId: prisoner.prisonerNumber,
        subjectType: 'PRISONER_ID',
        correlationId: req.id,
      })
      .catch(error => logger.error(error))

    this.renderCreateScanForm(req, res)
  }

  private renderCreateScanForm(req: Request, res: Response, createScanFormErrors?: CreateScanFormErrors): void {
    const { prisoner, user } = res.locals
    const { errors, scanDateComponentsWithErrors, createCallFailed } = createScanFormErrors ?? {}

    const today = new Date()
    const yesterday = new Date(today.getTime() - dayMillis)

    const locationNotActiveCaseload = prisoner.prisonId !== user.activeCaseLoad!.caseLoadId

    res.render('pages/createScan', {
      prisoner,
      locationNotActiveCaseload,
      today: formatDisplayDate(today),
      yesterday: formatDisplayDate(yesterday),
      errors,
      scanDateComponentsWithErrors: scanDateComponentsWithErrors ?? new Set(),
      createCallFailed,
      formValues: errors ? req.body : undefined,
    })
  }

  async postCreateScan(req: Request, res: Response): Promise<void> {
    const { prisonerNumber } = res.locals.prisoner
    const { username, activeCaseLoadId } = res.locals.user

    const auditBase = {
      correlationId: req.id,
      who: username,
      subjectId: prisonerNumber,
      subjectType: 'PRISONER_ID',
    }

    const result = createScanForm.safeParse(req.body)
    if (!result.success) {
      const errors = treeifyCreateScanFormErrors(result.error)
      this.renderCreateScanForm(req, res, errors)
      return
    }

    const createScanRequest: CreateScanRequest = {
      ...result.data,
      prisonId: activeCaseLoadId!,
      createdBy: username,
    }

    try {
      this.auditService
        .logAuditEvent({ ...auditBase, what: 'CREATE_XRAY_BODY_SCAN_ATTEMPT' })
        .catch(error => logger.error(error))

      const createScanResponse = await this.xrayBodyScansApiClient.createScan(
        prisonerNumber,
        createScanRequest,
        username,
      )
      logger.info(`Scan ${createScanResponse.id} recorded`)

      this.auditService
        .logAuditEvent({
          ...auditBase,
          what: 'CREATE_XRAY_BODY_SCAN_SUCCESS',
          details: { scanId: createScanResponse.id },
        })
        .catch(error => logger.error(error))

      await this.renderCreateScanSuccess(req, res, createScanResponse)
    } catch (error) {
      logger.error(error)
      this.auditService
        .logAuditEvent({ ...auditBase, what: 'CREATE_XRAY_BODY_SCAN_FAILURE' })
        .catch(auditError => logger.error(auditError))
      this.renderCreateScanForm(req, res, {
        errors: { errors: [] },
        scanDateComponentsWithErrors: new Set(),
        createCallFailed: true,
      })
    }
  }

  private async renderCreateScanSuccess(req: Request, res: Response, scan: ScanResponse): Promise<void> {
    const { prisoner } = res.locals
    const { username } = res.locals.user

    const { relevantAlerts } = await this.xrayBodyScansApiClient.getScanSummary(
      prisoner.prisonerNumber,
      { includeAlerts: true },
      username,
    )
    const internalSecretorAlert = relevantAlerts.find(alert => alert.code === internalSecretorCode)

    this.auditService
      .logPageView(Page.CREATE_SCAN_SUCCESS, {
        who: username,
        subjectId: prisoner.prisonerNumber,
        subjectType: 'PRISONER_ID',
        correlationId: req.id,
      })
      .catch(error => logger.error(error))

    res.render('pages/createScanSuccess', {
      prisoner,
      scan,
      internalSecretorAlert,
    })
  }
}
