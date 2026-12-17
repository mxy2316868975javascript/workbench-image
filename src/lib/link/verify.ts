/** 链接拆解的文字校对入口：转调共享实现，保留原有日志标签。 */
import { verifyImageText as verifySharedImageText } from '../image-text-verify.ts'
import type { TextVerifyResult } from './text-compare.ts'

export { findUnexpectedText, type TextVerifyResult } from './text-compare.ts'

export async function verifyImageText(input: {
  dataUrl: string
  expectedLines: string[]
  /** 允许出现但不参与比对的行，例如配置的署名 */
  allowedLines?: string[]
  signal?: AbortSignal
}): Promise<TextVerifyResult> {
  return verifySharedImageText({ ...input, logLabel: '链接拆解·文字校对' })
}
