import nock from 'nock'
import type { AuthenticationClient } from '@ministryofjustice/hmpps-auth-clients'
import config from '../config'
import { internalServerErrorResponse, notFoundErrorResponse } from '../testutils/mocks/errorResponse'
import { fixedClock, now, today, yesterday } from '../testutils/fixedClock'
import {
  mockScanResponse,
  mockLegacyScanResponse,
  mockScanCaseNoteResponse,
  mockScanSummaryResponse,
} from '../testutils/mocks/xrayBodyScansApi'
import {
  convertRawScanCaseNoteResponse,
  convertRawScanResponse,
  convertRawScanSummaryResponse,
  XrayBodyScansApiClient,
} from './xrayBodyScansApiClient'
import type {
  CreateScanCaseNoteRequest,
  CreateScanRequest,
  LegacyScanResponse,
  ListScansRequest,
  ScanResponse,
} from './interfaces/xrayBodyScansApi'

beforeAll(() => {
  fixedClock()
})

const nowString = '2026-07-24T11:07:41.000Z'

const prisonerNumber = 'A1234BC'
const prisonId = 'LEI'
const username = 'abc12a'
const scanDate = yesterday
const scanDateString = '2026-07-23'

describe('X-ray body scans API client', () => {
  const scanResponse: ScanResponse = {
    ...mockScanResponse(prisonerNumber, scanDate, prisonId, username),
    caseNoteId: 'd971493e-d961-40d9-9c3b-7b564cb6a9c2',
    createdAt: now,
    lastModifiedAt: now,
  }
  const scanId = scanResponse.id
  const legacyScanResponse: LegacyScanResponse = mockLegacyScanResponse(prisonerNumber, scanDate, 'pos')
  const caseNoteResponse = {
    ...mockScanCaseNoteResponse(scanResponse, 'nothing of interest detected'),
    createdAt: now,
  }
  const scanSummary = mockScanSummaryResponse({ prisonerNumber, today })

  let xrayBodyScansApiClient: XrayBodyScansApiClient
  let mockAuthenticationClient: jest.Mocked<AuthenticationClient>

  beforeEach(() => {
    mockAuthenticationClient = {
      getToken: jest.fn().mockResolvedValue('test-system-token'),
    } as unknown as jest.Mocked<AuthenticationClient>

    xrayBodyScansApiClient = new XrayBodyScansApiClient(mockAuthenticationClient)
  })

  afterEach(() => {
    nock.cleanAll()
    jest.resetAllMocks()
  })

  afterAll(() => {
    nock.restore()
  })

  describe('raw response conversion', () => {
    it('should convert scans', () => {
      let response = convertRawScanResponse({
        ...scanResponse,
        scanDate: '2026-07-23',
        mergedAt: null,
        createdAt: '2026-07-24T12:07:41',
        lastModifiedAt: '2026-07-24T11:07:41Z',
      })
      expect(response.scanDate).toBeInstanceOf(Temporal.PlainDate)
      expect(response.mergedAt).toBeNull()
      expect(response.createdAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.lastModifiedAt).toBeInstanceOf(Temporal.PlainDateTime)

      response = convertRawScanResponse({
        ...scanResponse,
        scanDate: '2026-07-23',
        mergedAt: '2026-07-24T12:07:41+01:00',
        createdAt: '2026-07-24T12:07:41',
        lastModifiedAt: '2026-07-24T11:07:41Z',
      })
      expect(response.scanDate).toBeInstanceOf(Temporal.PlainDate)
      expect(response.mergedAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.createdAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.lastModifiedAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.scanDate.day).toEqual(23)
      expect(response.mergedAt!.hour).toEqual(12)
      expect(response.createdAt.hour).toEqual(12)
      expect(response.lastModifiedAt.hour).toEqual(12)

      let legacyResponse = convertRawScanResponse({
        ...legacyScanResponse,
        scanDate: '2026-07-23',
      })
      expect(legacyResponse.scanDate).toBeInstanceOf(Temporal.PlainDate)
      legacyResponse = convertRawScanResponse({
        ...legacyScanResponse,
        scanDate: null,
      })
      expect(legacyResponse.scanDate).toBeNull()
    })

    it('should convert case notes', () => {
      const response = convertRawScanCaseNoteResponse({
        ...caseNoteResponse,
        createdAt: '2026-07-24T12:07:41',
        occurredAt: '2026-07-23T00:00:00',
        amendments: [
          {
            text: 'Suggest re-scan tomorrow',
            createdBy: 'Author Two',
            createdAt: '2026-07-24T12:07:41',
          },
        ],
      })
      expect(response.createdAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.occurredAt).toBeInstanceOf(Temporal.PlainDateTime)
      expect(response.amendments[0].createdAt).toBeInstanceOf(Temporal.PlainDateTime)
    })

    it.each([
      { scenario: 'no latest scan', latestScan: null },
      {
        scenario: 'latest scans from DPS',
        latestScan: {
          ...scanResponse,
          scanDate: '2026-07-23',
          mergedAt: '2026-07-24T12:07:41+01:00',
          createdAt: '2026-07-24T12:07:41',
          lastModifiedAt: '2026-07-24T11:07:41Z',
        },
      },
      {
        scenario: 'latest scans from NOMIS',
        latestScan: {
          ...legacyScanResponse,
          scanDate: '2026-07-23',
        },
      },
    ])('should convert scan summaries with $scenario', ({ latestScan }) => {
      const response = convertRawScanSummaryResponse({
        ...scanSummary,
        latestScan,
        fromScanDate: '2026-01-01', // UTC+0
        toScanDate: '2026-07-31', // UTC+1
      })
      if (latestScan) {
        expect(response.latestScan?.scanDate).toBeInstanceOf(Temporal.PlainDate)
      } else {
        expect(response.latestScan).toBeNull()
      }
      expect(response.fromScanDate).toBeInstanceOf(Temporal.PlainDate)
      expect(response.fromScanDate.month).toEqual(1)
      expect(response.fromScanDate.day).toEqual(1)
      expect(response.toScanDate).toBeInstanceOf(Temporal.PlainDate)
      expect(response.toScanDate.month).toEqual(7)
      expect(response.toScanDate.day).toEqual(31)
    })
  })

  describe('getScanSummary', () => {
    it.each([true, false])('should send request with alerts: %s', async includeAlerts => {
      nock(config.apis.xrayBodyScansApi.url)
        .get(`/prisoner/${prisonerNumber}/scan/summary`)
        .query({ includeAlerts })
        .matchHeader('authorization', 'Bearer test-system-token')
        .reply(200, {
          prisonerNumber,
          nomisCount: 0,
          dpsCount: 2,
          totalCount: 2,
          negativeCount: 1,
          inconclusiveCount: 0,
          positiveCount: 1,
          annualLimit: 116,
          remainingScans: 114,
          nearingScanLimit: false,
          atScanLimit: false,
          relevantAlerts: includeAlerts ? [] : null,
          fromScanDate: '2026-01-01', // UTC+0
          toScanDate: '2026-07-31', // UTC+1
        })

      const response = await xrayBodyScansApiClient.getScanSummary(prisonerNumber, { includeAlerts }, username)
      expect(response.fromScanDate).toBeInstanceOf(Temporal.PlainDate)
      if (includeAlerts) {
        expect(response.relevantAlerts).toBeInstanceOf(Array)
      } else {
        expect(response.relevantAlerts).toBeNull()
      }
    })
  })

  describe('getScan', () => {
    it('should return a scan', async () => {
      nock(config.apis.xrayBodyScansApi.url)
        .get(`/scan/${scanId}`)
        .reply(200, { ...scanResponse, scanDate: scanDateString, createdAt: nowString, lastModifiedAt: nowString })
      const response = await xrayBodyScansApiClient.getScan(scanId, username)
      const expected = {
        ...scanResponse,
        scanDate: expect.any(Temporal.PlainDate),
      }
      expect(response).toEqual(expected)
    })

    it('should return null instead of a 404', async () => {
      nock(config.apis.xrayBodyScansApi.url).get(`/scan/${scanId}`).reply(404, notFoundErrorResponse)
      const response = await xrayBodyScansApiClient.getScan(scanId, username)
      expect(response).toBeNull()
    })

    it('should throw for non-404 errors', async () => {
      nock(config.apis.xrayBodyScansApi.url).get(`/scan/${scanId}`).times(5).reply(500, internalServerErrorResponse)
      await expect(xrayBodyScansApiClient.getScan(scanId, username)).rejects.toThrow('Internal Server Error')
    })
  })

  describe('getScanCaseNote', () => {
    it('should return a case note', async () => {
      nock(config.apis.xrayBodyScansApi.url)
        .get(`/scan/${scanId}/case-note`)
        .reply(200, { ...caseNoteResponse, occurredAt: `${scanDateString}T00:00:00`, createdAt: nowString })
      const response = await xrayBodyScansApiClient.getScanCaseNote(scanId, username)
      expect(response).toEqual(caseNoteResponse)
    })

    it('should return null instead of a 404', async () => {
      nock(config.apis.xrayBodyScansApi.url).get(`/scan/${scanId}/case-note`).reply(404, notFoundErrorResponse)
      const response = await xrayBodyScansApiClient.getScanCaseNote(scanId, username)
      expect(response).toBeNull()
    })

    it('should throw for non-404 errors', async () => {
      nock(config.apis.xrayBodyScansApi.url)
        .get(`/scan/${scanId}/case-note`)
        .times(5)
        .reply(500, internalServerErrorResponse)
      await expect(xrayBodyScansApiClient.getScanCaseNote(scanId, username)).rejects.toThrow('Internal Server Error')
    })
  })

  describe('createScanCaseNote', () => {
    it('should post to create a case note and return nothing', async () => {
      const request: CreateScanCaseNoteRequest = {
        text: 'nothing of interest detected',
        prisonId: 'MDI',
      }

      nock(config.apis.xrayBodyScansApi.url)
        .post(`/scan/${scanId}/case-note`, (body: nock.Body) => {
          expect(body).toEqual(request)
          return true
        })
        .matchHeader('authorization', 'Bearer test-system-token')
        .reply(201, {
          ...caseNoteResponse,
          occurredAt: `${scanDateString}T00:00:00`,
          createdAt: nowString,
        })

      const response = await xrayBodyScansApiClient.createScanCaseNote(scanId, request, username)

      expect(response).toEqual(caseNoteResponse)
      expect(mockAuthenticationClient.getToken).toHaveBeenCalledWith(username)
    })
  })

  describe('listScans', () => {
    interface Scenario {
      scenario: string
      request: ListScansRequest
      expectedQueryParameters: Parameters<nock.Interceptor['query']>[0] | undefined
    }
    const scenarios: Scenario[] = [
      { scenario: 'without filters', request: {}, expectedQueryParameters: undefined },
      {
        scenario: 'with date range filters',
        request: {
          fromScanDate: new Temporal.PlainDate(2026, 1, 1),
          toScanDate: new Temporal.PlainDate(2026, 7, 31),
        },
        expectedQueryParameters: { fromScanDate: '2026-01-01', toScanDate: '2026-07-31' },
      },
      {
        scenario: 'with pagination',
        request: {
          fromScanDate: new Temporal.PlainDate(2026, 1, 1),
          page: 2,
          size: 10,
          sort: ['scanDate,DESC'],
        },
        expectedQueryParameters: { fromScanDate: '2026-01-01', page: 2, size: 10, sort: 'scanDate,DESC' },
      },
    ]
    it.each(scenarios)('should send request $scenario', async ({ request, expectedQueryParameters }) => {
      const mock = nock(config.apis.xrayBodyScansApi.url).get(`/prisoner/${prisonerNumber}/scan`)
      if (expectedQueryParameters) {
        mock.query(expectedQueryParameters)
      }
      mock.matchHeader('authorization', 'Bearer test-system-token').reply(200, {
        content: [
          {
            ...scanResponse,
            scanDate: scanDateString,
            createdAt: nowString,
            lastModifiedAt: nowString,
          },
          {
            ...legacyScanResponse,
            scanDate: scanDateString,
          },
        ],
        totalElements: 2,
        totalPages: 1,
        number: 0,
        size: 20,
      })

      const response = await xrayBodyScansApiClient.listScans(prisonerNumber, request, username)
      expect(response.content).toHaveLength(2)
      const [dpsScan, nomisScan] = response.content
      expect(dpsScan.source).toEqual('DPS')
      if (dpsScan.source === 'DPS') expect(dpsScan.scanDate).toBeInstanceOf(Temporal.PlainDate)
      expect(nomisScan.source).toEqual('NOMIS')
      if (nomisScan.source === 'NOMIS') expect(nomisScan.scanDate).toBeInstanceOf(Temporal.PlainDate)
    })
  })

  describe('createScan', () => {
    it('should post to create a scan using a system token and return the response', async () => {
      const scanData: CreateScanRequest = {
        prisonId,
        scanDate: '2026-07-01',
        justification: 'INTELLIGENCE',
        outcome: 'NEGATIVE',
        createdBy: username,
      }
      const expectedResponse: ScanResponse = {
        ...scanResponse,
        scanDate: new Temporal.PlainDate(2026, 7, 1),
        justification: scanData.justification,
        justificationDescription: 'Intelligence',
        outcome: scanData.outcome,
        outcomeDescription: 'Negative',
      }

      nock(config.apis.xrayBodyScansApi.url)
        .post(`/prisoner/${prisonerNumber}/scan`, (body: unknown) => {
          expect(body).toEqual(scanData)
          return true
        })
        .matchHeader('authorization', 'Bearer test-system-token')
        .reply(201, {
          ...expectedResponse,
          scanDate: scanData.scanDate,
          createdAt: nowString,
          lastModifiedAt: nowString,
        })

      const response = await xrayBodyScansApiClient.createScan(prisonerNumber, scanData, username)

      expect(response).toEqual(expectedResponse)
      expect(mockAuthenticationClient.getToken).toHaveBeenCalledWith(username)
    })
  })
})
