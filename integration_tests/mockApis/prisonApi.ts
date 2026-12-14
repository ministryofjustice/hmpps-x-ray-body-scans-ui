import fs from 'fs/promises'
import type { Response, SuperAgentRequest } from 'superagent'
import { stubFor, stubPing } from './wiremock'

export default {
  stubPing: (httpStatus = 200): SuperAgentRequest => stubPing('/prison-api', httpStatus),

  async stubPrisonerPhoto(prisonerNumber: string, getFullSizedImage = false): Promise<Response> {
    const photo = await fs.readFile('assets/images/photo-unavailable.jpeg', { encoding: 'base64' })
    return stubFor({
      request: {
        method: 'GET',
        urlPath: `/prison-api/api/bookings/offenderNo/${prisonerNumber}/image/data`,
        queryParameters: { fullSizeImage: { equalTo: getFullSizedImage ? 'true' : 'false' } },
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/jpeg' },
        base64Body: photo,
      },
    })
  },
}
