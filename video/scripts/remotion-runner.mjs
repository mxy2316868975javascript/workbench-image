import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Remotion 启动器：macOS 上默认 node 若来自 ChatGPT.app 等宿主应用，
 * 会因 hardened runtime 导致 headless 浏览器启动即崩溃。
 * 这里按 fnm / nvm / Homebrew 顺序挑一个可用的 Node 再跑 Remotion CLI。
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const cli = join(root, 'node_modules/@remotion/cli/remotion-cli.js')
const args = process.argv.slice(2)

function nodePaths(base, suffix) {
  if (!existsSync(base)) return []
  return readdirSync(base)
    .filter((entry) => !entry.startsWith('.'))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((entry) => join(base, entry, suffix))
    .filter((path) => existsSync(path))
}

function isUsableNode(path) {
  // 宿主应用内置的 Node 不参与探测
  if (path.includes('.app/Contents')) return false
  const result = spawnSync(path, ['--version'], { stdio: 'ignore', timeout: 5000 })
  return result.status === 0
}

const candidates = new Set()
if (process.env.NODE_BINARY) candidates.add(process.env.NODE_BINARY)
for (const path of nodePaths(join(homedir(), '.local/share/fnm/node-versions'), 'installation/bin/node')) {
  candidates.add(path)
}
for (const path of nodePaths(join(homedir(), '.local/state/fnm_multishells'), 'bin/node')) {
  candidates.add(path)
}
for (const path of nodePaths(join(homedir(), '.nvm/versions/node'), 'bin/node')) {
  candidates.add(path)
}
for (const path of ['/opt/homebrew/bin/node', '/usr/local/bin/node']) {
  if (existsSync(path)) candidates.add(path)
}

let selected = null
for (const node of candidates) {
  if (isUsableNode(node)) {
    selected = node
    break
  }
}

if (!selected) {
  console.error('[remotion] 没有找到可用的 Node。')
  console.error(`[remotion] 当前 Node：${process.execPath}`)
  console.error('[remotion] 请安装 Node >= 20.19（fnm/nvm/Homebrew），或设置 NODE_BINARY 指向可用的 node。')
  console.error('[remotion] macOS 上不要使用 ChatGPT.app 自带的 Node。')
  process.exit(1)
}

if (selected !== process.execPath) {
  console.log(`[remotion] 当前 Node 不可用，改用 ${selected}`)
}

const child = spawn(selected, [cli, ...args], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 1)
})
