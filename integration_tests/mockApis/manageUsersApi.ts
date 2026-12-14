import type { SuperAgentRequest } from 'superagent'
import type CaseLoad from '@ministryofjustice/hmpps-connect-dps-components/dist/types/CaseLoad'
import { stubFor, stubPing } from './wiremock'
import { caseloadMDI } from '../../server/testutils/mocks/componentsApi'

interface UserCaseload {
  id: string
  name: string
  function: string
}

export default {
  stubPing: (httpStatus = 200): SuperAgentRequest => stubPing('/manage-users', httpStatus),

  stubMyCaseloads(caseloads: CaseLoad[] = [caseloadMDI]): SuperAgentRequest {
    let activeCaseload: UserCaseload | null = null
    const userCaseloads = caseloads.map(caseLoad => {
      const userCaseload: UserCaseload = {
        id: caseLoad.caseLoadId,
        name: caseLoad.description,
        function: caseLoad.caseloadFunction,
      }
      if (caseLoad.currentlyActive && activeCaseload === null) {
        activeCaseload = userCaseload
      }
      return userCaseload
    })
    return stubFor({
      request: {
        method: 'GET',
        urlPath: '/manage-users/users/me/caseloads',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json;charset=UTF-8' },
        jsonBody: {
          // NB: incomplete response
          activeCaseload,
          caseloads: userCaseloads,
        },
      },
    })
  },
}
