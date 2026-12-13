/** 生成历史仓储：记录每次生成的参数、图片 id 和一致性分数。 */
import { getDB } from './core'
import type { GenerationRecord } from './types'

export async function addGeneration(record: GenerationRecord): Promise<void> {
  const db = await getDB()
  await db.put('generationHistory', record)
}
