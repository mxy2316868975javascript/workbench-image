/** XHS 导入兼容运行时入口；具体职责位于 server/xhs/*。 */
import type { FetchedImage } from './image-fetcher'
import { fetchXhsImage as fetchXhsImageImpl } from './image-fetcher'
import { XhsImportError } from './errors'
import { buildEgoScript, parseEgoOutput, type EgoRawResult } from './ego-script'
import { runEgoExtract as runEgoExtractImpl, type EgoRunnerOptions } from './ego-runner'
import { createXhsRuntimeCache } from './cache'
import { createXhsHandler as createXhsHandlerImpl, type XhsImportOptions } from './handler'
import { xhsImportPlugin, XHS_IMPORT_API_PREFIX } from './plugin'

const compatibilityCache = createXhsRuntimeCache()

export { buildEgoScript, parseEgoOutput, XhsImportError, xhsImportPlugin, XHS_IMPORT_API_PREFIX }
export type { EgoRawResult, XhsImportOptions, FetchedImage }

export async function runEgoExtract(
  shareUrl: string,
  options: Pick<XhsImportOptions, 'egoPath' | 'egoTimeoutMs'> = {},
): Promise<EgoRawResult> {
  return runEgoExtractImpl(shareUrl, options as EgoRunnerOptions)
}

export function fetchXhsImage(rawUrl: string): Promise<FetchedImage> {
  return fetchXhsImageImpl(rawUrl)
}

export function createXhsHandler(options: XhsImportOptions = {}) {
  return createXhsHandlerImpl(options, compatibilityCache)
}
