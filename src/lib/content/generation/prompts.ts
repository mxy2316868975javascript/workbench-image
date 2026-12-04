/** 剧本 / 页面规划 / 画面脚本的提示词。只拼文本，不发请求。 */

import { MAX_CONTENT_PAGES } from '../constants.ts'
import type { ContentPagePlan, ContentScript } from '../types.ts'

export const SCRIPT_SYSTEM_PROMPT = `你是小红书图文内容策划，擅长把选题写成短、准、有钩子的图文脚本。
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀。
所有字段用中文；句子短，能直接放进一张 1080×1440 的图里。`

export const PAGE_PLAN_SYSTEM_PROMPT = `你是图文内容的分页编辑。把剧本拆成页面，每页固定两个画面格。
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀。
页面只承担一个目标，画面任务要具体到“谁、在哪、做什么”。`

export const PANEL_SPEC_SYSTEM_PROMPT = `你是画面脚本师。把每页的两个画面任务写成可执行的生图脚本。
只输出 JSON，不要输出 Markdown 代码块、解释或前后缀。
只描述视觉：主体、动作、表情、道具、背景、构图、光线；不要写对白、文字、水印或分镜网格。`

export interface ScriptPromptInput {
  topic: string
  ipName?: string | null
  ipDescription?: string | null
  style?: string | null
  extra?: string | null
}

export interface ScriptPrompt {
  system: string
  user: string
}

function optionalLine(label: string, value: string | null | undefined): string {
  const text = value?.trim()
  return text ? `${label}：${text}` : ''
}

export function buildScriptPrompt(input: ScriptPromptInput): ScriptPrompt {
  const context = [
    optionalLine('IP 角色', input.ipName),
    optionalLine('角色设定', input.ipDescription),
    optionalLine('画风', input.style),
    optionalLine('额外要求', input.extra),
  ].filter(Boolean)

  const user = `选题：${input.topic.trim() || '（未填写）'}
${context.join('\n')}

输出 JSON：
{
  "topic": "选题，不超过 30 字",
  "hook": "第一句钩子，不超过 20 字，直接戳痛点或好奇",
  "body": "展开，2-3 句，具体场景或例子",
  "turn": "反转或转折，不超过 24 字",
  "ending": "收尾，不超过 26 字，给一个可执行的动作或情绪落点",
  "cta": "行动号召，不超过 16 字"
}
要求：
- 六段都要有内容，不要留空；
- 不要写“首先/其次/最后”这类结构词；
- 不要出现话题标签、表情符号或链接。`

  return { system: SCRIPT_SYSTEM_PROMPT, user }
}

export interface PagePlanPromptInput {
  script: ContentScript
  pageCount?: number
  ipName?: string | null
  templateName?: string | null
}

export function buildPagePlanPrompt(input: PagePlanPromptInput): ScriptPrompt {
  const count = Math.min(MAX_CONTENT_PAGES, Math.max(1, Math.trunc(input.pageCount ?? 1)))
  const context = [optionalLine('IP 角色', input.ipName), optionalLine('模板', input.templateName)].filter(Boolean)

  const user = `把剧本拆成 ${count} 页，每页 2 格。
${context.join('\n')}

剧本：
${JSON.stringify(input.script, null, 2)}

输出 JSON：
{
  "pages": [
    {
      "pageId": "page-1",
      "title": "这一页的主题，不超过 16 字",
      "goal": "这一页要完成什么，不超过 30 字",
      "panelTasks": ["第一格画面任务", "第二格画面任务"]
    }
  ]
}
要求：
- 页数严格为 ${count} 页，pageId 从 page-1 连续编号；
- panelTasks 固定两个元素，分别写清两格的画面任务，不要写对白；
- 每页只完成一个目标，页与页之间要有递进；
- 不要遗漏剧本里的反转和收尾。`

  return { system: PAGE_PLAN_SYSTEM_PROMPT, user }
}

export interface PanelSpecCharacter {
  id: string
  name: string
  description?: string
}

export interface PanelSpecPromptInput {
  script: ContentScript
  plan: ContentPagePlan[]
  ipName?: string | null
  characters?: PanelSpecCharacter[]
  style?: string | null
}

function characterBlock(characters: PanelSpecCharacter[] | undefined): string {
  if (!characters || characters.length === 0) return ''
  const lines = characters.map((item) => {
    const description = item.description?.trim()
    return `- ${item.id}｜${item.name}${description ? `：${description}` : ''}`
  })
  return `可用角色（characterIds 只能填这些 id）：\n${lines.join('\n')}`
}

export function buildPanelSpecPrompt(input: PanelSpecPromptInput): ScriptPrompt {
  const context = [
    optionalLine('IP 主角', input.ipName),
    optionalLine('画风', input.style),
    characterBlock(input.characters),
  ].filter(Boolean)

  const user = `为下面每页写两个画面格脚本。标题和正文会后期叠加在图上，画面里不要出现任何文字。

页面规划：
${JSON.stringify(input.plan, null, 2)}

剧本：
${JSON.stringify(input.script, null, 2)}

${context.join('\n')}

输出 JSON：
{
  "pages": [
    {
      "pageId": "page-1",
      "panels": [
        {
          "role": "hook",
          "scene": "主体+环境，一句话",
          "characterIds": [],
          "action": "人物正在做什么",
          "expression": "表情",
          "props": ["关键道具"],
          "background": "背景细节",
          "composition": "景别与构图，主体居中，上下留裁切余量",
          "textZone": "顶部留出干净留白，供叠加标题",
          "negativePrompt": "本格需要避免的元素"
        }
      ]
    }
  ]
}
要求：
- 每页严格两个 panels，pageId 必须来自页面规划；
- role 只能是 hook / body / turn / ending，第一格用 hook，最后一页第二格用 ending；
- composition 要说明主体位置和留白，方便 1080×1440 两格裁切；
- 画面里不要出现文字、字母、数字、对话气泡、水印、签名、分镜边框；
- 角色外貌以参考图和 IP 设定为准，不要自行改变发型、配色和标志物。`

  return { system: PANEL_SPEC_SYSTEM_PROMPT, user }
}
