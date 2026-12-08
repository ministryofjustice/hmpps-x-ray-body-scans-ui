const zonedNow = Temporal.ZonedDateTime.from('2026-07-24T12:07:41+01:00[Europe/London]')

/** 24/07/2026 12:07:41 Europe/London */
export const now = zonedNow.toPlainDateTime()
/** 24/07/2026 Europe/London */
export const today = now.toPlainDate()
/** 23/7/2026 Europe/London */
export const yesterday = today.subtract({ days: 1 })
/** 1/1/2026 Europe/London */
export const startOfYear = Temporal.PlainDate.from({ year: 2026, month: 1, day: 1 })

/** Fixes clock during tests so that now is 24/07/2026 12:07:41 (or provided date-time) in Europe/London */
export function fixedClock(fixedNow: Temporal.PlainDateTime = now): void {
  const epoch = fixedNow.toZonedDateTime('Europe/London').epochMilliseconds
  jest.useFakeTimers({ now: epoch, advanceTimers: true })
  jest.setSystemTime(epoch)
}
