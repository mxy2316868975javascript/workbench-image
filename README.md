# Workbench Image

本地优先的 AI 生图工作台。当前支持独立文生图/图生图、项目化角色资产、参考图驱动的角色生图、多角色漫画分镜、拼豆图纸、图文工作台、候选历史、批量导出和项目备份；仍然不做云端、账号和生产环境 relay。

## 当前状态

已包含：

- Vite 7 + React 19 + TypeScript 6 + Tailwind CSS 4
- Zustand：主题、弹窗、toast、模型调用活动
- Hash 路由：`/` 首页、`/characters` 角色卡、`/draw` 独立生图、`/image` 漫画生图、`/perler` 拼豆图纸、`/lab` 创作工作流、`/posts` 图文列表、`/posts/:id` 图文工作台、`/posts/:id/workflow` 只读工作流图、`*` 404
- React Flow：`/lab` 用固定节点图展示解析、整理、角色、分镜和保存进度；`/posts/:id/workflow` 用只读节点图展示图文工序和运行状态
- env 端点：图片、文本的 baseUrl / model 来自 `.env`，页面只读
- OpenAI 兼容客户端：`/chat/completions`、`/images/generations` 与 `/images/edits` 流式、非 SSE 兜底、取消与超时；支持参考图、seed、负向词和局部重绘 mask
- IndexedDB v8：项目、项目草稿、项目图片 Blob、生成历史、队列任务、每日用量、创作台会话快照、图文、内容图片、工作流定义与运行、模板、素材、导出包、QA 记录、拼豆作品/原图和独立生图记录/图片；旧单草稿启动时自动迁移，v6 起会幂等补齐历史库缺失的表和索引
- 项目化：多项目新建/切换/重命名/复制/删除，草稿只存图片 id，首页显示最近项目
- 角色卡：小红书链接提取、编辑/复制/删除/收藏/归档、封面与参考图、按镜头生图；源图自动作为初始参考图，封面可自动锁定后续镜头
- 角色 IP 设定：人格（性格/语气/身份与世界观/内容边界）、按部位绑定的主色/辅色/点缀、表情与动作槽位（稳定 id + 一句描述 + 可选参考图）；编辑器内可让文本模型一键补全或重写
- 角色一致性：参考图最多 3 张、seed/负向词、视觉模型评分，低于阈值自动重试并保留高分结果
- 角色卡试拍校准：编辑器里点「试拍校准」，按「出图 → 视觉评分 → 按 issues 改卡 → 重拍」循环，最多 4 轮；卡片字段走 legacy 拼接进提示词，评分不达标时改 `face`/`outfit`/`markers`/配色并追加禁改项，最后整卡应用最高分那轮，可一键撤销；无参考图时不开放
- 漫画生图：长文→简报→情绪曲线→页面规划→分镜→两格画布；项目角色组、每格出场角色、多角色参考图、完整提示词覆盖
- 独立生图：`/draw` 文生图/参考图图生图，右侧提示词与参数栏、左侧结果画布；支持尺寸/质量/张数、seed、负向词、输出格式/背景；结果和参考图自动存本机历史，最多保留最近 24 组
- 结果续用：当前结果和历史结果都可一键“用作参考图”；历史里点“基于此图”会回填原提示词/参数并把结果作为唯一参考图继续生成
- 拼豆图纸：`/perler` 上传图片→按内容细节推荐 29/40/58 格（16–29 只适合图标/简笔）→取景裁切→固定色板量化→原图/拼豆滑动对比→导出图纸 PNG、用色 CSV、ZIP；面板显示预计工时，作品自动保存在本机并支持回看、改名和删除
- 创作工作流：`/lab` 把小红书链接→图文解析→内容整理→角色确认→分镜生成→保存项目画成 7 个节点，节点显示状态、当前子步骤和 N/M 进度
- 图文工作台：`/posts` 新建图文（标题 + 可选 IP 角色卡），单页两格，剧本/页面规划/画面脚本、候选图、1080×1440 排版、QA、ZIP 导出和只读工作流图
- 生产工具：按页批量生成队列、暂停/停止、生成历史、笔刷蒙版局部重绘、整册 ZIP 导出
- 备份：项目 ZIP 导入/导出（草稿、已选图、角色卡）、角色库 ZIP 导入/导出
- 用量：调用次数、图片张数、token 和耗时按天聚合；日志不记提示词正文
- 开发代理：按 `RELAY_TARGET*` 转发 `/api/relay*`，并从 env 注入 Authorization
- Biome 负责 lint、format 和 import 排序

未包含：

- 云端同步、账号、多人协作、生产环境 relay
- 发布到小红书、审核、计费
- 可增删节点或改连线的工作流编排（`/lab` 是固定 7 节点流程，`/posts/:id/workflow` 是固定 9 节点的只读运行图）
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
| `pnpm test:workflows` | Node 内置测试；覆盖 `src/lib/perler/**`、`src/lib/content/**`、`src/lib/db/contentRepo.test.mjs`、`src/features/workbench/workflow/*.test.mjs`，以及角色卡、漫画、`/lab` 和通用 `lib` 的既有测试 |
| `pnpm check` | Biome 检查 |
| `pnpm check:fix` | Biome 检查并自动修复 |
| `pnpm check:text-endpoint` | 打印文本 upstream、模型列表，并发一次最小 chat 请求 |
| `pnpm check:secrets` | 扫描源码、脚本和构建产物中的密钥特征 |

`dev`、`build`、`preview` 先运行 `scripts/vite-runner.mjs`：它会跳过无法加载 Rollup 的 Node（例如 ChatGPT.app 自带的 Node），优先使用 fnm / nvm / Homebrew 的版本。

## 端点配置

端点只在 `.env` 配置，页面不可编辑。

| 用途 | 前端可见 | 上游目标 | 代理注入 Key |
| --- | --- | --- | --- |
| 图片 | `VITE_DEFAULT_BASE_URL` / `VITE_DEFAULT_MODEL` | `RELAY_TARGET` | `VITE_DEFAULT_API_KEY` |
| 文本 | `VITE_TEXT_BASE_URL` / `VITE_TEXT_MODEL` | `RELAY_TARGET_TEXT` | `VITE_TEXT_API_KEY` |

- `baseUrl` / `model` 由 `vite.config.ts` 的 `define` 注入前端；Key 只在 Node 侧代理里读取，不上前端 bundle。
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

`src/lib/openai` 不依赖 React。应用内的端点从 `lib/endpoints.ts` 取，`apiKey` 留空，交给代理注入：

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
- 画风和出图镜头随角色卡持久化（`schemaVersion 8`）；镜头支持完整提示词和旧模板两种模式，旧卡片按 legacy 兼容。
- 每张角色卡打开编辑器时会补正面/侧面/背面三个三视图槽位（`1024x1536`，reference），默认用封面当参考；点「生成三视图」才按需生成，不自动烧额度。
- 参考图上限 8 张，三视图中已生成的图会作为参考资产保存，并在镜头槽位里回显。
- 编辑已保存的角色卡时，出图面板会带出保存过的镜头，可改提示词后逐张重新生成。
- 生图结果优先要求端点返回 `b64_json`；只给 URL 且浏览器无法下载时会明确报错。
- 人格与内容边界只进入剧本、文案和画面脚本，不进图片提示词；`/posts` 的剧本与画面脚本会带上人格块。
- 色板每项由「主色 / 辅色 / 点缀 + 部位 + hex」组成；旧卡缺角色时按部位名称推断，并在提示词里输出成「主色·头发 #33251f」。
- 表情/动作槽位有稳定 id，改名不变；参考图可上传，也可直接从封面或已有参考图里挑，不额外占用参考图名额。当前只落角色卡数据层，不接剧本引用和槽位生图。
- 「AI 优化」在角色编辑器顶部：默认只补空缺，勾选「覆盖已有内容」后重写四个区块；应用前逐块预览，需要 `VITE_TEXT_*` 文本端点，最多带 3 张封面/参考图。

## 创作工作流

`/lab` 是从小红书图文到分镜项目的入口，用 React Flow 固定流程展示：

1. **来源**：贴链接读取分享页和配图，或直接粘贴文案
2. **图文解析**：视觉模型逐图识别文字、角色和画面
3. **内容整理**：结构整理、断句分类、质量评估
4. **角色确认**：选角色卡或使用解析出的 AI 候选，可跳过
5. **分镜生成**：规划页数与格子，再让文本模型补画面描述
6. **保存项目**：创建项目、写入参考图和草稿、设为当前项目
7. **完成**：停在本页，点「打开漫画工作台」进入 `/image`

- 7 个节点按 4 行阶梯排布，节点固定、连线固定，节点可拖动调整布局；坐标存在 `localStorage`，刷新保留。
- 每个节点有 `未开始/待确认/进行中/已完成/有警告/失败/已跳过` 状态；点节点在右侧看完整子步骤时间线、耗时和 N/M 进度。
- 运行中可停止；停止只中断当前请求，不伪造完成。
- 来源读取是单次本地服务请求，只显示耗时；视觉模型按图逐张上报真实进度。
- 生成成功不会自动跳转，避免错过保存节点和最终状态。
- 当前创作会自动存到本机：链接、文案、角色选择、分镜和节点时间线在刷新或重新打开 `/lab` 后恢复；点「重新开始」才清空。运行中的模型请求不会续跑，刷新时中断的节点会标成失败并提示重新运行。

## 图文工作台

`/posts` 是图文入口，顶部「新建图文」填标题并可选一张 IP 角色卡；创建后进入 `/posts/:id`。默认单页两格（1080×1440，模板 `default-two-panel-v1`），工序固定为 8 步：

| 步骤 | 输入 | 产出 |
| --- | --- | --- |
| 1 选题 | 新建时的标题、角色卡；模板固定默认两格 | 图文草稿；选题在 `script.topic` 里填写 |
| 2 剧本 | 选题 | 钩子、展开、反转、收尾、CTA |
| 3 页面规划 | 剧本 | 1 页两格的任务 |
| 4 画面脚本 | 页面规划 | 每格场景、动作、表情、道具、背景、构图、文字区、负向词、尺寸 |
| 5 画面生成 | 画面脚本 | 每格候选图（默认 2 张，上限 4 张） |
| 6 排版 | 已选画面 + 模板 | 1080×1440 成页 PNG |
| 7 QA | 成页 + 文案 | 自动检查 + 3 项人工自检 |
| 8 导出 | 已通过 QA 的成页 | ZIP 导出包 |

- 顶部「运行」按固定顺序执行，遇到人工节点（剧本、页面规划、画面脚本、画面生成、QA）停下等待确认；再点「运行」继续。底部「运行时间线」显示节点状态、耗时和 N/M，失败节点可单独「重试」。
- 画面候选按格生成；重新生成不会删除旧候选，点「选用」只改当前面板的 `selectedImageId`。
- `/posts/:id/workflow` 是只读工作流图：9 个节点（开始、剧本、页面规划、画面脚本、画面生成、排版、QA、导出、完成）和 8 条边，展示运行状态、当前节点和完成数；节点详情把输出和错误按字段结构化展示，失败节点会保留执行器返回的结构化结果（含 kind/status/detail 等），可单独重试，不能增删节点或改连线。
- QA 自动检查覆盖剧本四段、CTA、标题、标签、正文、授权、格数、画面脚本、每格选图、文字溢出；另有 IP 一致性、版权、平台规范 3 项人工自检。导出弹窗要求先有 QA 记录，高严重级别失败时导出按钮禁用。
- 导出包固定包含 `images/01-page.png` 起的成页 PNG、`title.txt`、`caption.txt`、`tags.txt`、`manifest.json`、`qa.json`，ZIP 名为 `content-YYYYMMDD-HHmm.zip`。
- 当前限制：只做单页两格；工作流图只读；图文和内容图片只存本机 IndexedDB，没有账号、云同步和计费；图片端点未配置时画面生成直接报错，端点返回 466 等非 2xx 时工作台显示失败原因并可重试，不会写成成功。

## 独立生图（/draw）

`/draw` 是不依赖漫画/角色上下文的通用生图页：

- 右侧参数栏：提示词、最多 3 张参考图、尺寸（1024×1024 / 1536×1024 / 1024×1536）、质量、张数（1–4）、负向词、seed、输出格式和背景。
- 左侧结果画布：生成进度、结果网格、灯箱查看和下载；有参考图时自动走 `/images/edits`，否则走 `/images/generations`。
- 生成成功后结果图和参考图写入 IndexedDB 的 `drawGenerations` / `drawImages`，最多保留最近 24 组；历史弹窗支持查看、回填参数（含参考图）、删除和清空。
- 当前结果图可直接“用作参考图”；历史记录点“基于此图”会用第一张结果作参考图，并回填当次提示词、seed 和出图参数，方便连续迭代。
- 刷新后当前请求不会续跑，但已保存的历史仍可回看；端点仍由 `.env` 的 `VITE_DEFAULT_*` 配置。

## 漫画生图工具（/image）

`/image` 把一篇长文拆成五层，再落到两格画布：

1. **内容简报**：核心观点、目标读者、主要情绪、行动建议
2. **情绪曲线**：5–8 个转折，每个转折有 purpose 和一句话摘要
3. **页面规划**：决定做几页，每页关联一个情绪转折
4. **分镜**：每页固定 2 格，写短标题 + 可画的画面描述
5. **画面**：应用把画风、角色卡和场景拼成固定 prompt，图片模型只画无字画面

- 文本模型走 `VITE_TEXT_*`；图片模型走 `VITE_DEFAULT_*`。
- 参考图默认走 multipart `/images/edits`；中转只接受 JSON `image` 数组时设 `VITE_IMAGE_REF_MODE=generations`。
- 图片生成默认连接超时 180 秒、空闲超时 300 秒；如果中转只返回最终 JSON 或候选图较多，可在 `.env` 设 `VITE_IMAGE_CONNECT_TIMEOUT_MS` / `VITE_IMAGE_IDLE_TIMEOUT_MS`（毫秒，最小 30000）。超时只中断当前请求，已完成的候选仍保留；减少候选数或画质可以缩短等待。
- 标题默认站酷快乐体，可切马善政毛笔楷书，或上传 ttf/otf/woff/woff2（≤8MB，只存本机）；`[[ ]]` 标橙色强调。
- 两类内置字体都是 OFL-1.1；字体只在 canvas 叠加，不发给图片模型；导出 1080×1440 PNG。
- 草稿、已选图和上次编辑位置按项目存在本机；返回首页再点「继续创作」会回到上次项目。写入失败会显示横幅并可重试，生成入口同时暂停，避免覆盖未保存内容。
- 候选图生成后立即存 Blob，并先写 running 生成历史、每张图更新一次 imageIds；页面中途关闭后，已落库的候选仍能从历史里找回。落库失败会在该格显示未存档数量并可重试。
- 端点只返回临时 URL 时，会先尝试在浏览器里下载成 Blob 再存；跨域或地址过期会明确报错，并提示中转改用 `b64_json`。
- 设置区的「本机存档」显示持久化状态、浏览器已用配额和本项目图片张数；生成和手动按钮都会请求持久化存储，降低浏览器清理 IndexedDB 的概率。
- 项目角色组支持多个角色，每格勾选出场角色；每个角色最多 2 张参考图，并可为整格额外加 1 张。
- 无文本端点也能手填脚本，或直接进入画布。上游更改后先复核旧分镜；查看画布不等于应用分镜。
- 画布一次渲染一页两格。支持按页批量生成队列、整册 ZIP 导出、笔刷蒙版局部重绘；长文自动拆页还没接。
- 工作流 tab 常驻：切到画布或脚本不会卸载运行中的节点，回来仍能看到进度并停止；运行中禁止切换/复制/删除项目。
- 分镜确认、QA 人工确认和导出完成都按内容 hash 写入草稿；刷新或切项目后仍保留，标题/文案/选图/分镜变化后自动失效。应用分镜前会先弹画布差异，生图前要求先确认分镜。
- 排版节点会真实逐页渲染并编码一次，用于提前暴露缺图、字体和画布问题；发布包导出还要求先在 QA 节点确认。
- 画布批量队列和工作流内页共用同一套批量生图服务：统一场景守卫、停止和失败统计，失败格不会中断其余格；工作流自动选用首张，队列保留候选供手选。
- 项目复制和 ZIP 备份都包含封面图并重映射 id，删除原项目后副本封面仍可用。
- 首页可导出当前项目为 ZIP、导入项目备份；角色库页可导出/导入全部角色卡和图片。

## 目录

```
src/
  app/          应用壳、路由、全局弹窗与 Provider
  components/   UI primitives
  features/     业务模块：characters、comic、draw、lab、perler、workbench
  hooks/        React 图片流消费 hook
  pages/        首页与 404
  store/        跨模块的 Zustand store：主题、弹窗、toast
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、className、content 领域/工作流/渲染/导出
  styles/       Tailwind 入口与设计 token
```

依赖方向：`features → components/ui → lib`，`store` 不依赖组件。详见 [docs/architecture.md](docs/architecture.md)。

## 部署

`pnpm build` 输出 `dist/`，可以部署到任意静态托管。Hash 路由不需要服务器 rewrite；代价是 URL 带 `#`。

静态产物没有 `/api/relay*` 代理：带鉴权的端点需要自己的 relay 转发并注入 Key，或改用免鉴权端点。

## 文档

- [架构与扩展约定](docs/architecture.md)
- [工作流实现方案与交互验收](docs/workflow-interactions.md)
- [图文内容工作台 PRD](docs/prd-content-production.md)
- [图片预览组件用法](docs/image-viewer-usage.md)

### 归档

已完成或仅作历史参考的设计稿：

- [图片预览组件需求文档](docs/archive/image-viewer-requirements.md)（P0/P1 已实现）
- [Dify 式工作流适配分析](docs/archive/workflow-dify-analysis.md)（v0.1 分析稿，工作流已上线）

## 许可

MIT，见 [LICENSE](LICENSE)。
