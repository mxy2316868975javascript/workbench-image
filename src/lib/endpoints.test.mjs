import assert from 'node:assert/strict'
import test from 'node:test'

globalThis.__WORKBENCH_ENDPOINTS__ = {
  image: { baseUrl: '/api/relay/v1', model: 'gpt-image-2.6', refMode: 'edits' },
  text: { baseUrl: '/api/relay-text/v1', model: 'deepseek-v4.1-flash' },
}

const {
  ENDPOINTS,
  ENV_ENDPOINTS,
  describeEndpoint,
  endpointStore,
  extractModelIds,
  hasEndpointErrors,
  normalizeEndpoints,
  parseStoredEndpoints,
  setEndpoints,
  validateEndpoints,
} = await import('./endpoints.ts')

test('env 默认端点补齐空 apiKey 与默认参考图模式', () => {
  assert.equal(ENV_ENDPOINTS.image.baseUrl, '/api/relay/v1')
  assert.equal(ENV_ENDPOINTS.image.apiKey, '')
  assert.equal(ENV_ENDPOINTS.image.refMode, 'edits')
  assert.equal(ENV_ENDPOINTS.text.model, 'deepseek-v4.1-flash')
  assert.equal(ENV_ENDPOINTS.text.apiKey, '')
})

test('normalizeEndpoints 清理首尾空白、末尾斜杠并规范参考图模式', () => {
  const normalized = normalizeEndpoints({
    image: {
      baseUrl: '  https://example.com/v1/  ',
      model: '  gpt-image-2.6  ',
      apiKey: '  sk-test  ',
      refMode: 'generations',
    },
    text: {
      baseUrl: ' /api/relay-text/v1/// ',
      model: ' deepseek-v4.1-flash ',
      apiKey: '',
    },
  })
  assert.deepEqual(normalized.image, {
    baseUrl: 'https://example.com/v1',
    model: 'gpt-image-2.6',
    apiKey: 'sk-test',
    refMode: 'generations',
  })
  assert.deepEqual(normalized.text, {
    baseUrl: '/api/relay-text/v1',
    model: 'deepseek-v4.1-flash',
    apiKey: '',
  })
})

test('validateEndpoints 拒绝空字段、协议相对地址与非法协议', () => {
  const errors = validateEndpoints({
    image: { baseUrl: '//evil.example/v1', model: '', apiKey: '', refMode: 'edits' },
    text: { baseUrl: 'ftp://example.com/v1', model: '   ', apiKey: '' },
  })
  assert.match(errors.image.baseUrl ?? '', /协议相对/)
  assert.equal(errors.image.model, '请填写模型名称')
  assert.match(errors.text.baseUrl ?? '', /http\(s\)/)
  assert.equal(errors.text.model, '请填写模型名称')
  assert.equal(hasEndpointErrors(errors), true)

  const ok = validateEndpoints({
    image: { baseUrl: 'https://example.com/v1', model: 'gpt-image-2.6', apiKey: '', refMode: 'generations' },
    text: { baseUrl: '/api/relay-text/v1', model: 'deepseek-v4.1-flash', apiKey: 'key' },
  })
  assert.equal(hasEndpointErrors(ok), false)
})

test('parseStoredEndpoints 只接受完整合法配置，非法数据回退 null', () => {
  const valid = parseStoredEndpoints({
    image: { baseUrl: '/api/relay/v1/', model: 'gpt-image-2.6', apiKey: 'img-key', refMode: 'generations' },
    text: { baseUrl: 'https://text.example.com/v1', model: 'deepseek', apiKey: 'txt-key' },
  })
  assert.deepEqual(valid?.image, {
    baseUrl: '/api/relay/v1',
    model: 'gpt-image-2.6',
    apiKey: 'img-key',
    refMode: 'generations',
  })
  assert.equal(valid?.text.apiKey, 'txt-key')

  assert.equal(parseStoredEndpoints(null), null)
  assert.equal(
    parseStoredEndpoints({
      image: { baseUrl: '/api/relay/v1', model: 'gpt-image-2.6', refMode: 'unknown' },
      text: { baseUrl: '/api/relay-text/v1', model: 'deepseek' },
    }),
    null,
  )
  assert.equal(
    parseStoredEndpoints({
      image: { baseUrl: '', model: 'gpt-image-2.6', refMode: 'edits' },
      text: { baseUrl: '/api/relay-text/v1', model: 'deepseek' },
    }),
    null,
  )
})

test('ENDPOINTS 实时读取 store，保存覆盖后非 React 调用点拿到新值', () => {
  try {
    setEndpoints({
      image: {
        baseUrl: 'https://img.example.com/v1',
        model: 'custom-image',
        apiKey: 'img-key',
        refMode: 'edits',
      },
      text: {
        baseUrl: 'https://text.example.com/v1',
        model: 'custom-text',
        apiKey: 'txt-key',
      },
    })
    assert.equal(ENDPOINTS.image.baseUrl, 'https://img.example.com/v1')
    assert.equal(ENDPOINTS.image.apiKey, 'img-key')
    assert.equal(ENDPOINTS.text.model, 'custom-text')
    assert.equal(endpointStore.getState().endpoints.text.apiKey, 'txt-key')
  } finally {
    setEndpoints(ENV_ENDPOINTS)
  }
})

test('describeEndpoint 对绝对地址只显示 host，不暴露路径与查询串', () => {
  assert.equal(describeEndpoint('https://relay.example.com/private/path?token=1'), 'relay.example.com')
  assert.equal(describeEndpoint('/api/relay/v1'), '/api/relay/v1')
  assert.equal(describeEndpoint(''), '未配置')
})

test('extractModelIds 兼容 data/models 数组与多种字段', () => {
  assert.deepEqual(extractModelIds({ data: [{ id: 'gpt-image-2.6' }, { id: 'deepseek-v4.1-flash' }] }), [
    'gpt-image-2.6',
    'deepseek-v4.1-flash',
  ])
  assert.deepEqual(extractModelIds({ models: ['m1', { model: 'm2' }, { name: 'm3' }] }), ['m1', 'm2', 'm3'])
  assert.deepEqual(extractModelIds({ data: [] }), [])
  assert.deepEqual(extractModelIds(null), [])
})
