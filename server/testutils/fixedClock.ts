/** 24/07/2026 12:07:41 Europe/London */
export const now = Temporal.PlainDateTime.from('2026-07-24T12:07:41+01:00')
/** 24/07/2026 midday Europe/London */
export const today = Temporal.PlainDate.from('2026-07-24T12:00:00+01:00')
/** 23/7/2026 midday Europe/London */
export const yesterday = Temporal.PlainDate.from('2026-07-23T12:00:00+01:00')
/** 1/1/2026 midday Europe/London */
export const startOfYear = Temporal.PlainDate.from('2026-01-01T12:00:00+00:00')

/** Fixes clock during tests so that now is 24/07/2026 12:07:41 (or provided date-time) in Europe/London */
export function fixedClock(fixedNow: Temporal.PlainDateTime = now): void {
  const epoch = fixedNow.toZonedDateTime('Europe/London').epochMilliseconds
  jest.useFakeTimers({ now: epoch, advanceTimers: true })
  jest.setSystemTime(epoch)
}
