export const RESULT_MARKER = '__XHS_IMPORT_RESULT__'
export const ERROR_MARKER = '__XHS_IMPORT_ERROR__'

export interface EgoRawResult {
  finalUrl: string
  noteId: string
  title: string
  author: string
  desc: string
  noteType: string
  stateImages: string[]
  detailImages: string[]
  pageImages: string[]
  stateFound: boolean
  loginRequired: boolean
}

export function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

import { XhsImportError } from './errors'

export function normalizeRawResult(raw: unknown): EgoRawResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    finalUrl: asString(obj.finalUrl),
    noteId: asString(obj.noteId),
    title: asString(obj.title),
    author: asString(obj.author),
    desc: asString(obj.desc),
    noteType: asString(obj.noteType),
    stateImages: asStringArray(obj.stateImages),
    detailImages: asStringArray(obj.detailImages),
    pageImages: asStringArray(obj.pageImages),
    stateFound: obj.stateFound === true,
    loginRequired: obj.loginRequired === true,
  }
}

/** ego 脚本里只做页面读取；URL 和任务名通过 JSON.stringify 注入，避免脚本注入。 */
export function parseEgoOutput(stdout: string): EgoRawResult {
  const lines = stdout.split(/\r?\n/)
  for (const line of lines) {
    const errorIndex = line.indexOf(ERROR_MARKER)
    if (errorIndex >= 0) {
      const payload = line.slice(errorIndex + ERROR_MARKER.length).trim()
      let message = 'ego 解析失败'
      try {
        const parsed = JSON.parse(payload) as { message?: unknown }
        if (typeof parsed.message === 'string' && parsed.message.trim()) message = parsed.message.trim()
      } catch {
        if (payload) message = payload
      }
      throw new XhsImportError('ego_failed', `ego 解析失败：${message}`, 502, message)
    }
    const resultIndex = line.indexOf(RESULT_MARKER)
    if (resultIndex >= 0) {
      const payload = line.slice(resultIndex + RESULT_MARKER.length).trim()
      try {
        return normalizeRawResult(JSON.parse(payload))
      } catch {
        throw new XhsImportError('ego_failed', 'ego 返回的结果无法解析', 502, payload.slice(0, 500))
      }
    }
  }
  throw new XhsImportError('ego_failed', 'ego 没有返回解析结果', 502, stdout.slice(-800))
}

export function buildEgoScript(shareUrl: string, taskName: string): string {
  return `const NOTE_URL = ${JSON.stringify(shareUrl)}
const TASK_NAME = ${JSON.stringify(taskName)}
const RESULT_MARKER = ${JSON.stringify(RESULT_MARKER)}
const ERROR_MARKER = ${JSON.stringify(ERROR_MARKER)}

let task
try {
  task = await taskSpace(TASK_NAME)
  const page = task.page("p1")
  await page.goto(NOTE_URL)
  await page
    .waitForFunction(
      () => {
        try {
          const state = window.__INITIAL_STATE__ || window.__INITIAL_SSR_STATE__
          const map = state && state.note && state.note.noteDetailMap
          if (map && Object.keys(map).length) return true
        } catch (error) {}
        return !!document.querySelector(
          "#noteContainer .media-container img, .note-detail-mask .media-container img, .note-slider img",
        )
      },
      undefined,
      { timeout: 20000 },
    )
    .catch(() => {})
  await page.waitForTimeout(900)

  const data = await page.evaluate(() => {
    const isHttpUrl = (value) =>
      typeof value === "string" &&
      (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("//"))
    const push = (list, value) => {
      if (isHttpUrl(value)) list.push(value)
    }

    const stateImages = []
    const detailImages = []
    const pageImages = []

    let state = null
    try {
      state = window.__INITIAL_STATE__ || window.__INITIAL_SSR_STATE__ || null
    } catch (error) {}

    let note = null
    let noteId = ""
    try {
      const map =
        (state && state.note && state.note.noteDetailMap) || (state && state.noteDetailMap)
      if (map) {
        const fromPath = (
          location.pathname.match(/\\/(?:explore|discovery\\/item|note)\\/([0-9a-f]{16,})/i) || []
        )[1]
        note =
          (fromPath && map[fromPath] && map[fromPath].note) ||
          Object.keys(map)
            .map((key) => map[key] && map[key].note)
            .find(Boolean) ||
          null
        noteId = (note && note.noteId) || fromPath || ""
      }
    } catch (error) {}

    if (note && Array.isArray(note.imageList)) {
      for (const image of note.imageList) {
        push(stateImages, image && image.urlDefault)
        for (const info of (image && image.infoList) || []) {
          if (info && info.imageScene === "WB_DFT") push(stateImages, info.url)
        }
        push(stateImages, image && image.urlPre)
      }
    }

    const root =
      document.querySelector("#noteContainer .media-container") ||
      document.querySelector(".note-detail-mask .media-container") ||
      document.querySelector(".media-container") ||
      document.querySelector(".note-slider")
    if (root) {
      const slides = root.querySelectorAll(".swiper-slide:not(.swiper-slide-duplicate) img")
      if (slides.length) {
        for (const img of slides) {
          push(detailImages, img.currentSrc || img.src || img.getAttribute("data-src"))
        }
      } else {
        for (const img of root.querySelectorAll("img")) {
          push(detailImages, img.currentSrc || img.src || img.getAttribute("data-src"))
        }
      }
    }

    if (stateImages.length === 0 && detailImages.length === 0) {
      let count = 0
      for (const img of document.querySelectorAll("img")) {
        if (count >= 80) break
        const value = img.currentSrc || img.src || img.getAttribute("data-src")
        if (isHttpUrl(value)) {
          pageImages.push(value)
          count++
        }
      }
    }

    const meta = (selector) => {
      const el = document.querySelector(selector)
      return el ? el.getAttribute("content") || "" : ""
    }
    const bodyText = document.body ? document.body.innerText || "" : ""
    const hasNoteImage = stateImages.length > 0 || detailImages.length > 0

    return {
      finalUrl: location.href,
      noteId: noteId,
      title:
        (note && note.title) ||
        meta('meta[property="og:title"]') ||
        document.title ||
        "",
      author:
        (note && note.user && (note.user.nickname || note.user.nickName)) || "",
      desc:
        (note && note.desc) ||
        meta('meta[name="description"]') ||
        meta('meta[property="og:description"]') ||
        "",
      noteType: (note && note.type) || "",
      stateImages: stateImages,
      detailImages: detailImages,
      pageImages: pageImages,
      stateFound: !!note,
      loginRequired:
        !hasNoteImage &&
        (/登录后查看|请登录|扫码登录|安全验证|验证码/.test(bodyText) ||
          location.pathname.indexOf("/login") !== -1),
    }
  })

  console.log(RESULT_MARKER + JSON.stringify(data))
  await task.finish({ keep: [] })
} catch (error) {
  console.log(
    ERROR_MARKER + JSON.stringify({ message: String((error && error.message) || error) }),
  )
  if (task) await task.finish({ keep: [] }).catch(() => {})
}
`
}
