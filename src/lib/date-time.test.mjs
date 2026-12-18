import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatDateOnly,
  formatDateTime,
  formatShortDateTime,
  formatTimeOnly,
  formatVersionStamp,
  localDateIso,
} from './date-time.ts'

test('formats ISO timestamps in the requested timezone with 24-hour clock', () => {
  assert.equal(formatDateTime('2026-12-18T00:44:59.967Z', { timeZone: 'Asia/Shanghai' }), '2026/12/18 08:44:59')
  assert.equal(formatDateTime('2026-12-18T08:44:59+08:00', { timeZone: 'Asia/Shanghai' }), '2026/12/18 08:44:59')
  assert.equal(formatDateTime(0, { timeZone: 'UTC' }), '1970/01/01 00:00:00')
  assert.equal(formatDateTime(new Date('2026-12-18T00:00:00Z'), { timeZone: 'UTC' }), '2026/12/18 00:00:00')
})

test('handles empty and invalid values without Invalid Date', () => {
  assert.equal(formatDateTime(''), '')
  assert.equal(formatDateTime(null), '')
  assert.equal(formatDateTime(undefined), '')
  assert.equal(formatDateTime('not-a-date'), '—')
  assert.equal(formatDateTime('not-a-date', { fallback: '未知' }), '未知')
  assert.equal(formatDateTime(Number.NaN), '—')
})

test('formats date-only, short and time-only styles', () => {
  assert.equal(formatDateOnly('2026-12-18'), '2026/12/18')
  assert.equal(formatDateOnly('2026-02-30'), '—')
  assert.equal(formatShortDateTime('2026-12-18T00:44:59.967Z', { timeZone: 'Asia/Shanghai' }), '12-18 08:44')
  assert.equal(formatTimeOnly('2026-12-18T00:44:59.967Z', { timeZone: 'Asia/Shanghai' }), '08:44:59')
})

test('formats ISO version stamps and preserves hash or legacy versions', () => {
  assert.equal(formatVersionStamp('2026-12-18T00:44:59.967Z', { timeZone: 'UTC' }), '2026/12/18 00:44:59')
  assert.equal(formatVersionStamp('v1'), 'v1')
  assert.equal(formatVersionStamp('v1-2pml5i'), 'v1-2pml5i')
  assert.equal(formatVersionStamp('c1-x430js'), 'c1-x430js')
  assert.equal(formatVersionStamp(''), '')
  assert.equal(formatVersionStamp(null), '')
})

test('localDateIso uses local calendar date rather than UTC date', () => {
  const date = new Date(2026, 11, 18, 0, 30, 0)
  assert.equal(localDateIso(date), '2026-12-18')
  assert.equal(localDateIso(new Date(Number.NaN)).length, 10)
})
