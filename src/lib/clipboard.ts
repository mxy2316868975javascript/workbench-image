/** 文本复制：先走 execCommand（不弹权限），失败再试 Clipboard API。 */
export async function copyText(text: string): Promise<boolean> {
  if (!text) return false

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.top = '0'
    textarea.style.left = '0'
    textarea.style.width = '1px'
    textarea.style.height = '1px'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    try {
      if (document.execCommand('copy')) return true
    } catch {
      /* 继续走 Clipboard API */
    } finally {
      document.body.removeChild(textarea)
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* 交给调用方提示手动复制 */
  }
  return false
}
