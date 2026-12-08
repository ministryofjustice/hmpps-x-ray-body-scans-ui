import { fixedClock, now, today, yesterday } from '../testutils/fixedClock'
import {
  daysAgo,
  formatDisplayDate,
  formatDisplayDateTime,
  formatIsoDate,
  formatIsoDateTime,
  formatDisplayShortDate,
  nowInUk,
  parseIsoDate,
  parseIsoDateTime,
  todayInUk,
  withinLast31Days,
} from './dates'

beforeAll(() => {
  fixedClock()
})

function d(year: number, month: number, day: number): Temporal.PlainDate {
  return new Temporal.PlainDate(year, month, day)
}

function dt(d: string): Temporal.PlainDateTime
function dt(y: number, m: number, d: number, h: number, min: number, s: number): Temporal.PlainDateTime
function dt(y: number, m: number, d: number, h: number, min: number, s: number, ms: number): Temporal.PlainDateTime
function dt(
  yearOrDate: number | string,
  month?: number,
  day?: number,
  hours?: number,
  minutes?: number,
  seconds?: number,
  milliseconds?: number,
) {
  if (typeof yearOrDate === 'string') {
    return Temporal.PlainDateTime.from(yearOrDate)
  }
  return new Temporal.PlainDateTime(yearOrDate, month!, day!, hours, minutes, seconds, milliseconds)
}

describe('nowInUk', () => {
  it('should return a date-time', () => {
    expect(nowInUk()).toBeInstanceOf(Temporal.PlainDateTime)
    expect(nowInUk()).toEqual(now)
  })
})

describe('today', () => {
  it('should return a date', () => {
    expect(todayInUk()).toBeInstanceOf(Temporal.PlainDate)
    expect(todayInUk()).toEqual(today)
  })
})

describe('parseIsoDate', () => {
  it.each([
    undefined,
    null,
    '',
    '2026-02-31',
    '01/01/2026',
    '2026-01-01T00:00:00',
    '2026-01-01T23:59:59+00:00',
    '2026-01-01T23:59:59Z',
  ])('should throw on %j', input => {
    expect(() => parseIsoDate(input as string)).toThrow('Temporal error')
  })

  it.each([
    // UTC+0
    ['2026-01-01', d(2026, 1, 1)],

    // UTC+1
    ['2026-07-31', d(2026, 7, 31)],

    // near DST switch
    ['2021-10-30', d(2021, 10, 30)],
    ['2021-10-31', d(2021, 10, 31)],
    ['2021-11-01', d(2021, 11, 1)],
  ])('should parse %s', (input, expected) => {
    expect(parseIsoDate(input)).toEqual(expected)
  })
})

describe('parseIsoDateTime', () => {
  it.each([undefined, null, '', '2026-01-01', '2026-01-01Z', '2026-02-31T12:00:00', '2026-01-01 12:00:00'])(
    'should throw on %j',
    input => {
      expect(() => parseIsoDateTime(input as string)).toThrow('Temporal error')
    },
  )

  it.each([
    // UTC+0
    ['2026-01-01T00:00:00', dt(2026, 1, 1, 0, 0, 0)],
    ['2026-01-01T12:00:00', dt(2026, 1, 1, 12, 0, 0)],
    ['2026-01-01T23:59:59', dt(2026, 1, 1, 23, 59, 59)],
    ['2026-01-01T00:00:00+00:00', dt(2026, 1, 1, 0, 0, 0)],
    ['2026-01-01T12:00:00+00:00', dt(2026, 1, 1, 12, 0, 0)],
    ['2026-01-01T23:59:59+00:00', dt(2026, 1, 1, 23, 59, 59)],
    ['2026-01-01T00:00:00Z', dt(2026, 1, 1, 0, 0, 0)],
    ['2026-01-01T12:00:00Z', dt(2026, 1, 1, 12, 0, 0)],
    ['2026-01-01T23:59:59Z', dt(2026, 1, 1, 23, 59, 59)],

    // UTC+1
    ['2026-07-31T00:00:00', dt(2026, 7, 31, 0, 0, 0)],
    ['2026-07-31T00:00:00+01:00', dt(2026, 7, 31, 0, 0, 0)],
    ['2026-07-31T00:00:00Z', dt(2026, 7, 31, 1, 0, 0)],
    ['2026-07-31T23:59:59+01:00', dt(2026, 7, 31, 23, 59, 59)],

    // fractional units
    ['2026-07-31T23:59:59.999', dt(2026, 7, 31, 23, 59, 59)],
    ['2026-07-31T23:59:59.999+01:00', dt(2026, 7, 31, 23, 59, 59)],

    // near DST switch
    ['2021-10-30T23:59:59', dt(2021, 10, 30, 23, 59, 59)],
    ['2021-10-31T00:00:00', dt(2021, 10, 31, 0, 0, 0)],
    ['2021-10-31T01:59:59', dt(2021, 10, 31, 1, 59, 59)],
    ['2021-10-31T02:00:00', dt(2021, 10, 31, 2, 0, 0)],
    ['2021-10-31T02:00:01', dt(2021, 10, 31, 2, 0, 1)],
    ['2021-10-30T23:59:59+01:00', dt(2021, 10, 30, 23, 59, 59)],
    ['2021-10-31T00:00:00+01:00', dt(2021, 10, 31, 0, 0, 0)],
    ['2021-10-31T01:59:59+01:00', dt(2021, 10, 31, 1, 59, 59)],
    ['2021-10-31T02:00:00+00:00', dt(2021, 10, 31, 2, 0, 0)],
    ['2021-10-31T02:00:01+00:00', dt(2021, 10, 31, 2, 0, 1)],
    ['2021-10-30T23:59:59+01:00[Europe/London]', dt(2021, 10, 30, 23, 59, 59)],
    ['2021-10-31T00:00:00+01:00[Europe/London]', dt(2021, 10, 31, 0, 0, 0)],
    ['2021-10-31T01:59:59+01:00[Europe/London]', dt(2021, 10, 31, 1, 59, 59)],
    ['2021-10-31T02:00:00+00:00[Europe/London]', dt(2021, 10, 31, 2, 0, 0)],
    ['2021-10-31T02:00:01+00:00[Europe/London]', dt(2021, 10, 31, 2, 0, 1)],

    // timezones
    ['2021-10-31T00:00:00+00:00', dt(2021, 10, 31, 0, 0, 0)],
    ['2021-10-31T00:00:00+01:00', dt(2021, 10, 31, 1, 0, 0)],
    ['2021-10-31T00:00:00Z', dt(2021, 10, 31, 1, 0, 0)],
    ['2021-10-31T00:00:00-05:00', dt(2021, 10, 31, 4, 0, 0)],
  ])('should parse %s', (input, expected) => {
    expect(parseIsoDateTime(input)).toEqual(expected)
  })
})

describe('formatIsoDate', () => {
  it.each([undefined, null])('should return undefined for nullish type %j', date => {
    expect(formatIsoDate(date)).toBeUndefined()
  })

  it.each([
    // UTC+0
    [d(2026, 1, 1), '2026-01-01'],

    // UTC+1
    [d(2026, 7, 31), '2026-07-31'],
    [dt(2026, 7, 31, 0, 0, 0), '2026-07-31'],

    // near DST switch
    [dt(2021, 10, 30, 23, 59, 59), '2021-10-30'],
    [dt(2021, 10, 31, 0, 0, 0), '2021-10-31'],
    [dt(2021, 10, 31, 1, 59, 59), '2021-10-31'],
    [dt(2021, 10, 31, 2, 0, 0), '2021-10-31'],
    [dt(2021, 10, 31, 2, 0, 1), '2021-10-31'],
  ])('should format %s to %s', (date, expected) => {
    expect(formatIsoDate(date)).toEqual(expected)
  })
})

describe('formatIsoDateTime', () => {
  it.each([undefined, null, d(2026, 1, 1)])('should return undefined for %j', date => {
    expect(formatIsoDateTime(date as never)).toBeUndefined()
  })

  it.each([
    // UTC+0
    [dt(2026, 1, 1, 12, 0, 0), '2026-01-01T12:00:00+00:00'],

    // UTC+1
    [dt(2026, 7, 31, 12, 0, 0), '2026-07-31T12:00:00+01:00'],
    [dt(2026, 7, 31, 0, 0, 0), '2026-07-31T00:00:00+01:00'],

    // fractional units
    [dt(2026, 7, 31, 12, 30, 45, 999), '2026-07-31T12:30:45+01:00'],

    // near DST switch
    [dt(2021, 10, 30, 23, 59, 59), '2021-10-30T23:59:59+01:00'],
    [dt(2021, 10, 31, 0, 0, 0), '2021-10-31T00:00:00+01:00'],
    [dt(2021, 10, 31, 1, 59, 59), '2021-10-31T01:59:59+01:00'],
    [dt(2021, 10, 31, 2, 0, 0), '2021-10-31T02:00:00+00:00'],
    [dt(2021, 10, 31, 2, 0, 1), '2021-10-31T02:00:01+00:00'],
  ])('should format %s to %s', (date, expected) => {
    expect(formatIsoDateTime(date)).toEqual(expected)
  })
})

describe('formatDisplayShortDate', () => {
  it.each([
    // UTC+0
    [d(2026, 1, 1), '01/01/2026'],
    // UTC+1
    [d(2026, 7, 31), '31/07/2026'],
    [dt(2026, 7, 31, 0, 0, 0), '31/07/2026'],
    // fractional units
    [dt(2026, 7, 31, 12, 30, 45, 999), '31/07/2026'],
    // near DST switch
    [dt(2021, 10, 30, 23, 59, 59), '30/10/2021'],
    [dt(2021, 10, 31, 0, 0, 0), '31/10/2021'],
    [dt(2021, 10, 31, 1, 59, 59), '31/10/2021'],
    [dt(2021, 10, 31, 2, 0, 0), '31/10/2021'],
    [dt(2021, 10, 31, 2, 0, 1), '31/10/2021'],
  ])('should format %s to %s', (date, expected) => {
    expect(formatDisplayShortDate(date)).toEqual(expected)
  })
})

describe('formatDisplayDate', () => {
  it.each([
    // UTC+0
    [d(2026, 1, 1), '1 January 2026'],
    // UTC+1
    [d(2026, 7, 31), '31 July 2026'],
    [dt(2026, 7, 31, 0, 0, 0), '31 July 2026'],
    // fractional units
    [dt(2026, 7, 31, 12, 30, 45, 999), '31 July 2026'],
    // near DST switch
    [dt(2021, 10, 30, 23, 59, 59), '30 October 2021'],
    [dt(2021, 10, 31, 0, 0, 0), '31 October 2021'],
    [dt(2021, 10, 31, 1, 59, 59), '31 October 2021'],
    [dt(2021, 10, 31, 2, 0, 0), '31 October 2021'],
    [dt(2021, 10, 31, 2, 0, 1), '31 October 2021'],
  ])('should format %s to %s', (date, expected) => {
    expect(formatDisplayDate(date)).toEqual(expected)
  })
})

describe('formatDisplayDateTime', () => {
  it.each([
    // UTC+0
    [dt(2026, 1, 1, 12, 0, 0), '1 January 2026 at 12:00'],
    // UTC+1
    [dt(2026, 7, 31, 12, 0, 0), '31 July 2026 at 12:00'],
    [dt(2026, 7, 31, 0, 0, 0), '31 July 2026 at 00:00'],
    // fractional units
    [dt(2026, 7, 31, 12, 30, 45, 999), '31 July 2026 at 12:30'],
    // near DST switch
    [dt(2021, 10, 30, 23, 59, 59), '30 October 2021 at 23:59'],
    [dt(2021, 10, 31, 0, 0, 0), '31 October 2021 at 00:00'],
    [dt(2021, 10, 31, 1, 59, 59), '31 October 2021 at 01:59'],
    [dt(2021, 10, 31, 2, 0, 0), '31 October 2021 at 02:00'],
    [dt(2021, 10, 31, 2, 0, 1), '31 October 2021 at 02:00'],
  ])('should format %s to %s', (date, expected) => {
    expect(formatDisplayDateTime(date)).toEqual(expected)
  })
})

describe(`daysAgo when today is ${today}`, () => {
  it('should return today for 0 days ago', () => {
    expect(daysAgo(0)).toEqual(today)
  })

  it('should return yesterday for 1 day ago', () => {
    expect(daysAgo(1)).toEqual(yesterday)
  })

  it('should calculate 31 days', () => {
    expect(daysAgo(31)).toEqual(d(2026, 6, 23))
  })
})

describe(`withinLast31Days when today is ${today}`, () => {
  it.each([
    now,
    today,
    yesterday,
    d(2026, 6, 24),
    d(2026, 6, 23),
    dt('2026-06-23T12:07:41+01:00'),
    dt('2026-06-23T23:59:59+01:00'),
    dt('2026-06-23T00:00:00+01:00'),
  ])('should return true for %s', date => {
    expect(withinLast31Days(date)).toBe(true)
  })

  it.each([
    d(2026, 1, 1),
    d(2026, 6, 21),
    d(2026, 6, 22),
    dt('2026-01-01T12:00:00+00:00'),
    dt('2026-06-22T12:07:41+01:00'),
    dt('2026-06-22T23:59:59+01:00'),
    dt('2026-06-22T00:00:00+01:00'),
  ])('should return false for %s', date => {
    expect(withinLast31Days(date)).toBe(false)
  })
})
