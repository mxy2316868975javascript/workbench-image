/**
 * 小红书 / 抖音链接抓取（仅 dev/preview）。
 * 浏览器只贴链接，本地 Node 服务起 ego-browser 任务，滚动评论区、展开回复，
 * 把元数据和评论统一成 LinkSource / LinkComment。
 */
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { downloadImages, parseXhsHtml, parseXhsStats } from './xhs-extract.mjs'

const MAX_BODY_BYTES = 8_192
const MAX_COMMENTS = 2_000
const MAX_RESULT_BYTES = 16 * 1024 * 1024
const JOB_TTL = 30 * 60 * 1000
const JOB_TIMEOUT = 10 * 60 * 1000
const LOGIN_WAIT = 5 * 60 * 1000
const MAX_CONCURRENT = 2
const REUSE_DONE_MS = 10 * 60 * 1000

const XHS_HOSTS = new Set(['xhslink.cn', 'xhslink.com', 'xiaohongshu.com'])
const DOUYIN_HOSTS = new Set(['douyin.com', 'iesdouyin.com'])

const jobs = new Map()
let running = 0

function isXhsHost(hostname) {
  const host = hostname.toLowerCase()
  return XHS_HOSTS.has(host) || host.endsWith('.xiaohongshu.com')
}

function isDouyinHost(hostname) {
  const host = hostname.toLowerCase()
  return DOUYIN_HOSTS.has(host) || host.endsWith('.douyin.com') || host.endsWith('.iesdouyin.com')
}

/** 返回 'xhs' | 'douyin' | null。 */
export function detectPlatform(value) {
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
  if (isXhsHost(parsed.hostname)) return 'xhs'
  if (isDouyinHost(parsed.hostname)) return 'douyin'
  return null
}

/** 从分享文案里取第一个链接，顺手去掉中文标点尾巴。 */
export function extractUrlFromText(value) {
  const text = String(value ?? '')
  const match = text.match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/)
  if (!match) return ''
  return match[0].replace(/[),.;，。；）]+$/u, '')
}

export function assertLinkUrl(value) {
  let parsed
  try {
    parsed = new URL(value)
  } catch {
    throw new Error('链接格式不对')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('只支持 http(s) 链接')
  }
  const platform = detectPlatform(parsed.toString())
  if (!platform) throw new Error('只支持小红书或抖音链接')
  return { url: parsed.toString(), platform }
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, Math.trunc(number)))
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.trunc(value))
  if (typeof value !== 'string') return 0
  const text = value.trim()
  if (!text) return 0
  if (text.endsWith('万')) {
    const number = Number.parseFloat(text.slice(0, -1))
    return Number.isFinite(number) ? Math.round(number * 10_000) : 0
  }
  const match = text.match(/\d+/)
  return match ? Number(match[0]) : 0
}

function readStat(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null
}

function cleanText(value, maxLength = 2_000) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\u200b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

function normalizeDate(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return new Date(value > 1e12 ? value : value * 1_000).toISOString()
  }
  return cleanText(value, 40)
}

function normalizeXhsApiComment(raw, parentId = null) {
  const user = raw?.user_info ?? raw?.user ?? {}
  return {
    id: String(raw?.id ?? ''),
    parentId: parentId ? String(parentId) : null,
    author: cleanText(user.nickname ?? user.nick_name ?? '', 80),
    userId: String(user.user_id ?? user.userId ?? ''),
    content: cleanText(raw?.content ?? '', 2_000),
    likeCount: toNumber(raw?.like_count ?? raw?.likeCount),
    ipLocation: cleanText(raw?.ip_location ?? raw?.ipLocation ?? '', 40),
    createdAt: normalizeDate(raw?.create_time ?? raw?.createTime),
    isSub: Boolean(parentId),
    replyCount: toNumber(raw?.sub_comment_count ?? raw?.subCommentCount),
  }
}

function flattenXhsDom(groups) {
  const out = []
  for (const group of groups) {
    if (!group || typeof group !== 'object') continue
    const { subs, ...top } = group
    out.push({ ...top, parentId: null, isSub: false })
    for (const sub of subs ?? []) {
      out.push({ ...sub, parentId: group.id, isSub: true })
    }
  }
  return out
}

/** 合并 DOM 评论和接口评论，按 id 去重；DOM 版本优先，接口补字段。 */
export function normalizeXhsComments(raw) {
  const map = new Map()
  for (const item of flattenXhsDom(raw?.comments ?? [])) {
    if (!item.id || !item.content) continue
    map.set(String(item.id), item)
  }

  for (const entry of raw?.api ?? []) {
    const data = entry?.data?.data
    if (!data || !Array.isArray(data.comments)) continue
    let rootId = null
    const url = String(entry.url ?? '')
    if (url.includes('sub/page')) {
      try {
        const parsed = new URL(url.startsWith('//') ? `https:${url}` : url, 'https://www.xiaohongshu.com')
        rootId = parsed.searchParams.get('root_comment_id')
      } catch {
        rootId = null
      }
    }
    for (const comment of data.comments) {
      const item = normalizeXhsApiComment(comment, rootId)
      if (!item.id || !item.content) continue
      const existing = map.get(item.id)
      if (existing) {
        if (!existing.userId && item.userId) existing.userId = item.userId
        if (!existing.likeCount && item.likeCount) existing.likeCount = item.likeCount
        if (!existing.ipLocation && item.ipLocation) existing.ipLocation = item.ipLocation
        if (!existing.createdAt && item.createdAt) existing.createdAt = item.createdAt
      } else {
        map.set(item.id, item)
      }
      for (const sub of comment.sub_comments ?? []) {
        const subItem = normalizeXhsApiComment(sub, item.id)
        if (subItem.id && subItem.content && !map.has(subItem.id)) map.set(subItem.id, subItem)
      }
    }
  }

  return [...map.values()]
}

function normalizeXhsSource(job, raw) {
  const url = String(raw?.url ?? job.url)
  const idMatch = url.match(/\/(?:explore|discovery\/item)\/([0-9a-f]+)/i)

  if (raw?.source && typeof raw.source === 'object') {
    const source = raw.source
    const stats = source.stats ?? {}
    const imageUrls = Array.isArray(source.imageUrls) ? source.imageUrls.filter(Boolean).slice(0, 18) : []
    return {
      platform: 'xhs',
      url: job.url,
      resolvedUrl: url,
      contentId: idMatch ? idMatch[1] : '',
      title: cleanText(source.title, 200),
      author: cleanText(source.author, 80),
      authorId: '',
      publishedAt: cleanText(source.publishedAt, 40),
      stats: {
        likes: readStat(stats.likes),
        collects: readStat(stats.collects),
        comments: readStat(stats.comments),
        shares: readStat(stats.shares),
      },
      tags: Array.isArray(source.tags)
        ? source.tags.map((tag) => cleanText(tag, 40)).filter(Boolean).slice(0, 12)
        : [],
      caption: cleanText(source.desc, 3_000),
      imageUrls,
      coverUrl: imageUrls[0] ?? '',
      videoUrl: '',
    }
  }

  const html = typeof raw?.html === 'string' ? raw.html : ''
  const parsed = html ? parseXhsHtml(html) : { title: '', desc: '', author: '', tags: [], imageUrls: [] }
  const stats = html ? parseXhsStats(html) : { likes: null, collects: null, comments: null, shares: null, publishedAt: '' }
  const imageUrls = parsed.imageUrls.length > 0 ? parsed.imageUrls : Array.isArray(raw?.imageUrls) ? raw.imageUrls : []
  return {
    platform: 'xhs',
    url: job.url,
    resolvedUrl: url,
    contentId: idMatch ? idMatch[1] : '',
    title: parsed.title || cleanText(raw?.title, 200),
    author: parsed.author || cleanText(raw?.author, 80),
    authorId: '',
    publishedAt: stats.publishedAt || '',
    stats: {
      likes: stats.likes,
      collects: stats.collects,
      comments: stats.comments,
      shares: stats.shares,
    },
    tags: parsed.tags.length > 0 ? parsed.tags : Array.isArray(raw?.tags) ? raw.tags.slice(0, 12) : [],
    caption: parsed.desc || cleanText(raw?.desc, 3_000),
    imageUrls,
    coverUrl: imageUrls[0] ?? '',
    videoUrl: '',
  }
}

async function normalizeXhsResult(job, raw) {
  const source = normalizeXhsSource(job, raw)
  if (!source.contentId) {
    throw new Error('链接没有指向具体笔记，可能已失效；请重新从小红书复制分享链接')
  }
  if (source.title.includes('安全限制') || source.caption.includes('安全限制')) {
    throw new Error('小红书返回安全限制页面，请稍后重试或换一条分享链接')
  }
  const comments = normalizeXhsComments(raw).slice(0, job.options.maxComments)
  const platformTotal = source.stats.comments ?? (Number(raw?.platformTotal) || null)
  const warnings = []

  if (platformTotal !== null && comments.length < platformTotal) {
    warnings.push(
      `平台显示 ${platformTotal} 条评论，抓到 ${comments.length} 条，差 ${platformTotal - comments.length} 条（已删除、被过滤或网页端不返回）`,
    )
  }
  if (comments.length === 0) {
    warnings.push('没有抓到评论；可能是评论区关闭、需要登录或页面结构变化')
  }

  let imageData = []
  if (source.imageUrls.length > 0) {
    try {
      imageData = await downloadImages(source.imageUrls.slice(0, 18))
    } catch {
      warnings.push('配图下载失败，笑点拆解会改用正文和评论')
    }
  }

  return {
    platform: 'xhs',
    url: job.url,
    resolvedUrl: source.resolvedUrl,
    contentId: source.contentId,
    source,
    comments,
    platformTotal,
    visibleTotal: comments.length,
    warnings,
    fetchedAt: new Date().toISOString(),
    imageData,
  }
}

function normalizeDouyinComment(raw, parentId = null) {
  const user = raw?.user ?? {}
  const id = String(raw?.cid ?? raw?.reply_id ?? raw?.comment_id ?? '')
  return {
    id,
    parentId: parentId ? String(parentId) : null,
    author: cleanText(user.nickname ?? user.unique_id ?? '', 80),
    userId: String(user.uid ?? user.sec_uid ?? ''),
    content: cleanText(raw?.text ?? raw?.content ?? '', 2_000),
    likeCount: toNumber(raw?.digg_count ?? raw?.like_count),
    ipLocation: cleanText(raw?.ip_label ?? raw?.ip_location ?? '', 40),
    createdAt: normalizeDate(raw?.create_time),
    isSub: Boolean(parentId),
    replyCount: toNumber(raw?.reply_comment_total ?? raw?.reply_count),
  }
}

/** 抖音接口按 cid/reply_id 去重；顶层回复列表和 reply_comment 合并。 */
export function normalizeDouyinComments(raw) {
  const map = new Map()
  for (const entry of raw?.api ?? []) {
    const data = entry?.data
    if (!data || !Array.isArray(data.comments)) continue
    const url = String(entry.url ?? '')
    let rootId = null
    if (url.includes('/comment/list/reply/')) {
      try {
        const parsed = new URL(url.startsWith('//') ? `https:${url}` : url, 'https://www.douyin.com')
        rootId = parsed.searchParams.get('comment_id')
      } catch {
        rootId = null
      }
    }
    for (const comment of data.comments) {
      const item = normalizeDouyinComment(comment, rootId)
      if (!item.id || !item.content) continue
      if (!map.has(item.id)) map.set(item.id, item)
      for (const reply of comment.reply_comment ?? []) {
        const sub = normalizeDouyinComment(reply, item.id)
        if (sub.id && sub.content && !map.has(sub.id)) map.set(sub.id, sub)
      }
    }
  }

  for (const item of raw?.comments ?? []) {
    if (!item || typeof item !== 'object') continue
    const id = String(item.id ?? '')
    if (!id || !item.content) continue
    const parentId = item.parentId ? String(item.parentId) : null
    if (map.has(id)) continue
    map.set(id, {
      id,
      parentId,
      author: cleanText(item.author, 80),
      userId: String(item.userId ?? ''),
      content: cleanText(item.content, 2_000),
      likeCount: toNumber(item.likeCount),
      ipLocation: cleanText(item.ipLocation, 40),
      createdAt: normalizeDate(item.createdAt),
      isSub: Boolean(item.isSub || parentId),
      replyCount: toNumber(item.replyCount),
    })
  }

  return [...map.values()]
}

function normalizeDouyinSource(job, raw) {
  const aweme = raw?.aweme ?? null
  const stats = aweme?.statistics ?? {}
  const desc = cleanText(aweme?.desc ?? '', 3_000)
  const extraTags = Array.isArray(aweme?.text_extra)
    ? aweme.text_extra.map((item) => cleanText(item?.hashtag_name ?? '', 40)).filter(Boolean)
    : []
  const captionTags = [...desc.matchAll(/#([^\s#]+)/g)].map((match) => match[1])
  const images = Array.isArray(aweme?.images)
    ? aweme.images.map((item) => item?.url_list?.[0]).filter(Boolean)
    : []
  const cover = aweme?.video?.cover?.url_list?.[0] ?? images[0] ?? ''
  const play = aweme?.video?.play_addr?.url_list?.[0] ?? ''
  const createTime = Number(aweme?.create_time ?? 0)
  const url = String(raw?.url ?? job.url)
  const idMatch = url.match(/\/(?:video|note)\/(\d+)/)
  const contentId = String(aweme?.aweme_id ?? (idMatch ? idMatch[1] : ''))
  const bodyText = cleanText(raw?.bodyText ?? '', 3_000)

  return {
    platform: 'douyin',
    url: job.url,
    resolvedUrl: url,
    contentId,
    title: desc.split('\n')[0].slice(0, 120) || bodyText.slice(0, 120) || '抖音内容',
    author: cleanText(aweme?.author?.nickname ?? '', 80),
    authorId: String(aweme?.author?.uid ?? ''),
    publishedAt: createTime > 0 ? new Date(createTime * 1_000).toISOString() : '',
    stats: {
      likes: readStat(stats.digg_count),
      collects: readStat(stats.collect_count),
      comments: readStat(stats.comment_count),
      shares: readStat(stats.share_count),
    },
    tags: [...new Set([...extraTags, ...captionTags])].slice(0, 12),
    caption: desc || bodyText,
    imageUrls: [cover, ...images].filter(Boolean).slice(0, 18),
    coverUrl: cover,
    videoUrl: play,
  }
}

function normalizeDouyinResult(job, raw) {
  const source = normalizeDouyinSource(job, raw)
  const comments = normalizeDouyinComments(raw).slice(0, job.options.maxComments)
  const platformTotal = source.stats.comments ?? (Number(raw?.platformTotal) || null)
  const warnings = []

  if (platformTotal !== null && comments.length < platformTotal) {
    warnings.push(
      `平台显示 ${platformTotal} 条评论，抓到 ${comments.length} 条，差 ${platformTotal - comments.length} 条（已删除、被过滤或网页端不返回）`,
    )
  }
  if (comments.length === 0) {
    warnings.push('没有抓到评论；可能需要登录、验证码，或页面结构变化')
  }

  return {
    platform: 'douyin',
    url: job.url,
    resolvedUrl: source.resolvedUrl,
    contentId: source.contentId,
    source,
    comments,
    platformTotal,
    visibleTotal: comments.length,
    warnings,
    fetchedAt: new Date().toISOString(),
    imageData: [],
  }
}

async function normalizeLinkResult(job, raw) {
  if (raw?.error) throw new Error(String(raw.error))
  if (job.platform === 'xhs') return normalizeXhsResult(job, raw)
  return normalizeDouyinResult(job, raw)
}

function buildXhsScript(url, options) {
  const maxComments = options.maxComments ?? MAX_COMMENTS
  return `
const task = await taskSpace("link-xhs-" + Date.now());
const page = task.page("p1");
const emit = (event) => console.log("__LINK_EVENT__" + JSON.stringify(event));
const MAX_COMMENTS = ${maxComments};
const LOGIN_WAIT = ${LOGIN_WAIT};

const isLoggedIn = async () => page.evaluate(() => {
  const text = document.body.innerText || "";
  if (text.includes("登录后推荐更懂你的笔记")) return false;
  const modal = document.querySelector(".login-container, .login-modal");
  if (modal) {
    const rect = modal.getBoundingClientRect();
    const style = getComputedStyle(modal);
    if (rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden") return false;
  }
  return true;
});

const checkGate = async () => page.evaluate(() => {
  const title = document.title || "";
  const isVisible = (element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 120 && rect.height > 80 && style.display !== "none" && style.visibility !== "hidden";
  };
  const visible = (selector) => [...document.querySelectorAll(selector)].some(isVisible);
  const gateText = [...document.querySelectorAll('[role="dialog"], .modal, [class*="captcha"], [class*="security"], [class*="verify"]')]
    .filter(isVisible)
    .map((element) => element.innerText || "")
    .join(" ");
  const captcha = visible('#captcha_container, .captcha_verify_container, [class*="captcha"], [class*="verify-modal"], [class*="verify-dialog"]') ||
    gateText.includes("安全验证") || gateText.includes("请完成验证") || gateText.includes("拖动滑块") || gateText.includes("滑块验证");
  const restricted = title.includes("安全限制") || title.includes("访问频繁") || title.includes("异常访问") ||
    gateText.includes("安全限制") || gateText.includes("访问频繁") || gateText.includes("异常访问");
  const missing = title.includes("笔记不存在") || title.includes("页面不存在") || gateText.includes("笔记不存在") ||
    gateText.includes("当前笔记暂时无法浏览");
  return { captcha, restricted, missing };
});

const waitForGate = async () => {
  const first = await checkGate();
  if (first.missing) throw new Error("笔记不存在或已失效，请换一条分享链接");
  if (!first.captcha && !first.restricted) return;

  emit({
    type: "need_login",
    platform: "xhs",
    message: first.captcha
      ? "小红书要求安全验证，请在浏览器窗口完成验证"
      : "小红书暂时限制了访问，正在等待页面恢复",
  });
  const deadline = Date.now() + LOGIN_WAIT;
  let lastReload = Date.now();
  let sawCaptcha = first.captcha;
  let ok = false;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    try {
      const next = await checkGate();
      if (next.missing) throw new Error("笔记不存在或已失效，请换一条分享链接");
      if (next.captcha) sawCaptcha = true;
      if (!next.captcha && !next.restricted) { ok = true; break; }
    } catch (error) {
      if (error && String(error.message || "").includes("笔记不存在")) throw error;
    }
    if (!sawCaptcha && Date.now() - lastReload > 15000) {
      try {
        await page.reload({ timeout: 60000 });
        await page.waitForTimeout(2500);
      } catch {}
      lastReload = Date.now();
    }
  }
  if (!ok) {
    throw new Error(first.captcha ? "小红书安全验证未完成，请重试" : "小红书安全限制未解除，请稍后重试");
  }
  emit({ type: "login_ok", platform: "xhs" });
  await page.waitForTimeout(1500);
};

try {
  await page.goto(${JSON.stringify(url)}, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const finalUrl = await page.url();
  const path = new URL(finalUrl).pathname;
  const parts = path.split("/").filter(Boolean);
  const noteId = parts[parts.length - 1] || "";
  if (!(path.startsWith("/explore/") || path.startsWith("/discovery/item/")) || noteId.length < 16) {
    throw new Error("链接没有指向具体笔记，可能已失效；请重新从小红书复制分享链接");
  }
  emit({ type: "phase", phase: "login", message: "检查登录态" });
  await waitForGate();

  if (!(await isLoggedIn())) {
    emit({ type: "need_login", platform: "xhs", message: "请在弹出的浏览器窗口扫码登录小红书" });
    const deadline = Date.now() + LOGIN_WAIT;
    let ok = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      try {
        if (await isLoggedIn()) { ok = true; break; }
      } catch {}
    }
    if (!ok) throw new Error("等待小红书登录超时，请重试");
    emit({ type: "login_ok", platform: "xhs" });
    await page.waitForTimeout(1500);
  }

  await waitForGate();
  emit({ type: "phase", phase: "content", message: "读取页面" });

  await page.evaluate(() => {
    if (window.__linkHooked) return;
    window.__linkHooked = true;
    window.__linkApi = [];
    const push = (url, data) => {
      const value = String(url || "");
      if (!value.includes("/api/sns/web/v2/comment/")) return;
      window.__linkApi.push({ url: value, data });
    };
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, target, ...rest) {
      this.__linkUrl = target;
      return open.call(this, method, target, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener("load", () => {
        try { push(this.__linkUrl, JSON.parse(this.responseText)); } catch {}
      });
      return send.apply(this, args);
    };
    const originalFetch = window.fetch;
    window.fetch = async function (...args) {
      const response = await originalFetch.apply(this, args);
      try {
        const target = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (String(target).includes("/api/sns/web/v2/comment/")) {
          response.clone().json().then((data) => push(target, data)).catch(() => {});
        }
      } catch {}
      return response;
    };
  });

  const initialComments = await page.evaluate(() => {
    const note = window.__INITIAL_STATE__?.noteData?.data?.noteData;
    const countText = document.querySelector(".comments-container .total")?.innerText ||
      document.querySelector(".chat-wrapper .count")?.innerText || "";
    const domTotal = parseInt(countText.replace(/[^0-9]/g, ""), 10) || 0;
    return {
      items: document.querySelectorAll(".comment-item").length,
      total: domTotal || Number(note?.interactInfo?.commentCount) || 0,
      placeholder: Boolean(document.querySelector(".focus-comments")),
    };
  });
  if (initialComments.items === 0 && initialComments.total > 0) {
    emit({
      type: "progress",
      phase: "comments",
      done: 0,
      total: initialComments.total,
      message: initialComments.placeholder ? "点击评论入口" : "等待评论区渲染",
    });
    try { await page.click('loc=css:.focus-comments'); } catch {}
    await page.waitForTimeout(1000);
    let loaded = await page.evaluate(() => document.querySelectorAll(".comment-item").length);
    if (loaded === 0) {
      try { await page.click('loc=css:.chat-wrapper'); } catch {}
      for (let attempt = 0; attempt < 12 && loaded === 0; attempt += 1) {
        await page.waitForTimeout(1000);
        loaded = await page.evaluate(() => document.querySelectorAll(".comment-item").length);
      }
    }
  }

  emit({ type: "phase", phase: "comments", message: "抓取评论", done: initialComments.items, total: initialComments.total });

  let lastCount = -1;
  let stagnant = 0;
  for (let round = 0; round < 120; round += 1) {
    const clicked = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll(".show-more")].filter((el) => (el.textContent || "").trim().startsWith("展开"));
      for (const button of buttons) button.click();
      const scroller = document.querySelector(".note-scroller");
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
      return buttons.length;
    });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => {
      const items = document.querySelectorAll(".comment-item").length;
      const totalText = document.querySelector(".comments-container .total")?.innerText || "";
      const domTotal = parseInt(totalText.replace(/[^0-9]/g, ""), 10) || 0;
      const note = window.__INITIAL_STATE__?.noteData?.data?.noteData;
      const total = domTotal || Number(note?.interactInfo?.commentCount) || 0;
      const expand = [...document.querySelectorAll(".show-more")].filter((el) => (el.textContent || "").trim().startsWith("展开")).length;
      return { items, total, expand };
    });
    if (state.total > 0) emit({ type: "progress", phase: "comments", done: state.items, total: state.total });
    if (state.items === lastCount) stagnant += 1; else stagnant = 0;
    lastCount = state.items;
    if (state.items >= MAX_COMMENTS) break;
    const waitingForFirstBatch = state.total > 0 && state.items === 0 && round < 20;
    if (stagnant >= 6 && state.expand === 0 && !waitingForFirstBatch) break;
  }

  const data = await page.evaluate(() => {
    const clean = (value) => String(value || "").split("\\u200b").join("").trim();
    const findNote = (root) => {
      const seen = new Set();
      const walk = (node, depth) => {
        if (!node || typeof node !== "object" || depth > 8 || seen.has(node)) return null;
        seen.add(node);
        if (node.noteId && (node.title !== undefined || node.desc !== undefined)) return node;
        for (const key of Object.keys(node)) {
          const found = walk(node[key], depth + 1);
          if (found) return found;
        }
        return null;
      };
      return walk(root, 0);
    };
    const note = findNote(window.__INITIAL_STATE__ || null);
    const nodes = [...document.querySelectorAll(".comment-item")];
    const groups = [];
    for (const node of nodes) {
      const isSub = node.classList.contains("comment-item-sub");
      const nameEl = node.querySelector(".author .name");
      const contentEl = node.querySelector(".content");
      const emojiCount = contentEl ? contentEl.querySelectorAll("img.note-content-emoji").length : 0;
      let content = clean(contentEl ? contentEl.innerText : "");
      if (!content) content = emojiCount > 0 ? "[表情]" : "[空]";
      const likeText = clean(node.querySelector(".like .count") ? node.querySelector(".like .count").innerText : "");
      const replyText = clean(node.querySelector(".reply .count") ? node.querySelector(".reply .count").innerText : "");
      const item = {
        id: String(node.id || "").startsWith("comment-") ? String(node.id).slice(8) : String(node.id || ""),
        parentId: null,
        author: clean(nameEl ? nameEl.innerText : ""),
        userId: nameEl ? nameEl.getAttribute("data-user-id") || "" : "",
        content,
        likeCount: parseInt(likeText, 10) || 0,
        ipLocation: clean(node.querySelector(".info .location") ? node.querySelector(".info .location").innerText : ""),
        createdAt: clean(node.querySelector(".info .date span") ? node.querySelector(".info .date span").innerText : ""),
        isSub,
        replyCount: parseInt(replyText, 10) || 0,
      };
      if (isSub && groups.length > 0) {
        item.parentId = groups[groups.length - 1].id;
        groups[groups.length - 1].subs.push(item);
      } else {
        groups.push({ ...item, subs: [] });
      }
    }
    const images = [...document.querySelectorAll(".note-slider img, .note-content img")]
      .map((img) => img.src)
      .filter((src) => String(src).includes("xhscdn.com"));
    const totalText = document.querySelector(".comments-container .total")?.innerText || "";
    const platformTotal = parseInt(totalText.replace(/[^0-9]/g, ""), 10) || 0;
    const noteImages = note && Array.isArray(note.imageList)
      ? note.imageList
          .map((item) => {
            const list = Array.isArray(item.infoList) ? item.infoList : [];
            const dtl = list.find((entry) => entry.imageScene === "H5_DTL") || list[0];
            return dtl && dtl.url ? dtl.url : "";
          })
          .filter(Boolean)
      : [];
    const source = note
      ? {
          title: clean(note.title),
          desc: clean(note.desc),
          author: clean(note.user && (note.user.nickName || note.user.nickname)),
          tags: (note.tagList || []).map((item) => clean(item.name)).filter(Boolean).slice(0, 12),
          imageUrls: (noteImages.length > 0 ? noteImages : [...new Set(images)]).slice(0, 18),
          stats: {
            likes: parseInt(note.interactInfo && note.interactInfo.likedCount, 10) || null,
            collects: parseInt(note.interactInfo && note.interactInfo.collectedCount, 10) || null,
            comments: parseInt(note.interactInfo && note.interactInfo.commentCount, 10) || null,
            shares: parseInt(note.interactInfo && note.interactInfo.shareCount, 10) || null,
          },
          publishedAt: note.time ? new Date(Number(note.time)).toISOString() : "",
        }
      : {
          title: clean(document.querySelector(".note-content .title, #detail-title")?.innerText) || document.title.replace(/\s*-\s*小红书$/, ""),
          desc: clean(document.querySelector(".note-text")?.innerText),
          author: clean(document.querySelector(".author-wrapper .name")?.innerText),
          tags: [],
          imageUrls: [...new Set(images)].slice(0, 18),
          stats: { likes: null, collects: null, comments: platformTotal || null, shares: null },
          publishedAt: "",
        };
    if (location.href.includes("/user/profile/") || location.href.includes("/search_result")) {
      throw new Error("只支持笔记/视频分享链接，不支持主页或搜索页");
    }
    const sourceTitle = (source && source.title) || "";
    const sourceDesc = (source && source.desc) || "";
    if (!sourceTitle && !sourceDesc) throw new Error("没有读到笔记内容，可能需要安全验证或链接已失效");
    return {
      platform: "xhs",
      url: location.href,
      source,
      comments: groups,
      platformTotal,
      restricted: sourceTitle.includes("安全限制") || sourceDesc.includes("安全限制"),
    };
  });
  if (data.restricted) {
    await page.waitForTimeout(2000);
    throw new Error("小红书返回安全限制页面，请稍后重试或换一条分享链接");
  }
  delete data.restricted;

  console.log("__LINK_DATA__" + JSON.stringify(data));
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  emit({ type: "error", message });
  console.log("__LINK_DATA__" + JSON.stringify({ error: message }));
} finally {
  try { await task.finish({ keep: [] }); } catch {}
}
`
}

function buildDouyinScript(url, options) {
  const maxComments = options.maxComments ?? MAX_COMMENTS
  return `
const task = await taskSpace("link-douyin-" + Date.now());
const page = task.page("p1");
const emit = (event) => console.log("__LINK_EVENT__" + JSON.stringify(event));
const MAX_COMMENTS = ${maxComments};
const LOGIN_WAIT = ${LOGIN_WAIT};

const checkGate = async () => page.evaluate(() => {
  const text = document.body.innerText || "";
  const captcha = text.includes("验证码") || text.includes("拖动滑块") || text.includes("安全验证");
  const modal = document.querySelector('.login-mask, [class*="login-modal"], [class*="login-container"]');
  let login = false;
  if (modal) {
    const rect = modal.getBoundingClientRect();
    const style = getComputedStyle(modal);
    login = rect.width > 200 && rect.height > 200 && style.display !== "none" && style.visibility !== "hidden";
  }
  return { captcha, login };
});

try {
  await page.goto(${JSON.stringify(url)}, { timeout: 60000 });
  await page.waitForTimeout(3000);

  const initial = await checkGate();
  if (initial.captcha || initial.login) {
    emit({
      type: "need_login",
      platform: "douyin",
      message: initial.captcha ? "请在弹出的浏览器窗口完成验证码" : "请在弹出的浏览器窗口扫码登录抖音",
    });
    const deadline = Date.now() + LOGIN_WAIT;
    let ok = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      try {
        const state = await checkGate();
        if (!state.captcha && !state.login) { ok = true; break; }
      } catch {}
    }
    if (!ok) throw new Error("等待抖音登录/验证超时，请重试");
    emit({ type: "login_ok", platform: "douyin" });
    await page.waitForTimeout(1500);
  }

  await page.evaluate(() => {
    const tab = document.querySelector('[data-e2e="comment-icon"], [data-e2e="feed-comment-icon"], [data-e2e="comment-tab"]');
    if (tab) tab.click();
  });
  await page.waitForTimeout(1500);

  await page.evaluate(() => {
    if (window.__linkHooked) return;
    window.__linkHooked = true;
    window.__linkApi = [];
    const push = (url, data) => {
      const value = String(url || "");
      if (!value.includes("/aweme/v1/web/comment/list")) return;
      window.__linkApi.push({ url: value, data });
    };
    const open = XMLHttpRequest.prototype.open;
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, target, ...rest) {
      this.__linkUrl = target;
      return open.call(this, method, target, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      this.addEventListener("load", () => {
        try { push(this.__linkUrl, JSON.parse(this.responseText)); } catch {}
      });
      return send.apply(this, args);
    };
    const originalFetch = window.fetch;
    window.fetch = async function (...args) {
      const response = await originalFetch.apply(this, args);
      try {
        const target = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        if (String(target).includes("/aweme/v1/web/comment/list")) {
          response.clone().json().then((data) => push(target, data)).catch(() => {});
        }
      } catch {}
      return response;
    };
  });

  emit({ type: "phase", phase: "comments", message: "抓取评论", done: 0, total: 0 });

  let lastCount = -1;
  let stagnant = 0;
  for (let round = 0; round < 160; round += 1) {
    const clicked = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll("div, span, button")].filter((el) => {
        const text = (el.textContent || "").trim();
        return text.startsWith("展开") && el.children.length === 0;
      });
      for (const button of buttons) button.click();
      const candidates = [...document.querySelectorAll("div")].filter((el) => {
        const style = getComputedStyle(el);
        return (style.overflowY === "auto" || style.overflowY === "scroll") && el.scrollHeight > el.clientHeight + 200;
      });
      const scroller = candidates.find((el) => el.querySelector('[data-e2e="comment-item"], .comment-item')) ||
        candidates.sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
      return buttons.length;
    });
    await page.waitForTimeout(1200);
    const state = await page.evaluate(() => ({
      items: document.querySelectorAll('[data-e2e="comment-item"], .comment-item').length,
    }));
    emit({ type: "progress", phase: "comments", done: state.items, total: Math.max(state.items, 0) });
    if (state.items === lastCount) stagnant += 1; else stagnant = 0;
    lastCount = state.items;
    if (state.items >= MAX_COMMENTS) break;
    if (stagnant >= 8 && clicked === 0) break;
  }

  const data = await page.evaluate(() => {
    const findAweme = (root) => {
      const seen = new Set();
      const walk = (node, depth) => {
        if (!node || typeof node !== "object" || depth > 9 || seen.has(node)) return null;
        seen.add(node);
        if (node.aweme_id && (node.desc !== undefined || node.statistics)) return node;
        for (const key of Object.keys(node)) {
          const found = walk(node[key], depth + 1);
          if (found) return found;
        }
        return null;
      };
      return walk(root, 0);
    };
    const aweme = findAweme(window._ROUTER_DATA || null);
    const comments = [];
    const seen = new Set();
    for (const entry of window.__linkApi || []) {
      const payload = entry && entry.data;
      if (!payload || !Array.isArray(payload.comments)) continue;
      let rootId = null;
      const url = String((entry && entry.url) || "");
      if (url.includes("/comment/list/reply/")) {
        const match = url.match(/[?&]comment_id=([^&]+)/);
        rootId = match ? decodeURIComponent(match[1]) : null;
      }
      for (const comment of payload.comments) {
        const id = String(comment.cid || comment.reply_id || "");
        if (!id || seen.has(id)) continue;
        seen.add(id);
        comments.push({
          id,
          parentId: rootId,
          author: (comment.user && comment.user.nickname) || "",
          userId: (comment.user && comment.user.uid) || "",
          content: comment.text || "",
          likeCount: Number(comment.digg_count) || 0,
          ipLocation: comment.ip_label || "",
          createdAt: comment.create_time ? new Date(Number(comment.create_time) * 1000).toISOString() : "",
          isSub: Boolean(rootId),
          replyCount: Number(comment.reply_comment_total) || 0,
        });
        for (const reply of comment.reply_comment || []) {
          const replyId = String(reply.cid || reply.reply_id || "");
          if (!replyId || seen.has(replyId)) continue;
          seen.add(replyId);
          comments.push({
            id: replyId,
            parentId: id,
            author: (reply.user && reply.user.nickname) || "",
            userId: (reply.user && reply.user.uid) || "",
            content: reply.text || "",
            likeCount: Number(reply.digg_count) || 0,
            ipLocation: reply.ip_label || "",
            createdAt: reply.create_time ? new Date(Number(reply.create_time) * 1000).toISOString() : "",
            isSub: true,
            replyCount: 0,
          });
        }
        if (comments.length >= MAX_COMMENTS) break;
      }
      if (comments.length >= MAX_COMMENTS) break;
    }
    return {
      platform: "douyin",
      url: location.href,
      aweme: aweme ? {
        aweme_id: aweme.aweme_id,
        desc: aweme.desc || "",
        create_time: aweme.create_time || 0,
        author: aweme.author ? { nickname: aweme.author.nickname || "", uid: aweme.author.uid || "" } : null,
        statistics: aweme.statistics || null,
        video: aweme.video ? { cover: aweme.video.cover || null, play_addr: aweme.video.play_addr || null } : null,
        images: Array.isArray(aweme.images) ? aweme.images : null,
        text_extra: Array.isArray(aweme.text_extra) ? aweme.text_extra : null,
      } : null,
      comments,
      platformTotal: Number((aweme && aweme.statistics && aweme.statistics.comment_count) || 0) || 0,
      bodyText: (document.body.innerText || "").slice(0, 6000),
    };
  });

  console.log("__LINK_DATA__" + JSON.stringify(data));
} catch (error) {
  const message = error && error.message ? error.message : String(error);
  emit({ type: "error", message });
  console.log("__LINK_DATA__" + JSON.stringify({ error: message }));
} finally {
  try { await task.finish({ keep: [] }); } catch {}
}
`
}

/** spawn ego-browser，按行解析事件和最终数据。 */
export function runEgoJob(script, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('ego-browser', ['nodejs'], { stdio: ['pipe', 'pipe', 'pipe'] })
    options.onChild?.(child)
    let stdoutBuffer = ''
    let stderrBuffer = ''
    let errorText = ''
    let settled = false
    let result = null
    let timer = null

    const finish = (error, value) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      if (error) {
        try {
          child.kill('SIGTERM')
        } catch {
          /* ignore */
        }
        reject(error)
      } else {
        resolve(value)
      }
    }

    const onAbort = () => finish(new Error('已取消'))

    timer = setTimeout(() => finish(new Error('ego 抓取超时')), options.timeoutMs ?? JOB_TIMEOUT)
    options.signal?.addEventListener('abort', onAbort, { once: true })

    child.on('error', (error) => {
      finish(new Error(`ego-browser 启动失败：${error.message}。请确认已安装 ego-browser 并在 PATH 中。`))
    })

    // ego-browser 的 console.log 走 stderr，事件和最终数据两条流都要解析。
    const handleLine = (line) => {
      if (!line) return
      if (line.startsWith('__LINK_EVENT__')) {
        try {
          options.onEvent?.(JSON.parse(line.slice('__LINK_EVENT__'.length)))
        } catch {
          /* ignore malformed event */
        }
        return
      }
      if (line.startsWith('__LINK_DATA__')) {
        try {
          result = JSON.parse(line.slice('__LINK_DATA__'.length))
        } catch {
          finish(new Error('ego 返回数据解析失败'))
        }
        return
      }
      errorText += `${line}\n`
      if (errorText.length > 64_000) errorText = errorText.slice(-64_000)
    }

    const feed = (chunk, stream) => {
      let rest = (stream === 'stdout' ? stdoutBuffer : stderrBuffer) + chunk
      let index = rest.indexOf('\n')
      while (index >= 0) {
        handleLine(rest.slice(0, index).trim())
        rest = rest.slice(index + 1)
        index = rest.indexOf('\n')
      }
      if (stream === 'stdout') stdoutBuffer = rest
      else stderrBuffer = rest
    }

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => feed(chunk, 'stdout'))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => feed(chunk, 'stderr'))

    child.on('close', (code) => {
      if (stdoutBuffer.trim()) handleLine(stdoutBuffer.trim())
      if (stderrBuffer.trim()) handleLine(stderrBuffer.trim())
      stdoutBuffer = ''
      stderrBuffer = ''
      if (result) {
        finish(null, result)
        return
      }
      finish(new Error(`ego 抓取失败（exit ${code}）：${errorText.slice(-400) || '没有返回数据'}`))
    })

    child.stdin.end(script)
  })
}

function applyEvent(job, event) {
  if (!event || typeof event !== 'object') return
  job.updatedAt = Date.now()
  if (event.type === 'phase') {
    job.phase = String(event.phase ?? job.phase)
    job.message = String(event.message ?? job.message)
    return
  }
  if (event.type === 'progress') {
    const done = Number(event.done) || 0
    const total = Number(event.total) || 0
    job.progress = { done, total: Math.max(done, total) }
    return
  }
  if (event.type === 'need_login') {
    job.status = 'need_login'
    job.phase = 'login'
    job.message = String(event.message ?? '等待登录')
    return
  }
  if (event.type === 'login_ok') {
    job.status = 'running'
    job.phase = 'content'
    job.message = '登录成功，继续抓取'
    return
  }
  if (event.type === 'warning') {
    job.warnings.push(String(event.message ?? '警告'))
    return
  }
  if (event.type === 'error') {
    job.message = String(event.message ?? '抓取失败')
  }
}

function createJob({ url, platform, options }) {
  const job = {
    id: randomUUID(),
    url,
    platform,
    options,
    status: 'queued',
    phase: 'link',
    progress: null,
    message: '排队中',
    warnings: [],
    error: null,
    result: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    child: null,
    controller: new AbortController(),
  }
  jobs.set(job.id, job)
  const timer = setTimeout(() => {
    if (jobs.get(job.id) === job && job.status !== 'running' && job.status !== 'need_login') jobs.delete(job.id)
  }, JOB_TTL)
  timer.unref?.()
  return job
}

function findReusableJob(url) {
  for (const job of jobs.values()) {
    if (job.url !== url) continue
    if (job.status === 'queued' || job.status === 'running' || job.status === 'need_login') return job
    if (job.status === 'done' && Date.now() - job.updatedAt < REUSE_DONE_MS) return job
  }
  return null
}

async function executeJob(job) {
  job.status = 'running'
  job.phase = 'link'
  job.message = '打开页面'
  job.updatedAt = Date.now()
  const script = job.platform === 'xhs' ? buildXhsScript(job.url, job.options) : buildDouyinScript(job.url, job.options)
  const run = () =>
    runEgoJob(script, {
      timeoutMs: JOB_TIMEOUT,
      signal: job.controller.signal,
      onEvent: (event) => applyEvent(job, event),
      onChild: (child) => {
        job.child = child
      },
    })

  let raw = await run()
  if (raw?.error && String(raw.error).includes('安全限制')) {
    job.message = '小红书安全限制，20 秒后重试'
    job.updatedAt = Date.now()
    await new Promise((resolve) => setTimeout(resolve, 20_000))
    if (job.controller.signal.aborted) throw new Error('已取消')
    raw = await run()
  }
  if (job.controller.signal.aborted) throw new Error('已取消')
  job.phase = 'clean'
  job.message = '清洗评论'
  job.updatedAt = Date.now()
  const result = await normalizeLinkResult(job, raw)
  job.result = result
  job.status = 'done'
  job.phase = 'done'
  job.message = `完成：${result.visibleTotal} 条评论`
  job.updatedAt = Date.now()
}

function pumpQueue() {
  if (running >= MAX_CONCURRENT) return
  for (const job of jobs.values()) {
    if (job.status !== 'queued') continue
    running += 1
    executeJob(job)
      .catch((error) => {
        if (job.controller.signal.aborted) {
          job.status = 'canceled'
          job.message = '已取消'
        } else {
          job.status = 'error'
          job.error = error instanceof Error ? error.message : String(error)
          job.message = job.error
        }
        job.updatedAt = Date.now()
      })
      .finally(() => {
        running -= 1
        job.child = null
        job.updatedAt = Date.now()
        pumpQueue()
      })
    if (running >= MAX_CONCURRENT) break
  }
}

function cancelJob(id) {
  const job = jobs.get(id)
  if (!job) return false
  job.controller.abort()
  if (job.child) {
    try {
      job.child.kill('SIGTERM')
    } catch {
      /* ignore */
    }
  }
  if (job.status !== 'done') {
    job.status = 'canceled'
    job.message = '已取消'
    job.updatedAt = Date.now()
  }
  return true
}

function snapshot(job) {
  return {
    id: job.id,
    platform: job.platform,
    url: job.url,
    status: job.status,
    phase: job.phase,
    progress: job.progress,
    message: job.message,
    warnings: job.warnings.slice(0, 20),
    error: job.error,
    result: job.result,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  }
}

export function linkHealth() {
  return new Promise((resolve) => {
    execFile('ego-browser', ['skill'], { timeout: 5_000, maxBuffer: 1024 * 1024 }, (error) => {
      resolve({ ego: !error, platforms: ['xhs', 'douyin'] })
    })
  })
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let body = ''
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      body += chunk
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })
}

/** connect 中间件：/api/link/health、/api/link/jobs。 */
export async function linkMiddleware(req, res, next) {
  const parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
  const path = parsed.pathname

  if (path === '/api/link/health') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: '只支持 GET' })
      return
    }
    sendJson(res, 200, await linkHealth())
    return
  }

  if (path === '/api/link/jobs') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: '只支持 POST' })
      return
    }
    try {
      const payload = JSON.parse((await readBody(req, MAX_BODY_BYTES)) || '{}')
      const link = extractUrlFromText(typeof payload.url === 'string' ? payload.url : '')
      if (!link) throw new Error('没有找到链接')
      const info = assertLinkUrl(link)
      const options = {
        maxComments: clampNumber(payload.options?.maxComments, 100, 5_000, MAX_COMMENTS),
        includeReplies: payload.options?.includeReplies !== false,
      }
      const force = payload.options?.force === true
      const reusable = force ? null : findReusableJob(info.url)
      if (reusable) {
        sendJson(res, 200, { jobId: reusable.id, status: reusable.status, reused: true })
        return
      }
      const job = createJob({ url: info.url, platform: info.platform, options })
      pumpQueue()
      sendJson(res, 202, { jobId: job.id, status: job.status })
    } catch (error) {
      sendJson(res, 422, { error: error instanceof Error ? error.message : String(error) })
    }
    return
  }

  const match = path.match(/^\/api\/link\/jobs\/([0-9a-f-]{36})$/)
  if (match) {
    const job = jobs.get(match[1])
    if (!job) {
      sendJson(res, 404, { error: '任务不存在或已过期' })
      return
    }
    if (req.method === 'GET') {
      const payload = snapshot(job)
      const body = JSON.stringify(payload)
      if (body.length > MAX_RESULT_BYTES) {
        sendJson(res, 413, { error: '抓取结果过大，请降低最大评论数' })
        return
      }
      sendJson(res, 200, payload)
      return
    }
    if (req.method === 'DELETE') {
      cancelJob(job.id)
      sendJson(res, 200, { ok: true })
      return
    }
    sendJson(res, 405, { error: '只支持 GET / DELETE' })
    return
  }

  next()
}
