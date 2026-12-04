/** 图文备份：post + images + runs + manifest 打成一个 ZIP，导入时重映射 id 且不覆盖现有数据。 */
import { strFromU8, unzipSync } from 'fflate'
import { DEFAULT_USER_ID, MAX_TITLE_LENGTH } from '@/lib/content/constants'
import type { ContentPost } from '@/lib/content/types'
import { listContentImages, sanitizeContentImageRecord } from '@/lib/db/contentImages'
import { getContentPost, importContentPostBundle, sanitizeContentPost } from '@/lib/db/contentRepo'
import type { ContentImageKind, ContentImageRecord, WorkflowRunRecord } from '@/lib/db/types'
import { listWorkflowRunsByPost, sanitizeWorkflowRun } from '@/lib/db/workflowRepo'
import { buildZip, downloadBlob, type ZipEntry } from '@/lib/zip'

const FORMAT = 'workbench-content-post-backup'
const VERSION = 1

interface ManifestImage {
  id: string
  path: string
  mime: string
  width: number
  height: number
  kind: ContentImageKind
  pageId: string | null
  panelId: string | null
  createdAt: number
}

interface ContentBackupManifest {
  format: typeof FORMAT
  version: number
  exportedAt: number
  post: { id: string; title: string; version: number; status: ContentPost['status'] }
  images: ManifestImage[]
  runs: number
}

function extensionFor(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  return 'png'
}

function fileSafe(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '-')
  return cleaned || 'image'
}

function readJson<T>(files: Record<string, Uint8Array>, path: string): T {
  const data = files[path]
  if (!data) throw new Error(`备份缺少 ${path}`)
  try {
    return JSON.parse(strFromU8(data)) as T
  } catch {
    throw new Error(`备份里的 ${path} 不是合法 JSON`)
  }
}

function safePath(path: unknown): path is string {
  return (
    typeof path === 'string' && Boolean(path) && !path.startsWith('/') && !path.includes('..') && !path.includes('\\')
  )
}

function blobOf(data: Uint8Array, mime: string): Blob {
  const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
  return new Blob([copy], { type: mime })
}

export async function exportContentPost(postId: string): Promise<void> {
  const post = await getContentPost(postId)
  if (!post) throw new Error('图文不存在')
  const images = await listContentImages(postId)
  const runs = await listWorkflowRunsByPost(postId)

  const entries: ZipEntry[] = []
  const manifestImages: ManifestImage[] = []
  for (const [index, image] of images.entries()) {
    const path = `images/${String(index + 1).padStart(2, '0')}-${fileSafe(image.id)}.${extensionFor(image.mime)}`
    entries.push({ path, data: new Uint8Array(await image.blob.arrayBuffer()) })
    manifestImages.push({
      id: image.id,
      path,
      mime: image.mime,
      width: image.width,
      height: image.height,
      kind: image.kind,
      pageId: image.pageId,
      panelId: image.panelId,
      createdAt: image.createdAt,
    })
  }

  const manifest: ContentBackupManifest = {
    format: FORMAT,
    version: VERSION,
    exportedAt: Date.now(),
    post: { id: post.id, title: post.title, version: post.version, status: post.status },
    images: manifestImages,
    runs: runs.length,
  }

  entries.push({ path: 'post.json', data: JSON.stringify(post, null, 2) })
  entries.push({ path: 'runs.json', data: JSON.stringify(runs, null, 2) })
  entries.push({ path: 'manifest.json', data: JSON.stringify(manifest, null, 2) })

  const safeName = post.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'content-post'
  downloadBlob(buildZip(entries), `${safeName}-${new Date().toISOString().slice(0, 10)}.zip`)
}

export async function importContentPost(file: Blob, nameSuffix = '（导入）'): Promise<ContentPost> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const rawManifest = readJson<unknown>(files, 'manifest.json')
  if (typeof rawManifest !== 'object' || rawManifest === null || Array.isArray(rawManifest)) {
    throw new Error('不是可识别的图文备份，或版本不兼容')
  }
  const manifest = rawManifest as Partial<ContentBackupManifest>
  if (manifest.format !== FORMAT || manifest.version !== VERSION) {
    throw new Error('不是可识别的图文备份，或版本不兼容')
  }
  for (const path of Object.keys(files)) {
    if (!safePath(path)) throw new Error(`备份包含不安全路径：${path}`)
  }

  const source = sanitizeContentPost(readJson<unknown>(files, 'post.json'))
  if (!source) throw new Error('备份里的图文结构无法识别')

  const now = Date.now()
  const postId = `post-${crypto.randomUUID()}`
  const imageIdMap = new Map<string, string>()
  const images: ContentImageRecord[] = []
  const manifestImages = Array.isArray(manifest.images) ? manifest.images : []
  for (const item of manifestImages) {
    if (typeof item.id !== 'string' || !item.id) continue
    if (!safePath(item.path)) continue
    const data = files[item.path]
    if (!data) continue
    const mime = typeof item.mime === 'string' && item.mime.trim() ? item.mime.trim().slice(0, 80) : 'image/png'
    const nextId = crypto.randomUUID()
    imageIdMap.set(item.id, nextId)
    const image = sanitizeContentImageRecord({
      id: nextId,
      postId,
      pageId: item.pageId,
      panelId: item.panelId,
      kind: item.kind,
      blob: blobOf(data, mime),
      mime,
      width: item.width,
      height: item.height,
      createdAt: item.createdAt,
    })
    if (image) images.push(image)
  }

  const remapImage = (id: string | null): string | null => (id ? (imageIdMap.get(id) ?? null) : null)
  const remapList = (ids: string[]): string[] =>
    ids.map((id) => imageIdMap.get(id)).filter((id): id is string => Boolean(id))

  const suffix = nameSuffix.slice(0, MAX_TITLE_LENGTH)
  const post: ContentPost = {
    ...source,
    id: postId,
    title: `${source.title.slice(0, Math.max(0, MAX_TITLE_LENGTH - suffix.length))}${suffix}`,
    updatedBy: DEFAULT_USER_ID,
    pages: source.pages.map((page) => ({
      ...page,
      panels: page.panels.map((panel) => ({
        ...panel,
        selectedImageId: remapImage(panel.selectedImageId),
        candidateImageIds: remapList(panel.candidateImageIds),
      })),
      imageIds: remapList(page.imageIds),
      composedImageId: remapImage(page.composedImageId),
    })),
    createdAt: now,
    updatedAt: now,
  }

  const runsSource = files['runs.json'] ? readJson<unknown[]>(files, 'runs.json') : []
  const runs: WorkflowRunRecord[] = []
  if (Array.isArray(runsSource)) {
    for (const item of runsSource) {
      const run = sanitizeWorkflowRun(item)
      if (!run) continue
      runs.push({
        ...run,
        id: `run-${crypto.randomUUID()}`,
        postId,
      })
    }
  }

  return importContentPostBundle({ post, images, runs })
}
