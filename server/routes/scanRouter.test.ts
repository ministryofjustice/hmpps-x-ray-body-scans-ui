import type { Express } from 'express'
import request from 'supertest'
import { telemetry } from '@ministryofjustice/hmpps-azure-telemetry'
import { PrisonerBasePermission, XRayBodyScansPermission } from '@ministryofjustice/hmpps-prison-permissions-lib'
import { appWithAllRoutes, user } from './testutils/appSetup'
import { emptyPageResponse } from '../testutils/pagination'
import { mockAuditService } from '../testutils/mocks/auditService'
import {
  mockGrantNoPrisonerPermissions,
  mockGrantPrisonerPermissions,
} from '../testutils/mocks/prisonPermissionsService'
import { mockPrisonNamesImpl } from '../testutils/mocks/prisonService'
import { mockPrisoner } from '../testutils/mocks/prisonerSearchApi'
import { mockServices } from '../testutils/mocks/services'
import { mockScanSummaryResponse } from '../testutils/mocks/xrayBodyScansApi'
import { todayInUk } from '../utils/dates'

jest.mock('@ministryofjustice/hmpps-azure-telemetry')
jest.mock('@ministryofjustice/hmpps-prison-permissions-lib', () => {
  // ensure permissions library is properly installed into nunjucks environment
  type Module = typeof import('@ministryofjustice/hmpps-prison-permissions-lib')
  const realModule = jest.requireActual<Module>('@ministryofjustice/hmpps-prison-permissions-lib')
  const mockedModule = jest.createMockFromModule<Module>('@ministryofjustice/hmpps-prison-permissions-lib')
  return { ...mockedModule, setupNunjucksPermissions: realModule.setupNunjucksPermissions }
})
jest.mock('../data/prisonApi')
jest.mock('../data/prisonerSearchApiClient')
jest.mock('../data/xrayBodyScansApiClient')
jest.mock('../services/auditService')
jest.mock('../services/prisonService')

const { auditService, prisonService, prisonerSearchApiClient, xrayBodyScansApiClient } = mockServices

const prisonerNumber = 'A1234BC'

let app: Express

beforeEach(() => {
  mockAuditService(auditService)
  prisonerSearchApiClient.getPrisoner.mockResolvedValueOnce(mockPrisoner(prisonerNumber))
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('scan router', () => {
  describe('overview page', () => {
    const url = `/prisoner/${prisonerNumber}/scan-overview`

    beforeEach(() => {
      mockGrantPrisonerPermissions(PrisonerBasePermission.read, XRayBodyScansPermission.read_scans)
      prisonService.getPrisonNames.mockImplementation(mockPrisonNamesImpl)
    })

    it.each([
      { scenario: 'fails base check', grantPermissions: mockGrantNoPrisonerPermissions },
      {
        scenario: 'fails x-ray body scans default check',
        grantPermissions: () => mockGrantPrisonerPermissions(PrisonerBasePermission.read),
      },
    ])('should redirect to auth error page when unauthorised: $scenario', ({ grantPermissions }) => {
      grantPermissions()
      app = appWithAllRoutes({ services: mockServices })

      return request(app)
        .get(url)
        .expect(302)
        .expect('Location', '/authError')
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
          expect(xrayBodyScansApiClient.getScanSummary).not.toHaveBeenCalled()
          expect(xrayBodyScansApiClient.listScans).not.toHaveBeenCalled()
        })
    })

    it('should allow access when permission is granted', () => {
      app = appWithAllRoutes({ services: mockServices })
      xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
        mockScanSummaryResponse({
          prisonerNumber,
          today: todayInUk(),
          relevantAlerts: [],
        }),
      )
      xrayBodyScansApiClient.listScans.mockResolvedValueOnce(emptyPageResponse())

      return request(app)
        .get(url)
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('X-ray body scans')
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
          expect(xrayBodyScansApiClient.getScanSummary).toHaveBeenCalled()
          expect(xrayBodyScansApiClient.listScans).toHaveBeenCalled()

          expect(telemetry.trackEvent).toHaveBeenCalledWith('XRBSEntryPoint', {
            activeCaseLoadId: 'MDI',
            entryPoint: 'other',
            page: '/scan-overview',
            prisonerNumber,
            username: 'user1',
          })
        })
    })

    it.each([
      { scenario: 'scan list page', querystring: 'entryPoint=xrbs-summary', expectedEntryPoint: 'xrbs-summary' },
      {
        scenario: 'WPIP',
        querystring: `wpipReturnPath=%2Frecent-arrivals%2F${prisonerNumber}%2Fsummary`,
        expectedEntryPoint: 'wpip',
      },
    ])('should track entry point from $scenario in Azure telemetry', ({ querystring, expectedEntryPoint }) => {
      app = appWithAllRoutes({ services: mockServices })
      xrayBodyScansApiClient.getScanSummary.mockResolvedValueOnce(
        mockScanSummaryResponse({
          prisonerNumber,
          today: todayInUk(),
          relevantAlerts: [],
        }),
      )
      xrayBodyScansApiClient.listScans.mockResolvedValueOnce(emptyPageResponse())

      return request(app)
        .get(`${url}?${querystring}`)
        .expect(200)
        .expect(() => {
          expect(telemetry.trackEvent).toHaveBeenCalledWith('XRBSEntryPoint', {
            activeCaseLoadId: 'MDI',
            entryPoint: expectedEntryPoint,
            page: '/scan-overview',
            prisonerNumber,
            username: 'user1',
          })
        })
    })

    it('should show 404 page when prisoner is not found', () => {
      app = appWithAllRoutes({ services: mockServices })
      prisonerSearchApiClient.getPrisoner.mockReset()
      prisonerSearchApiClient.getPrisoner.mockResolvedValueOnce(null)

      return request(app)
        .get(url)
        .expect(404)
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
          expect(xrayBodyScansApiClient.getScanSummary).not.toHaveBeenCalled()
          expect(xrayBodyScansApiClient.listScans).not.toHaveBeenCalled()
          expect(telemetry.trackEvent).not.toHaveBeenCalled()
        })
    })

    it('should redirect to DPS home page when user has no active caseload', () => {
      app = appWithAllRoutes({
        services: mockServices,
        userSupplier: () => ({ ...user, activeCaseLoadId: undefined }),
      })

      return request(app)
        .get(url)
        .expect(302)
        .expect('Location', 'http://localhost:3001/dps-home')
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).not.toHaveBeenCalled()
          expect(xrayBodyScansApiClient.getScanSummary).not.toHaveBeenCalled()
          expect(xrayBodyScansApiClient.listScans).not.toHaveBeenCalled()
          expect(telemetry.trackEvent).not.toHaveBeenCalled()
        })
    })
  })

  describe('recording page', () => {
    const url = `/prisoner/${prisonerNumber}/record-scan`

    beforeEach(() => {
      mockGrantPrisonerPermissions(
        PrisonerBasePermission.read,
        XRayBodyScansPermission.read_scans,
        XRayBodyScansPermission.edit_scans,
      )
    })

    it.each([
      { scenario: 'fails base check', grantPermissions: mockGrantNoPrisonerPermissions },
      {
        scenario: 'fails x-ray body scans default check',
        grantPermissions: () => mockGrantPrisonerPermissions(PrisonerBasePermission.read),
      },
      {
        scenario: 'fails x-ray body scans edit check (currently matches default check)',
        grantPermissions: () =>
          mockGrantPrisonerPermissions(PrisonerBasePermission.read, XRayBodyScansPermission.read_scans),
      },
    ])('should redirect to auth error page when unauthorised: $scenario', ({ grantPermissions }) => {
      grantPermissions()
      app = appWithAllRoutes({ services: mockServices })

      return request(app)
        .get(url)
        .expect(302)
        .expect('Location', '/authError')
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
        })
    })

    it('should allow access when permission is granted', () => {
      app = appWithAllRoutes({ services: mockServices })

      return request(app)
        .get(url)
        .expect(200)
        .expect(res => {
          expect(res.text).toContain('Record an X-ray body scan')
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')

          expect(telemetry.trackEvent).toHaveBeenCalledWith('XRBSEntryPoint', {
            activeCaseLoadId: 'MDI',
            entryPoint: 'other',
            page: '/record-scan',
            prisonerNumber,
            username: 'user1',
          })
        })
    })

    it.each([
      { scenario: 'scan list page', querystring: 'entryPoint=xrbs-summary', expectedEntryPoint: 'xrbs-summary' },
      {
        scenario: 'WPIP',
        querystring: `wpipReturnPath=%2Frecent-arrivals%2F${prisonerNumber}%2Fsummary`,
        expectedEntryPoint: 'wpip',
      },
    ])('should track entry point from $scenario in Azure telemetry', ({ querystring, expectedEntryPoint }) => {
      app = appWithAllRoutes({ services: mockServices })

      return request(app)
        .get(`${url}?${querystring}`)
        .expect(200)
        .expect(() => {
          expect(telemetry.trackEvent).toHaveBeenCalledWith('XRBSEntryPoint', {
            activeCaseLoadId: 'MDI',
            entryPoint: expectedEntryPoint,
            page: '/record-scan',
            prisonerNumber,
            username: 'user1',
          })
        })
    })

    it('should show 404 page when prisoner is not found', () => {
      app = appWithAllRoutes({ services: mockServices })
      prisonerSearchApiClient.getPrisoner.mockReset()
      prisonerSearchApiClient.getPrisoner.mockResolvedValueOnce(null)

      return request(app)
        .get(url)
        .expect(404)
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
          expect(telemetry.trackEvent).not.toHaveBeenCalled()
        })
    })

    it('should redirect to DPS home page when user has no active caseload', () => {
      app = appWithAllRoutes({
        services: mockServices,
        userSupplier: () => ({ ...user, activeCaseLoadId: undefined }),
      })

      return request(app)
        .get(url)
        .expect(302)
        .expect('Location', 'http://localhost:3001/dps-home')
        .expect(() => {
          expect(prisonerSearchApiClient.getPrisoner).not.toHaveBeenCalled()
          expect(telemetry.trackEvent).not.toHaveBeenCalled()
        })
    })
  })

  it('should redirect to scans list when trying to go to person’s link if they pass the base check', () => {
    mockGrantPrisonerPermissions(PrisonerBasePermission.read)
    app = appWithAllRoutes({ services: mockServices })

    return request(app)
      .get(`/prisoner/${prisonerNumber}`)
      .expect(302)
      .expect('Location', `/prisoner/${prisonerNumber}/scan-overview`)
      .expect(() => {
        expect(prisonerSearchApiClient.getPrisoner).toHaveBeenCalledWith(prisonerNumber, 'user1')
        expect(xrayBodyScansApiClient.getScanSummary).not.toHaveBeenCalled()
        expect(xrayBodyScansApiClient.listScans).not.toHaveBeenCalled()
        expect(telemetry.trackEvent).not.toHaveBeenCalled()
      })
  })
})
