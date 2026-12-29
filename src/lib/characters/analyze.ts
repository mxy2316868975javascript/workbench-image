import { AppError, messageOf } from '../errors'
import { resizeDataUrl } from '../image-data'
import { type ChatContentPart, type ChatMessage, chatText, type OpenAIEndpoint } from '../openai'
import type { XhsNote } from '../xhs'
import { type CharacterImport, parseCharacterImport } from './import'

const SYSTEM_PROMPT = `你在为本地角色卡工具做分析。用户给了小红书笔记的标题、正文、标签和若干配图。
从配图里选最主要的拟人角色；如果有多只，选出现最多、最像主角的一只。

只输出一个 JSON 对象，不要 Markdown 代码块、解释或多余字段。结构：
{
  "character": {
    "name": "角色名，优先用作者或正文给出的名字，否则用物种加特征",
    "species": "物种和拟人度",
    "proportion": "头身比、颈长、体型",
    "face": "脸型、眼睛、喙或鼻子、发型或呆毛等辨识特征",
    "palette": [{ "name": "部位，例如 头发 / 皮肤 / 上衣", "role": "primary | secondary | accent", "hex": "#RRGGBB" }],
    "outfit": "服装结构、颜色、材质",
    "markers": "一到两个一眼认出的标志物",
    "lineStyle": "线条和上色笔触",
    "locks": ["三到六条禁改项"],
    "flexible": "允许变化的部分",
    "acting": "表演规则：脸怎么演、身体怎么动、手和道具怎么配合、哪些套路不要用",
    "persona": {
      "personality": "性格，一到两句，写具体行为倾向",
      "voice": "语气、句长、用词习惯、口头禅",
      "background": "身份、职业、时代、世界观",
      "boundaries": ["三到五条这个 IP 不会做的事"]
    },
    "notes": "表情基线和注意事项",
    "tags": ["三到六个标签"]
  },
  "style": "整张图的画风：媒介、线条、上色、纸张、背景",
  "shots": [
    { "id": "cover", "purpose": "封面 / 多视图设定", "prompt": "构图和展示重点", "size": "1024x1536", "role": "cover" },
    { "id": "outfit", "purpose": "服装细节", "prompt": "构图和展示重点", "size": "1024x1536", "role": "reference" },
    { "id": "expression", "purpose": "表情参考", "prompt": "构图和展示重点", "size": "1536x1024", "role": "reference" }
  ]
}

规则：
- palette 最多四组，必须是 #RRGGBB；颜色从配图里取，不要写“绿色”这类模糊词。name 写部位，role 标主色/辅色/点缀。
- persona 从正文语气和配图气质推断：性格写具体行为倾向，语气写句长和口头禅，身份与世界观只写和笔记一致的部分，不要编造没出现的身世。
- persona.boundaries 写这个 IP 不会做的事，用短句，三到五条。
- locks 写改了就不像的设定；flexible 写表情、姿势、道具这类允许变化的。
- acting 写“脸保持什么基线、身体可以怎么夸张、手要抓住什么道具、不要站桩/不要卖萌式大笑”这类可执行的表演规则。
- style 写清楚线稿、上色、纸张和背景，供生图锁定。
- shots 三到四个，只能有一个 cover，其余是 reference。
- 所有镜头只画选中的这一个角色；笔记里即使有伴侣、第二只角色或人群，也不要画进来。
- cover 是多视图设定图（正面、侧面、背面、表情），不是剧情分镜；其余镜头做服装或表情参考。
- 每张 shot 的 prompt 只写这一张的构图、视角和展示重点，不要重复角色设定。
- 不要输出 source 字段，不要编造笔记里没有的角色。`

export interface AnalyzeNoteOptions {
  endpoint: OpenAIEndpoint
  model: string
  signal?: AbortSignal
}

/** 把笔记正文和配图交给文本模型，产出可导入的角色卡 JSON。 */
export async function analyzeNote(note: XhsNote, options: AnalyzeNoteOptions): Promise<CharacterImport> {
  if (!options.model.trim()) {
    throw new AppError({ kind: 'validation', message: '请先在「设置」或 .env 配置文本模型' })
  }

  const noteText = [
    `标题：${note.title || '未提供'}`,
    `作者：${note.author || '未提供'}`,
    `正文：${note.desc || '未提供'}`,
    `标签：${note.tags.length > 0 ? note.tags.join('、') : '无'}`,
  ].join('\n')

  const content: ChatContentPart[] = [{ type: 'text', text: `请分析这条笔记，输出角色卡 JSON。\n\n${noteText}` }]
  const images = await Promise.all(note.images.slice(0, 4).map((image) => resizeDataUrl(image, 1024, 0.85)))
  for (const image of images) {
    content.push({ type: 'image_url', image_url: { url: image } })
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content },
  ]

  const result = await chatText(
    options.endpoint,
    {
      model: options.model,
      messages,
      maxTokens: 8000,
      temperature: 0.4,
      extra: { thinking: { type: 'disabled' } },
    },
    // 带图分析的首个 token 可能要等视觉预填充，连接超时放宽到 60 秒。
    { signal: options.signal, connectTimeoutMs: 60_000, idleTimeoutMs: 180_000 },
  )

  if (result.finishReason === 'length') {
    throw new AppError({ kind: 'validation', message: '模型输出被截断，请重试' })
  }

  const raw = result.content.trim()
  if (!raw) {
    throw new AppError({ kind: 'validation', message: '模型没有返回分析结果' })
  }

  let parsed: CharacterImport
  try {
    parsed = parseCharacterImport(raw)
  } catch (cause) {
    throw new AppError({
      kind: 'validation',
      message: `模型返回的 JSON 不可用：${messageOf(cause)}`,
      detail: raw.slice(0, 500),
    })
  }

  return {
    ...parsed,
    sourceImages: note.images.slice(0, 4),
    source: {
      url: note.url,
      title: note.title,
      author: note.author,
    },
  }
}
