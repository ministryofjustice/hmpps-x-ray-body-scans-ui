import { type Page, expect, test } from '@playwright/test'
import { DEFAULT_ROLES, login, resetStubs } from '../testUtils'
import { daysAgo, formatIsoDate, todayInUk } from '../../server/utils/dates'
import type { ScanResponse } from '../../server/data/interfaces/xrayBodyScansApi'
import { badRequestErrorResponse, notFoundErrorResponse } from '../../server/testutils/mocks/errorResponse'
import { caseloadLEI } from '../../server/testutils/mocks/componentsApi'
import { mockPrisoner } from '../../server/testutils/mocks/prisonerSearchApi'
import {
  mockDoNotScanAlert,
  mockInternalSecretorAlert,
  mockScanResponse,
  mockScanSummaryResponse,
} from '../../server/testutils/mocks/xrayBodyScansApi'
import microFrontendComponents from '../mockApis/microFrontendComponents'
import prisonerSearchApi from '../mockApis/prisonerSearchApi'
import wpipUI from '../mockApis/wpipUI'
import xrayBodyScansApi from '../mockApis/xrayBodyScansApi'
import AuthErrorPage from '../pages/authErrorPage'
import CreateScanPage from '../pages/createScanPage'
import CreateScanSuccessPage from '../pages/createScanSuccessPage'

const prisonerNumber = 'A1234BC'
const prisoner = mockPrisoner(prisonerNumber)

const startAtPath = `/prisoner/${prisonerNumber}/record-scan`

test.describe('Create scan page', () => {
  test.beforeEach(async () => {
    await Promise.all([
      microFrontendComponents.stubComponents(),
      prisonerSearchApi.stubGetPrisoner(prisonerNumber, prisoner),
    ])
  })

  test.afterEach(async () => {
    await resetStubs()
  })

  async function startOnCreateScanPage(page: Page, querystring = '', roles = DEFAULT_ROLES): Promise<CreateScanPage> {
    const response = await login(page, `${startAtPath}${querystring}`, { roles })
    expect(response?.status()).toBe(200)
    return CreateScanPage.verifyOnPage(page, 'John Smith')
  }

  test.describe('Page display', () => {
    test('404 page when prisoner not found', async ({ page }) => {
      await Promise.all([prisonerSearchApi.stubGetPrisoner('B2222BB', notFoundErrorResponse)])

      const response = await login(page, '/prisoner/B2222BB/record-scan')

      expect(response?.status()).toBe(404)
    })

    test('Page shows', async ({ page }) => {
      const createScanPage = await startOnCreateScanPage(page)

      // breadcrumbs
      await expect(createScanPage.returnToWpipLink).not.toBeVisible()
      await expect(createScanPage.getBreadcrumbs()).resolves.toEqual([
        { text: 'Digital Prison Services', href: 'http://localhost:9091/dpshomepage' },
        { text: 'Smith, John', href: `http://localhost:9091/profile/prisoner/${prisonerNumber}` },
        { text: 'X-ray body scans', href: `/prisoner/${prisonerNumber}/scan-overview` },
      ])

      // radio button order
      const justificationRadios = await createScanPage.justificationFormGroup.getByRole('radio').all()
      expect(justificationRadios).toHaveLength(2)
      await expect(justificationRadios[0]).toHaveAccessibleName('Intelligence-led cohort')
      await expect(justificationRadios[0]).toHaveAccessibleDescription(
        'The prisoner was selected for scanning as part of a group identified through security intelligence.',
      )
      await expect(justificationRadios[1]).toHaveAccessibleName('Reasonable suspicion')
      await expect(justificationRadios[1]).toHaveAccessibleDescription(
        'An individual prisoner was selected for scanning because there were reasonable grounds for suspicion.',
      )
      const outcomeRadios = await createScanPage.outcomeFormGroup.getByRole('radio').all()
      expect(outcomeRadios).toHaveLength(3)
      await expect(outcomeRadios[0]).toHaveAccessibleName('Inconclusive')
      await expect(outcomeRadios[0]).toHaveAccessibleDescription('The image could not be interpreted.')
      await expect(outcomeRadios[1]).toHaveAccessibleName('Negative')
      await expect(outcomeRadios[1]).toHaveAccessibleDescription(
        'The image does not indicate an illicit or unauthorised item is internally concealed.',
      )
      await expect(outcomeRadios[2]).toHaveAccessibleName('Positive')
      await expect(outcomeRadios[2]).toHaveAccessibleDescription(
        'The image indicates that an illicit or unauthorised item may be internally concealed.',
      )

      // nothing is pre-selected
      await expect(createScanPage.getFormValues()).resolves.toEqual(
        expect.not.objectContaining({
          scanDateOption: expect.anything(),
          justification: expect.anything(),
          outcome: expect.anything(),
        }),
      )

      // no alerts
      await expect(createScanPage.alert).not.toBeVisible()
      await expect(createScanPage.infoAlert).not.toBeVisible()

      // cancel link
      await expect(createScanPage.cancelLink).toHaveAttribute('href', `/prisoner/${prisonerNumber}/scan-overview`)
    })

    test('Links back to WPIP for users who came from there', async ({ page }) => {
      const createScanPage = await startOnCreateScanPage(page, '?wpipReturnPath=%2Frecent-arrivals%3Fsearch%3DJohn')

      // breadcrumbs
      await expect(createScanPage.returnToWpipLink).toContainText('John Smith arrival summary')
      await expect(createScanPage.returnToWpipLink).toHaveAttribute(
        'href',
        'http://localhost:9091/welcome/recent-arrivals?search=John',
      )

      // cancel link
      await expect(createScanPage.cancelLink).toHaveAttribute(
        'href',
        'http://localhost:9091/welcome/recent-arrivals?search=John',
      )

      // end WPIP journey
      await wpipUI.stubWpipRecentArrivals()
      await createScanPage.cancelLink.click()
      await page.goto(startAtPath)
      await expect(createScanPage.returnToWpipLink).not.toBeVisible()
    })

    function stubRecentlyLeftPrisoner(): Promise<unknown> {
      return Promise.all([
        microFrontendComponents.stubComponents({ caseLoads: [caseloadLEI] }),
        prisonerSearchApi.stubGetPrisoner(prisonerNumber, {
          ...prisoner,
          previousPrisonId: 'LEI',
          previousPrisonLeavingDate: formatIsoDate(daysAgo(5)),
        }),
      ])
    }

    function stubPrisonerInTransfer(): Promise<unknown> {
      return prisonerSearchApi.stubGetPrisoner(prisonerNumber, {
        ...prisoner,
        prisonId: 'TRN',
        prisonName: 'Transfer',
      })
    }

    function stubReleasedPrisoner(): Promise<unknown> {
      return prisonerSearchApi.stubGetPrisoner(prisonerNumber, {
        ...prisoner,
        prisonId: 'OUT',
        prisonName: 'Outside',
      })
    }

    for (const { scenario, setup, requiredRole, requiredRoleName, expectedRecordingPrison } of [
      {
        scenario: 'a prisoner who has recently left user’s case loads',
        setup: stubRecentlyLeftPrisoner,
        requiredRole: 'ROLE_GLOBAL_SEARCH',
        requiredRoleName: 'global search',
        expectedRecordingPrison: 'Leeds (HMP)',
      },
      {
        scenario: 'a prisoner being transferred',
        setup: stubPrisonerInTransfer,
        requiredRole: 'ROLE_GLOBAL_SEARCH',
        requiredRoleName: 'global search',
        expectedRecordingPrison: 'Moorland (HMP & YOI)',
      },
      {
        scenario: 'a released prisoner',
        setup: stubReleasedPrisoner,
        requiredRole: 'ROLE_INACTIVE_BOOKINGS',
        requiredRoleName: 'inactive bookings',
        expectedRecordingPrison: 'Moorland (HMP & YOI)',
      },
    ]) {
      test(`Page shows for ${scenario} with ${requiredRoleName} role`, async ({ page }) => {
        await setup()
        await login(page, startAtPath, { roles: [...DEFAULT_ROLES, requiredRole] })
        const createScanPage = await CreateScanPage.verifyOnPage(page, 'John Smith')

        await expect(createScanPage.infoAlert).toContainText(`This scan will be recorded at ${expectedRecordingPrison}`)
        await expect(createScanPage.infoAlert).toContainText('John Smith is not at this establishment.')
        await expect(createScanPage.infoAlert).toContainText(
          `Enter the scan details if it took place at ${expectedRecordingPrison}.`,
        )
      })

      test(`Page inaccessible for ${scenario} without ${requiredRoleName} role`, async ({ page }) => {
        await setup()
        await login(page, startAtPath)
        await AuthErrorPage.verifyOnPage(page)
      })
    }
  })

  test.describe('Recording a scan successfully', () => {
    async function expectSuccessPage(
      page: Page,
      scan: ScanResponse,
      linksBackToWpip = false,
    ): Promise<CreateScanSuccessPage> {
      const createScanSuccessPage = await CreateScanSuccessPage.verifyOnPage(page)

      // no breadcrumbs
      await expect(createScanSuccessPage.breadcrumbs).not.toBeVisible()

      // links
      await expect(createScanSuccessPage.addCaseNoteLink).toHaveAttribute(
        'href',
        `/prisoner/${prisonerNumber}/scan/${scan.id}/add-a-scan-case-note`,
      )
      if (linksBackToWpip) {
        await expect(createScanSuccessPage.returnButton).toContainText('Return to prisoner’s arrival summary')
        await expect(createScanSuccessPage.returnButton).toHaveAttribute(
          'href',
          'http://localhost:9091/welcome/recent-arrivals?search=John',
        )
      } else {
        await expect(createScanSuccessPage.returnButton).toContainText('Return to X-ray body scans')
        await expect(createScanSuccessPage.returnButton).toHaveAttribute(
          'href',
          `/prisoner/${prisonerNumber}/scan-overview`,
        )
      }
      await expect(createScanSuccessPage.viewProfileLink).toHaveAttribute(
        'href',
        `http://localhost:9091/profile/prisoner/${prisonerNumber}`,
      )

      return createScanSuccessPage
    }

    test('Can record a negative scan for today', async ({ page }) => {
      const today = todayInUk()

      const createScanPage = await startOnCreateScanPage(page)

      await createScanPage.checkRadioButton('Today', { exact: false })
      await createScanPage.checkRadioButton('Intelligence-led cohort')
      await createScanPage.checkRadioButton('Negative')

      // radio buttons selected
      await expect(createScanPage.getFormValues()).resolves.toEqual(
        expect.objectContaining({
          scanDateOption: 'today',
          justification: 'INTELLIGENCE',
          outcome: 'NEGATIVE',
        }),
      )

      const response: ScanResponse = {
        ...mockScanResponse(prisonerNumber, today),
        justification: 'INTELLIGENCE',
        justificationDescription: 'Intelligence-led cohort',
        outcome: 'NEGATIVE',
        outcomeDescription: 'Negative',
      }
      await Promise.all([
        xrayBodyScansApi.stubCreateScan(
          prisonerNumber,
          {
            prisonId: 'MDI',
            scanDate: formatIsoDate(today),
            justification: 'INTELLIGENCE',
            outcome: 'NEGATIVE',
            createdBy: 'USER1',
          },
          response,
        ),
        xrayBodyScansApi.stubGetScanSummary(
          prisonerNumber,
          mockScanSummaryResponse({
            prisonerNumber,
            today,
            relevantAlerts: [],
          }),
          { includeAlerts: true },
        ),
      ])

      await createScanPage.saveButton.click()

      const createScanSuccessPage = await expectSuccessPage(page, response)

      await expect(createScanSuccessPage.panel).toContainText('Name: John Smith')
      await expect(createScanSuccessPage.getSummaryList()).resolves.toEqual([
        { key: 'Date', value: expect.stringContaining(today.year.toString()) },
        { key: 'Reason', value: 'Intelligence-led cohort' },
        { key: 'Result', value: 'Negative' },
      ])
      await expect(createScanSuccessPage.internalSecretorAlert).not.toBeVisible()
    })

    test('Can record a positive scan on another date', async ({ page }) => {
      const yesterday = daysAgo(1)
      const yesterdayString = formatIsoDate(yesterday)
      const [yesterdayYear, yesterdayMonth, yesterdayDay] = yesterdayString
        .split('-')
        .map(component => component.replace(/^0+/, ''))

      const createScanPage = await startOnCreateScanPage(page)

      await createScanPage.checkRadioButton('Another date')
      await createScanPage.typeScanDateComponent('Day', yesterdayDay)
      await createScanPage.typeScanDateComponent('Month', yesterdayMonth)
      await createScanPage.typeScanDateComponent('Year', yesterdayYear)
      await createScanPage.checkRadioButton('Reasonable suspicion')
      await createScanPage.checkRadioButton('Positive')

      // radio buttons selected
      await expect(createScanPage.getFormValues()).resolves.toEqual(
        expect.objectContaining({
          scanDateOption: 'other',
          justification: 'REASONABLE_SUSPICION',
          outcome: 'POSITIVE',
        }),
      )

      const response: ScanResponse = {
        ...mockScanResponse(prisonerNumber, yesterday),
        justification: 'REASONABLE_SUSPICION',
        justificationDescription: 'Reasonable suspicion',
        outcome: 'POSITIVE',
        outcomeDescription: 'Positive',
      }
      await Promise.all([
        xrayBodyScansApi.stubCreateScan(
          prisonerNumber,
          {
            prisonId: 'MDI',
            scanDate: yesterdayString,
            justification: 'REASONABLE_SUSPICION',
            outcome: 'POSITIVE',
            createdBy: 'USER1',
          },
          response,
        ),
        xrayBodyScansApi.stubGetScanSummary(
          prisonerNumber,
          mockScanSummaryResponse({
            prisonerNumber,
            today: todayInUk(),
            relevantAlerts: [mockDoNotScanAlert],
          }),
          { includeAlerts: true },
        ),
      ])

      await createScanPage.saveButton.click()

      const createScanSuccessPage = await expectSuccessPage(page, response)

      await expect(createScanSuccessPage.panel).toContainText('Name: John Smith')
      await expect(createScanSuccessPage.getSummaryList()).resolves.toEqual([
        { key: 'Date', value: expect.stringContaining(yesterday.year.toString()) },
        { key: 'Reason', value: 'Reasonable suspicion' },
        { key: 'Result', value: 'Positive' },
      ])
      await expect(createScanSuccessPage.internalSecretorAlert).not.toBeVisible()
    })

    for (const { scenario, hasUpdateAlertRole } of [
      { scenario: 'view it', hasUpdateAlertRole: false },
      { scenario: 'edit it', hasUpdateAlertRole: true },
    ]) {
      test(`Can record a scan for someone with the internal secretor alert and ${scenario}`, async ({ page }) => {
        const yesterday = daysAgo(1)

        const roles = [...DEFAULT_ROLES]
        if (hasUpdateAlertRole) {
          roles.push('ROLE_UPDATE_ALERT')
        }
        const createScanPage = await startOnCreateScanPage(page, '', roles)

        await createScanPage.checkRadioButton('Yesterday', { exact: false })
        await createScanPage.checkRadioButton('Intelligence-led cohort')
        await createScanPage.checkRadioButton('Negative')

        // radio buttons selected
        await expect(createScanPage.getFormValues()).resolves.toEqual(
          expect.objectContaining({
            scanDateOption: 'yesterday',
            justification: 'INTELLIGENCE',
            outcome: 'NEGATIVE',
          }),
        )

        const response: ScanResponse = {
          ...mockScanResponse(prisonerNumber, yesterday),
          justification: 'INTELLIGENCE',
          justificationDescription: 'Intelligence-led cohort',
          outcome: 'NEGATIVE',
          outcomeDescription: 'Negative',
        }
        await Promise.all([
          xrayBodyScansApi.stubCreateScan(
            prisonerNumber,
            {
              prisonId: 'MDI',
              scanDate: formatIsoDate(yesterday),
              justification: 'INTELLIGENCE',
              outcome: 'NEGATIVE',
              createdBy: 'USER1',
            },
            response,
          ),
          xrayBodyScansApi.stubGetScanSummary(
            prisonerNumber,
            mockScanSummaryResponse({
              prisonerNumber,
              today: todayInUk(),
              relevantAlerts: [mockInternalSecretorAlert],
            }),
            { includeAlerts: true },
          ),
        ])

        await createScanPage.saveButton.click()

        const createScanSuccessPage = await expectSuccessPage(page, response)

        if (hasUpdateAlertRole) {
          await expect(createScanSuccessPage.internalSecretorAlertLink).toContainText('Update internal secretor alert')
          await expect(createScanSuccessPage.internalSecretorAlertLink).toHaveAttribute(
            'href',
            `http://localhost:9091/profile/prisoner/${prisonerNumber}/alerts/${mockInternalSecretorAlert.id}/add-more-details`,
          )
        } else {
          await expect(createScanSuccessPage.internalSecretorAlertLink).toContainText('View the alert details')
          await expect(createScanSuccessPage.internalSecretorAlertLink).toHaveAttribute(
            'href',
            `http://localhost:9091/profile/prisoner/${prisonerNumber}/alerts/detail?ids=${mockInternalSecretorAlert.id}`,
          )
        }
      })
    }

    test('Can record a scan and link back to WPIP for users who came from there', async ({ page }) => {
      const today = todayInUk()

      let createScanPage = await startOnCreateScanPage(page, '?wpipReturnPath=%2Frecent-arrivals%3Fsearch%3DJohn')

      await createScanPage.checkRadioButton('Today', { exact: false })
      await createScanPage.checkRadioButton('Intelligence-led cohort')
      await createScanPage.checkRadioButton('Negative')

      const response: ScanResponse = {
        ...mockScanResponse(prisonerNumber, today),
        justification: 'INTELLIGENCE',
        justificationDescription: 'Intelligence-led cohort',
        outcome: 'NEGATIVE',
        outcomeDescription: 'Negative',
      }
      await Promise.all([
        xrayBodyScansApi.stubCreateScan(
          prisonerNumber,
          {
            prisonId: 'MDI',
            scanDate: formatIsoDate(today),
            justification: 'INTELLIGENCE',
            outcome: 'NEGATIVE',
            createdBy: 'USER1',
          },
          response,
        ),
        xrayBodyScansApi.stubGetScanSummary(
          prisonerNumber,
          mockScanSummaryResponse({
            prisonerNumber,
            today: todayInUk(),
            relevantAlerts: [],
          }),
          { includeAlerts: true },
        ),
      ])

      await createScanPage.saveButton.click()

      const createScanSuccessPage = await expectSuccessPage(page, response, true)

      // end WPIP journey
      await wpipUI.stubWpipRecentArrivals()
      await createScanSuccessPage.returnButton.click()
      await page.goto(startAtPath)
      createScanPage = await CreateScanPage.verifyOnPage(page, 'John Smith')
      await expect(createScanPage.returnToWpipLink).not.toBeVisible()
    })
  })

  test.describe('Errors when recording a scan', () => {
    test('Shows an error message when one required field was not selected', async ({ page }) => {
      let createScanPage = await startOnCreateScanPage(page)

      await createScanPage.checkRadioButton('Today', { exact: false })
      await createScanPage.checkRadioButton('Intelligence-led cohort')
      // outcome not selected

      await createScanPage.saveButton.click()

      createScanPage = await CreateScanPage.verifyOnPage(page, 'John Smith')

      // error summary shows
      await expect(createScanPage.getErrorSummary()).resolves.toEqual([
        { text: 'Select the result of the scan', href: '#outcome' },
      ])
      await expect(createScanPage.alert).not.toBeVisible()

      // user-entered details reappear
      await expect(createScanPage.getFormValues()).resolves.toEqual(
        expect.objectContaining({
          scanDateOption: 'today',
          justification: 'INTELLIGENCE',
        }),
      )
    })

    test('Shows an error messages when there are several errors', async ({ page }) => {
      let createScanPage = await startOnCreateScanPage(page)

      await createScanPage.checkRadioButton('Another date')
      await createScanPage.typeScanDateComponent('Month', 'July')
      await createScanPage.typeScanDateComponent('Year', '2026')
      // invalid date
      await createScanPage.checkRadioButton('Reasonable suspicion')
      // outcome not selected

      await createScanPage.saveButton.click()

      createScanPage = await CreateScanPage.verifyOnPage(page, 'John Smith')

      // error summary shows
      await expect(createScanPage.getErrorSummary()).resolves.toEqual([
        { text: 'Enter a real date', href: '#scanDate' },
        { text: 'Select the result of the scan', href: '#outcome' },
      ])
      await expect(createScanPage.alert).not.toBeVisible()
      // errors messages show
      await expect(createScanPage.scanDateConditional).toContainText('Enter a real date')
      await expect(createScanPage.getScanDateComponentErrors()).resolves.toEqual({
        day: true,
        month: true,
        year: false,
      })
      await expect(createScanPage.justificationFormGroup).not.toContainText('Select why the scan was carried out')
      await expect(createScanPage.outcomeFormGroup).toContainText('Select the result of the scan')

      // user-entered details reappear, even if invalid
      await expect(createScanPage.getFormValues()).resolves.toEqual(
        expect.objectContaining({
          scanDateOption: 'other',
          'scanDate-day': '',
          'scanDate-month': 'July',
          'scanDate-year': '2026',
          justification: 'REASONABLE_SUSPICION',
        }),
      )
    })

    test('Shows an error message when api call fails', async ({ page }) => {
      let createScanPage = await startOnCreateScanPage(page)

      await createScanPage.checkRadioButton('Today', { exact: false })
      await createScanPage.checkRadioButton('Intelligence-led cohort')
      await createScanPage.checkRadioButton('Negative')

      // simulate 400 bad response (eg. if api contract changed but ui has not been updated)
      await xrayBodyScansApi.stubCreateScan(
        prisonerNumber,
        {
          prisonId: 'MDI',
          scanDate: formatIsoDate(todayInUk()),
          justification: 'INTELLIGENCE',
          outcome: 'NEGATIVE',
          createdBy: 'USER1',
        },
        badRequestErrorResponse,
      )

      await createScanPage.saveButton.click()

      createScanPage = await CreateScanPage.verifyOnPage(page, 'John Smith')

      // error alert shows, but not error summary
      await expect(createScanPage.getErrorSummary()).resolves.toBeNull()
      await expect(createScanPage.alert).toContainText('The details could not be recorded')
    })
  })
})
