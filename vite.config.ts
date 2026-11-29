import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { llmRelayPlugin } from './server/relay-middleware'
import { assertNoSecretEnv } from './server/env-guard'
import { xhsImportPlugin } from './server/xhs-import'

// 部分上游端点不返回 CORS 头，浏览器无法直连，
// 开发/预览期通过 /api/relay（图片）和 /api/relay-text（文本）转发。
// 两个 relay 都用 HTTP/2 直连上游，SSE 无缓冲透传，仅转发不存储。
// 上游地址分别用 RELAY_TARGET / RELAY_TARGET_TEXT 配置，默认 https://api.openai.com。
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // 生产构建拒绝把 Key 打进前端产物；dev 仍允许 .env.local 里的本地 Key
  assertNoSecretEnv(env, command)
  if (!env.RELAY_TARGET_TEXT && env.VITE_TEXT_BASE_URL?.startsWith('/api/relay-text')) {
    console.warn('[relay] 文本端点配置了 /api/relay-text，但没有设置 RELAY_TARGET_TEXT')
  }
  if (!env.RELAY_TARGET_VISION && env.VITE_VISION_BASE_URL?.startsWith('/api/relay-vision')) {
    console.warn('[relay] 视觉端点配置了 /api/relay-vision，但没有设置 RELAY_TARGET_VISION')
  }
  if (!env.RELAY_TARGET_GARMENT && env.VITE_GARMENT_BASE_URL?.startsWith('/api/relay-garment')) {
    console.warn('[relay] 服装拆解配置了 /api/relay-garment，但没有设置 RELAY_TARGET_GARMENT')
  }
  // GitHub Pages 部署时用相对路径，避免硬编码仓库名；本地/普通静态托管仍用根路径
  const base = process.env.GITHUB_PAGES ? './' : '/'
  return {
    base,
    // 反推客户端据此判断是否值得先请求 /api/relay-vision：
    // 没有配置 RELAY_TARGET_VISION 时直接走文本端点，避免先发一个必然 404 的请求。
    define: {
      __RELAY_VISION_CONFIGURED__: JSON.stringify(Boolean(env.RELAY_TARGET_VISION)),
      __RELAY_GARMENT_CONFIGURED__: JSON.stringify(Boolean(env.RELAY_TARGET_GARMENT)),
    },
    plugins: [
      react(),
      tailwindcss(),
      // 反推模块的小红书链接导入：仅 dev / preview 生效，解析交给本机 ego-browser
      xhsImportPlugin({ egoPath: env.EGO_BROWSER || undefined }),
      llmRelayPlugin(env.RELAY_TARGET),
      ...(env.RELAY_TARGET_TEXT
        ? [llmRelayPlugin(env.RELAY_TARGET_TEXT, '/api/relay-text')]
        : []),
      ...(env.RELAY_TARGET_VISION
        ? [llmRelayPlugin(env.RELAY_TARGET_VISION, '/api/relay-vision')]
        : []),
      // 服装拆解：视觉拆解与变体文案单独一个上游，不影响反推和正文配图
      ...(env.RELAY_TARGET_GARMENT
        ? [llmRelayPlugin(env.RELAY_TARGET_GARMENT, '/api/relay-garment')]
        : []),
    ],
    server: { port: 5173, host: '127.0.0.1' },
    preview: { port: 4173, host: '127.0.0.1' },
  }
})
