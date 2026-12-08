/* eslint-disable no-param-reassign */
import * as z from 'zod'
import type { ListScansRequest } from '../data/interfaces/xrayBodyScansApi'
import { todayInUk } from '../utils/dates'

const historicYearsToShow = 2
function getHistoricYears(): { currentYear: number; historicYears: number[] } {
  const { year: currentYear } = todayInUk()
  return {
    currentYear,
    historicYears: Array.from({ length: historicYearsToShow }).map((_, i) => currentYear - i - 1),
  }
}

const optionalNumber = z.preprocess(
  // preprocess '' to undefined otherwise it coerces to 0
  v => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.coerce.number().optional(),
)

const baseListScansForm = z.preprocess(
  (form: Record<string, string | string[] | undefined>) => {
    // take the last value for any repeated parameters
    if (form && typeof form === 'object') {
      Object.getOwnPropertyNames(form).forEach(field => {
        if (Array.isArray(form[field])) {
          form[field] = form[field].at(-1)
        }
      })
    }
    return form
  },
  z.object({
    year: z.union([z.literal('all'), optionalNumber]),
    page: z.union([z.literal('all'), optionalNumber.default(0)]),
    sort: z.string().optional(),
  }),
)

export const listScansForm = baseListScansForm
  // force defaults when there’s an error
  .superRefine(
    (form, ctx) => {
      ctx.issues = ctx.issues.filter(issue => {
        const field = issue?.path?.[0]
        if (field === 'year') {
          form.year = undefined
          return false
        }
        if (field === 'page') {
          form.page = 0
          return false
        }
        return true
      })
    },
    {
      when(payload) {
        return !baseListScansForm.safeParse(payload.value).success
      },
    },
  )
  // transform into ListScansRequest and variables needed by the scansList.njk template
  .transform(({ year, page, sort: sortOrder }) => {
    const { currentYear, historicYears } = getHistoricYears()

    if (typeof year === 'number' && !historicYears.includes(year)) {
      year = undefined
    }

    let size: number | undefined
    if (page === 'all') {
      page = 0
      if (year !== 'all') {
        size = 5_000 // NB: not technically all :(
      }
    } else if (!Number.isSafeInteger(page) || page < 0) {
      page = 0
    }

    let sort: ListScansRequest['sort'] | undefined
    if (sortOrder?.trim() === 'scanDate') {
      sort = 'scanDate,ASC'
    } else if (sortOrder?.trim() === '-scanDate') {
      sort = 'scanDate,DESC'
    }

    const listScansRequest: ListScansRequest = { page, size, sort }
    if (year === 'all') {
      listScansRequest.fromScanDate = new Temporal.PlainDate(2000, 1, 1)
    } else if (typeof year === 'number') {
      const fromScanDate = new Temporal.PlainDate(year, 1, 1)
      const toScanDate = new Temporal.PlainDate(year + 1, 1, 1).subtract({ days: 1 })
      listScansRequest.fromScanDate = fromScanDate
      listScansRequest.toScanDate = toScanDate
    } else {
      const fromScanDate = new Temporal.PlainDate(currentYear, 1, 1)
      const toScanDate = todayInUk()
      listScansRequest.fromScanDate = fromScanDate
      listScansRequest.toScanDate = toScanDate
    }

    return {
      historicYears,
      yearFilter: year,
      listScansRequest,
    }
  })

export type ListScansForm = z.infer<typeof listScansForm>
export type ListScansFormInput = z.input<typeof listScansForm>
