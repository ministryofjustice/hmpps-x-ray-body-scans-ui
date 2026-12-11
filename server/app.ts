import express from 'express'
import { NotFound } from 'http-errors'
import { telemetryMiddleware } from '@ministryofjustice/hmpps-azure-telemetry'
import { getFrontendComponents, retrieveCaseLoadData } from '@ministryofjustice/hmpps-connect-dps-components'

import logger from '../logger'
import config from './config'
import nunjucksSetup from './utils/nunjucksSetup'
import errorHandler from './errorHandler'
import authorisationMiddleware from './middleware/authorisationMiddleware'

import setUpAuthentication from './middleware/setUpAuthentication'
import setUpCsrf from './middleware/setUpCsrf'
import setUpCurrentUser from './middleware/setUpCurrentUser'
import setUpHealthChecks from './middleware/setUpHealthChecks'
import setUpStaticResources from './middleware/setUpStaticResources'
import setUpWebRequestParsing from './middleware/setUpRequestParsing'
import setUpWebSecurity from './middleware/setUpWebSecurity'
import setUpWebSession from './middleware/setUpWebSession'
import { setUpSentry, setUpSentryErrorHandler } from './middleware/setUpSentry'

import routes from './routes'
import type { Services } from './services'

export default function createApp(services: Services): express.Application {
  const app = express()

  app.set('json spaces', 2)
  app.set('trust proxy', true)
  app.set('port', process.env.PORT || 3000)

  // middleware
  setUpSentry()
  app.use(setUpHealthChecks(services.applicationInfo))
  app.use(setUpWebSecurity())
  app.use(setUpWebSession())
  app.use(setUpWebRequestParsing())
  app.use(setUpStaticResources())
  nunjucksSetup(app)
  app.use(setUpAuthentication())
  app.use(authorisationMiddleware())
  app.use(setUpCsrf())
  app.use(setUpCurrentUser())

  // load DPS components and user case loads and services
  app.use(
    getFrontendComponents({
      logger,
      componentApiConfig: config.apis.componentApi,
      dpsUrl: config.serviceUrls.digitalPrison,
      requestOptions: { includeSharedData: true, environmentName: config.environmentName },
    }),
  )
  app.use(retrieveCaseLoadData({ logger, manageUsersApiConfig: config.apis.manageUsersApi }))
  app.use(
    telemetryMiddleware.addUserMetadataToTelemetry({
      getAttributes: req => ({ username: req.user?.username }),
    }),
  )

  // all application routes
  app.use(routes(services))

  // error handling
  app.use((_req, _res, next) => next(new NotFound()))
  setUpSentryErrorHandler(app)
  app.use(errorHandler(process.env.NODE_ENV === 'production'))

  return app
}
