/** 任务队列仓储：payload 只放可序列化参数，图片用 id 引用。 */
import { getDB } from './core'
import type { JobKind, JobRecord, JobStatus } from './types'

export interface NewJobInput {
  projectId: string | null
  kind: JobKind
  payload: Record<string, unknown>
  maxAttempts?: number
}

export async function enqueueJob(input: NewJobInput): Promise<JobRecord> {
  const now = Date.now()
  const job: JobRecord = {
    id: crypto.randomUUID(),
    projectId: input.projectId,
    kind: input.kind,
    payload: input.payload,
    status: 'queued',
    attempts: 0,
    maxAttempts: input.maxAttempts ?? 1,
    createdAt: now,
    updatedAt: now,
    error: null,
  }
  const db = await getDB()
  await db.put('jobs', job)
  return job
}

export async function getJob(id: string): Promise<JobRecord | null> {
  return (await (await getDB()).get('jobs', id)) ?? null
}

export async function listJobs(projectId?: string): Promise<JobRecord[]> {
  const db = await getDB()
  const rows = projectId ? await db.getAllFromIndex('jobs', 'by-project', projectId) : await db.getAll('jobs')
  return rows.sort((a, b) => a.createdAt - b.createdAt)
}

export async function updateJob(id: string, patch: Partial<Omit<JobRecord, 'id'>>): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('jobs', 'readwrite')
  const store = tx.objectStore('jobs')
  const existing = await store.get(id)
  if (existing) await store.put({ ...existing, ...patch, updatedAt: Date.now() })
  await tx.done
}

export async function setJobStatus(id: string, status: JobStatus, error: string | null = null): Promise<void> {
  await updateJob(id, { status, error })
}

/** 刷新后把中断的 running 任务改回 queued，由用户或启动逻辑决定是否继续。 */
export async function requeueInterruptedJobs(projectId?: string): Promise<number> {
  const jobs = (await listJobs(projectId)).filter((job) => job.status === 'running')
  if (jobs.length === 0) return 0
  const db = await getDB()
  const tx = db.transaction('jobs', 'readwrite')
  for (const job of jobs) {
    await tx.store.put({ ...job, status: 'queued', error: '上次运行被中断，已重新排队', updatedAt: Date.now() })
  }
  await tx.done
  return jobs.length
}

export async function deleteJob(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('jobs', id)
}
