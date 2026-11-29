/** 逐页导出的文件名：01.png、02.png… */
export function pageFilename(index: number): string {
  return `${String(index + 1).padStart(2, '0')}.png`
}
