/**
 * 小红书 / 抖音链接抓取（仅 dev/preview）。
 * 浏览器只贴链接，本地 Node 服务起 ego-browser 任务，
 * 读取作品元数据和配图，统一成 LinkSource。
 */
import { execFile, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  assertImageUrl,
  fetchImage,
  hostMatches,
  localRequestError,
  readLimited,
  sniffRasterMime,
} from './request-guard.mjs'

const MAX_BODY_BYTES = 8_192
const MAX_RESULT_BYTES = 16 * 1024 * 1024
const JOB_TTL = 30 * 60 * 1000
const JOB_TIMEOUT = 10 * 60 * 1000
const LOGIN_WAIT = 5 * 60 * 1000
const MAX_CONCURRENT = 2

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

export function parseCount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : null
  const text = String(value ?? '').trim()
  if (!text) return null
  const match = text.match(/^([\d.]+)\s*([万亿wW])?$/)
  if (!match) return null
  const base = Number.parseFloat(match[1])
  if (!Number.isFinite(base)) return null
  const unit = match[2]
  if (unit === '万' || unit === 'w' || unit === 'W') return Math.round(base * 10000)
  if (unit === '亿') return Math.round(base * 100000000)
  return Math.round(base)
}

function readStat(value) {
  return parseCount(value)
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

const HASHTAG_TOKEN_PATTERN =
  /[#＃]([^#＃\s[\]【】，。！？、；：,.!?;:）)】\]」』]+)(?:[\[【][^\]】]*[\]】][#＃]?)?/gu

function cleanTagText(raw) {
  let tag = String(raw ?? '')
    .trim()
    .replace(/^[#＃]+/, '')
    .replace(/\s+/g, '')
  tag = tag.replace(/[\[【][^\]】]*[\]】][#＃]?$/u, '')
  tag = tag.replace(/^[（(【\[「『"'“‘]+/u, '')
  tag = tag.replace(/[，。！？、；：,.!?;:）)】\]」』"'”’]+$/u, '')
  return tag
}

function extractHashtags(text) {
  const seen = new Set()
  const tags = []
  for (const match of String(text ?? '').matchAll(HASHTAG_TOKEN_PATTERN)) {
    const tag = cleanTagText(match[1])
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags
}

function stripHashtags(text) {
  return String(text ?? '')
    .replace(HASHTAG_TOKEN_PATTERN, '')
    .replace(/[ \t\u3000]{2,}/g, ' ')
    .replace(/[ \t\u3000]+\n/g, '\n')
    .replace(/\n[ \t\u3000]+/g, '\n')
    .trim()
    .replace(/^[|｜·•\-—:：,，、]+/u, '')
    .replace(/[|｜·•\-—:：,，、]+$/u, '')
    .trim()
}

function splitTextAndTags(text) {
  return { text: stripHashtags(text), tags: extractHashtags(text) }
}

function normalizeSourceTags(tags) {
  const seen = new Set()
  const out = []
  for (const raw of Array.isArray(tags) ? tags : []) {
    const tag = cleanTagText(cleanText(raw, 40)).slice(0, 20)
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= 10) break
  }
  return out
}

function cleanSourceTitle(parts, fallback = '') {
  return (
    parts.text ||
    fallback
      .split(/[\n。！？!?]/)
      .map((line) => line.trim())
      .find(Boolean)
      ?.slice(0, 120) ||
    ''
  )
}

export function normalizeXhsSource(job, raw) {
  const url = String(raw?.url ?? job.url)
  const idMatch = url.match(/\/(?:explore|discovery\/item)\/([0-9a-f]+)/i)

  if (raw?.source && typeof raw.source === 'object') {
    const source = raw.source
    const stats = source.stats ?? {}
    const imageUrls = Array.isArray(source.imageUrls) ? source.imageUrls.filter(Boolean) : []
    const titleParts = splitTextAndTags(cleanText(source.title, 200))
    const captionParts = splitTextAndTags(cleanText(source.desc, 3_000))
    return {
      platform: 'xhs',
      url: job.url,
      resolvedUrl: url,
      contentId: idMatch ? idMatch[1] : '',
      title: cleanSourceTitle(titleParts, captionParts.text),
      author: cleanText(source.author, 80),
      authorId: '',
      publishedAt: cleanText(source.publishedAt, 40),
      stats: {
        likes: readStat(stats.likes),
        collects: readStat(stats.collects),
        comments: readStat(stats.comments),
        shares: readStat(stats.shares),
      },
      tags: normalizeSourceTags([...(Array.isArray(source.tags) ? source.tags : []), ...titleParts.tags, ...captionParts.tags]),
      caption: captionParts.text,
      imageUrls,
      coverUrl: imageUrls[0] ?? '',
      videoUrl: '',
    }
  }

  const imageUrls = Array.isArray(raw?.imageUrls) ? raw.imageUrls.filter(Boolean) : []
  const titleParts = splitTextAndTags(cleanText(raw?.title, 200))
  const captionParts = splitTextAndTags(cleanText(raw?.desc, 3_000))
  return {
    platform: 'xhs',
    url: job.url,
    resolvedUrl: url,
    contentId: idMatch ? idMatch[1] : '',
    title: cleanSourceTitle(titleParts, captionParts.text),
    author: cleanText(raw?.author, 80),
    authorId: '',
    publishedAt: '',
    stats: { likes: null, collects: null, comments: null, shares: null },
    tags: normalizeSourceTags([...(Array.isArray(raw?.tags) ? raw.tags : []), ...titleParts.tags, ...captionParts.tags]),
    caption: captionParts.text,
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
  const warnings = []

  return {
    source,
    warnings,
    fetchedAt: new Date().toISOString(),
  }
}

export function parsePublished(value) {
  const text = cleanText(value, 40)
  if (!text) return ''
  const date = new Date(text.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
}

export function normalizeDouyinSource(job, raw) {
  const aweme = raw?.aweme ?? null
  const dom = raw?.dom ?? {}
  const stats = aweme?.statistics ?? {}
  const domStats = dom?.stats ?? {}
  const desc = cleanText(aweme?.desc ?? '', 3_000)
  const domTitle = cleanText(dom?.title ?? '', 200)
  const extraTags = Array.isArray(aweme?.text_extra)
    ? aweme.text_extra.map((item) => cleanTagText(cleanText(item?.hashtag_name ?? '', 40))).filter(Boolean)
    : []
  const descParts = splitTextAndTags(desc)
  const domTitleParts = splitTextAndTags(domTitle)
  const awemeImages = Array.isArray(aweme?.images)
    ? aweme.images
        .map((item) => {
          if (typeof item === 'string') return cleanText(item, 800)
          const list = Array.isArray(item?.url_list)
            ? item.url_list
            : Array.isArray(item?.urlList)
              ? item.urlList
              : []
          return cleanText(list.find(Boolean) ?? '', 800)
        })
        .filter(Boolean)
    : []
  const domImages = Array.isArray(dom?.images) ? dom.images.map((item) => cleanText(item, 800)).filter(Boolean) : []
  const imageKey = (url) => {
    try {
      const path = new URL(url).pathname
      const file = path.split('/').pop() ?? ''
      return file.split('~')[0] || path
    } catch {
      return url.split('?')[0]
    }
  }
  const seenImages = new Set()
  const images = []
  for (const url of [...awemeImages, ...domImages]) {
    const key = imageKey(url)
    if (!key || seenImages.has(key)) continue
    seenImages.add(key)
    images.push(url)
  }
  const cover =
    aweme?.video?.cover?.url_list?.[0] ?? aweme?.video?.cover?.urlList?.[0] ?? images[0] ?? ''
  const play = aweme?.video?.play_addr?.url_list?.[0] ?? ''
  const createTime = Number(aweme?.create_time ?? 0)
  const url = String(raw?.url ?? job.url)
  const idMatch = url.match(/\/(?:video|note)\/(\d+)/)
  const contentId = String(aweme?.aweme_id ?? aweme?.awemeId ?? (idMatch ? idMatch[1] : ''))
  const bodyText = splitTextAndTags(cleanText(raw?.bodyText ?? '', 3_000))
  const titleText = descParts.text || domTitleParts.text || bodyText.text

  return {
    platform: 'douyin',
    url: job.url,
    resolvedUrl: url,
    contentId,
    title: titleText.slice(0, 120) || '抖音内容',
    author: cleanText(aweme?.author?.nickname ?? '', 80) || cleanText(dom?.author ?? '', 80),
    authorId: String(aweme?.author?.uid ?? ''),
    publishedAt: createTime > 0 ? new Date(createTime * 1_000).toISOString() : parsePublished(dom?.publishedAt),
    stats: aweme
      ? {
          likes: readStat(stats.digg_count ?? stats.diggCount),
          collects: readStat(stats.collect_count ?? stats.collectCount),
          comments: readStat(stats.comment_count ?? stats.commentCount),
          shares: readStat(stats.share_count ?? stats.shareCount),
        }
      : {
          likes: readStat(domStats.likes),
          collects: readStat(domStats.collects),
          comments: readStat(domStats.comments),
          shares: readStat(domStats.shares),
        },
    tags: normalizeSourceTags([
      ...extraTags,
      ...descParts.tags,
      ...domTitleParts.tags,
      ...bodyText.tags,
    ]),
    caption: descParts.text || domTitleParts.text || bodyText.text,
    imageUrls: [...new Set(images.filter(Boolean))],
    coverUrl: cover,
    videoUrl: play,
  }
}

async function normalizeDouyinResult(job, raw) {
  const source = normalizeDouyinSource(job, raw)
  const warnings = []

  return {
    source,
    warnings,
    fetchedAt: new Date().toISOString(),
  }
}

async function normalizeLinkResult(job, raw) {
  if (raw?.error) throw new Error(String(raw.error))
  if (job.platform === 'xhs') return normalizeXhsResult(job, raw)
  return normalizeDouyinResult(job, raw)
}

function buildXhsScript(url) {
  return `
const task = await taskSpace("link-xhs-" + Date.now());
const page = task.page("p1");
const emit = (event) => console.log("__LINK_EVENT__" + JSON.stringify(event));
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
    const images = [...document.querySelectorAll(".note-slider img, .note-content img")]
      .map((img) => img.src)
      .filter((src) => String(src).includes("xhscdn.com"));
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
          imageUrls: noteImages.length > 0 ? noteImages : [...new Set(images)],
          stats: {
            likes: note.interactInfo?.likedCount ?? null,
            collects: note.interactInfo?.collectedCount ?? null,
            comments: note.interactInfo?.commentCount ?? null,
            shares: note.interactInfo?.shareCount ?? null,
          },
          publishedAt: note.time ? new Date(Number(note.time)).toISOString() : "",
        }
      : {
          title: clean(document.querySelector(".note-content .title, #detail-title")?.innerText) || document.title.replace(/\s*-\s*小红书$/, ""),
          desc: clean(document.querySelector(".note-text")?.innerText),
          author: clean(document.querySelector(".author-wrapper .name")?.innerText),
          tags: [],
          imageUrls: [...new Set(images)],
          stats: { likes: null, collects: null, comments: null, shares: null },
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

function buildDouyinScript(url) {
  return `
const task = await taskSpace("link-douyin-" + Date.now());
const page = task.page("p1");
const emit = (event) => console.log("__LINK_EVENT__" + JSON.stringify(event));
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
  await page.waitForTimeout(2000);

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

  const awaitImagesData = async () => {
    try {
      await page.waitForFunction(() => {
        for (const script of document.scripts) {
          if ((script.textContent || "").includes("aweme-images")) return true;
        }
        return false;
      }, undefined, { timeout: 3000 });
    } catch {}
  };

  try {
    await page.waitForSelector('[data-e2e="note-detail"], [data-e2e="video-player-digg"]', { timeout: 15000 });
  } catch {}
  await page.waitForTimeout(1200);
  await awaitImagesData();

  const data = await page.evaluate(() => {
    const targetId = ${JSON.stringify(new URL(url).searchParams.get('modal_id') || '')};
    const findAweme = (roots) => {
      const seen = new Set();
      let fallback = null;
      const walk = (node, depth) => {
        if (!node || typeof node !== "object" || depth > 12 || seen.has(node)) return null;
        seen.add(node);
        const id = node.aweme_id || node.awemeId || node.group_id || node.groupId || "";
        const desc = node.desc ?? node.itemTitle ?? node.caption;
        const stats = node.statistics || node.stats;
        if (id && (desc !== undefined || stats)) {
          if (!fallback) fallback = node;
          if (!targetId || String(id) === targetId) return node;
        }
        for (const key of Object.keys(node)) {
          const found = walk(node[key], depth + 1);
          if (found) return found;
        }
        return null;
      };
      for (const root of roots) {
        const found = walk(root, 0);
        if (found && (!targetId || String(found.aweme_id || found.awemeId || found.group_id || found.groupId) === targetId)) return found;
      }
      return fallback;
    };
    const aweme = findAweme([window._ROUTER_DATA, window.SSR_RENDER_DATA]);
    const pick = (selector) => {
      const el = document.querySelector(selector);
      return el ? String(el.innerText || "").trim() : "";
    };
    const parseCount = (text) => {
      const value = String(text || "").trim();
      const match = value.match(/^([\\d.]+)\\s*([万亿wW])?$/);
      if (!match) return null;
      const base = Number.parseFloat(match[1]);
      if (!Number.isFinite(base)) return null;
      const unit = match[2];
      if (unit === "万" || unit === "w" || unit === "W") return Math.round(base * 10000);
      if (unit === "亿") return Math.round(base * 100000000);
      return Math.round(base);
    };
    const noteDetail = document.querySelector('[data-e2e="note-detail"]');
    const detailText = noteDetail ? String(noteDetail.innerText || "") : "";
    const titleMatch = detailText.match(/关注\\s*([\\s\\S]*?)\\s*发布时间[:：]/);
    const userInfo = document.querySelector('[data-e2e="user-info"]');
    const userLines = userInfo ? String(userInfo.innerText || "").split("\\n").map((line) => line.trim()).filter(Boolean) : [];
    const body = document.body.innerText || "";
    const publishedMatch = body.match(/发布时间[:：]\\s*([0-9:\\- ]+)/);
    const domImages = [];
    const seenImages = new Set();
    const addImage = (raw) => {
      const src = String(raw || "").trim();
      let path = src.split("?")[0];
      try { path = new URL(src).pathname; } catch {}
      const file = path.split("/").pop() || "";
      const key = file.split("~")[0] || path;
      if (!src || !key || seenImages.has(key)) return;
      seenImages.add(key);
      domImages.push(src);
    };
    // 新版抖音把全部配图放在流式 RSC 脚本里（images[].urlList），DOM 可能只渲染前几张；
    // 先从 script 文本按原顺序提取全部配图，再用已加载的 DOM 图片兜底补齐。
    const bs = String.fromCharCode(92);
    for (const script of document.scripts) {
      const rawText = script.textContent || "";
      if (!rawText.includes("aweme-images")) continue;
      let decoded = rawText
        .split(bs + '"').join('"')
        .split(bs + "/").join("/")
        .split(bs + "u0026").join("&")
        .split(bs + "U0026").join("&");
      for (const match of decoded.matchAll(/https?:\\/\\/[^"\\s\\\\]+/g)) {
        const url = match[0].replace(/[),;]+$/, "");
        if (url.includes("aweme-images")) addImage(url);
      }
    }
    for (const img of document.querySelectorAll('img[src*="aweme-images"]')) {
      const src = img.currentSrc || img.src || "";
      if (img.naturalWidth >= 1000) addImage(src);
    }
    const dom = {
      title: (titleMatch ? titleMatch[1] : document.title.replace(/\\s*-\\s*抖音$/, "")).trim().slice(0, 200),
      author: (userLines[0] || "").slice(0, 80),
      stats: {
        likes: parseCount(pick('[data-e2e="video-player-digg"]')),
        collects: parseCount(pick('[data-e2e="video-player-collect"]')),
        comments: parseCount(pick('[data-e2e="feed-comment-icon"]')),
        shares: parseCount(pick('[data-e2e="video-player-share"]')),
      },
      publishedAt: publishedMatch ? publishedMatch[1].trim() : "",
      images: domImages,
    };
    return {
      platform: "douyin",
      url: location.href,
      aweme: aweme ? {
        aweme_id: aweme.aweme_id || aweme.awemeId || aweme.group_id || aweme.groupId || "",
        desc: aweme.desc || aweme.itemTitle || aweme.caption || "",
        create_time: aweme.create_time || aweme.createTime || 0,
        author: aweme.author
          ? { nickname: aweme.author.nickname || "", uid: aweme.author.uid || "" }
          : aweme.authorInfo
            ? { nickname: aweme.authorInfo.nickname || "", uid: aweme.authorInfo.uid || "" }
            : null,
        statistics: aweme.statistics || aweme.stats || null,
        video: aweme.video
          ? {
              cover: aweme.video.cover || { url_list: aweme.video.coverUrlList || [] },
              play_addr: aweme.video.play_addr || { url_list: (aweme.video.playAddr || []).map((item) => item.src).filter(Boolean) },
            }
          : null,
        images: Array.isArray(aweme.images) ? aweme.images : null,
        text_extra: Array.isArray(aweme.text_extra)
          ? aweme.text_extra
          : Array.isArray(aweme.textExtra)
            ? aweme.textExtra.map((item) => ({ hashtag_name: item.hashtag_name || item.hashtagName || "" }))
            : null,
      } : null,
      dom,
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
  if (event.type === 'error') {
    job.message = String(event.message ?? '抓取失败')
  }
}

function createJob({ url, platform }) {
  const job = {
    id: randomUUID(),
    url,
    platform,
    status: 'queued',
    phase: 'link',
    message: '排队中',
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

async function executeJob(job) {
  job.status = 'running'
  job.phase = 'link'
  job.message = '打开页面'
  job.updatedAt = Date.now()
  const script = job.platform === 'xhs' ? buildXhsScript(job.url) : buildDouyinScript(job.url)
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
  job.message = '清洗归档'
  job.updatedAt = Date.now()
  const result = await normalizeLinkResult(job, raw)
  job.result = result
  job.status = 'done'
  job.phase = 'done'
  job.message = '完成：作品信息已读取'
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
    message: job.message,
    error: job.error,
    result: job.result,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  }
}

const IMAGE_PROXY_TIMEOUT_MS = 20_000
const MAX_IMAGE_BYTES = 8_000_000
const IMAGE_PROXY_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

/** 按需下载单张配图：只放行平台图片域名，跟随重定向后再校验落点。 */
async function proxyImage(target) {
  if (!target) throw new Error('缺少图片地址')
  const parsed = assertImageUrl(target)
  const response = await fetchImage(parsed, {
    headers: {
      'user-agent': IMAGE_PROXY_UA,
      referer: hostMatches(parsed.hostname, ['xhscdn.com'])
        ? 'https://www.xiaohongshu.com/'
        : 'https://www.douyin.com/',
      accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    },
    signal: AbortSignal.timeout(IMAGE_PROXY_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`图片 HTTP ${response.status}`)
  const buffer = await readLimited(response, MAX_IMAGE_BYTES, '图片过大')
  const headerType = (response.headers.get('content-type') ?? '').split(';')[0]
  return { buffer, mime: sniffRasterMime(buffer, headerType) }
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
    const denied = localRequestError(req)
    if (denied) {
      sendJson(res, denied.status, { error: denied.error })
      return
    }
    sendJson(res, 200, await linkHealth())
    return
  }

  if (path === '/api/link/image') {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: '只支持 GET' })
      return
    }
    const denied = localRequestError(req)
    if (denied) {
      sendJson(res, denied.status, { error: denied.error })
      return
    }
    try {
      const image = await proxyImage(parsed.searchParams.get('url') ?? '')
      res.statusCode = 200
      res.setHeader('content-type', image.mime)
      res.setHeader('content-length', String(image.buffer.length))
      res.setHeader('cache-control', 'private, max-age=3600')
      res.setHeader('x-content-type-options', 'nosniff')
      res.setHeader('content-security-policy', "default-src 'none'; sandbox")
      res.end(image.buffer)
    } catch (error) {
      sendJson(res, 403, { error: error instanceof Error ? error.message : String(error) })
    }
    return
  }

  if (path === '/api/link/jobs') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: '只支持 POST' })
      return
    }
    const denied = localRequestError(req, { requireJson: true })
    if (denied) {
      sendJson(res, denied.status, { error: denied.error })
      return
    }
    try {
      const payload = JSON.parse((await readBody(req, MAX_BODY_BYTES)) || '{}')
      const link = extractUrlFromText(typeof payload.url === 'string' ? payload.url : '')
      if (!link) throw new Error('没有找到链接')
      const info = assertLinkUrl(link)
      const job = createJob({ url: info.url, platform: info.platform })
      pumpQueue()
      sendJson(res, 202, { jobId: job.id })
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
    if (req.method !== 'GET' && req.method !== 'DELETE') {
      sendJson(res, 405, { error: '只支持 GET / DELETE' })
      return
    }
    const denied = localRequestError(req)
    if (denied) {
      sendJson(res, denied.status, { error: denied.error })
      return
    }
    if (req.method === 'GET') {
      const payload = snapshot(job)
      const body = JSON.stringify(payload)
      if (body.length > MAX_RESULT_BYTES) {
        sendJson(res, 413, { error: '抓取结果过大，请稍后重试' })
        return
      }
      sendJson(res, 200, payload)
      return
    }
    cancelJob(job.id)
    sendJson(res, 200, { ok: true })
    return
  }

  next()
}
