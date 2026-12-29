import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { composeStylePrompt, expandStyleSubject, STYLE_PRESETS, STYLE_SIZES, stylePresetById } from './styleStudio.ts'

test('风格预设 id 唯一、字段完整，参考图文件存在', () => {
  assert.ok(STYLE_PRESETS.length >= 4)
  assert.equal(new Set(STYLE_PRESETS.map((preset) => preset.id)).size, STYLE_PRESETS.length)
  for (const preset of STYLE_PRESETS) {
    assert.ok(preset.name.trim().length > 0)
    assert.ok(preset.description.trim().length > 0)
    assert.ok(preset.stylePrompt.length > 80)
    assert.ok(preset.negativePrompt.length > 0)
    assert.ok(preset.subjectTemplate.includes('{subject}'))
    assert.ok(STYLE_SIZES.some((size) => size.value === preset.defaultSize))
    assert.ok(preset.referenceImages.length > 0)
    for (const image of preset.referenceImages) {
      assert.match(image, /^\/style-refs\//)
      assert.ok(existsSync(join(process.cwd(), 'public', image)), `缺少参考图 ${image}`)
    }
  }
  assert.equal(stylePresetById('province-flowers')?.name, '各省省花')
  assert.equal(stylePresetById('missing'), undefined)
})

test('提示词按画风、主体、补充要求顺序拼接并跳过空段', () => {
  const full = composeStylePrompt({ stylePrompt: ' 做旧纸底水彩图鉴 ', subject: ' 江南水八仙 ', extra: ' 只画菱角 ' })
  assert.equal(full, '画风：做旧纸底水彩图鉴\n主体：江南水八仙\n补充要求：只画菱角')

  assert.equal(composeStylePrompt({ stylePrompt: '做旧纸底', subject: '苹果合集' }), '画风：做旧纸底\n主体：苹果合集')
  assert.equal(composeStylePrompt({ stylePrompt: '', subject: ' 各省省花 ', extra: '  ' }), '主体：各省省花')
  assert.equal(composeStylePrompt({ stylePrompt: '  ', subject: '' }), '')
})

test('单主体自动补全：短名词按风格模板展开，长句和关闭时原样返回', () => {
  const expanded = expandStyleSubject({ subject: ' 龙眼 ', presetId: 'vintage-encyclopedia', autoExpand: true })
  assert.ok(expanded.startsWith('龙眼图鉴：'))
  assert.ok(expanded.includes('剖面与内部结构'))
  assert.ok(expanded.includes('生长周期'))
  assert.ok(expanded.includes('前后状态对比'))

  const flower = expandStyleSubject({ subject: '蝴蝶兰', presetId: 'province-flowers', autoExpand: true })
  assert.ok(flower.startsWith('蝴蝶兰图鉴：'))
  assert.ok(flower.includes('花蕊剖面'))
  assert.ok(flower.includes('园林与传统绘画场景'))

  assert.equal(
    expandStyleSubject({
      subject: '江南水八仙图鉴，莲藕、菱角、荸荠',
      presetId: 'jiangnan-shuibaxian',
      autoExpand: true,
    }),
    '江南水八仙图鉴，莲藕、菱角、荸荠',
  )
  assert.equal(expandStyleSubject({ subject: '龙眼', presetId: 'vintage-encyclopedia', autoExpand: false }), '龙眼')
  assert.equal(expandStyleSubject({ subject: '  ', presetId: 'vintage-encyclopedia', autoExpand: true }), '')
})
