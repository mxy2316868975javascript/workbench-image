import { spawn } from 'node:child_process'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { XhsImportError, EgoNotFoundError } from './errors'
import { buildEgoScript, parseEgoOutput, type EgoRawResult } from './ego-script'

const MAX_EGO_OUTPUT = 2 * 1024 * 1024
const DEFAULT_EGO_TIMEOUT_MS = 90_000

interface SpawnResult {
  stdout: string
  stderr: string
  code: number | null
}

export interface EgoRunnerOptions {
  egoPath?: string
  egoTimeoutMs?: number
}

function resolveEgoCandidates(explicit?: string): string[] {
  const candidates = [explicit, process.env.EGO_BROWSER, 'ego-browser', join(homedir(), '.local', 'bin', 'ego-browser')]
  const seen = new Set<string>()
  const result: string[] = []
  for (const candidate of candidates) {
    const value = candidate?.trim()
    if (!value || seen.has(value)) continue
    seen.add(value)
    if (value.includes('/') || value.includes('\\')) {
      if (!existsSync(value)) continue
    }
    result.push(value)
  }
  return result
}

function spawnEgo(bin: string, script: string, timeoutMs: number): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    let child: ChildProcessWithoutNullStreams
    try {
      child = spawn(bin, ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    } catch (err) {
      reject(err)
      return
    }

    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (run: () => void) => {
      if (settled) return
      settled = true
      run()
    }
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* 进程可能已退出 */ }
      finish(() => reject(new XhsImportError(
        'ego_timeout',
        `ego 解析超时（${Math.round(timeoutMs / 1000)} 秒）。请确认 ego lite 正在运行，或稍后重试。`,
        504,
      )))
    }, timeoutMs)

    child.on('error', (err) => {
      clearTimeout(timer)
      const code = (err as NodeJS.ErrnoException).code
      finish(() => {
        if (code === 'ENOENT') reject(new EgoNotFoundError(bin))
        else reject(new XhsImportError('ego_failed', `无法启动 ego-browser：${err.message}`, 502, err.message))
      })
    })
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    const abortForOutput = () => {
      clearTimeout(timer)
      try { child.kill('SIGKILL') } catch { /* 忽略 */ }
      finish(() => reject(new XhsImportError('ego_failed', 'ego 输出过大，已中止解析', 502)))
    }
    child.stdout.on('data', (chunk: string) => {
      if (settled) return
      stdout += chunk
      if (stdout.length > MAX_EGO_OUTPUT) abortForOutput()
    })
    child.stderr.on('data', (chunk: string) => {
      if (settled) return
      stderr += chunk
      if (stderr.length > MAX_EGO_OUTPUT) abortForOutput()
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      finish(() => resolve({ stdout, stderr, code }))
    })
    child.stdin.on('error', () => {})
    child.stdin.end(script)
  })
}

export async function runEgoExtract(shareUrl: string, options: EgoRunnerOptions = {}): Promise<EgoRawResult> {
  const taskName = `xhs-import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const script = buildEgoScript(shareUrl, taskName)
  const timeoutMs = options.egoTimeoutMs ?? DEFAULT_EGO_TIMEOUT_MS
  for (const bin of resolveEgoCandidates(options.egoPath)) {
    try {
      const result = await spawnEgo(bin, script, timeoutMs)
      return parseEgoOutput(`${result.stdout}\n${result.stderr}`)
    } catch (err) {
      if (err instanceof EgoNotFoundError) continue
      throw err
    }
  }
  throw new XhsImportError(
    'ego_missing',
    '未找到 ego-browser 命令。请确认 ego lite 已安装并完成初始化，然后在终端运行 `ego-browser skill` 检查。',
    503,
  )
}
