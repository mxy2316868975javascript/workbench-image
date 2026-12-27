import assert from 'node:assert/strict'
import test from 'node:test'
import { buildCoverStylePrompt, customCoverStyleNote, DEFAULT_COVER_STYLE_REQUIREMENT } from './cover-style.ts'
import { DEFAULT_LINK_STYLE_NOTE } from './style-presets.ts'

test('default cover style describes a pure text-free illustration', () => {
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /暖米白纸底/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /#F7F1E6/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /粗黑闭合轮廓线的手绘扁平风格/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /高密度多人物/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /前景放大的相关道具拼贴/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /禁止水彩晕染/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /硬性要求：交付的是纯插画底图/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /画面任何位置都不能出现文字/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /所有文字由后期程序叠加/)
  assert.match(DEFAULT_COVER_STYLE_REQUIREMENT, /保留现有版式分区、边框\/面板和安全边距/)
  assert.ok(!DEFAULT_COVER_STYLE_REQUIREMENT.includes('毛笔书法'))
  assert.ok(!DEFAULT_COVER_STYLE_REQUIREMENT.includes('顶部主标题'))
  assert.ok(!DEFAULT_COVER_STYLE_REQUIREMENT.includes('主标题下方'))
})

test('default preset is not treated as a custom cover style override', () => {
  assert.equal(customCoverStyleNote(undefined), '')
  assert.equal(customCoverStyleNote(''), '')
  assert.equal(customCoverStyleNote(DEFAULT_LINK_STYLE_NOTE), '')
  assert.equal(customCoverStyleNote('复古水彩绘本风格'), '复古水彩绘本风格')
  assert.equal(customCoverStyleNote('  自定义画风  '), '自定义画风')
})

test('cover style prompt uses default requirement unless user supplies a custom style note', () => {
  const defaultPrompt = buildCoverStylePrompt('')
  assert.ok(defaultPrompt.includes('默认封面风格要求（最高优先级'))
  assert.ok(!defaultPrompt.includes('用户画风补充'))
  const customPrompt = buildCoverStylePrompt('复古水彩绘本风格')
  assert.ok(customPrompt.includes('默认封面风格基准'))
  assert.ok(customPrompt.includes('用户画风补充'))
  assert.ok(customPrompt.includes('复古水彩绘本风格'))
  assert.ok(customPrompt.includes('保留版式框架、标题区、无文字、无水印等硬约束'))
})
