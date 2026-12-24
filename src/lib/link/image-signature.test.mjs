import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyImageSignature,
  drawSignatureOverlay,
  findSignatureMentions,
  formatSignatureText,
  normalizeSignature,
} from './image-signature.ts'

function fakeContext(measure = (text, size) => text.length * size * 0.5) {
  const calls = []
  let font = ''
  const context = {
    get font() {
      return font
    },
    set font(value) {
      font = value
      calls.push(['font', value])
    },
    fillStyle: '',
    textAlign: '',
    textBaseline: '',
    save() {
      calls.push(['save'])
    },
    restore() {
      calls.push(['restore'])
    },
    measureText(text) {
      const match = /(\d+)px/.exec(font)
      return { width: measure(text, Number(match?.[1] ?? 14)) }
    },
    fillText(text, x, y) {
      calls.push(['fillText', text, x, y])
    },
    fillRect(...args) {
      calls.push(['fillRect', ...args, this.fillStyle])
    },
    beginPath() {
      calls.push(['beginPath'])
    },
    roundRect(...args) {
      calls.push(['roundRect', ...args])
    },
    fill() {
      calls.push(['fill'])
    },
    drawImage(...args) {
      calls.push(['drawImage', ...args])
    },
  }
  return { context, calls }
}

test('normalizes signature length and formats the 原创作者 prefix once', () => {
  assert.equal(normalizeSignature('  @嗨 momo  '), '@嗨 momo')
  assert.equal(Array.from(normalizeSignature('字'.repeat(50))).length, 40)
  assert.equal(formatSignatureText('@嗨 momo'), '原创作者：@嗨 momo')
  assert.equal(formatSignatureText('原创作者：@嗨 momo'), '原创作者：@嗨 momo')
  assert.equal(formatSignatureText('   '), '')
})

test('draws red bottom-right 原创作者 signature once without a dark pill', () => {
  const { context, calls } = fakeContext()
  const layout = drawSignatureOverlay(context, 1080, 1440, '@嗨 momo')
  assert.ok(layout)
  assert.equal(layout.text, '原创作者：@嗨 momo')
  assert.equal(layout.fontSize, 32)
  assert.equal(layout.x + layout.width, 1080 - 32)
  assert.equal(layout.y + layout.height / 2, 1397)
  assert.ok(
    calls.some(
      (call) => call[0] === 'fillRect' && call[1] === 0 && call[2] === 1354 && call[4] === 86 && call[5] === '#efe7d8',
    ),
  )
  assert.equal(calls.filter((call) => call[0] === 'fillText').length, 1)
  const fillText = calls.find((call) => call[0] === 'fillText')
  assert.equal(fillText?.[3], 1397.5)
  assert.equal(
    calls.some((call) => call[0] === 'roundRect' || call[0] === 'fill'),
    false,
  )
  assert.equal(context.textAlign, 'right')
  assert.equal(context.fillStyle, '#c9302b')
  assert.equal(calls.at(-1)?.[0], 'restore')
})

test('can skip footer repaint for framed cards while still drawing signature', () => {
  const { context, calls } = fakeContext()
  const layout = drawSignatureOverlay(context, 1080, 1440, '@嗨 momo', false)
  assert.ok(layout)
  assert.equal(layout.y + layout.height / 2, 1397)
  assert.equal(
    calls.some((call) => call[0] === 'fillRect'),
    false,
  )
  assert.equal(calls.filter((call) => call[0] === 'fillText').length, 1)
})

test('shrinks and truncates a long signature without overflowing', () => {
  const { context } = fakeContext()
  const layout = drawSignatureOverlay(context, 180, 240, `@${'非'.repeat(39)}`)
  assert.ok(layout)
  assert.ok(layout.text.endsWith('…'))
  assert.ok(layout.fontSize >= 14)
  assert.ok(layout.x >= 12)
  assert.ok(layout.x + layout.width <= 180 - 12)
  assert.equal(layout.y + layout.height / 2, 215)
  assert.ok(layout.y >= 200)
  assert.ok(layout.y + layout.height <= 240)
})

test('empty signature leaves the image untouched without decoding', async () => {
  let decodes = 0
  const runtime = {
    async decode() {
      decodes += 1
      return { width: 10, height: 10 }
    },
    createCanvas() {
      throw new Error('should not create canvas')
    },
  }
  const source = 'data:image/png;base64,original'
  assert.equal(await applyImageSignature(source, '   ', runtime), source)
  assert.equal(decodes, 0)
})

test('applyImageSignature draws the bitmap once, overlays once, and encodes PNG', async () => {
  const { context, calls } = fakeContext()
  let closed = false
  const runtime = {
    async decode(dataUrl) {
      assert.equal(dataUrl, 'data:image/png;base64,source')
      return {
        width: 1080,
        height: 1440,
        close() {
          closed = true
        },
      }
    },
    createCanvas(width, height) {
      assert.equal(width, 1080)
      assert.equal(height, 1440)
      return {
        getContext(type) {
          assert.equal(type, '2d')
          return context
        },
        toDataURL(type) {
          assert.equal(type, 'image/png')
          return 'data:image/png;base64,signed'
        },
      }
    },
  }
  const result = await applyImageSignature('data:image/png;base64,source', '@嗨 momo', runtime)
  assert.equal(result, 'data:image/png;base64,signed')
  assert.equal(closed, true)
  assert.equal(calls.filter((call) => call[0] === 'drawImage').length, 1)
  assert.equal(calls.filter((call) => call[0] === 'fillText').length, 1)
})

test('applyImageSignature fails loudly when decoding or canvas fails', async () => {
  const brokenDecode = {
    async decode() {
      throw new Error('decode failed')
    },
    createCanvas() {
      throw new Error('unused')
    },
  }
  await assert.rejects(
    () => applyImageSignature('data:image/png;base64,source', '@嗨 momo', brokenDecode),
    /生成图叠加署名失败/,
  )
  const brokenCanvas = {
    async decode() {
      return { width: 1080, height: 1440 }
    },
    createCanvas() {
      return {
        getContext() {
          return null
        },
        toDataURL() {
          return ''
        },
      }
    },
  }
  await assert.rejects(
    () => applyImageSignature('data:image/png;base64,source', '@嗨 momo', brokenCanvas),
    /无法创建署名画布/,
  )
})

test('findSignatureMentions detects model-drawn signature lines and ignores others', () => {
  assert.deepEqual(findSignatureMentions(['@嗨momo', '额外文字', '@嗨 momo 出品'], '@嗨 momo'), [
    '@嗨momo',
    '@嗨 momo 出品',
  ])
  assert.deepEqual(findSignatureMentions(['@其他账号', '正文'], '@嗨 momo'), [])
  assert.deepEqual(findSignatureMentions(['@嗨 momo'], ''), [])
})
