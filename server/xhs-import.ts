/**
 * 小红书导入兼容入口。
 * 实现位于 server/xhs/runtime.ts；保留旧导出，避免 Vite 配置和现有测试一次性迁移。
 */
export {
  buildEgoScript,
  createXhsHandler,
  fetchXhsImage,
  parseEgoOutput,
  runEgoExtract,
  xhsImportPlugin,
  XHS_IMPORT_API_PREFIX,
} from './xhs/runtime'
export { XhsImportError } from './xhs/errors'
export type { EgoRawResult } from './xhs/ego-script'
export type { XhsImportOptions } from './xhs/runtime'
