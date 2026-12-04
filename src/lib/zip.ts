/** 浏览器端 ZIP：图片本身已压缩，统一 store 模式，避免重复 deflate。 */
import { strToU8, zipSync } from 'fflate'

export interface ZipEntry {
  path: string
  data: Uint8Array | string
}

export function buildZip(entries: ZipEntry[]): Blob {
  const files: Record<string, Uint8Array> = {}
  for (const entry of entries) {
    files[entry.path] = typeof entry.data === 'string' ? strToU8(entry.data) : entry.data
  }
  const bytes = zipSync(files, { level: 0 })
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
