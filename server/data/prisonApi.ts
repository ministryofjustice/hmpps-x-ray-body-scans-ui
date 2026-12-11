import type { Readable } from 'node:stream'
import { asSystem, RestClient } from '@ministryofjustice/hmpps-rest-client'
import type { AuthenticationClient } from '@ministryofjustice/hmpps-auth-clients'
import config from '../config'
import logger from '../../logger'

// eslint-disable-next-line import/prefer-default-export
export class PrisonApiClient extends RestClient {
  constructor(authenticationClient: AuthenticationClient) {
    super('Prison API', config.apis.prisonApi, logger, authenticationClient)
  }

  getPhoto(prisonerNumber: string, getFullSizedImage: boolean, username: string): Promise<Readable> {
    return this.stream(
      {
        path: `/api/bookings/offenderNo/${prisonerNumber}/image/data?fullSizeImage=${getFullSizedImage}`,
      },
      asSystem(username),
    )
  }
}
