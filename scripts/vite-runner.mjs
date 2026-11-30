import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Vite 启动器：macOS 上如果默认 node 来自 ChatGPT.app 等宿主应用，
 * 会因 hardened runtime 无法加载 Rollup 原生模块。这里探测 fnm / nvm /
 * Homebrew 的 Node，选一个能跑 Vite 的再启动。
 */
const root = fileURLToPath(new URL('..', import.meta.url))
const viteBin = join(root, 'node_modules/vite/bin/vite.js')
const args = process.argv.slice(2)

function nodePaths(base, suffix) {
  if (!existsSync(base)) return []
  return readdirSync(base)
    .filter((entry) => !entry.startsWith('.'))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    .map((entry) => join(base, entry, suffix))
    .filter((path) => existsSync(path))
}

const candidates = new Set()
if (process.env.NODE_BINARY) candidates.add(process.env.NODE_BINARY)
candidates.add(process.execPath)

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

function canRunVite(node) {
  const probe = "import('vite').then(() => process.exit(0)).catch(() => process.exit(1))"
  const result = spawnSync(node, ['--input-type=module', '-e', probe], {
    cwd: root,
    stdio: 'ignore',
    timeout: 5000,
  })
  return result.status === 0
}

let selected = null
for (const node of candidates) {
  if (canRunVite(node)) {
    selected = node
    break
  }
}

if (!selected) {
  console.error('[vite] 没有找到能加载 Rollup 的 Node。')
  console.error(`[vite] 当前 Node：${process.execPath}`)
  console.error('[vite] 请安装 Node >= 20.19（fnm/nvm/Homebrew），或设置 NODE_BINARY 指向可用的 node。')
  console.error('[vite] macOS 上不要使用 ChatGPT.app 自带的 Node。')
  process.exit(1)
}

if (selected !== process.execPath) {
  console.log(`[vite] 当前 Node 不可用，改用 ${selected}`)
}

const child = spawn(selected, [viteBin, ...args], {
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
