import assert from 'node:assert/strict'
import test from 'node:test'
import { PROMPT_PRESETS } from './promptPresets.ts'

test('内置女性头像预设都是完整提示词、1:1 尺寸和独立负向词', () => {
  assert.equal(PROMPT_PRESETS.length, 24)
  assert.equal(new Set(PROMPT_PRESETS.map((preset) => preset.id)).size, PROMPT_PRESETS.length)
  assert.equal(PROMPT_PRESETS.filter((preset) => preset.tags.includes('专业')).length, 20)
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-female-2d-twintails'))
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-professional-advisor'))
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-professional-lead'))
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-professional-specialist'))
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-professional-analyst'))
  assert.ok(PROMPT_PRESETS.some((preset) => preset.id === 'avatar-professional-founder'))

  for (const preset of PROMPT_PRESETS) {
    assert.match(preset.prompt, /gold capital letter "M"/)
    assert.match(preset.negativePrompt, /letter A/)
    assert.equal(preset.size, '1024x1024')
    assert.ok(!preset.prompt.includes('[画风]'))
    assert.ok(!preset.prompt.includes('[角色卡]'))
    assert.ok(!preset.prompt.includes('[要求]'))
    assert.ok(preset.tags.includes('女性'))
  }
})
