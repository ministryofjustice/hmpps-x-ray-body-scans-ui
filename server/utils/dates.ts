// Utilities to make handling dates easier
// This application uses temporal plain date/date-time objects exclusively (classic dates are avoided altogether)

const ukTimezone = 'Europe/London' as const

/** Returns the date-time for “now” in Europe/London */
export function nowInUk(): Temporal.PlainDateTime {
  return Temporal.Now.plainDateTimeISO(ukTimezone)
}

/** Returns the date for “today” in Europe/London */
export function todayInUk(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO(ukTimezone)
}

/**
 * Parses ISO date strings excluding time
 *
 * Example: `2026-07-24` → `PlainDate`
 */
export function parseIsoDate(input: string): Temporal.PlainDate {
  if (input?.includes('T') || input?.length !== 10) {
    throw new Error('Temporal error: not in date-only format')
  }
  return Temporal.PlainDate.from(input, { overflow: 'reject' })
}

/**
 * Parses ISO and RFC 9557 date strings including time (converted to be Europe/London).
 * When offset from UTC or time zone are not provided, assumed to be Europe/London.
 *
 * Example: `2026-07-24T12:07:41+01:00` → `PlainDateTime`
 */
export function parseIsoDateTime(input: string): Temporal.PlainDateTime {
  if (!input?.includes('T')) {
    throw new Error('Temporal error: missing time')
  }
  if (input.endsWith('Z')) {
    // UTC 'Z' suffix is unsupported by temporal api
    return Temporal.PlainDateTime.from(input.slice(0, -1), { overflow: 'reject' })
      .toZonedDateTime('UTC')
      .withTimeZone(ukTimezone)
      .toPlainDateTime()
  }
  try {
    return Temporal.ZonedDateTime.from(input, { overflow: 'reject' }).withTimeZone(ukTimezone).toPlainDateTime()
  } catch {
    try {
      return Temporal.Instant.from(input).toZonedDateTimeISO(ukTimezone).toPlainDateTime()
    } catch {
      return Temporal.PlainDateTime.from(input, { overflow: 'reject' })
    }
  }
}

/**
 * Formats dates or date-times excluding time
 *
 * Example: `PlainDate` or `PlainDateTime` → `2026-07-24`
 */
export function formatIsoDate(date: Temporal.PlainDate | Temporal.PlainDateTime): string
export function formatIsoDate(date: null | undefined): undefined
export function formatIsoDate(date: Temporal.PlainDate | Temporal.PlainDateTime | null | undefined): string | undefined
export function formatIsoDate(
  date: Temporal.PlainDate | Temporal.PlainDateTime | null | undefined,
): string | undefined {
  if (!date) {
    return undefined
  }
  return date.toString({ calendarName: 'never' }).split('T', 2)[0]
}

/**
 * Formats date-times including time and offset from UTC
 *
 * Example: `PlainDateTime` → `2026-07-24T12:07:41+01:00`
 */
export function formatIsoDateTime(dateTime: Temporal.PlainDateTime): string
export function formatIsoDateTime(dateTime: null | undefined): undefined
export function formatIsoDateTime(dateTime: Temporal.PlainDateTime | null | undefined): string | undefined
export function formatIsoDateTime(dateTime: Temporal.PlainDateTime | null | undefined): string | undefined {
  if (!(dateTime instanceof Temporal.PlainDateTime)) {
    return undefined
  }
  return dateTime.toZonedDateTime(ukTimezone).toString({
    calendarName: 'never',
    timeZoneName: 'never',
    smallestUnit: 'seconds',
    roundingMode: 'floor',
  })
}

/**
 * Formats short dates (ignoring time) in Europe/London for display to users.
 *
 * Example: `PlainDate` or `PlainDateTime` → `01/01/2026`
 */
export function formatDisplayShortDate(date: Temporal.PlainDate | Temporal.PlainDateTime): string | undefined {
  if (!(date instanceof Temporal.PlainDate || date instanceof Temporal.PlainDateTime)) {
    return undefined
  }
  return date.toLocaleString('en-GB', {
    // NB: 'numeric' for day or month always produces leading zeroes so might as well make it explicit
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: ukTimezone,
  })
}

/**
 * Formats dates (ignoring time) in Europe/London for display to users.
 *
 * Example: `PlainDate` or `PlainDateTime` → `1 January 2026`
 */
export function formatDisplayDate(date: Temporal.PlainDate | Temporal.PlainDateTime): string | undefined {
  if (!(date instanceof Temporal.PlainDate || date instanceof Temporal.PlainDateTime)) {
    return undefined
  }
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: ukTimezone,
  })
}

/**
 * Formats dates (ignoring time) in Europe/London for display to users.
 *
 * Example: `PlainDateTime` → `1 January 2026 at 13:25`
 */
export function formatDisplayDateTime(dateTime: Temporal.PlainDateTime): string | undefined {
  if (!(dateTime instanceof Temporal.PlainDateTime)) {
    return undefined
  }
  return dateTime.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    timeZone: ukTimezone,
  })
}

/** The date of N days ago */
export function daysAgo(days: number): Temporal.PlainDate {
  return nowInUk().subtract({ days }).toPlainDate()
}

/** Whether date is within last 31 days in Europe/London, ignoring time of day */
export function withinLast31Days(date: Temporal.PlainDate | Temporal.PlainDateTime): boolean {
  return formatIsoDate(date) >= formatIsoDate(daysAgo(31))
}
