import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatBytes,
  isQuotaExceeded,
  readPersistenceStatus,
  readStorageEstimate,
  requestPersistentStorage,
} from './storage.ts'

test('quota errors are detected from DOMException and Error messages', () => {
  assert.equal(isQuotaExceeded(new DOMException('full', 'QuotaExceededError')), true)
  assert.equal(isQuotaExceeded(new DOMException('full', 'NS_ERROR_DOM_QUOTA_REACHED')), true)
  assert.equal(isQuotaExceeded(new Error('QuotaExceededError: disk full')), true)
  assert.equal(isQuotaExceeded(new Error('本机存储空间不足')), true)
  assert.equal(isQuotaExceeded(new Error('network down')), false)
  assert.equal(isQuotaExceeded(null), false)
})

test('bytes are formatted for archive display', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1024), '1.00 KB')
  assert.equal(formatBytes(1024 * 1024 * 1.5), '1.50 MB')
  assert.equal(formatBytes(1024 * 1024 * 1024 * 2), '2.00 GB')
  assert.equal(formatBytes(Number.NaN), '0 B')
})

test('storage APIs degrade to unsupported when unavailable', async () => {
  const persisted = await readPersistenceStatus()
  const requested = await requestPersistentStorage()
  const estimate = await readStorageEstimate()
  if (typeof navigator === 'undefined' || !navigator.storage) {
    assert.equal(persisted, 'unsupported')
    assert.equal(requested, 'unsupported')
    assert.equal(estimate, null)
  }
})
