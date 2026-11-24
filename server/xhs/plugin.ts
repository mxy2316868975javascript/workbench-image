import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { createXhsHandler, sendJson, type XhsImportOptions } from './handler'
import { createXhsRuntimeCache } from './cache'

export const XHS_IMPORT_API_PREFIX = '/api/xhs'

/** 仅 dev / preview 生效，与 relay 一样不进入静态构建。 */
export function xhsImportPlugin(options: XhsImportOptions = {}): Plugin {
  const cache = createXhsRuntimeCache()
  const mount = (server: ViteDevServer | PreviewServer) => {
    const handler = createXhsHandler({ ...options, logger: server.config.logger }, cache)
    server.middlewares.use(XHS_IMPORT_API_PREFIX, (req, res, next) => {
      void handler(req, res).catch((err) => {
        server.config.logger.error(`[xhs] 未捕获错误：${err instanceof Error ? err.message : String(err)}`)
        if (!res.headersSent) {
          sendJson(res, 500, { ok: false, code: 'internal', error: '解析服务内部错误。' })
        } else {
          res.end()
        }
        next(err)
      })
    })
  }

  return {
    name: 'xhs-import',
    configureServer: mount,
    configurePreviewServer: mount,
  }
}
