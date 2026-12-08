import type { SuperAgentRequest } from 'superagent'
import { stubFor, stubPing } from './wiremock'
import { formatIsoDate, formatIsoDateTime, todayInUk } from '../../server/utils/dates'
import type { ErrorResponse } from '../../server/data/interfaces/errorResponse'
import type { PageResponse } from '../../server/data/interfaces/pagination'
import { emptyPageResponse } from '../../server/testutils/pagination'
import { mockScanSummaryResponse } from '../../server/testutils/mocks/xrayBodyScansApi'
import type {
  CreateScanCaseNoteRequest,
  CreateScanRequest,
  LegacyScanResponse,
  ListScansRequest,
  ScanCaseNoteResponse,
  ScanResponse,
  ScanSummaryRequest,
  ScanSummaryResponse,
} from '../../server/data/interfaces/xrayBodyScansApi'

export default {
  stubPing: (httpStatus = 200): SuperAgentRequest => stubPing('/xray-body-scans-api', httpStatus),

  stubGetScanSummary(
    prisonerNumber: string,
    response?: ScanSummaryResponse | ErrorResponse,
    request?: ScanSummaryRequest,
  ): SuperAgentRequest {
    const queryParameters: Record<string, { equalTo: string }> = {}
    if (request?.includeLatestScan) {
      queryParameters.includeLatestScan = { equalTo: 'true' }
    }
    if (request?.includeAlerts) {
      queryParameters.includeAlerts = { equalTo: 'true' }
    }
    const jsonBody = response ?? mockScanSummaryResponse({ prisonerNumber, today: todayInUk() })
    return stubFor({
      request: {
        method: 'GET',
        urlPath: `/xray-body-scans-api/prisoner/${prisonerNumber}/scan/summary`,
        queryParameters,
      },
      response: {
        status: response && 'userMessage' in response ? response.status : 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody:
          'fromScanDate' in jsonBody
            ? {
                ...jsonBody,
                latestScan: jsonBody.latestScan ? scanToRawScan(jsonBody.latestScan) : null,
                fromScanDate: formatIsoDate(jsonBody.fromScanDate),
                toScanDate: formatIsoDate(jsonBody.toScanDate),
              }
            : jsonBody,
      },
    })
  },

  stubGetScan(id: string, response: ScanResponse | ErrorResponse) {
    const jsonBody = 'userMessage' in response ? response : scanToRawScan(response)
    return stubFor({
      request: {
        method: 'GET',
        urlPath: `/xray-body-scans-api/scan/${id}`,
      },
      response: {
        status: 'userMessage' in response ? response.status : 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody,
      },
    })
  },

  stubListScans(
    prisonerNumber: string,
    response: PageResponse<ScanResponse | LegacyScanResponse> | ErrorResponse = emptyPageResponse(),
    request?: ListScansRequest,
  ): SuperAgentRequest {
    const queryParameters: Record<string, { equalTo: string }> = {}
    if (request?.fromScanDate) {
      queryParameters.fromScanDate = { equalTo: formatIsoDate(request.fromScanDate) }
    }
    if (request?.toScanDate) {
      queryParameters.toScanDate = { equalTo: formatIsoDate(request.toScanDate) }
    }
    const jsonBody =
      'content' in response
        ? {
            ...response,
            content: response.content.map(scanToRawScan),
          }
        : response
    return stubFor({
      request: {
        method: 'GET',
        urlPath: `/xray-body-scans-api/prisoner/${prisonerNumber}/scan`,
        queryParameters,
      },
      response: {
        status: response && 'userMessage' in response ? response.status : 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody,
      },
    })
  },

  stubGetScanCaseNote(scanId: string, response: ScanCaseNoteResponse | ErrorResponse): SuperAgentRequest {
    const jsonBody =
      'text' in response
        ? {
            ...response,
            createdAt: formatIsoDateTime(response.createdAt),
            occurredAt: formatIsoDateTime(response.occurredAt),
          }
        : response
    return stubFor({
      request: {
        method: 'GET',
        urlPath: `/xray-body-scans-api/scan/${scanId}/case-note`,
      },
      response: {
        status: response && 'userMessage' in response ? response.status : 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody,
      },
    })
  },

  stubCreateScanCaseNote(
    scanId: string,
    request: CreateScanCaseNoteRequest | undefined,
    response: ScanCaseNoteResponse | ErrorResponse,
  ): SuperAgentRequest {
    const jsonBody =
      'text' in response
        ? {
            ...response,
            createdAt: formatIsoDateTime(response.createdAt),
            occurredAt: formatIsoDateTime(response.occurredAt),
          }
        : response
    return stubFor({
      request: {
        method: 'POST',
        urlPath: `/xray-body-scans-api/scan/${scanId}/case-note`,
        ...(request ? { bodyPatterns: [{ equalToJson: request }] } : {}),
      },
      response: {
        status: response && 'userMessage' in response ? response.status : 201,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody,
      },
    })
  },

  stubCreateScan(
    prisonerNumber: string,
    request: CreateScanRequest,
    response: ScanResponse | ErrorResponse,
  ): SuperAgentRequest {
    const jsonBody = 'userMessage' in response ? response : scanToRawScan(response)
    return stubFor({
      request: {
        method: 'POST',
        urlPath: `/xray-body-scans-api/prisoner/${prisonerNumber}/scan`,
        bodyPatterns: [{ equalToJson: request }],
      },
      response: {
        status: 'userMessage' in response ? response.status : 201,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody,
      },
    })
  },
}

function scanToRawScan(scan: ScanResponse | LegacyScanResponse) {
  return scan.source === 'NOMIS'
    ? {
        ...scan,
        scanDate: scan.scanDate ? formatIsoDate(scan.scanDate) : null,
      }
    : {
        ...scan,
        scanDate: formatIsoDate(scan.scanDate),
        mergedAt: scan.mergedAt ? formatIsoDateTime(scan.mergedAt) : null,
        createdAt: formatIsoDateTime(scan.createdAt),
        lastModifiedAt: formatIsoDateTime(scan.lastModifiedAt),
      }
}
