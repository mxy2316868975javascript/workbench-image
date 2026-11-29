#!/usr/bin/env node
/**
 * 扫描常见密钥特征，只输出文件与行号，不输出密钥本身。
 * 用法：node scripts/check-secrets.mjs src scripts .github dist
 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const PATTERNS = [
  // 前置断言排除 Tailwind 的 mask-image 之类标识符，避免把普通 CSS 属性当成 key
  { name: 'OpenAI-style key', re: /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{20,}/g },
  { name: 'GitHub token', re: /ghp_[A-Za-z0-9]{30,}/g },
  { name: 'GitHub fine-grained token', re: /github_pat_[A-Za-z0-9_]{20,}/g },
  { name: 'AWS access key', re: /AKIA[0-9A-Z]{16}/g },
  { name: 'private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { name: 'Slack token', re: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
]

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.pnpm'])
const SKIP_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.ico', '.icns',
  '.woff', '.woff2', '.ttf', '.otf',
  '.zip', '.pdf', '.mp4', '.mov', '.node',
])

async function* walk(dir) {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }

  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      yield* walk(full)
    } else if (entry.isFile() && !SKIP_EXT.has(path.extname(entry.name).toLowerCase())) {
      yield full
    }
  }
}

const targets = process.argv.slice(2)
if (targets.length === 0) {
  console.error('用法：node scripts/check-secrets.mjs <目录...>')
  process.exit(1)
}

let hits = 0

for (const target of targets) {
  for await (const file of walk(target)) {
    let content
    try {
      content = await readFile(file, 'utf8')
    } catch {
      continue
    }

    const lines = content.split('\n')
    lines.forEach((line, index) => {
      for (const { name, re } of PATTERNS) {
        re.lastIndex = 0
        if (re.test(line)) {
          hits += 1
          console.error(`${file}:${index + 1}  ${name}`)
        }
      }
    })
  }
}

if (hits > 0) {
  console.error(`\n发现 ${hits} 处疑似密钥，请改用本机设置或环境变量。`)
  process.exit(1)
}

console.log(`密钥扫描通过（${targets.join(', ')}）。`)
