import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from 'vite'
import { linkMiddleware } from './scripts/link-extract.mjs'
import { normalizeRelayTarget, resolveRelayPath } from './scripts/relay-path.mjs'
import { xhsMiddleware } from './scripts/xhs-extract.mjs'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

/**
 * 浏览器只请求 /api/relay*；转发时由 Node 侧代理注入 Authorization。
 * Key 只从 .env 读取，不进入前端 bundle。
 */
const RELAY_ROUTES: Array<{
  prefix: string
  targetKey: string
  authKey: string
  sessionKey?: string
}> = [
  // 更长、更具体的路径必须排在 /api/relay 之前
  {
    prefix: '/api/relay-text',
    targetKey: 'RELAY_TARGET_TEXT',
    authKey: 'VITE_TEXT_API_KEY',
    sessionKey: 'RELAY_TEXT_SESSION',
  },
  { prefix: '/api/relay', targetKey: 'RELAY_TARGET', authKey: 'VITE_DEFAULT_API_KEY' },
]

function buildRelayProxy(env: Record<string, string>): Record<string, ProxyOptions> {
  const proxy: Record<string, ProxyOptions> = {}

  for (const { prefix, targetKey, authKey, sessionKey } of RELAY_ROUTES) {
    const target = normalizeRelayTarget(env[targetKey] ?? '')
    if (!target) continue

    const headers: Record<string, string> = {}
    const apiKey = env[authKey]?.trim()
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    const session = sessionKey ? env[sessionKey]?.trim() : ''
    if (session) headers['x-opencode-session'] = session

    proxy[prefix] = {
      target,
      changeOrigin: true,
      headers,
      // target 带 /v1 时去掉重复前缀，不带时保留 /v1/chat/completions
      rewrite: (path) => resolveRelayPath(target, path, prefix),
    }
  }

  return proxy
}

function buildEndpoints(env: Record<string, string>) {
  const read = (key: string) => env[key]?.trim() ?? ''
  const refMode = read('VITE_IMAGE_REF_MODE') === 'generations' ? 'generations' : 'edits'

  return {
    image: { baseUrl: read('VITE_DEFAULT_BASE_URL'), model: read('VITE_DEFAULT_MODEL'), refMode },
    text: { baseUrl: read('VITE_TEXT_BASE_URL'), model: read('VITE_TEXT_MODEL') },
  }
}

/** 仅 dev/preview 存在：/api/xhs/extract 读取小红书分享页和配图。 */
function xhsPlugin(): Plugin {
  return {
    name: 'workbench-xhs-extract',
    configureServer(server) {
      server.middlewares.use(xhsMiddleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(xhsMiddleware)
    },
  }
}

/** 仅 dev/preview 存在：/api/link/* 起 ego-browser 任务抓小红书 / 抖音评论。 */
function linkPlugin(): Plugin {
  return {
    name: 'workbench-link-extract',
    configureServer(server) {
      server.middlewares.use(linkMiddleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(linkMiddleware)
    },
  }
}

/**
 * 中文字体包只为现代浏览器服务：@fontsource 的 CSS 同时声明 woff2 和 woff，
 * 构建时去掉 woff 回退，产物里的字体文件减半。
 */
function dropWoffFallback(): Plugin {
  return {
    name: 'workbench-drop-woff-fallback',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@fontsource') || !id.includes('.css')) return null
      const next = code.replace(/,\s*url\([^)]*\.woff\)\s*format\((['"])woff\1\)/g, '')
      return next === code ? null : { code: next, map: null }
    },
  }
}

export default defineConfig(({ mode }) => {
  // 读全部 env：baseUrl/model 进前端，Key 只留给代理
  const env = loadEnv(mode, rootDir, '')
  const proxy = buildRelayProxy(env)

  return {
    plugins: [react(), tailwindcss(), xhsPlugin(), linkPlugin(), dropWoffFallback()],
    define: {
      __WORKBENCH_ENDPOINTS__: JSON.stringify(buildEndpoints(env)),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: { port: 5173, host: '127.0.0.1', proxy },
    preview: { port: 4173, host: '127.0.0.1', proxy },
  }
})
