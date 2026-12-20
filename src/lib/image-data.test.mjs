import assert from 'node:assert/strict'
import test from 'node:test'
import { containImageRect, coverImageRect } from './image-data.ts'

test('containImageRect keeps full 2:3 content inside 3:4 with side padding', () => {
  assert.deepEqual(containImageRect(1024, 1536, 1080, 1440), {
    x: 60,
    y: 0,
    width: 960,
    height: 1440,
  })
})

test('containImageRect fills the output without padding when source is already 3:4', () => {
  assert.deepEqual(containImageRect(1080, 1440, 1080, 1440), {
    x: 0,
    y: 0,
    width: 1080,
    height: 1440,
  })
  assert.deepEqual(containImageRect(768, 1024, 1080, 1440), {
    x: 0,
    y: 0,
    width: 1080,
    height: 1440,
  })
})

test('containImageRect centers extreme ratios without cropping content', () => {
  assert.deepEqual(containImageRect(1536, 1024, 1080, 1440), {
    x: 0,
    y: 360,
    width: 1080,
    height: 720,
  })
  assert.deepEqual(containImageRect(500, 3000, 1080, 1440), {
    x: 420,
    y: 0,
    width: 240,
    height: 1440,
  })
})

test('coverImageRect fills target and centers excess for blurred backdrop', () => {
  assert.deepEqual(coverImageRect(1024, 1536, 1080, 1440), {
    x: 0,
    y: -90,
    width: 1080,
    height: 1620,
  })
  assert.deepEqual(coverImageRect(1536, 1024, 1080, 1440), {
    x: -540,
    y: 0,
    width: 2160,
    height: 1440,
  })
})
