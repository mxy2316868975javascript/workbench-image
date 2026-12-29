# Workbench Image

本地优先的 AI 生图工作台。当前支持项目化角色资产、参考图驱动的角色生图、链接拆解与中文图文卡片生成；仍然不做云端、账号和生产环境 relay。

## 当前状态

已包含：

- Vite 7 + React 19 + TypeScript 6 + Tailwind CSS 4
- Zustand：弹窗、toast、模型调用活动
- Hash 路由：`/` 首页、`/characters` 角色卡、`/links` 链接拆解、`/nails` 美甲、`/workflow` 工作流、`*` 404；旧 `/image`、`/lab` 重定向到首页
- 工作流：`/workflow` 是可操作的双格图文工作台：01 内容来源支持贴链接 → 解析原图与两格文案（每格拆「画面简述 + 表情 + 动作 + 手势」：分镜生成参考相邻文案上下文、先语义后道具、禁止通用古董堆砌；自动校验重复分镜/道具过载并修复一次，同时提示手指手势冲突；生成后记录真实提示词与文案/分镜快照，文案或分镜变动会标记图片/封面/发布文案过期并在导出时警告；封面方案支持按当前角色肢体适配后重做封面）→ 选形象（角色卡 / 上传参考图 / 文字描述生成）→ 自动生成 9 平台发布文案（小红书、抖音、快手、视频号、百家号、今日头条中文；TikTok、Facebook、Instagram 英文，含标题候选、正文、封面方案和分层话题标签：核心/精准/方法/系列，可只优化当前平台或全部平台的标签并同步系列标签）→ 勾选图片后批量生成，或对单张「生成这张 / 重做这张」（保留文案与分镜只重画两格）→ gpt-image-2.6 生成单格 → 1080×1408 固定模板合成 → 满版插画 + 统一 56px 吸管体标题（标题直接叠在插画顶部并加浅色细描边/柔光，无独立标题带/标题框；轻微比例差时居中裁掉边缘少量背景铺满固定视口，偏差过大时完整 contain 并告警；默认复古图鉴画风，角色卡自带画风仅在显式开启时覆盖） → 自动 QA → 额外生成 1 张 78px 大标题封面 → 导出全流程交付包（00-cover.png 封面 + 成图、预览、来源分析、QA 报告、文案清单、prompts、publish 9 平台文案（含标签分层与理由）与封面方案、版式参数、manifest）；顶部「新建工作流」与「历史记录」抽屉：新建任务立即保存为「未命名工作流」记录并保留旧任务；历史记录自动保存每次任务的完整快照（文案分镜、形象、发布文案、单格/成图、封面），可重新打开恢复、直接导出或手动删除；页底折叠保留 9 步静态手册、参数总表、提示词模板和常见坑
- React Flow：`/links` 用固定节点图展示链接解析、一键生成、批量生图与导出的 10 个节点
- env 端点：图片、文本的 baseUrl / model 来自 `.env`，页面只读
- OpenAI 兼容客户端：`/chat/completions`、`/images/generations` 与 `/images/edits` 流式、非 SSE 兜底、取消与超时；支持参考图、seed、负向词
- IndexedDB v15：角色卡、角色图片 Blob、每日用量、链接拆解记录与图片 Blob；v6 起会幂等补齐历史库缺失的表和索引，v10 / v12 / v13 删除已下线模块的遗留表和旧索引，v15 删除已下线模块遗留的两张表
- 链接项目化：按平台 + contentId 归档，支持历史切换、改名和重复项目合并；首页显示最近拆解项目
- 角色卡：小红书链接提取、编辑/复制/删除/收藏/归档、封面与参考图、按镜头生图；源图自动作为初始参考图，封面可自动锁定后续镜头
- 角色 IP 设定：人格（性格/语气/身份与世界观/内容边界）、按部位绑定的主色/辅色/点缀、表情与动作槽位（稳定 id + 一句描述 + 可选参考图）；编辑器内可让文本模型一键补全或重写
- 角色一致性：参考图最多 3 张、seed/负向词、视觉模型评分，低于阈值自动重试并保留高分结果
- 角色卡试拍校准：编辑器里点「试拍校准」，按「出图 → 视觉评分 → 按 issues 改卡 → 重拍」循环，最多 4 轮；卡片字段走 legacy 拼接进提示词，评分不达标时改 `face`/`outfit`/`markers`/配色并追加禁改项，最后整卡应用最高分那轮，可一键撤销；无参考图时不开放
- 链接拆解：`/links` 固定 10 节点，读取作品信息、逐图 OCR、内容分析后一键自动完成封面、样图、批量生图和结果预览；运行中可停止并逐项修改
- 生成与校对：封面自动判断首图是否为独立封面（有独立封面时首图作封面，否则保留全部原图并额外生成一张封面，可在封面节点手动切换）；内容页逐张对应原图，样图生成后用视觉模型 OCR 校对；生成图上文字剔除作者署名、账号和水印；封面右下角不加落款且不留底部空白，内容页保留落款；封面与内容页统一暖米白纸底视觉；生成配置可选「封面 3 秒钩子」开关，默认关闭，开启后封面标题/主视觉按前 3 秒反常识、冲突或利益点规则生成；封面「期数」字段可选，默认隐藏但保留原始数据；样图生成后停在样图节点等待确认，点击节点上的「确认样图并继续」后才进入批量生成
- 备份与导出：角色库 ZIP 导入/导出；链接拆解导出小红书发布包 ZIP（`publish/title.txt`、`body.md`、`tags.txt`、`publish.md`、3:4 图片、`result.md/json` 和 `manifest.json`）；发布正文按「加粗标题 + 要点列表」的 Markdown 输出并在交付预览渲染，整段含话题不超过 100 字；交付标签固定取最核心的 4 个；标题与正文不带 `#`/`＃` 话题，话题合并到标签并在发布正文末尾只出现一次
- 用量：图片张数、token 和耗时按天聚合；日志不记提示词正文
- 开发代理：按 `RELAY_TARGET*` 转发 `/api/relay*`，并从 env 注入 Authorization
- Biome 负责 lint、format 和 import 排序

未包含：

- 云端同步、账号、多人协作、生产环境 relay
- 发布到小红书、审核、计费
- 可增删节点或改连线的工作流编排（链接拆解是固定 10 节点流程）
- OpenAI tool calling、页面内端点配置
- 自动化 E2E 测试框架（当前用 Node 纯逻辑测试 + 手工验收）

## 快速开始

要求 Node >= 20.19、pnpm 11。

```bash
pnpm install
pnpm dev
```

打开 <http://127.0.0.1:5173>。`.env` 里配好 `VITE_*` 和 `RELAY_TARGET*` 后，首页会显示当前 env 端点；页面不提供端点编辑。

macOS 上如果 `node` 指向 ChatGPT.app 等自带 Node 的宿主应用，构建可能报 `different Team IDs`。这类 Node 启用了 hardened runtime，会拒绝加载 npm 包里的原生模块。`pnpm dev` / `build` / `preview` 会通过 `scripts/vite-runner.mjs` 自动探测 fnm、nvm、Homebrew 的 Node；仍可用 `NODE_BINARY=/path/to/node pnpm dev` 手动指定。

## 开发代理

`.env` 里的 `RELAY_TARGET*` 会生成同源代理，浏览器直接请求 `/api/relay*` 即可：

| 浏览器路径 | 上游环境变量 | 转发结果 | 注入 Key |
| --- | --- | --- | --- |
| `/api/relay` | `RELAY_TARGET` | `/api/relay/v1/...` → `{RELAY_TARGET}/v1/...` | `VITE_DEFAULT_API_KEY` |
| `/api/relay-text` | `RELAY_TARGET_TEXT` | `/api/relay-text/v1/...` → `{RELAY_TARGET_TEXT}/v1/...` | `VITE_TEXT_API_KEY` |

代理只在 `pnpm dev` 和 `pnpm preview` 生效；Key 只在 Node 侧的 `vite.config.ts` 读取并注入 `Authorization`，不进前端 bundle。上游返回的 SSE 会直接透传，不缓冲。

`RELAY_TARGET*` 末尾带不带 `/v1` 都可以：relay 会去掉重复的 `/v1`，不会拼成 `/v1/v1/...`。OpenCode Zen 这类需要会话头的端点，在 `.env` 设置 `RELAY_TEXT_SESSION`，relay 会把它注入为 `x-opencode-session`。

## 脚本

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 启动开发服务器 |
| `pnpm build` | 类型检查并构建到 `dist/` |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | 只跑 `tsc -b` |
| `pnpm test:workflows` | Node 内置测试；覆盖角色卡、链接拆解和通用 `lib` 的既有测试 |
| `pnpm check` | Biome 检查 |
| `pnpm check:fix` | Biome 检查并自动修复 |
| `pnpm check:text-endpoint` | 打印文本 upstream、模型列表，并发一次最小 chat 请求；`--vision` 或 `--vision-url <链接>` 才额外运行视觉预算矩阵 |
| `pnpm check:secrets` | 扫描源码、脚本和构建产物中的密钥特征 |

`dev`、`build`、`preview` 先运行 `scripts/vite-runner.mjs`：它会跳过无法加载 Rollup 的 Node（例如 ChatGPT.app 自带的 Node），优先使用 fnm / nvm / Homebrew 的版本。

## 端点配置

端点默认在 `.env` 配置，也可以在页面右上角 / 桌面侧栏的「设置」里手动覆盖；页面配置保存在浏览器 IndexedDB，优先于 `.env` 默认值。

| 用途 | 前端可见 | 上游目标 | 代理注入 Key |
| --- | --- | --- | --- |
| 图片 | `VITE_DEFAULT_BASE_URL` / `VITE_DEFAULT_MODEL` | `RELAY_TARGET` | `VITE_DEFAULT_API_KEY` |
| 文本 | `VITE_TEXT_BASE_URL` / `VITE_TEXT_MODEL` | `RELAY_TARGET_TEXT` | `VITE_TEXT_API_KEY` |

- `baseUrl` / `model` 默认由 `vite.config.ts` 的 `define` 注入前端；默认 Key 只在 Node 侧代理里读取，不上前端 bundle。
- 页面「设置」可覆盖图片/文本的 `baseUrl`、`model`、`API Key` 和图片参考图模式，保存在本机 IndexedDB；Key 不写入草稿、导出包或调用日志。弹窗内每个端点都有「测试连接」：文本端点发一次极短对话验证鉴权、模型与 CORS；图片端点用 `/models` 验证连通、鉴权与模型名（不实际生图）。留空 Key 时，同源 `/api/relay*` 仍由 dev/preview 代理注入 `.env` Key；填写 `http(s)://` 绝对地址时由浏览器直连并发送 `Authorization`，需要端点允许 CORS。
- OpenCode Zen 示例：

```env
RELAY_TARGET_TEXT=https://opencode.ai/zen/go
VITE_TEXT_BASE_URL=/api/relay-text/v1
VITE_TEXT_MODEL=deepseek-v4.1-flash
VITE_TEXT_API_KEY=你的-key
RELAY_TEXT_SESSION=workbench-image
```

`RELAY_TARGET_TEXT` 写成 `https://opencode.ai/zen/go/v1` 也可以，relay 会自动去掉重复的 `/v1`。`RELAY_TEXT_SESSION` 是客户端生成的稳定会话 ID，用于 OpenCode Zen 的路由和提示缓存；换一个会话就换一个值。

- 参考图默认按 OpenAI 标准走 multipart `/images/edits`；如果中转只接受 JSON 里的 `image` 数组，在 `.env` 设 `VITE_IMAGE_REF_MODE=generations`。
- 代理在 `pnpm dev` / `pnpm preview` 生效；生产静态部署没有转发，需要自己的 relay 注入 Key，或使用免鉴权端点。
- `.env` 被 gitignore；不要把真实 Key 提交。

## 流式客户端

`src/lib/openai` 不依赖 React。应用内的端点从 `lib/endpoints.ts` 取：默认 `apiKey` 为空，交给代理注入；页面设置填写的 Key 会随运行时端点一起传入请求层：

```ts
import { ENDPOINTS } from '@/lib/endpoints'
import { chatText } from '@/lib/openai'

const result = await chatText(
  { baseUrl: ENDPOINTS.text.baseUrl, apiKey: '' },
  { model: ENDPOINTS.text.model, messages: [{ role: 'user', content: '你好' }] },
)
```

- chat：`streamChat` 逐段产出 `content` / `reasoning` / `usage` / `finish`，`chatText` 返回汇总结果
- images：`streamImage` 产出 `partial` / `completed`，`imageToDataUrl` 生成预览地址
- 端点不支持 SSE 时自动按整段 JSON 解析；用户取消抛 `aborted`，连接超时与流空闲超时抛 `timeout`
- 组件里用 `useImageStream` 管理图片流状态与中止；文本流由调用方直接消费 `streamChat`
- 库本身仍支持显式 `apiKey`，供直连或自己的后端使用

开发/预览时 `/api/relay*` 由 Vite 按 `RELAY_TARGET*` 转发；纯静态部署没有同源代理，端点需自行允许 CORS。

## 角色卡

角色卡通过小红书链接提取或「提示词生图」创建，不提供空白新建表单：链接分析读取分享页和配图，`VITE_TEXT_*` 视觉模型提取字段、画风和镜头；提示词生图则直接选预设或写完整提示词，可挂 1-3 张参考图，生成后一键存成角色卡。

- 链接分析需要 `pnpm dev` 或 `pnpm preview`；`/api/xhs/extract` 只存在于本地服务，静态部署没有，弹窗里保留“手动粘贴分析 JSON”兜底。
- 「提示词生图」入口在角色资产库顶部，和「从链接提取」并列；弹窗里的提示词原样发送，结果可下载或存为角色卡（镜头为 full 模式）。
- `PROMPT_PRESETS` 内置 20 个「专业头像」预设（顾问、主理人、分析师、创意总监、技术/产品负责人、律师、医生、主播等），只做提示词模板，不建角色卡；后续直接在数据数组里增删改。
- 首次打开角色资产库会注入四张内置示例：双马尾、知性顾问、干练主理人、温柔专家，每张只注入一次；封面在 `public/seed/`，提示词在 `PROMPT_PRESETS` 的对应预设里。
- 服务端只放行小红书域名和 `xhscdn.com` 配图，限制重定向、响应体积和超时；Cookie 和 Key 都不进前端。
- JSON 字段：`source`、`character`、`style`、`shots`。`character` 对齐表单字段，`style` 是画风锁定，`shots` 是出图镜头清单（导入最多 9 个，其中一个封面；编辑器另补 3 个三视图槽位，总上限 12）。
- 解析后先确认字段、画风和每张的完整提示词，再逐张流式生成；结果直接作为封面或参考图保存。
- 画风和出图镜头随角色卡持久化；镜头支持完整提示词和旧模板两种模式，旧卡片按 legacy 兼容。
- 每张角色卡打开编辑器时会补正面/侧面/背面三个三视图槽位（`1024x1536`，reference），默认用封面当参考；点「生成三视图」才按需生成，不自动烧额度。
- 参考图上限 8 张，三视图中已生成的图会作为参考资产保存，并在镜头槽位里回显。
- 编辑已保存的角色卡时，出图面板会带出保存过的镜头，可改提示词后逐张重新生成。
- 生图结果优先要求端点返回 `b64_json`；只给 URL 且浏览器无法下载时会明确报错。
- 人格与内容边界不进入图片提示词。
- 色板每项由「主色 / 辅色 / 点缀 + 部位 + hex」组成；旧卡缺角色时按部位名称推断，并在提示词里输出成「主色·头发 #33251f」。
- 表情/动作槽位有稳定 id，改名不变；参考图可上传，也可直接从封面或已有参考图里挑，不额外占用参考图名额。当前只落角色卡数据层，不接剧本引用和槽位生图。
- 「AI 优化」在角色编辑器顶部：默认只补空缺，勾选「覆盖已有内容」后重写四个区块；应用前逐块预览，需要 `VITE_TEXT_*` 文本端点，最多带 3 张封面/参考图。

## 目录

```
src/
  app/          应用壳、路由、全局弹窗与 Provider
  components/   UI primitives
  features/     业务模块：characters、links
  hooks/        React 图片流消费 hook
  pages/        首页与 404
  store/        跨模块的 Zustand store：弹窗、toast、模型调用活动
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、className
  styles/       Tailwind 入口与设计 token
```

依赖方向：`features → components/ui → lib`，`store` 不依赖组件。详见 [docs/architecture.md](docs/architecture.md)。

## 部署

`pnpm build` 输出 `dist/`，可以部署到任意静态托管。Hash 路由不需要服务器 rewrite；代价是 URL 带 `#`。

静态产物没有 `/api/relay*` 代理：带鉴权的端点需要自己的 relay 转发并注入 Key，或改用免鉴权端点。

## 文档

- [架构与扩展约定](docs/architecture.md)
- [图片预览组件用法](docs/image-viewer-usage.md)

### 归档

已完成或仅作历史参考的设计稿：

- [图片预览组件需求文档](docs/archive/image-viewer-requirements.md)（P0/P1 已实现）

## 许可

MIT，见 [LICENSE](LICENSE)。
