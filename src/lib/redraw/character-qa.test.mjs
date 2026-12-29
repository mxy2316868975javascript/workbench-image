import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '', model: '', refMode: 'edits' },
  text: { baseUrl: '', model: '' },
}

const { buildCharacterQaPrompt, parseCharacterQaJson } = await import('./character-qa.ts')

test('角色质检解析：缺失锚点或细节问题存在时强制不通过并生成兜底建议', () => {
  const failed = parseCharacterQaJson(
    JSON.stringify({
      passed: true,
      missing: ['后脑小背鳍', '纸尿裤星星印花'],
      detailIssues: ['皮肤被简化成纯蓝色块'],
      suggestion: '',
    }),
  )
  assert.equal(failed.passed, false)
  assert.deepEqual(failed.missing, ['后脑小背鳍', '纸尿裤星星印花'])
  assert.deepEqual(failed.detailIssues, ['皮肤被简化成纯蓝色块'])
  assert.ok(failed.suggestion.includes('后脑小背鳍'))
  assert.ok(failed.suggestion.includes('纯蓝色块'))

  const passed = parseCharacterQaJson(JSON.stringify({ passed: true, missing: [], detailIssues: [], suggestion: '' }))
  assert.equal(passed.passed, true)
  assert.equal(passed.suggestion, '')

  assert.throws(() => parseCharacterQaJson('[]'), /不是 JSON 对象/)
})

test('角色质检提示词包含设定、锚点和细节要求', () => {
  const prompt = buildCharacterQaPrompt('豚啵啵\n标志物：后脑小背鳍、两瓣尾鳍、纸尿裤印花')
  assert.ok(prompt.includes('豚啵啵'))
  assert.ok(prompt.includes('后脑小背鳍'))
  assert.ok(prompt.includes('细节丰富度'))
  assert.ok(prompt.includes('纯色块'))
  assert.ok(prompt.includes('上下两格'))
  assert.ok(prompt.includes('"missing"'))
})
