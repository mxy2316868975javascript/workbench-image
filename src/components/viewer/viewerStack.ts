/**
 * 打开中的查看器栈。
 * 三个工作区常驻挂载，灯箱状态可以跨工作区叠加；只让最上层查看器响应键盘，
 * 避免一次 Esc / 方向键同时操作多个灯箱。
 */
const stack: symbol[] = []

/** 注册一个打开中的查看器，返回注销函数 */
export function registerViewer(id: symbol): () => void {
  stack.push(id)
  return () => {
    const index = stack.lastIndexOf(id)
    if (index >= 0) stack.splice(index, 1)
  }
}

/** 是否为最上层查看器；栈为空时视为最上层 */
export function isTopViewer(id: symbol): boolean {
  return stack.length === 0 || stack[stack.length - 1] === id
}
