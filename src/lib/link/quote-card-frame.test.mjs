import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyQuoteCardFrame,
  drawQuoteCardFrame,
  quoteCardFooterArea,
  quoteCardFrameLayout,
  quoteCardImageTiles,
  quoteFooterHeight,
} from './quote-card-frame.ts'

function fakeContext() {
  const calls = []
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    fillRect(x, y, width, height) {
      calls.push(['fillRect', x, y, width, height, this.fillStyle])
    },
    beginPath() {
      calls.push(['beginPath'])
    },
    roundRect(x, y, width, height, radii) {
      calls.push(['roundRect', x, y, width, height, radii])
    },
    arc(x, y, radius, start, end) {
      calls.push(['arc', x, y, radius, start, end])
    },
    fill() {
      calls.push(['fill'])
    },
    stroke() {
      calls.push(['stroke'])
    },
    clip() {
      calls.push(['clip'])
    },
    save() {
      calls.push(['save'])
    },
    restore() {
      calls.push(['restore'])
    },
    translate(x, y) {
      calls.push(['translate', x, y])
    },
    scale(x, y) {
      calls.push(['scale', x, y])
    },
  }
  return { context, calls }
}

test('computes warm-paper quote card geometry with thin border and footer', () => {
  const single = quoteCardFrameLayout(1080, 1440, 1)
  assert.equal(quoteFooterHeight(1440), 66)
  assert.deepEqual(single.footer, { x: 0, y: 1354, width: 1080, height: 86 })
  assert.deepEqual(quoteCardFooterArea(1080, 1440), single.footer)
  assert.equal(single.gap, null)
  assert.equal(single.panels.length, 1)
  assert.deepEqual(single.panels[0], {
    x: 20,
    y: 20,
    width: 1040,
    height: 1334,
    radius: 32,
  })
  assert.equal(single.strokeWidth, 5)
  assert.equal(single.flowers.length, 2)
  const topLeft = single.flowers[0]
  const bottomRight = single.flowers[1]
  assert.ok(topLeft && bottomRight)
  assert.ok(Math.abs(topLeft.x - 29.3726) < 0.01)
  assert.ok(Math.abs(topLeft.y - 29.3726) < 0.01)
  assert.ok(Math.abs(Math.hypot(topLeft.x - 52, topLeft.y - 52) - 32) < 0.01)
  assert.ok(Math.abs(bottomRight.x - 1050.6274) < 0.01)
  assert.ok(Math.abs(bottomRight.y - 1344.6274) < 0.01)
  assert.ok(Math.abs(Math.hypot(bottomRight.x - 1028, bottomRight.y - 1322) - 32) < 0.01)
  assert.equal(topLeft.size, 28)
  assert.equal(bottomRight.size, 28)

  const double = quoteCardFrameLayout(1080, 1440, 2)
  assert.equal(double.panels.length, 2)
  assert.equal(double.panels[0]?.y, 20)
  assert.equal(double.panels[0]?.height, 658)
  assert.equal(double.panels[1]?.y, 696)
  assert.equal(double.panels[1]?.height, 658)
  assert.deepEqual(double.gap, { x: 20, y: 678, width: 1040, height: 18 })
  assert.deepEqual(double.footer, { x: 0, y: 1354, width: 1080, height: 86 })
  assert.equal((double.panels[1]?.y ?? 0) + (double.panels[1]?.height ?? 0), double.footer.y)
})

function assertNear(actual, expected, epsilon = 0.01) {
  assert.ok(typeof actual === 'number', `expected number, got ${actual}`)
  assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} is not within ${epsilon} of ${expected}`)
}

test('covers the full panel width and height and splits upper/lower halves into matching panels', () => {
  const tiles = quoteCardImageTiles(1152, 1536, 1080, 1440, 2)
  const layout = quoteCardFrameLayout(1080, 1440, 2)
  assert.equal(tiles.length, 2)
  const [top, bottom] = tiles
  assert.ok(top && bottom)
  assert.deepEqual(top.source, { x: 0, y: 0, width: 1152, height: 768 })
  assert.deepEqual(bottom.source, { x: 0, y: 768, width: 1152, height: 768 })
  assert.equal(top.source.y + top.source.height, bottom.source.y)
  const expectedHeight = (768 * 1040) / 1152
  assertNear(top.dest.x, 20)
  assertNear(top.dest.y, 20)
  assertNear(top.dest.width, 1040)
  assertNear(top.dest.height, expectedHeight)
  assertNear(bottom.dest.x, 20)
  assertNear(bottom.dest.y, 696)
  assertNear(bottom.dest.width, 1040)
  assertNear(bottom.dest.height, expectedHeight)
  assert.equal(top.panelIndex, 0)
  assert.equal(bottom.panelIndex, 1)
  assert.ok(top.dest.width >= (layout.panels[0]?.width ?? 0))
  assert.ok(top.dest.height >= (layout.panels[0]?.height ?? 0))
  assert.ok(bottom.dest.width >= (layout.panels[1]?.width ?? 0))
  assert.ok(bottom.dest.height >= (layout.panels[1]?.height ?? 0))
})

test('aligns the detected title top to the safe line without cropping the top text', () => {
  const layout = quoteCardFrameLayout(1080, 1440, 1)
  const [base] = quoteCardImageTiles(1152, 1536, 1080, 1440, 1)
  const [upperBlank] = quoteCardImageTiles(1152, 1536, 1080, 1440, 1, [60])
  const [topTouching] = quoteCardImageTiles(1152, 1536, 1080, 1440, 1, [0])
  assert.ok(base && upperBlank && topTouching)
  const scale = base.dest.height / base.source.height
  const safeTop = (layout.panels[0]?.y ?? 0) + layout.strokeWidth + 10
  assertNear(base.dest.y, 20)
  assertNear(base.dest.width, 1040)
  assertNear(base.dest.height, (1536 * 1040) / 1152)
  assert.deepEqual(base.source, { x: 0, y: 0, width: 1152, height: 1536 })
  assertNear(upperBlank.dest.y, safeTop - 60 * scale)
  assertNear(upperBlank.dest.y + 60 * scale, safeTop)
  assert.ok(upperBlank.dest.y + upperBlank.dest.height >= (layout.panels[0]?.y ?? 0) + (layout.panels[0]?.height ?? 0))
  assertNear(topTouching.dest.y, safeTop)
  assert.ok(
    topTouching.dest.y + topTouching.dest.height >= (layout.panels[0]?.y ?? 0) + (layout.panels[0]?.height ?? 0),
  )
})

test('protects the top title in each double panel while keeping full-bleed coverage', () => {
  const layout = quoteCardFrameLayout(1080, 1440, 2)
  const [baseTop, baseBottom] = quoteCardImageTiles(1152, 1536, 1080, 1440, 2)
  const [topShifted, bottomFixed] = quoteCardImageTiles(1152, 1536, 1080, 1440, 2, [60, null])
  assert.ok(baseTop && baseBottom && topShifted && bottomFixed)
  assert.deepEqual(bottomFixed, baseBottom)
  assert.deepEqual(topShifted.source, baseTop.source)
  const scale = topShifted.dest.height / topShifted.source.height
  const safeTop = (layout.panels[0]?.y ?? 0) + layout.strokeWidth + 10
  assert.ok(topShifted.dest.y + 60 * scale >= safeTop)
  assert.ok(topShifted.dest.y + topShifted.dest.height >= (layout.panels[0]?.y ?? 0) + (layout.panels[0]?.height ?? 0))
  assertNear(bottomFixed.dest.y, 696)
  assertNear(bottomFixed.dest.x, 20)
  assertNear(bottomFixed.dest.width, 1040)
})

test('draws warm paper footer with separator, thin dark borders and flowers without tapes', () => {
  const { context, calls } = fakeContext()
  const layout = drawQuoteCardFrame(context, 1080, 1440, 2)
  assert.equal(layout.panelCount, 2)
  assert.ok(
    calls.some(
      (call) => call[0] === 'fillRect' && call[1] === 0 && call[2] === 1354 && call[4] === 86 && call[5] === '#efe7d8',
    ),
  )
  assert.ok(
    calls.some(
      (call) =>
        call[0] === 'fillRect' &&
        call[1] === 0 &&
        call[2] === 1354 &&
        call[3] === 1080 &&
        call[4] === 1 &&
        call[5] === '#e2d7c3',
    ),
  )
  assert.ok(
    calls.some(
      (call) => call[0] === 'fillRect' && call[1] === 20 && call[2] === 678 && call[4] === 18 && call[5] === '#f7f1e6',
    ),
  )
  assert.equal(calls.filter((call) => call[0] === 'roundRect').length, 2)
  assert.equal(calls.filter((call) => call[0] === 'stroke').length, 2)
  assert.equal(calls.filter((call) => call[0] === 'arc').length, 12)
  assert.equal(calls.filter((call) => call[0] === 'fill').length, 12)
  assert.equal(calls.filter((call) => call[0] === 'rotate').length, 0)
  assert.equal(context.strokeStyle, '#1f1a17')
})

test('applyQuoteCardFrame clips upper and lower halves independently and encodes PNG', async () => {
  const { context, calls } = fakeContext()
  context.drawImage = (...args) => calls.push(['drawImage', ...args])
  let closed = false
  const ranges = []
  const runtime = {
    async decode(dataUrl) {
      assert.equal(dataUrl, 'data:image/png;base64,source')
      return {
        width: 1152,
        height: 1536,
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
          return 'data:image/png;base64,framed'
        },
      }
    },
    detectContentTop(_bitmap, range) {
      ranges.push(range)
      return range.fromRatio === 0 ? 60 : null
    },
  }
  const result = await applyQuoteCardFrame('data:image/png;base64,source', 2, runtime)
  assert.equal(result, 'data:image/png;base64,framed')
  assert.equal(closed, true)
  assert.deepEqual(ranges, [
    { fromRatio: 0, toRatio: 0.5 },
    { fromRatio: 0.5, toRatio: 1 },
  ])
  assert.ok(
    calls.some(
      (call) =>
        call[0] === 'fillRect' &&
        call[1] === 0 &&
        call[2] === 0 &&
        call[3] === 1080 &&
        call[4] === 1440 &&
        call[5] === '#f7f1e6',
    ),
  )
  const draws = calls.filter((call) => call[0] === 'drawImage')
  assert.equal(draws.length, 2)
  // drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh)
  const expectedHeight = (768 * 1040) / 1152
  const scale = expectedHeight / 768
  const topY = Math.max(20 + 658 - expectedHeight, 35 - 60 * scale)
  assert.equal(draws[0]?.[3], 0)
  assert.equal(draws[0]?.[4], 1152)
  assert.equal(draws[0]?.[5], 768)
  assertNear(draws[0]?.[6], 20)
  assertNear(draws[0]?.[7], topY)
  assertNear(draws[0]?.[8], 1040)
  assertNear(draws[0]?.[9], expectedHeight)
  assert.ok(draws[0]?.[7] + 60 * scale >= 35)
  assert.equal(draws[1]?.[3], 768)
  assert.equal(draws[1]?.[4], 1152)
  assert.equal(draws[1]?.[5], 768)
  assertNear(draws[1]?.[6], 20)
  assertNear(draws[1]?.[7], 696)
  assertNear(draws[1]?.[8], 1040)
  assertNear(draws[1]?.[9], expectedHeight)
  assert.equal(calls.filter((call) => call[0] === 'clip').length, 2)
  assert.equal(calls.filter((call) => call[0] === 'roundRect').length, 4)
})

test('applyQuoteCardFrame fails loudly on decode or canvas errors', async () => {
  const brokenDecode = {
    async decode() {
      throw new Error('decode failed')
    },
    createCanvas() {
      throw new Error('unused')
    },
  }
  await assert.rejects(
    () => applyQuoteCardFrame('data:image/png;base64,source', 1, brokenDecode),
    /生成图绘制金句卡边框失败/,
  )
  const brokenCanvas = {
    async decode() {
      return { width: 1024, height: 1536 }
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
  await assert.rejects(() => applyQuoteCardFrame('data:image/png;base64,source', 1, brokenCanvas), /无法创建金句卡画布/)
})

test('crops away top-panel artwork that bleeds past the 50% split into the lower half', () => {
  const layout = quoteCardFrameLayout(1080, 1440, 2)
  const [baseTop, baseBottom] = quoteCardImageTiles(1152, 1536, 1080, 1440, 2)
  const [top, bottom] = quoteCardImageTiles(1152, 1536, 1080, 1440, 2, [null, null], 900)
  assert.ok(baseTop && baseBottom && top && bottom)
  assert.deepEqual(top, baseTop)
  assert.equal(bottom.source.y, 900)
  assert.equal(bottom.source.height, 636)
  const expectedWidth = (1152 * 658) / 636
  assertNear(bottom.dest.x, 20 + (1040 - expectedWidth) / 2)
  assertNear(bottom.dest.y, 696)
  assertNear(bottom.dest.width, expectedWidth)
  assertNear(bottom.dest.height, 658)
  const panel = layout.panels[1]
  assert.ok(panel)
  assert.ok(bottom.dest.x <= panel.x)
  assert.ok(bottom.dest.x + bottom.dest.width >= panel.x + panel.width)
  assert.ok(bottom.dest.y <= panel.y)
  assert.ok(bottom.dest.y + bottom.dest.height >= panel.y + panel.height)
})

test('applyQuoteCardFrame detects lower-panel background start and uses the clean slice', async () => {
  const { context, calls } = fakeContext()
  context.drawImage = (...args) => calls.push(['drawImage', ...args])
  const ranges = []
  const runtime = {
    async decode() {
      return { width: 1152, height: 1536 }
    },
    createCanvas() {
      return {
        getContext() {
          return context
        },
        toDataURL() {
          return 'data:image/png;base64,framed'
        },
      }
    },
    detectPanelBackgroundStart() {
      return 900
    },
    detectContentTop(_bitmap, range) {
      ranges.push(range)
      return null
    },
  }
  await applyQuoteCardFrame('data:image/png;base64,source', 2, runtime)
  assert.equal(ranges[1]?.fromRatio, 900 / 1536)
  const draws = calls.filter((call) => call[0] === 'drawImage')
  assert.equal(draws.length, 2)
  assert.deepEqual(draws[1]?.slice(2, 6), [0, 900, 1152, 636])
  const expectedWidth = (1152 * 658) / 636
  assertNear(draws[1]?.[6], 20 + (1040 - expectedWidth) / 2)
  assertNear(draws[1]?.[7], 696)
  assertNear(draws[1]?.[8], expectedWidth)
  assertNear(draws[1]?.[9], 658)
})

test('cover frame omits footer band and extends panels to bottom margin', () => {
  const single = quoteCardFrameLayout(1080, 1440, 1, { includeFooter: false })
  assert.deepEqual(single.footer, { x: 0, y: 1420, width: 1080, height: 0 })
  assert.deepEqual(single.panels[0], { x: 20, y: 20, width: 1040, height: 1400, radius: 32 })

  const double = quoteCardFrameLayout(1080, 1440, 2, { includeFooter: false })
  assert.equal(double.panels[0]?.height, 691)
  assert.equal(double.panels[1]?.y, 729)
  assert.equal((double.panels[1]?.y ?? 0) + (double.panels[1]?.height ?? 0), 1420)

  const tiles = quoteCardImageTiles(1152, 1536, 1080, 1440, 1, [], null, { includeFooter: false })
  assert.ok((tiles[0]?.dest.height ?? 0) >= 1400)

  const { context, calls } = fakeContext()
  const layout = drawQuoteCardFrame(context, 1080, 1440, 1, { includeFooter: false })
  assert.equal(layout.footer.height, 0)
  assert.equal(
    calls.some((call) => call[0] === 'fillRect'),
    false,
  )

  const { context: doubleContext, calls: doubleCalls } = fakeContext()
  const doubleLayout = drawQuoteCardFrame(doubleContext, 1080, 1440, 2, { includeFooter: false })
  assert.equal(doubleLayout.footer.height, 0)
  assert.equal(
    doubleCalls.some(
      (call) =>
        call[0] === 'fillRect' && (call[2] === 1354 || call[4] === 1 || call[5] === '#efe7d8' || call[5] === '#e2d7c3'),
    ),
    false,
  )
})
