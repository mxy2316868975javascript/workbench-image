/**
 * 服装拆解端点探针：文本可用 + 真正接受 image_url 才算通过。
 * 图片用内置 64×64 纯色 PNG，不依赖本地文件或画布。
 */
import { contentToText, requestChatJson } from '../chat-client'
import { formatEndpoint, startOperation, type OperationTrace } from '../operation-log'
import { PROBE_IMAGE_PROMPT, PROBE_PNG_DATA_URL } from '../probe-image'
import { garmentErrorMessage } from './errors'
import type { GarmentSettings } from './types'

export interface ProbeStepResult {
  ok: boolean
  message: string
  durationMs: number
}

export interface GarmentProbeResult {
  text: ProbeStepResult
  image: ProbeStepResult
}

function errorMessage(err: unknown): string {
  return garmentErrorMessage(err)
}

export async function probeGarmentEndpoint(settings: GarmentSettings): Promise<GarmentProbeResult> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '')
  const model = settings.model.trim()
  if (!base || !model) {
    const message = !base ? '还没有填写端点地址' : '还没有填写模型名'
    const failed = { ok: false, message, durationMs: 0 }
    return { text: failed, image: { ...failed } }
  }

  const trace = startOperation({
    groupId: 'garment:probe',
    groupTitle: '服装拆解端点测试',
    workspace: 'garment',
    kind: 'probe.models',
    title: '文本 + 图片输入',
    model,
    modelSource: 'garment-settings',
    endpoint: formatEndpoint(base, '/chat/completions'),
    transport: 'chat',
    streaming: false,
    request: { messages: 2, maxTokens: 96 },
  })
  const text = await runTextProbe(base, settings.apiKey, model, trace)
  const image = await runImageProbe(base, settings.apiKey, model, trace)
  if (image.ok) trace.finish({ preview: '文本与图片输入均正常' })
  else trace.fail(new Error(image.message))
  return { text, image }
}

async function runTextProbe(
  baseUrl: string,
  apiKey: string,
  model: string,
  trace: OperationTrace,
): Promise<ProbeStepResult> {
  const startedAt = Date.now()
  try {
    const choice = await requestChatJson({
      baseUrl,
      apiKey,
      model,
      messages: [{ role: 'user', content: '只回答两个字符：OK' }],
      temperature: 0,
      maxTokens: 32,
      trace,
    })
    const text = contentToText(choice.content).trim()
    const ok = /ok/i.test(text)
    return {
      ok,
      message: ok ? '文本调用正常' : `模型有响应但没有按要求回答，返回：${text.slice(0, 60) || '（空）'}`,
      durationMs: Date.now() - startedAt,
    }
  } catch (err) {
    return { ok: false, message: errorMessage(err), durationMs: Date.now() - startedAt }
  }
}

async function runImageProbe(
  baseUrl: string,
  apiKey: string,
  model: string,
  trace: OperationTrace,
): Promise<ProbeStepResult> {
  const startedAt = Date.now()
  try {
    const choice = await requestChatJson({
      baseUrl,
      apiKey,
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: PROBE_IMAGE_PROMPT },
            { type: 'image_url', image_url: { url: PROBE_PNG_DATA_URL } },
          ],
        },
      ],
      temperature: 0,
      maxTokens: 64,
      trace,
    })
    const text = contentToText(choice.content).trim()
    const ok = /红|red/i.test(text)
    return {
      ok,
      message: ok ? '图片输入正常' : `模型没有读出图片内容，返回：${text.slice(0, 60) || '（空）'}`,
      durationMs: Date.now() - startedAt,
    }
  } catch (err) {
    return {
      ok: false,
      message: `图片输入失败：${errorMessage(err)}`,
      durationMs: Date.now() - startedAt,
    }
  }
}
