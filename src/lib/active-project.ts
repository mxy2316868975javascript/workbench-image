/** 当前打开的项目 id；用 localStorage 记住，刷新后回到同一项目。 */
const KEY = 'workbench-active-project-v1'

export function getActiveProjectId(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function setActiveProjectId(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, id)
    else localStorage.removeItem(KEY)
  } catch {
    /* 隐私模式下 localStorage 可能不可用，忽略 */
  }
}
