import type { Request, Response } from 'express'
import logger from '../../logger'
import { user } from '../routes/testutils/appSetup'
import { mockAuditService } from '../testutils/mocks/auditService'
import { fixedClock, today, yesterday } from '../testutils/fixedClock'
import { emptyPageResponse, pageResponse } from '../testutils/pagination'
import { internalServerErrorResponse, mockThrownError } from '../testutils/mocks/errorResponse'
import { mockPrisonNamesImpl } from '../testutils/mocks/prisonService'
import { mockPrisoner } from '../testutils/mocks/prisonerSearchApi'
import {
  mockDoNotScanAlert,
  mockInternalSecretorAlert,
  mockLegacyScanResponse,
  mockScanResponse,
  mockScanSummaryResponse,
} from '../testutils/mocks/xrayBodyScansApi'
import { XrayBodyScansApiClient } from '../data/xrayBodyScansApiClient'
import AuditService, { Page } from '../services/auditService'
import { PrisonService } from '../services/prisonService'
import ScanController from './scanController'

jest.mock('../../logger')
jest.mock('../services/auditService')
jest.mock('../services/prisonService')
jest.mock('../data/xrayBodyScansApiClient')

const auditService = jest.mocked(new AuditService({} as never))
const prisonService = jest.mocked(new PrisonService({} as never, {} as never))
const xrayBodyScansApiClient = jest.mocked(new XrayBodyScansApiClient({} as never))

const prisonerNumber = 'A1234BC'
const prisoner = mockPrisoner(prisonerNumber)
const username = 'user1'
const correlationId = 'correlation-id'

let scanController: ScanController
let req: Request
let res: Response & { render: jest.Mock; redirect: jest.Mock }

beforeAll(() => {
  fixedClock()
})

beforeEach(() => {
  mockAuditService(auditService)
  scanController = new ScanController(auditService, prisonService, xrayBodyScansApiClient)
  prisonService.getPrisonNames.mockImplementation(mockPrisonNamesImpl)

  req = {
    params: { prisonerNumber },
    query: {},
    session: {},
    id: correlationId,
  } as unknown as Request

  res = {
    locals: { user: { ...user, username }, prisoner },
    render: jest.fn(),
    redirect: jest.fn(),
  } as unknown as Response & { render: jest.Mock; redirect: jest.Mock }
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('getScanList', () => {
  beforeEach(() => {
    req.originalUrl = `/prisoner/${prisonerNumber}/scan-overview`
  })

  afterEach(() => {
    // list page should always log an audit event
    expect(auditService.logPageView).toHaveBeenCalledWith(Page.SCAN_LIST, {
      who: username,
      subjectId: prisonerNumber,
      subjectType: 'PRISONER_ID',
      correlationId,
    })
  })

  it.each([
    {
      scenario: 'an empty page for someone with no scans or alerts',
      scanSummary: mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] }),
      expectedAlertFlags: [],
    },
    {
      scenario: 'the scan summary for someone without alerts',
      scanSummary: mockScanSummaryResponse({
        prisonerNumber,
        today,
        nomisCount: 1,
        dpsCount: 2,
        negativeCount: 2,
        relevantAlerts: [],
      }),
      expectedAlertFlags: [],
    },
    {
      scenario: 'the scan summary for someone with alerts',
      scanSummary: mockScanSummaryResponse({
        prisonerNumber,
        today,
        relevantAlerts: [mockInternalSecretorAlert, mockDoNotScanAlert],
      }),
      expectedAlertFlags: [
        {
          label: 'Internal secretor',
          alertCodes: [mockInternalSecretorAlert.code],
          classes: expect.stringContaining('dps-alert-status--security'),
        },
        {
          label: 'Do not X-ray body scan',
          alertCodes: [mockDoNotScanAlert.code],
          classes: expect.stringContaining('dps-alert-status--security'),
        },
      ],
    },
  ])('should show $scenario', async ({ scanSummary, expectedAlertFlags }) => {
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(scanSummary)
    xrayBodyScansApiClient.listScans.mockResolvedValueOnce(emptyPageResponse())

    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith('pages/scanList', {
      prisonerNumber,
      scanSummary,
      alertFlags: expectedAlertFlags,
      yearFilter: undefined,
      historicYears: [2025, 2024],
      pagination: null,
      sorter: expect.any(Function),
      scanRows: [],
      returnParameters: '',
      addedCaseNoteToScan: undefined,
    })
    expect(xrayBodyScansApiClient.listScans).toHaveBeenCalledWith(
      prisonerNumber,
      { fromScanDate: expect.any(Temporal.PlainDate), toScanDate: expect.any(Temporal.PlainDate), page: 0 },
      username,
    )
    expect(prisonService.getPrisonNames).not.toHaveBeenCalled()
  })

  it.each([
    {
      scenario: 'this year',
      year: undefined,
      expectedYearFilter: undefined,
      expectedListScansRequest: {
        page: 0,
        fromScanDate: expect.any(Temporal.PlainDate),
        toScanDate: expect.any(Temporal.PlainDate),
      },
    },
    {
      scenario: 'last year',
      year: '2025',
      expectedYearFilter: 2025,
      expectedListScansRequest: {
        page: 0,
        fromScanDate: expect.any(Temporal.PlainDate),
        toScanDate: expect.any(Temporal.PlainDate),
      },
    },
    {
      scenario: 'all years',
      year: 'all',
      expectedYearFilter: 'all',
      expectedListScansRequest: { page: 0, fromScanDate: expect.any(Temporal.PlainDate) },
    },
  ])('should show the scan list for $scenario', async ({ year, expectedYearFilter, expectedListScansRequest }) => {
    const scanSummary = mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] })
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(scanSummary)
    xrayBodyScansApiClient.listScans.mockResolvedValueOnce(
      pageResponse([
        {
          ...mockScanResponse(prisonerNumber, today),
          prisonId: 'LEI',
          justification: 'REASONABLE_SUSPICION',
          justificationDescription: 'Reasonable suspicion',
          outcome: 'POSITIVE',
          outcomeDescription: 'Positive',
        },
        mockLegacyScanResponse(prisonerNumber, today),
        mockLegacyScanResponse(prisonerNumber, null, 'pos'),
      ]),
    )

    req.query.year = year
    if (year) {
      req.originalUrl += `?year=${year}`
    }
    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith('pages/scanList', {
      prisonerNumber,
      scanSummary,
      alertFlags: [],
      yearFilter: expectedYearFilter,
      historicYears: [2025, 2024],
      pagination: { showing: [1, 3, 3] },
      sorter: expect.any(Function),
      scanRows: [
        expect.objectContaining({
          source: 'DPS',
          scanDateDescription: '24 July 2026',
          prisonDescription: 'Leeds (HMP)',
          justificationDescription: 'Reasonable suspicion',
          outcomeDescription: 'Positive',
          highlightedRow: false,
        }),
        expect.objectContaining({
          source: 'NOMIS',
          scanDateDescription: '24 July 2026',
          scanDetails: null,
        }),
        expect.objectContaining({
          source: 'NOMIS',
          scanDateDescription: 'Not recorded',
          scanDetails: 'pos',
        }),
      ],
      returnParameters: year ? `?year=${year}` : '',
      addedCaseNoteToScan: undefined,
    })
    expect(xrayBodyScansApiClient.listScans).toHaveBeenCalledWith(prisonerNumber, expectedListScansRequest, username)
    expect(prisonService.getPrisonNames).toHaveBeenCalledWith(['LEI'])
  })

  it('should highlight the scan that had a case note added', async () => {
    const scanSummary = mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] })
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(scanSummary)
    const scan = mockScanResponse(prisonerNumber, yesterday)
    xrayBodyScansApiClient.listScans.mockResolvedValueOnce(
      pageResponse([
        {
          ...mockScanResponse(prisonerNumber, today),
          id: '019fc832-0000-7000-0000-000000000001',
        },
        scan,
        mockLegacyScanResponse(prisonerNumber, today),
      ]),
    )

    req.session.addedCaseNoteToScan = scan.id
    req.query.year = 'all'
    req.originalUrl += '?year=all'

    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith(
      'pages/scanList',
      expect.objectContaining({
        addedCaseNoteToScan: scan.id,
      }),
    )
  })

  it('should show pagination for long lists', async () => {
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
      mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] }),
    )
    xrayBodyScansApiClient.listScans.mockResolvedValueOnce({
      ...pageResponse(Array.from({ length: 20 }).map(() => mockLegacyScanResponse(prisonerNumber, today))),
      number: 1,
      totalPages: 3,
      totalElements: 56,
    })

    req.query.page = '1'
    req.originalUrl += '?page=1'
    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith(
      'pages/scanList',
      expect.objectContaining({
        pagination: expect.objectContaining({
          showing: [21, 40, 56],
          viewAllUrl: `/prisoner/${prisonerNumber}/scan-overview?page=all`,
        }),
        sorter: expect.any(Function),
      }),
    )
    expect(xrayBodyScansApiClient.listScans).toHaveBeenCalledWith(
      prisonerNumber,
      { fromScanDate: expect.any(Temporal.PlainDate), toScanDate: expect.any(Temporal.PlainDate), page: 1 },
      username,
    )
    expect(prisonService.getPrisonNames).not.toHaveBeenCalled()
  })

  it.each([
    {
      scenario: 'this year',
      year: undefined,
      expectedYearFilter: undefined,
    },
    {
      scenario: 'last year',
      year: '2025',
      expectedYearFilter: 2025,
    },
  ])('should show all scans for $scenario', async ({ year, expectedYearFilter }) => {
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
      mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] }),
    )
    xrayBodyScansApiClient.listScans.mockResolvedValueOnce({
      ...pageResponse(Array.from({ length: 31 }).map(() => mockLegacyScanResponse(prisonerNumber, today))),
      number: 0,
      totalPages: 1,
      totalElements: 31,
      size: 5000,
    })

    req.query.year = year
    req.query.page = 'all'
    req.originalUrl += '?page=all'
    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith(
      'pages/scanList',
      expect.objectContaining({
        yearFilter: expectedYearFilter,
        pagination: { showing: [1, 31, 31] },
        sorter: expect.any(Function),
      }),
    )
    expect(xrayBodyScansApiClient.listScans).toHaveBeenCalledWith(
      prisonerNumber,
      { fromScanDate: expect.any(Temporal.PlainDate), toScanDate: expect.any(Temporal.PlainDate), page: 0, size: 5000 },
      username,
    )
    expect(prisonService.getPrisonNames).not.toHaveBeenCalled()
  })

  it.each([
    { scenario: 'scan summary did not load', error: 'scanSummary' as const },
    { scenario: 'scan history did not load', error: 'scans' as const },
  ])('should show an error when $scenario', async ({ error }) => {
    if (error === 'scanSummary') {
      xrayBodyScansApiClient.getScanSummary.mockRejectedValue(mockThrownError(internalServerErrorResponse))
      xrayBodyScansApiClient.listScans.mockResolvedValueOnce(emptyPageResponse())
    }
    if (error === 'scans') {
      xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
        mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] }),
      )
      xrayBodyScansApiClient.listScans.mockRejectedValue(mockThrownError(internalServerErrorResponse))
    }

    await scanController.getScanList(req, res)

    expect(res.render).toHaveBeenCalledWith('pages/scanListError')
  })
})

describe('getCreateScan', () => {
  beforeEach(() => {
    req.originalUrl = `/prisoner/${prisonerNumber}/record-scan`
  })

  it('should log a page view and renders the create scan form', async () => {
    await scanController.getCreateScan(req, res)

    expect(auditService.logPageView).toHaveBeenCalledWith(Page.CREATE_SCAN, {
      who: username,
      subjectId: prisonerNumber,
      subjectType: 'PRISONER_ID',
      correlationId,
    })
    expect(res.render).toHaveBeenCalledWith('pages/createScan', {
      prisoner,
      locationNotActiveCaseload: false,
      today: '24 July 2026',
      yesterday: '23 July 2026',
      errors: undefined,
      scanDateComponentsWithErrors: new Set(),
      createCallFailed: undefined,
      formValues: undefined,
    })
  })

  it.each([
    { scenario: 'they are in another prison', prisonId: 'LEI', prisonName: 'Leeds (HMP)' },
    { scenario: 'they are being transferred', prisonId: 'TRN', prisonName: 'Transfer' },
    { scenario: 'they were released', prisonId: 'OUT', prisonName: 'Outside' },
    { scenario: 'their location is not set', prisonId: undefined, prisonName: undefined },
  ])(
    'should indicate that the prisoner is not in user’s active caseload when $scenario',
    async ({ prisonId, prisonName }) => {
      res.locals.prisoner = {
        ...res.locals.prisoner,
        prisonId,
        prisonName,
      }

      await scanController.getCreateScan(req, res)

      expect(res.render).toHaveBeenCalledWith(
        'pages/createScan',
        expect.objectContaining({
          locationNotActiveCaseload: true,
        }),
      )
    },
  )
})

describe('postCreateScan', () => {
  const expectedAuditBase = {
    who: username,
    subjectId: prisonerNumber,
    subjectType: 'PRISONER_ID',
    correlationId,
  }
  beforeEach(() => {
    req.originalUrl = `/prisoner/${prisonerNumber}/record-scan`
  })

  it.each([
    {
      scenario: 'a positive intelligence scan for today',
      body: {
        scanDateOption: 'today',
        justification: 'INTELLIGENCE' as const,
        outcome: 'POSITIVE' as const,
      },
      expectedScanDate: '2026-07-24',
    },
    {
      scenario: 'a positive intelligence scan for yesterday',
      body: {
        scanDateOption: 'yesterday',
        justification: 'INTELLIGENCE' as const,
        outcome: 'POSITIVE' as const,
      },
      expectedScanDate: '2026-07-23',
    },
    {
      scenario: 'a negative reasonable suspicion scan for an older date',
      body: {
        scanDateOption: 'other',
        'scanDate-day': '22',
        'scanDate-month': '7',
        'scanDate-year': '2026',
        justification: 'REASONABLE_SUSPICION' as const,
        outcome: 'NEGATIVE' as const,
      },
      expectedScanDate: '2026-07-22',
    },
    {
      scenario: 'a inconclusive intelligece scan for an older date',
      body: {
        scanDateOption: 'other',
        'scanDate-day': '21',
        'scanDate-month': '7',
        'scanDate-year': '2026',
        justification: 'INTELLIGENCE' as const,
        outcome: 'INCONCLUSIVE' as const,
      },
      expectedScanDate: '2026-07-21',
    },
  ])('creates $scenario and shows the success page', async ({ body, expectedScanDate }) => {
    const scan = {
      ...mockScanResponse(prisonerNumber, yesterday),
      justification: body.justification,
      justificationDescription: body.justification,
      outcome: body.outcome,
      outcomeDescription: body.outcome,
    }
    xrayBodyScansApiClient.createScan.mockResolvedValueOnce(scan)
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
      mockScanSummaryResponse({ prisonerNumber, today, relevantAlerts: [] }),
    )

    req.body = body

    await scanController.postCreateScan(req, res)

    expect(xrayBodyScansApiClient.createScan).toHaveBeenCalledWith(
      prisonerNumber,
      expect.objectContaining({
        prisonId: 'MDI',
        scanDate: expectedScanDate,
        justification: body.justification,
        outcome: body.outcome,
      }),
      username,
    )
    expect(xrayBodyScansApiClient.getScanSummary).toHaveBeenCalledWith(
      prisoner.prisonerNumber,
      { includeAlerts: true },
      username,
    )
    expect(res.render).toHaveBeenCalledWith(
      'pages/createScanSuccess',
      expect.objectContaining({
        prisoner,
        scan,
        internalSecretorAlert: undefined,
      }),
    )
    expect(res.redirect).not.toHaveBeenCalled()
    expect(logger.info).toHaveBeenCalledWith(`Scan ${scan.id} recorded`)
    expect(auditService.logAuditEvent).toHaveBeenCalledTimes(2)
    expect(auditService.logAuditEvent).toHaveBeenCalledWith({
      ...expectedAuditBase,
      what: 'CREATE_XRAY_BODY_SCAN_ATTEMPT',
    })
    expect(auditService.logAuditEvent).toHaveBeenCalledWith({
      ...expectedAuditBase,
      what: 'CREATE_XRAY_BODY_SCAN_SUCCESS',
      details: { scanId: scan.id },
    })
    expect(auditService.logPageView).toHaveBeenCalledWith(Page.CREATE_SCAN_SUCCESS, {
      who: username,
      subjectId: prisonerNumber,
      subjectType: 'PRISONER_ID',
      correlationId,
    })
  })

  it('shows an update link if an internal secretor alert already exists', async () => {
    xrayBodyScansApiClient.createScan.mockResolvedValueOnce(mockScanResponse(prisonerNumber, yesterday))
    xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
      mockScanSummaryResponse({
        prisonerNumber,
        today,
        relevantAlerts: [mockInternalSecretorAlert, mockDoNotScanAlert],
      }),
    )

    req.body = {
      scanDateOption: 'yesterday',
      justification: 'REASONABLE_SUSPICION' as const,
      outcome: 'POSITIVE' as const,
    }
    await scanController.postCreateScan(req, res)

    expect(xrayBodyScansApiClient.createScan).toHaveBeenCalled()
    expect(xrayBodyScansApiClient.getScanSummary).toHaveBeenCalled()
    expect(res.render).toHaveBeenCalledWith(
      'pages/createScanSuccess',
      expect.objectContaining({
        internalSecretorAlert: mockInternalSecretorAlert,
      }),
    )
    expect(res.redirect).not.toHaveBeenCalled()
  })

  it.each([
    {
      scenario: 'scan date option not selected',
      body: {
        scanDateOption: '',
        justification: 'INTELLIGENCE',
        outcome: 'NEGATIVE',
      },
      expectedErrors: {
        errors: [],
        properties: { scanDateOption: { errors: ['Select when the scan happened'] } },
      },
      expectedScanDateComponentsWithErrors: [],
    },
    {
      scenario: 'scan date is invalid',
      body: {
        scanDateOption: 'other',
        'scanDate-day': '',
        'scanDate-month': '7',
        'scanDate-year': '2026',
        justification: 'INTELLIGENCE',
        outcome: 'POSITIVE',
      },
      expectedErrors: {
        errors: [],
        properties: { scanDate: { errors: ['The scan date must include a day'] } },
      },
      expectedScanDateComponentsWithErrors: ['scanDate-day'],
    },
    // NB: other scenarios are covered by createScanForm.test.ts and createScan.spec.ts
  ])('shows errors when $scenario', async ({ body, expectedErrors, expectedScanDateComponentsWithErrors }) => {
    req.body = body

    await scanController.postCreateScan(req, res)

    expect(res.render).toHaveBeenCalledWith('pages/createScan', {
      prisoner,
      locationNotActiveCaseload: false,
      today: '24 July 2026',
      yesterday: '23 July 2026',
      errors: expectedErrors,
      scanDateComponentsWithErrors: new Set(expectedScanDateComponentsWithErrors),
      createCallFailed: undefined,
      formValues: body,
    })
    expect(res.redirect).not.toHaveBeenCalled()
    expect(xrayBodyScansApiClient.createScan).not.toHaveBeenCalled()
    expect(auditService.logAuditEvent).not.toHaveBeenCalled()
  })

  it('shows an error when api throws one', async () => {
    xrayBodyScansApiClient.createScan.mockRejectedValueOnce(mockThrownError(internalServerErrorResponse))

    req.body = {
      scanDateOption: 'today',
      justification: 'REASONABLE_SUSPICION',
      outcome: 'NEGATIVE',
    }

    await scanController.postCreateScan(req, res)

    expect(res.render).toHaveBeenCalledWith(
      'pages/createScan',
      expect.objectContaining({
        errors: { errors: [] },
        scanDateComponentsWithErrors: new Set(),
        createCallFailed: true,
      }),
    )
    expect(res.redirect).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledWith(expect.objectContaining({ responseStatus: 500 }))
    expect(auditService.logAuditEvent).toHaveBeenCalledTimes(2)
    expect(auditService.logAuditEvent).toHaveBeenCalledWith({
      ...expectedAuditBase,
      what: 'CREATE_XRAY_BODY_SCAN_ATTEMPT',
    })
    expect(auditService.logAuditEvent).toHaveBeenCalledWith({
      ...expectedAuditBase,
      what: 'CREATE_XRAY_BODY_SCAN_FAILURE',
    })
  })
})
