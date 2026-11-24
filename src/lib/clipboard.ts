/** 复制文本到剪贴板；空文本和权限失败都返回 false */
export async function copyText(value: string): Promise<boolean> {
  if (!value.trim()) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}
