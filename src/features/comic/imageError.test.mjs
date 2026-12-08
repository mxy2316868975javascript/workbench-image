import assert from 'node:assert/strict'
import test from 'node:test'
import { AppError } from '../../lib/errors.ts'
import { describeFatalImageError, isFatalImageError } from './imageError.ts'

test('403 额度不足是致命错误，并翻译成充值/换 Key', () => {
  const error = new AppError({
    kind: 'http',
    status: 403,
    message: 'HTTP 403: 用户额度不足, 剩余额度: $0.000000',
  })
  assert.equal(isFatalImageError(error), true)
  const described = describeFatalImageError(error)
  assert.match(described.message, /额度不足/)
  assert.match(described.message, /不是提示词问题/)
  assert.match(described.detail, /HTTP 403/)
})

test('上游任务失败/需要审核也停止整批', () => {
  const error = new AppError({ kind: 'http', message: '上游图片任务失败或需要审核，请更换提示词后重试' })
  assert.equal(isFatalImageError(error), true)
  assert.match(describeFatalImageError(error).message, /已停止批量生成/)
})

test('普通网络错误不当作致命错误', () => {
  assert.equal(isFatalImageError(new Error('网络连接中断')), false)
})
