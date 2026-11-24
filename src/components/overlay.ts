/**
 * 覆盖层栈：Modal 与图片查看器共享。
 * Modal 只让栈顶响应 Esc；查看器在任意 Modal 打开时整体让出键盘。
 */
const overlayStack: symbol[] = []

export function pushOverlay(id: symbol): void {
  overlayStack.push(id)
}

export function removeOverlay(id: symbol): void {
  const index = overlayStack.lastIndexOf(id)
  if (index >= 0) overlayStack.splice(index, 1)
}

/** 是否为最上层覆盖层 */
export function isTopOverlay(id: symbol): boolean {
  return overlayStack[overlayStack.length - 1] === id
}

/** 是否有 Modal 打开（供灯箱等非模态覆盖层让出键盘） */
export function hasOpenModal(): boolean {
  return overlayStack.length > 0
}
