/** relay 路径归一化：target 带不带 /v1 都能正确拼接。 */

export function normalizeRelayTarget(target) {
  return target.trim().replace(/\/+$/, '')
}

/**
 * @param {string} target relay 目标，例如 https://opencode.ai/zen/go 或 .../go/v1
 * @param {string} path 浏览器请求路径，例如 /api/relay-text/v1/chat/completions
 * @param {string} prefix relay 前缀，例如 /api/relay-text
 */
export function resolveRelayPath(target, path, prefix) {
  const rest = path.slice(prefix.length) || '/'
  if (!/\/v1$/.test(normalizeRelayTarget(target))) return rest
  if (rest === '/v1' || rest.startsWith('/v1/')) return rest.slice(3) || '/'
  return rest
}
