import assert from 'node:assert/strict'
import test from 'node:test'
import { composeCoverImage, coverCompositionLines, coverGuideShapes, drawCoverGuide } from './cover-guide.ts'
import { parseCoverSpec } from './cover-spec.ts'

function sampleSpec(extraTexts = []) {
  return parseCoverSpec({
    aspectRatio: '3:4',
    background: '暖米白纸底',
    style: {
      artStyle: '粗黑描边扁平手绘',
      lineWork: '粗黑闭合轮廓线',
      palette: ['暖米白', '朱红', '墨黑'],
      lighting: '柔和顶光',
      texture: '纸纹',
      mood: '温暖',
      detailFeatures: ['刺绣'],
    },
    zones: [{ id: 'z1', label: '标题区', description: '顶部', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.1 } }],
    texts: [
      { id: 't1', text: '行内人不会\n明说的64件事', role: 'title', box: { x: 0.1, y: 0.02, width: 0.8, height: 0.16 } },
      { id: 't2', text: '作者：测试', role: 'watermark', box: { x: 0.4, y: 0.9, width: 0.2, height: 0.04 } },
      ...extraTexts,
    ],
    characters: [
      {
        id: 'char-1',
        name: '主角',
        role: '厨师',
        description: '厨师服',
        pose: '烹饪',
        props: ['锅铲'],
        mascot: '',
        box: { x: 0.2, y: 0.3, width: 0.3, height: 0.4 },
      },
    ],
    elements: [
      {
        id: 'el-1',
        kind: 'prop',
        label: '平底锅',
        description: '黑色平底锅',
        box: { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
      },
    ],
  })
}

function fakeRuntime() {
  const calls = []
  let font = ''
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    get font() {
      return font
    },
    set font(value) {
      font = value
      calls.push(['font', value])
    },
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    fillRect(...args) {
      calls.push(['fillRect', ...args, this.fillStyle])
    },
    strokeRect(...args) {
      calls.push(['strokeRect', ...args])
    },
    clearRect(...args) {
      calls.push(['clearRect', ...args])
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    rect() {},
    clip() {},
    stroke() {},
    fill() {},
    setLineDash() {},
    measureText(text) {
      return { width: text.length * 12 }
    },
    fillText(text, x, y) {
      calls.push(['fillText', text, x, y])
    },
    strokeText(text, x, y) {
      calls.push(['strokeText', text, x, y])
    },
    drawImage(...args) {
      calls.push(['drawImage', ...args])
    },
  }
  return {
    calls,
    runtime: {
      async decode() {
        return { width: 1080, height: 1440, close() {} }
      },
      createCanvas() {
        return {
          getContext() {
            return context
          },
          toDataURL() {
            return 'data:image/png;base64,FAKE'
          },
        }
      },
    },
  }
}

test('guide shapes map every spec box inside canvas and compose draws exact multiline text without watermark', async () => {
  const spec = sampleSpec()
  const shapes = coverGuideShapes(spec)
  assert.equal(shapes.characters.length, 1)
  assert.equal(shapes.texts.length, 1)
  for (const box of [...shapes.zones, ...shapes.characters, ...shapes.elements, ...shapes.texts]) {
    assert.ok(box.x >= 0 && box.y >= 0)
    assert.ok(box.x + box.width <= shapes.width)
    assert.ok(box.y + box.height <= shapes.height)
  }
  assert.deepEqual(coverCompositionLines(spec), ['行内人不会\n明说的64件事'])
  const guide = fakeRuntime()
  const guideUrl = drawCoverGuide(spec, guide.runtime)
  assert.equal(guideUrl, 'data:image/png;base64,FAKE')
  assert.equal(guide.calls.filter((call) => call[0] === 'fillText').length, 0)
  const compose = fakeRuntime()
  const composed = await composeCoverImage({
    spec,
    illustrationDataUrl: 'data:image/png;base64,RAW',
    runtime: compose.runtime,
  })
  assert.equal(composed, 'data:image/png;base64,FAKE')
  const texts = compose.calls.filter((call) => call[0] === 'fillText').map((call) => call[1])
  assert.ok(texts.includes('行内人不会'))
  assert.ok(texts.includes('明说的64件事'))
  assert.ok(!texts.some((text) => String(text).includes('作者：测试')))
  assert.ok(compose.calls.some((call) => call[0] === 'drawImage'))
})

test('composeCoverImage draws only the main title and ignores series/badge copy', async () => {
  const spec = sampleSpec([
    { id: 't-series', text: '系列名', role: 'series', box: { x: 0.2, y: 0.2, width: 0.4, height: 0.04 } },
    { id: 't-badge', text: '第一期', role: 'badge', box: { x: 0.3, y: 0.26, width: 0.3, height: 0.04 } },
  ])
  assert.deepEqual(coverCompositionLines(spec), ['行内人不会\n明说的64件事'])
  const guide = fakeRuntime()
  drawCoverGuide(spec, guide.runtime)
  assert.equal(guide.calls.filter((call) => call[0] === 'fillText').length, 0)
  const compose = fakeRuntime()
  await composeCoverImage({
    spec,
    illustrationDataUrl: 'data:image/png;base64,RAW',
    runtime: compose.runtime,
  })
  const texts = compose.calls.filter((call) => call[0] === 'fillText').map((call) => call[1])
  assert.deepEqual(texts, ['行内人不会', '明说的64件事'])
  assert.ok(!texts.includes('系列名'))
  assert.ok(!texts.includes('第一期'))
})
