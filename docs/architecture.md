# 架构与扩展约定

本文描述 `release` 骨架的分层、依赖方向和后续扩展方式。对应代码位于 `src/`。

## 目标

先建立一个能长期扩展的壳：工具链、样式系统、布局、状态层、路由和 env 端点。业务模块按 feature 逐个接入，不一次性搬运旧实现。

当前不做：云端同步、账号、生产环境 relay、发布到小红书、产品图层、OpenAI tool calling。多项目、队列、历史、批量导出和备份已经接入。

## 运行时分层

```
main.tsx
└─ App
   └─ ErrorBoundary → ImageViewerProvider → RouterProvider（createHashRouter）
      ├─ AboutDialog
      └─ AppShell         AppRail + Outlet + ActivityPanel + StatusBar + ToastViewport
         ├─ HomePage
         ├─ CharactersPage    /characters
         ├─ LinksPage         /links
         ├─ NailsPage         /nails
         ├─ WorkflowPage      /workflow
         └─ NotFoundPage
```

## 目录与依赖方向

```
src/
  app/          壳层：App、路由、布局、Provider、全局弹窗
  components/   components/ui 下的无业务组件
  features/     业务模块，每个模块只通过 index.ts 暴露公共 API
  hooks/        React 流式消费 hooks，不依赖 store
  pages/        不属于具体业务的页面
  store/        跨模块 Zustand store
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、图片与文案工具
  styles/       Tailwind 入口与 CSS 变量
```

依赖规则：

- `lib` 不依赖 React、store 或组件。
- `store` 不依赖 React 组件，只依赖 `lib`。
- `components/ui` 只依赖 `lib`。
- `hooks` 只依赖 React 与 `lib`；不依赖 store，跨 store 的组合由 feature 完成。
- `features/<name>` 可以依赖 `components/ui`、`hooks`、`lib`、`store/appStore`（只做全局弹窗/toast 等 UI 动作）和自己的 store；不直接依赖另一个 feature 的内部文件。
- 端点只从 `lib/endpoints.ts` 读，页面不可配置；不要在组件里直接读 `import.meta.env`。

这些规则目前靠约定，没有自动校验。后续可加 dependency-cruiser 或 Biome 的 import 限制。

## 状态层

使用 Zustand，按领域拆 store：

| store | 位置 | 内容 |
| --- | --- | --- |
| `useAppStore` | `store/appStore.ts` | 当前弹窗、toast 队列 |
| `useActivityStore` | `store/activityStore.ts` | 模型调用日志（内存 50 条）、面板展开态、未读数 |

约定：

- store 只放跨组件状态。只在一个组件内使用的状态留在组件里。
- 异步流程放在 store 的 action 里，组件只触发动作和读状态。
- 派生值用 selector 计算，不额外存一份。
- 两个 store 之间不互相 import；需要协作时由组件或 `lib` 串起来。
- 后续业务量变大时，按 feature 建立独立 store，不要把所有状态塞进 `useAppStore`。

## 模型调用日志

footer 里那条「正在让 X 处理…」来自这条链路：

```
streamChat / streamImage  ──recordActivity──▶  lib/model-activity.ts（监听器集合）
                                                        │ subscribe
                                                        ▼
                                             store/activityStore.ts（环形 50 条）
                                                        │
                                    ActivityPanel（展开列表）+ StatusBar（单行摘要）
```

- 打点在 `lib/openai/chat.ts` 的 `streamChat` 和 `lib/openai/images.ts` 的 `streamImage`。放在生成器层而不是 hooks，因为链接拆解和角色卡的脚本层会直接调用 `chatText`，不经过 hook。
- 只在 6 个里程碑写一行：开始、首字、进度、完成、失败、取消。不逐 token 写。
- 只记任务名（`StreamOptions.logLabel`）、模型、耗时、字数/张数、HTTP 状态。**不记提示词正文**，日志也不落库，刷新即清空。
- 文案集中在 `lib/model-activity.ts` 的 `describeActivity()`，UI 不拼句子。新增调用点时传 `logLabel` 即可。

## 数据层

`lib/db/core.ts` 打开 IndexedDB，当前版本 18：

- `settings`：通用 KV store（无 keyPath，显式 key），保留内置角色 seed 标记等零散设置。
- `characters`：角色卡主记录，keyPath `id`，按 `updatedAt` 建索引。
- `characterImages`：封面、参考图和生成历史图，存 Blob，按 `characterId` 建索引。
- `usageDaily`：按天聚合图片张数、token 和耗时。
- `linkProjects`：链接拆解记录，按 `updatedAt` 建索引。
- `linkImages`：链接拆解的原图与生成图 Blob，按 `draftId` 建索引。
- `nailProjects`：美甲工作台项目与槽位计划，按 `updatedAt` 建索引。
- `nailImages`：美甲源图、AI 生成图和 Canvas 合成图 Blob，按 `projectId` 建索引。
- `nailRecipeHistory`：已用款式指纹账本（存 `NC-` 概念码），keyPath `code`；删除项目不释放，防止后续项目/批次重复款式。
- `redrawProjects`：双格重绘历史记录，存任务草稿完整快照与摘要，按 `updatedAt` 建索引；图片仍复用 `linkImages`（按记录的 `imageDraftId` 关联），删除记录时同一事务清理图片。

v6 起按 `STORE_SPECS` 幂等补齐全部 store 和索引，修复“版本号已到、但表或索引不完整”的历史库。v10 删除已下线的图文、拼豆和独立生图模块遗留的 12 张表，v12 删除漫画与创作模块遗留的 6 张表（`projects`、`projectDrafts`、`comicImages`、`jobs`、`labSessions`、`labSessionImages`），v13 删除只写不读的 `generationHistory` 表并清理旧索引（`characters.by-name`、`characters.by-archived`、`linkImages.by-created`），v14 新增的模块表在 v15 随模块下线一并删除（表名加入 `REMOVED_STORES`）：`upgradeDatabase` 先 `deleteObjectStore`、清理 `REMOVED_INDEXES` 再 `ensureSchema`，`openWithRepair` 也会在检测到遗留表或旧索引时升一版清理，旧表数据不再保留。

端点默认从 env 读，API Key 默认由代理注入；页面「设置」弹窗可把图片/文本端点的 baseUrl、model、API Key 与图片参考图模式保存到 IndexedDB `settings` 表的 `endpoints` 键作为本地覆盖，Key 不进入草稿、导出包或调用日志。角色卡仓储在 `lib/characters/repo.ts`，读取时用 `sanitizeCard` 修复旧记录，写入时卡片与图片在同一个事务提交，删除角色卡会一并清掉图片 Blob。

角色卡镜头使用 `promptMode`（`full` / `legacy`）、`negativePrompt`、`seed`、`view` 和卡片级 `threeViewsInitialized`；`full` 模式把 `prompt` 原样发送，`legacy` 旧卡继续用画风 + 角色卡 + 固定要求拼接，旧记录读取时补默认值。卡片另含 `CharacterPersona`（性格/语气/身份与世界观/内容边界）、`CharacterColor.role`（主色/辅色/点缀）和 `expressions` / `poses` 槽位（稳定 id、一句描述、可选 `imageId`）；表情/动作上传图以 `kind: expression | pose` 和 `assetId` 存在 `characterImages`，复制和备份导入时重映射槽位与镜头参考图 id。每张卡打开编辑器时由 `ensureThreeViewShots` 补正面/侧面/背面三个 `view` 槽位（`1024x1536`、`reference`、full），默认用封面当参考，按需生成；生成的图作为 reference 保存并带上 `shotId/label`，重开后可回显到对应槽位。参考图上限 8，镜头上限 12（导入 JSON 最多 9 + 3 个三视图）。小红书链接由本地 Vite 中间件 `scripts/xhs-extract.mjs` 读取分享页和配图，配图转 data URL 后交给 `VITE_TEXT_*` 多模态模型分析；分析结果里的原图会作为角色编辑器的初始参考图。角色资产库的「提示词生图」弹窗复用 `useShotGeneration` 单张生成，`buildPromptStudioDraft` 把结果整理成 full 镜头（含三视图槽位），生成图作为封面、上传图作为参考图，通过 `characters.save` 一次写入。内置示例「双马尾」「知性顾问」「干练主理人」「温柔专家」「阿团」由 `features/characters/seed.ts` 在首次打开时写入，每个角色有独立 `settings` 标记，只注入一次；封面在 `public/seed/`，提示词在 `PROMPT_PRESETS` 的对应预设里。

角色卡试拍校准在 `lib/characters/calibrate.ts`：`calibrateCharacter` 按「出图 → `scoreImage` 评分 → `repairCard` 改卡 → 重拍」循环，出图、评分、修卡三个外部能力通过 `CalibrateDeps` 注入，测试用假实现覆盖首轮达标、多轮修复、评分不可用和 abort。校准强制用 `buildImagePrompt` 拼 legacy 提示词，因为 `full` 模式直接发 `shot.prompt`，卡片字段不参与出图，改卡就失去意义。`repair.ts` 只改 `face` / `outfit` / `markers` / `species` / `proportion` / `lineStyle` / `palette`，`locks` 只允许追加、不允许改写已有项；`validateDraft` 不检查这几个描述字段的长度，`applyRepair` 统一截到 300 字防止污染提示词。结果整卡应用回编辑器 draft，由用户手动保存，对话框内提供撤销恢复校准前的卡。

角色库备份在 `lib/backup/characters.ts`，导入重名加“副本 N”。

加新表时：

1. 在 `core.ts` 的 `WorkbenchDB` 里声明 store 和索引。
2. 提升 `DB_VERSION`；升级走 `ensureSchema` 幂等补齐，不要按版本分支创建表。
3. 新建对应的 repository 文件，不要在其他地方直接调用 `getDB()`。
4. 读取时做 sanitize，旧记录或缺字段不能阻塞启动。

## 路由

使用 `createHashRouter` + `RouterProvider`，支持 `useBlocker` 拦截站内链接与浏览器后退。原因是静态托管不需要服务器 rewrite；代价是 URL 带 `#`。

当前路由：

| 路径 | 组件 |
| --- | --- |
| `/` | `pages/HomePage.tsx` |
| `/characters` | `features/characters/CharactersPage.tsx` |
| `/links` | `features/links/LinksPage.tsx` |
| `/nails` | `features/nails/NailsPage.tsx` |
| `/workflow` | `pages/WorkflowPage.tsx`（页顶 `features/redraw` 工作台，页底折叠 `pages/workflow/WorkflowGuide.tsx` 手册） |
| `*` | `pages/NotFoundPage.tsx` |

`/workflow` 的双格重绘工作台：左侧 8 步进度时间轴（`lib/redraw/timeline.ts` 按状态派生，`RedrawTimeline` 用过渡填充线并支持点击跳转）；顶部「新建工作流」立即创建独立空白任务并写入 `redrawProjects`（保留角色与风格），01「内容来源」支持贴链接（`draft.urlInput` 实时持久化，解析链接元数据与原图后自动接后续全流程）；解析先由 `ocr.ts` 逐图判定版式并提取全部文本块，再由 `source-copy.ts` 统一转为上下双格：原图双格直接保留，单格补齐下格承接，多格/长图按内容拆成 1 到多组，无图或全无文字时用标题/正文/标签拆解，完全没有文字则报错；`RedrawCopyItem` 记录 `sourceImageIndex / sourceLayout / origin / inferredBottom`，文案索引与来源图索引解耦，重 OCR 单张时按来源图替换并重排索引；链接解析、两格文案与分镜（画面简述 + 表情/动作/手势，`briefs.ts` 参考相邻文案上下文生成、校验重复分镜与道具过载并自动修复一次及肢体适配；`prompt.ts` 将角色表演块置于插画简述之前并声明最高优先级、不照搬参考图默认表情/站姿与按肢体适配手势）；生成快照与过期检测在 `lib/redraw/snapshots.ts`（记录每格/封面真实提示词与发布文案依据，变更后标记过期，导出优先使用快照真实提示词并在 QA/manifest 警告），封面方案支持按角色肢体适配后重做、角色卡/上传/文字形象、9 平台发布文案（`lib/redraw/publish.ts`，国内 6 平台中文、海外 3 平台英文，含标题候选/正文/封面方案与分层话题标签；标签分层、系列标签、原笔记候选与兜底规则在 `lib/redraw/tags.ts`，支持只重写单平台或全部平台标签）、单格与单张生成/重做、固定模板合成、统一 56px 吸管体标题（Workbench Xiguan 500，封面 78px；标题直接叠在满版插画顶部，顶端固定 `topOffset`、左右按墨迹居中，带浅色细描边/柔光，不预留独立标题带或标题框；检测完整真实插画 bbox（排除模型纸带、圆角内框与外边框）并铺满上下格共用的单格视口（轻微比例差时居中裁掉边缘少量背景，偏差超过 8% 时完整 contain 并写入 QA 告警），视口外框由合成层按模板坐标统一绘制；内容/封面提示词要求插画铺满整格、顶部约 20% 保持简洁背景供叠字，不再预留空白标题区；默认使用复古图鉴画风与风格参考图，角色卡自带画风仅在显式开启 `useCharacterStyle` 时覆盖；空白单格拒绝合成）、自动 QA、额外封面图（78px 标题单格版式）、全流程交付包与历史记录。纯逻辑在 `lib/redraw/`（类型/迁移/提示词派生在 `draft.ts`，历史摘要与清洗在 `history.ts`，与当前导出共用的打包逻辑在 `package.ts`），状态在 `features/redraw/useRedrawWorkflow.ts`，图片 Blob 复用 `linkImages`（新任务 `draftId = redraw:<historyId>`，旧草稿迁移时保留原 `draftId` 作为 `imageDraftId`），当前草稿存 `localStorage`，每次任务完整快照存 IndexedDB `redrawProjects`；解析、生成、封面、清空、导出等关键节点自动落库，编辑防抖更新当前记录，顶部「历史记录」抽屉可打开恢复、直接导出或两段确认删除（删除记录同时清理图片，不自动淘汰）；启动时会清理并删除旧版「贴文案」「贴链接提炼」历史任务及其图片。

旧地址 `/image`、`/lab` 保留为到 `/` 的重定向，避免旧书签落到 404。

关于弹窗挂在根布局内。

要换成 `BrowserRouter` 时，需要同时给部署环境补 history fallback（GitHub Pages 需要 404.html 方案）。

## 网络与错误

`lib/http.ts` 的 `readErrorDetail` 从非 2xx 响应里提取可读错误：优先取 OpenAI 兼容的 `error.message`，网关返回 HTML 错误页时只保留标题。请求本身的超时、非 JSON 响应和网络失败由 `lib/openai/transport.ts` 统一处理。

`lib/errors.ts` 定义 `AppError`（kind: network / http / timeout / aborted / storage / validation / unknown）和 `messageOf`。

`lib/endpoints.ts` 暴露 `ENDPOINTS`（image / text 的 baseUrl、model、apiKey）与运行时 store：默认值来自 `vite.config.ts` 的 `__WORKBENCH_ENDPOINTS__` define，页面设置通过 `store/endpointStore.ts` 读取/保存 `lib/db/endpointRepo.ts` 中的 IndexedDB 覆盖。`ENDPOINTS` 用 getter 实时读取 store，非 React 调用点在请求时拿到最新值；React 组件通过 `useEndpoints()` 订阅。

开发/预览时 `vite.config.ts` 读取 `.env` 的 `RELAY_TARGET*` 和 `VITE_*_API_KEY`，把 `/api/relay`、`/api/relay-text` 转发到对应上游，并按前缀截掉本地路径。代理会在 Node 侧给上游请求加 `Authorization`，默认 Key 不进前端 bundle。页面设置填写的 Key 只在浏览器直连 `http(s)://` 绝对地址时发送，端点需允许 CORS；留空 Key 时同源 `/api/relay*` 继续由代理注入。代理只存在于 dev/preview，静态构建没有转发；上游 SSE 直接透传，不缓冲。更长、更具体的路径排在 `/api/relay` 之前，避免被宽前缀吃掉。

### OpenAI 兼容客户端

`lib/openai/` 处理 `/chat/completions`、`/images/generations` 与 `/images/edits` 的流式请求：

| 文件 | 职责 |
| --- | --- |
| `types.ts` | 公共类型：端点、消息、事件、usage、参考图 |
| `sse.ts` | SSE 分帧：chunk 边界、CRLF、多行 data、注释行 |
| `transport.ts` | POST、JSON/multipart 请求体、鉴权头、非 2xx、连接/空闲超时、取消 |
| `chat.ts` | chat 流解析、非 SSE 兜底、`chatText` 汇总 |
| `images.ts` | partial/completed 事件、非 SSE 兜底、参考图 edits/inline、data URL |
| `wire.ts` | 响应 JSON 的类型收窄与小工具 |

约定：

- 端点显式传入 `{ baseUrl, apiKey, headers? }`，不读全局配置，也不依赖 store；应用里 `apiKey` 传空，由代理注入。
- 长连接走 `postEventStream` 或 `postFormStream`，默认 30 秒连接超时、180 秒空闲超时；图片请求默认连接 180 秒、空闲 300 秒（可由 `.env` 覆盖）。
- 用户取消与超时分开：取消抛 `aborted`，连接/空闲超时抛 `timeout`，非 2xx 抛 `http`。
- 端点返回非 SSE（整段 JSON）时按单次结果处理；返回 HTML 网关错误页时只提取标题。
- 值为 `undefined` 的字段不下发；`extra` 最后合并，可覆盖默认请求体。
- 图片有参考图时默认走 multipart `/images/edits`（字段 `image[]`，`input_fidelity=high`）；`referenceMode: 'generations'` 时退回 JSON `image: [dataUrl]`，由 `.env` 的 `VITE_IMAGE_REF_MODE` 控制。

`hooks/useImageStream.ts` 只做状态编排：维护 partial 列表、处理取消与新请求覆盖；不直接读 env 或 store，端点由调用方传入。

业务模块已按这个错误模型接入；后续沿用同一模型，不要在各业务里各自拼错误文案。

### 链接拆解（/links）

`features/links` 是 `/links` 的固定节点工作流，只读取作品信息，不抓评论。流程固定为 11 个中文节点（角色替换为可选分支模式），默认一键全自动：抓取、下载、OCR、分析、封面标题、封面确认、样图生成后在样图节点等待人工确认，确认后继续批量生成和打开预览；角色替换模式启用后跳过内容拆解/封面/样图/批量，直接替换原图并进入预览；只有失败或用户手动停止才中断：

```
链接解析 → 登录平台 → 读取内容 → 清洗归档 → 解析图片 → 角色替换 → 内容拆解 → 封面文案 → 样图 → 批量生成 → 结果预览
```

封面与文案门禁合并展示在 `cover` 节点里（标题选择、封面文字编辑和文案确认都在这个面板，默认不选标题、沿用原标题）。连线由 `workflow/model.ts` 的 `LINK_EDGES` 显式定义（`link→login→content→clean→vision→analyze→cover→sample→batch→preview`），不再有英文分叉节点。

- 顶部工具栏在没有当前项目时显示「一键生成」，已有项目时显示「继续生成 / 重新生成 / 重新开始」；批量节点底部同时提供「继续生成剩余 / 重新生成已选」。新链接调用 `start()` 完成抓取后进入 `autoAdvance()`；已有同链接项目调用 `continueRun()`，按 `nextAutoLinkStep(draft)` 从最早缺失/过期/失败阶段自动继续；`start`、`restart`、`continueRun` 和抓取类 `retry` 共用「抓取 → 等待后台流水线 → 按 `stopSeq`/`runEpoch` 校验后自动推进」链路。命中历史项目的抓取准备先加载原草稿，抓取中途停止/失败不会用空壳覆盖已有记录。批量阶段样图已确认且存在选中未完成（含失败）卡片时直接走 `runBatch()` 续跑一轮，不在 batch wait 空转，成功后再由自动循环打开预览，失败保留现场。`selectedGenerationTargets` / `canContinueGeneration` / `canRegenerateSelection` 统一计算两个入口的可用状态：继续包含选中未完成和新增勾选，重新生成只包含选中且 done/error 的内容页。`regenerateSelected()` 不重生成封面样图，直接调用 `runBatch({ mode: 'regenerate', planIndexes })` 重做快照目标，未勾选与 idle 卡片不动；`runBatch` 启动时统一清空 `previewedAt` 和 `run.preview`。自动循环每轮只执行一个动作并重新读取草稿：`vision → analyze → cover → confirm-analysis → confirm-cover → sample → 停在样图节点等待人工确认 → 点节点确认后继续 batch → preview`，遇到 `sampleCheck.matched === false`、生成失败、旧计划重建失败或用户停止就停在对应节点并保留现场；`autoRunning` 表示整个自动循环运行中，停止后节点面板仍可编辑并单张重生成。旧版 `planVersion < 4` 草稿在自动循环开始前自动执行 `rebuildCardPlans()` 自愈；规划失败不再回退旧版画面计划，直接保留错误停在解析图片节点并将 `planVersion` 保持为 4，避免自动循环重复触发旧计划重建。`finishJob` 在进入下载/OCR 前释放 `runningZh`，运行态由 `pipelineRunning` 表达，否则 `downloadSourceImages` 末尾的 `runVision` 会被自己的锁挡住；停止按钮会在抓取完成后的下载/OCR/分析每个 `await` 点校验 `stopSeq` 与取消信号，停止后不再串接后续阶段，配图下载中断后继续时只补缺失索引再进入 OCR。
- 后端 `scripts/link-extract.mjs` 通过 Vite 中间件提供 `/api/link/jobs`，每个任务起一个 ego-browser 子进程，按 `__LINK_EVENT__` / `__LINK_DATA__` 行协议回传状态和结果。
- 读取内容阶段只取标题、作者、发布时间、互动数、标签和图片 URL；图片不内联进 job 结果，前端通过 `/api/link/image` 本地代理逐张下载（白名单校验 + 重定向落点校验），按需转 data URL，因此张数不设上限。抖音新版页面把全部配图放在流式 RSC 脚本的 `images[].urlList`，抓取优先从 script 文本按原顺序提取并以图片文件 ID 去重，DOM 里已加载的 `naturalWidth>=1000` 图片只作兜底，避免懒加载/虚拟轮播只抓到前两张。
- 原图和生成图都以 Blob 存入 `linkImages`（`kind: 'source' | 'sample' | 'generated'`），草稿只留 URL 和 `imageId`；刷新或从历史打开时由 `loadSourceImages` / `refreshGeneratedImages` 恢复，生成图按 kind 分组避免与原图同序号覆盖。旧版本遗留的 `sample-en` / `generated-en` 记录会在打开项目时清理，读库清洗会丢弃英文相关字段。
- 历史以项目为单位：项目键由 `lib/link/project-key.ts` 计算，优先 `platform + contentId`，没有 contentId 时回退规范化后的 `resolvedUrl` / `url`。「开始」不再预先新建记录，抓取完成时按 contentId 命中已有项目就切到该项目的 id 覆盖，并整批清空旧图；换新链接才新建项目。项目名存 `draft.projectName`，历史列表优先显示项目名，支持手动改名；`dedupeProjects` 在页面挂载时合并同链接的重复项目和空项目。同一槽位的生成图落库前会删除旧记录，重新 OCR 或重新分析会清空生成图但保留原图。
- 清洗归档只做配图去重和元数据整理，不做评论处理。
- 解析图片复用 `lib/noteVision` 的 `parseNoteImages` / `parseNoteStructure`，逐图 OCR 后用 `buildNoteContent` 整理成文案包，结果写 `draft.noteContent`（剥离 dataUrl）；结构化失败时保留 OCR 文字，走内容包兜底。
- 署名与水印分两层处理：文本层在抓取和 OCR 后收集 `draft.authorTerms`，清洗标题、说明文案、标签和所有 OCR 段落；图上不由模型绘制署名，提示词把配置署名和 `authorTerms` 一并列入禁止出现名单。生成后 `verifyImageText` 的 `extra` 行会再过一次 `findForeignAuthorHits` 和 `findSignatureMentions`，命中第三方账号或模型自行画出的配置署名就自动重生成一次（第二次不带参考图），仍命中则样图失败并清空该语言的样图版本，避免旧确认继续放行。文字校验通过后由 `lib/link/image-signature.ts` 只给内容页在最终成图底部完整空白区内垂直居中叠加一次红色粗体落款「原创作者：{generationConfig.signature}」（空配置不叠加、无深色胶囊底；金句卡边框已完成底带时跳过二次填充以免擦掉角花）；封面不叠加落款，预览、单张下载和导出复用同一张内容页带落款图。
- 内容拆解先用规则摘要兜底，配置文本模型后补充 `summary` / `insights`；摘要和观察不出现作者名和账号。
- 封面标题节点（`cover`，与人工确认合并）在内容拆解之后运行：一次文本调用产出 `draft.coverBrief`（3 条标题、`coverLines` 多行封面文字、多主体 `coverVisual`、加粗标题、2-3 条 Markdown 要点、可选收尾、4 个核心发布标签）。输入包含原封面 OCR 文字和画面描述，提示词要求原封面的系列名、期数原样保留，只重写主标题，并禁止模型写「本期 N 条」；三条候选标题和正文都围绕同一个核心事实，避免选中的标题与封面、正文脱节。`mergeCoverLines` 再做代码兜底（默认不选标题且原封面存在中文标题行时，封面主标题改用原封面标题行、不再叠加平台原标题，如用「500个生活冷知识(第四集)」替代「第4集 | 500个生活冷知识第四集。」并保留原封面标题的数量前缀与英文副标 `500 Life Trivia · Volume IV`；封面生图提示词的 `topic` 也只取封面标题行而非 `source.title`，禁止把平台原标题/主题元数据画进封面；旧封面仍把平台原标题放首行时读库自动迁移封面标题、重置封面计划并清空样图版本；`coverPromptRevision`（`cover-title-v5`）升级时读库仅重置旧封面样图与封面计划、清空样图版本/校对/预览时间，保留全部内容页状态与 imageId；读库同时清除旧 `coverBrief`、`coverSource` 与封面计划里的「本期 N 条」，重建封面结构并提示重新确认封面）：封面主标题默认不选候选标题（`selectedTitle: null`），直接沿用原标题；用户手动选择候选后封面主标题才用选中的候选标题，标题的前导条数会被剥掉，同一角色只留一条（原封面优先）；`coverTitleOf` 是交付标题的唯一入口，编辑封面主标题行会同步当前候选标题，主标题行不允许删除；不选标题时交付标题和封面主标题行都沿用原标题。`parseCoverBrief` 要求 `coverLines`、`hook`、`caption`、`tags` 完整（`cta` 可空），模型输出被截断时会抛错让 `chatJson` 提高 token 预算重试；`coverVisual` 允许为空，确认封面时回退到原封面画面描述。生成配置的 `coverHook`（默认关闭）为 true 时，封面提示词追加「3 秒钩子」规则（前 3-6 字抛反常识结论/冲突/利益点/直接问题，禁用标题党套话），切换会清空 `coverBrief`/`coverVersion` 要求重新生成封面建议；关闭时提示词保持原样。封面不再生成「本期 N 条」文案：`stripEpisodeCountLabel` 在解析、合并、手动编辑、读库和确认封面时统一清除该文案；`countEpisodeFacts` 仅保留用于 `sanitizeCandidateTitles` 校准候选标题里的数字；`extractFacts` 从逐图文字和段落里抽出事实行，`groundCoverTitles` 要求每条候选标题与某条事实至少重合 4 个连续字，对不上就丢掉并用反差最强的事实原句补位，`sanitizeCandidateTitles` 再删掉没有依据的「N个」「第N条」。当封面不在 `imageUrls` 里（抖音），`runCover` 会先通过图片代理下载 `coverUrl`，用 `parseLinkCoverImage` 单独 OCR，把结果写进 `coverSource` 并记 `ocrVersion = contentVersion`，同一内容版本不重复调用；小红书封面就是第一张图，不触发额外 OCR。人工选中一条后写 `confirmedCoverVersion`，`coverLines` 可在节点里逐行改、加、删；封面「期数」为可选字段 `includeIssue`，默认 `false` 隐藏 `role=badge` 行但保留在 `coverLines` 中，勾选「显示期数」可恢复，交付/成图统一通过 `visibleCoverLines` 过滤，`coverVersionOf` 纳入 `includeIssue`。`runVision` 在 OCR 完成后先调用 `classifyCoverMode` 判定首图是否为独立封面，再调用 `buildFactCards` 规划金句卡单/双格页面（失败时回退 `buildImagePlans` 旧计划），由 `lib/link/cover-detect.ts` 根据标题、正文和各页 OCR/描述判断首图是否为独立封面，写入 `draft.coverDetection`（`mode: first-image-cover | extra-cover`，记录 `auto/manual`、原因和 `contentVersion`）；平台单独提供的 `coverUrl`（抖音不在 `imageUrls` 中）固定判为 `extra-cover`，保留全部内容页。`confirmCover` 只更新 `role === 'cover'` 的计划，把多行封面文字和主体清单写进封面槽位，并用 `coverStructureOf` 归一为同款金句卡封面结构（`封面金句整页` / `封面金句双格`）；`extra-cover` 且没有原封面时不保存 `coverSource` 快照，也不展示原封面预览和恢复按钮。`loadProject` 的 `migrateCoverDraft` 会为无 `coverDetection` 的旧项目自动补判定：`first-image-cover` 原地补 `role/sourceIndex` 并保留旧样图状态，`extra-cover` 用 `noteContent.images` 重新整理全部内容页、恢复被覆盖的首图、清空封面建议/样图/批量/生成图并提示重新确认；`normalizeCoverPlanStructures` 只按 `role` 归一封面结构。手动切换封面布局走 `applyCoverMode`，会重排计划并清空封面建议、样图和已生成图片；旧数据通过 `getLinkProject` 清洗和 `linkRepo` v2 schema 兼容读取。「恢复原封面」可从快照还原。没有确认封面不允许生成样图。点选一条标题在首次选择时直接确认；已经确认过封面后再换标题只更新选择，需要再点「确认封面」才重置封面样图，避免误清已生成的样图和批量状态。「确认封面」按钮也用于改过封面行之后的重新确认。确认分析不再自动打开预览或隐式触发生成；自动循环按 `nextAutoLinkStep` 显式依次确认并生成样图。
- 工作流画布用 `workflow/canvasGraph.ts` 把节点投影成画布可见字段签名（status/summary/error/progress/运行子步骤/选中态），`useNodesState` 合并时复用未变节点引用并保留 React Flow 的 `measured`；边按 tone+handoff 缓存，流式 `substeps.detail` 变化不再触发节点重新测量、`visibility: hidden` 或边 SVG 重建。`fitView` 只在首次初始化时执行一次，容器尺寸/状态栏变化不重置用户缩放；画布选中态唯一由 store 的 `selected` 驱动，关闭 React Flow 内部选中/删除/多选与边焦点，节点卡与缩略图点击、卡片 Enter/Space 键盘操作统一回写 store，程序化选中在节点超出视野时只平移不改缩放；自动推进期间用户手动选中的节点不会被步骤切换覆盖。损害性操作统一走 3 秒二次确认：顶部重新开始/新建、检查器重新开始/新建导入；运行状态下 URL 输入、样式预设、历史菜单和生成入口统一按 `busy` 禁用。
- 计划索引语义：`LinkImagePlan.index` 是输出槽位序号（封面固定 0），`role` 区分 `cover/page`，`sourceIndex` 指向 `source.imageUrls`；`lib/link/plan-layout.ts` 的 `layoutPlansForCoverMode` 负责两种布局：`first-image-cover` 用首图作封面（输出 N 张，内容页保持原序号），`extra-cover` 额外增加封面槽位（输出 N+1 张，所有原图顺延为内容页）。样图固定取 `coverPlanOf(plans)`，按角色走封面版式与封面参考开关；内容页参考图取 `plan.sourceIndex` 对应原图，合成封面不带参考。中文链路允许在样图确认前对任意一张内容页单张生成看效果（`canGenerateSingleImage`：内容已确认且封面已确认）；单张只改 `status/imageId/error/stopped`，不进 `sampleVersion` 哈希，也不改写 `run.batch` 进度或把批量节点标成运行中；批量要求有效样图确认（`hasValidSampleConfirmation`：文案/封面已确认、样图存在、`confirmedSampleVersion === sampleVersion === computeSampleVersion`），`unfinishedDeliveryTargets` 只返回未完成、失败或已停止的已选卡片，已完成且有效的页会被跳过。
- 所有 LLM 调用都有真实进度：`chatJson` 的 `onProgress` 通过流式 delta 上报首 token、已接收字符数和耗时，驱动 OCR、结构整理、内容分析和生成计划的子步骤；不伪造 `done/total`。
- 样图/批量生成只保留中文单链路：`sampleVersion` / `confirmedSampleVersion` 是唯一的样图版本链；`confirmSample` 要求封面已确认、存在样图且版本一致。`autoAdvance` 只在 `sampleCheck.matched === true` 且版本一致时仍停在样图节点等待人工确认，不再自动确认样图；样图节点卡显示「确认样图并继续」按钮，点击后 `confirmSample()` 并调用 `continueRun()` 自动继续批量生成。批量生成校验 `canGenerateSingleImage`、`isCoverConfirmed` 与 `hasValidSampleConfirmation`，只处理 `role === 'page'` 且 `deliverySelected !== false` 的勾选交付计划（默认前 3 张，最多 17 张；读库清洗与 `runBatch` 同样校验上限），封面固定走样图链路；未勾选卡片保留在列表里但保持 idle，不参与批量进度/失败判定。单张生成未勾选卡片会被拒绝，且批量/任意单张运行中通过 `batchRunning`、`activeImageTasks` 锁定单张按钮、交付复选框、封面文案与画风/落款/参考图配置；勾选变化、批量或单张开始都会清空 `previewedAt`。`runImageTask` 为每张图维护独立 `AbortController`、独立 partial 和状态落库，成功清空 `error/stopped`，失败写 `plan.error`，取消/停止保留可继续的 `idle/stopped` 状态；批量用 2 个 worker 并发调 `runImageTask`，每张都能单独「停止这张」，停掉一张不中断余下队列。`runBatch` 开始时快照 `sampleVersion` 与目标索引，每个任务执行前复核仍勾选、仍未完成、版本未变且不在其他任务中；结束返回 `{ aborted, targets, done, failed, stopped }`，有失败时 `run.batch` 为 error 并持久化失败数量与首条原因，用户停止为 aborted（节点按可继续展示），成功为 done 且保留本轮进度。`continueRun` 与 `regenerateSelected` 在异步起点捕获 `stopSeq`，每次 `await` 后确认未被停止，停止后不再调用 `autoAdvance`/`runBatch`/`confirmSample`；`stopImage` 也会递增 `stopSeq` 打断自动续跑，让未完成页保持可继续。用户停止整批后，下次「继续生成剩余」只补未完成/失败/已停止的已选卡片，已完成的有效图不重做。编辑封面文案/标题、恢复原封面、切换封面版式与确认封面只重置封面计划、清空 `sampleVersion/confirmedSampleVersion/sampleCheck/previewedAt` 并清理封面生成图，保留已完成内容页的计划状态与生成图；修改生成配置仍重置全部计划。已确认封面后再换候选标题只更新选择与提示，点「确认封面」后才重置封面样图与封面计划，切回原标题可恢复原有效状态。`updateGenerationConfig` 即使尚未生成样图也会重置旧单张结果。`regenerateSelected` 只重做已选且已完成/失败的内容卡片，要求有效样图确认，不再自动重生成或自动确认封面样图。角色替换模式按原图顺序最多前 18 张（封面 + 17 张内容页）标记 `deliverySelected` 参与交付/预览/导出，其余仍完成替换但不交付，面板与导出状态展示上限。批量收尾把残留 `generating` 恢复为可继续的 `idle` 并 `persistDraft`，API 读库也会把异常 persisted `generating` 清洗成 `idle`。
- 英文模块（`translate.ts` / `translate-parse.ts`、`enImagePlan`、`translation`、英文样图/批量/预览节点与英文交付）已彻底删除；`LinkDraft` 与 `linkImages` 只保留中文数据，旧数据中的英文字段读库时忽略，旧英文 Blob 在加载项目时删除。
- 运行态统一为 `runningZh` / `pipelineRunning` / `autoRunning` / `restoring`：抓取、OCR、分析、自动循环和生图互斥保护，`persistDraft` 写入前读取最新 `get().draft`，避免并发用旧快照覆盖状态。
- 生成图上文字会剔除第三方作者署名、账号、水印行（`lib/link/author-filter.ts`）以及话题标签/栏目条等噪声行，提示词逐行用「」列出文字并要求逐字一致、禁止增删，负面约束会带上 `authorTerms` 与配置署名，模型不得自行绘制任何署名、账号或水印；封面默认用 `generationConfig.coverUseReference` 带原封面参考图，内容页仍看 `useReference`。生成规格统一为小红书 3:4（1080x1440）：默认 `generationConfig.size` 为 `1080x1440`，图片接口按兼容的竖版 3:4 尺寸 `1152x1536` 请求（与输出同比例）。金句卡内容页提示词要求左右不留空白、标题位于每格顶部安全区、插画主体与道具位于画面中部偏上且距面板底边留约 12%-15% 空白；封面不预留落款带或底部空白，插画可延伸到底部基础安全边距；`lib/link/quote-card-frame.ts` 的 `quoteCardImageTiles` 按面板满版 cover 铺满，不使用纸色留白、模糊或镜像补边；垂直方向不再居中裁剪，而是用 `detectContentTop` 把首个内容行（标题首行）对齐到面板安全线，上方空白多时只裁顶部空白、标题靠顶时只向下平移，溢出只从面板底部裁掉，保证标题文字完整且左右铺满；双格按源图 50% 拆成上下两个独立源切片分别绘制到各自圆角面板；绘制下格前检测下半区浅色背景起始位置，若上格插画越过 50% 中缝则从该背景起始行裁掉残条，避免上格画面漏进下格标题区；金句卡内容页生成后 `applyQuoteCardFrame` 先铺白底，再裁剪绘制圆角面板，最后叠加单条深墨色细边框、两枚压在圆角边框线上的放大蓝色角花和覆盖面板下方完整空白区的浅色落款带（无蓝色双线/胶带；落款带区域从下方面板底边到画布底部，落款在其中垂直居中）；封面调用同一框架时传 `includeFooter:false`，不绘制落款带、面板延伸到画布底部基础边距并移除落款署名。提示词规定统一暖米白纸底（与程序 `#f7f1e6` 观感一致，极淡纸纹，标题区与插画区同纸底）；封面默认采用参考图风格（纯插画底图：暖米白纸底、粗黑闭合轮廓线的手绘扁平暖色插画、高密度多人物/多场景/放大前景道具拼贴；画面任何位置不得出现文字、字母、数字、伪文字、书法字、标题、标签、招牌、印章或签名，顶部保留干净暖米白标题留白区，主标题由程序后期叠加），用户自定义 `generationConfig.styleNote` 可覆盖画风细节但保留版式框架与无文字硬约束；标题采用厚重醒目的毛笔书法/行楷风格（主标题以浓墨黑为主，关键词或数字可用朱红/暖红强调，黑红比例由主题自由决定；笔画粗壮饱满、结构完整、字字清晰可辨，避免夸张枯笔/断笔/草书连笔和粘连，并设置最小可读字号）、标题文字始终位于最上层且与插画严格分区（顶部 30%-35% 为干净标题区，人物、头发、手、服饰、道具、植物、背景纹理和装饰不得进入标题区或遮挡任何标题笔画，冲突时缩小/下移插画主体）、标题第一行必须距画布顶部至少 12% 高度（封面多行标题也不能在 4%-6% 处起排）、标题字号上限为成图宽度约 4%-5.5%（1080px 约 43-59px；单行不超过 5.5%、两行不超过 4.5%、三行不超过 3.5%，最低约 3.5%/38px）和宽度上限、分界留白和每格顶部标题区+下方插画区；金句卡提示词还会逐格把画面描述拆成「必画场景元素」清单（按逗号、顿号、和/与等拆分），在文字规则前设画面内容规则、末尾设最高优先级画面最终核对，要求每格所有主体、动作、道具清楚可见且桌面/道具距面板底边留约 12% 空白；颜色限制只作用于标题文字（插画里的红辣椒、红色衣物、晚霞等按描述正常上色），画风词不得成为省略主体或道具的理由，默认手绘风强调完整叙事构图、人物与关键道具齐全；单格整页与上下双格可任意混排；事实抽取保留 textBlock 边界：同一图片检测到至少 2 条列表项时进入编号模式，只保留编号事实（含同块/紧邻真实续行），去掉编号前缀即使后接数字（如 `49.2015年…`），并丢弃该页其余标签、英文、占位符、数值等 OCR 噪声；非编号页保留完整句并按噪声规则过滤，合并同一标题的连续折行，同一标题保持完整主句原文。规划模型按「一格一个完整标题」输出每格单条 factId 与 1-3 行语义分行，每格 illustration 要求人物与主体安排在标题区下方、画面中部偏上，底部预留约 15% 高度空白且关键道具不贴底边；标题以原文事实为唯一来源：模型返回的 lines 只有拼接后（忽略空白）逐字等于候选事实原文且单行校验通过时才采用，任何改写、漏字、多字、标点错位或行数/长度不合规都不报错，改为直接用 `wrapTitleLines` 按原文确定性均衡重排成 1-3 行（单行 ≤14 字、行首非标点、行尾非句末标点、不拆数字/量词/英文词）并断言重排无损，`buildCardDraft` 再校验每格标题与原文一致；固定 10 字折行只作清理兜底。旧版非金句卡布局仍走 `lib/image-data.ts` 的 `fitImageDataUrlToSize` 等比适配+模糊补边路径；`LinkImageGrid` 用 `object-contain` 展示 partial 与生成图，避免生成中缩略图被 `object-cover` 视觉裁切。旧项目保存的 `1024x1536` 在读取清洗时迁移为 `1080x1440`，清空旧样图/生成图状态并提示重新生成。封面统一走通用拆解重绘链路：`lib/link/cover-deconstruct.ts` 借鉴 image-prompt-reverse 方法论（12 维分析、内容骨架与画风指纹解耦、10 维画风指纹、3-5 个视觉锚点、证据纪律与冲突消解）把原封面拆成 `CoverSpec`（analysis、visualAnchors、content/characters/elements、style.fingerprint、typographyNotes、版式坐标和全部文字行），原图只在此步识图、不进入生图；提示词按「视觉锚点→内容骨架→画风指纹→版式文字」拼装；`lib/link/cover-director.ts` 按角色职能与题材用 seed 随机生成新人物的外貌/服饰/配色并保留原道具、吉祥物和姿态，同时生成逐分区提示与「细节密度不低于原图、元素更丰富」的升级目标；`lib/link/cover-guide.ts` 用 canvas 画出非原图的版式骨架图（分区/人物站位/元素框，不再给文字画留白框），作为唯一生图参考锁定版式，并在最终插画上程序只叠加主标题（不再让图片模型写中文）；`lib/link/cover-layout.ts` 在生成前只保留主标题做去重、主标题纵向顺排和文字/人物碰撞预检，副标题已在类型、解析、UI、持久化与交付层全局移除，系列/期数等数据可兼容保留但不进入封面视觉；`lib/link/cover-design.ts` 为封面提供保留原图构图的设计系统（hero/feature/preserve 模板、统一 design tokens、标题层级与人物槽位几何），所有封面都走单张完整插画生成，不提供星盘图鉴/环形槽位/角色标签卡片/题签/角章路径；`lib/link/cover-generate.ts` 在生图前用 `buildCoverVisualSpec` 过滤出只含主标题的视觉规格、收集全部封面文案作为禁用词，用 `stripCoverCopy` 清洗拆解字段、`typographyNotes` 与政策重试补充文案，直接以「默认画风 + 逐分区提示 + 骨架图」单次重绘；`lib/link/cover-audit.ts` 对照清单做元素/清晰度/文字污染审核，任何可辨认文字、标题原文或缺失元素都写入 `missing`，审核异常或重试一次仍不通过直接抛校验错误（fail-closed），不再继续叠字，通过后由 `lib/link/cover-guide.ts` 的 `composeCoverImage` 只合成主标题；封面草稿保存 `coverSpec`/`coverCastSeed` 以支持复现与重新随机人物，读库时丢弃旧 `subtitle` 行并把旧封面计划 `textLines` 清洗为只保留主标题；未拆解到原图或无原封面的旧项目仍回退旧封面链路，旧兜底封面提示词也只绘制主标题。封面参考图只用于识别主体/主题信息，`input_fidelity` 使用 `low`，提示词要求重新设计构图、镜头、场景、背景、配色和装饰；内容页按 `LinkImagePlan.structure`（`layout` / `panels` / `textPlacement`）锁定分格数量、文字位置和阅读顺序，`illustration` 只描述表面重绘（背景、配色、光影、道具、材质、表情），不能用构图变化破坏版式。`buildImagePlans` 要求模型把 `textLines` 输出成 `{panel, text}` 对象数组，`textLineIndexes` 和每行归属由 `parsePageContent` 派生；旧格式的字符串行和 `textLineIndexes` 做作者过滤后的重映射、去重和补齐兜底，只有版式骨架缺失/分格数不一致才触发重试；输出仍包含所有页并参与样图版本 hash。没有 `structure` 的旧计划会由 `ensureImagePlans` 用已有 OCR 自动重建，并在批量/单张生成前被拦截。`coverVisual` 也要求新的画面安排而不是复述原封面。图片生成遇到上游 HTTP 400 内容政策拦截时，由 `lib/link/policy-retry.ts` 与 `lib/link/generate.ts` 的 `optimizeLinkImagePrompt` 自动调用文本模型只改写主题、画面描述和画风说明，逐字保留图上文字行、版式结构锁、署名、尺寸规格、作者过滤和负面约束；优化后原参考图配置重试一次，若仍是内容政策 400 且原请求带参考图，再去掉参考图重试一次，最多 3 次图片调用。优化结果只用于当次生成，不写回草稿或改变 `sampleVersion`；优化失败也记录原因并走参考图回退，最终仍失败才把该图计划标成 `error` 并返回包含原始上游错误的提示。画风由 `generationConfig.styleNote` 控制，`lib/link/style-presets.ts` 提供手绘插画、复古科普手绘、日系漫画、扁平矢量、写实摄影、3D 黏土、国风治愈水彩等明确的正负向预设，生成配置面板可一键写入并继续自定义；`vintage-science`（复古科普手绘）精确命中时保留粗黑闭合轮廓线稿 + 彩铅/淡彩平涂、复古低饱和暖色调、主体与 2-4 个主题相关无文字小物件成组拼贴，明确禁止水彩晕染、写实毛发、3D 与霓虹高饱和色，同时保持统一暖米白纸底、分格/标题区/结构锁/边框角花落款不变，不改成多格条漫；空值时使用加严后的默认手绘插画描述，提示词追加“画风一致性”约束，避免模型自行滑向水彩/彩铅儿童绘本风。
- 样图生成前会先做一次文字和水印校验，通过后才叠加红色落款并落库；`lib/link/verify.ts` 用视觉模型 OCR 生成图并与预期文字比对，写入 `draft.sampleCheck`；`text-compare.ts` 按归一化字符池判断，能容忍 OCR 拆行、并行和图中 logo 文字，校对只比较正文文字行，程序叠加的落款不参与 OCR；模型若在图中自行画出配置署名会被 `findSignatureMentions` 识别并重试。生图提示词会写明必须画出的文字总行数并要求逐行全部出现；封面和内容页若出现缺行或错字，会先去掉参考图自动重绘一次，仍不通过则保留结果并标记“需检查”。`sampleVersionOf` 的哈希纳入 `LINK_IMAGE_RENDER_REVISION`（`quote-card-mix-v14`），渲染链路升级后旧样图确认失效；重新生成样图时若检测到旧样图版本失效，会重置内容卡片完成状态和生成图引用，避免批量复用旧版式图；编辑封面/配置/版式或确认封面时的失效由统一重置逻辑处理，不依赖空 `sampleVersion` 判断过期。`linkImagePlan.error` 与 `stopped` 会随计划落库并在读库清洗时保留，刷新后失败页仍显示原因、已停止页仍可继续。
- 最终交付物由 `lib/link/preview.ts` 的 `buildDelivery(draft)` 派生：标题和标签优先取 `coverBrief`（标题走 `coverTitleOf`，与选中的封面主标题一致），正文优先用 `coverBrief.caption`（为空时回退 `noteContent.segments`，再回退 `caption.cleaned`），`coverLines`、`hook` / `cta` 一并输出（`coverLines` 交付时走 `visibleCoverLines` 过滤默认隐藏的期数行）。`delivery.publish` 由 `lib/link/publish-spec.ts` 的 `buildLinkPublish` 统一生成小红书发布载荷：标题 ≤20 字、封面建议生成的发布正文按「**加粗标题** + 要点列表 + 可选收尾」的 Markdown 输出且整段含话题目标 ≤100 字（平台上限 1000 字）、图片 ≤18 张，超限时按段落/字符截断并写入 `warnings`，图片超限写入 `errors`；`buildMarkdown` / `buildJson` 只输出中文「小红书发布文案」区块，JSON 仍保留 `author` 等溯源字段。标题候选解析限制 20 字；标签统一去 `#`/去空白/去重，交付产物固定保留最核心的 4 个（平台上限仍 10 个）：封面建议取模型按核心度排序的前 4 个，无建议时由 `pickCoreTags` 按标题命中 +3、原标签 +2、正文出现次数 +1（封顶 3）评分取前 4。标题、hook、段落、CTA 和封面行中的 `#`/`＃` 话题由 `publish-spec.ts` 的 `splitTitleAndTags` / `stripHashtags` / `mergeXhsTags` / `cleanLinkSource` 在抓取、读库清洗、封面建议解析和交付派生时统一剥离并合并进 `tags`；`buildLinkPublish` 只在 `bodyWithTags` 末尾追加一次标签行，标题和正文本身不带话题，20 字计数与截断在剥离话题之后进行。旧数据通过 `linkRepo.sanitizeSource` / `sanitizeCoverBrief` 读库时自动修复，英文字段在读库时丢弃。内容计划在 `planVersion=4` 时改为金句卡单/双格混排：`lib/link/fact-cards.ts` 从 `noteContent.images[].textBlocks`（缺失时回退 segments/caption）按原图边界抽取带来源的原文金句，规划模型输出 `pages`，每页 `single`（1 个 panel，整页单格）或 `double`（2 个 panel，上下双格）可任意混排，单格可以出现在任意位置；每个 panel 用 `factId` 只引用一条完整的原文事实，并给出 `lines` 1-3 行语义分行；全部事实按原顺序恰好出现一次且拼接不改字；同一标题的多行折行在抽取阶段合并为一条候选，两条独立语句只能拆成不同格，长句或需要完整大场景的可独立成页；每格来源记在 `LinkPageStructure.panels[].source`，`panels[].content` 是该格画面描述，`textLineIndexes` 指向 `plan.textLines`。规划不限制事实总数，默认勾选前 3 张内容卡片参与交付（`XHS_DEFAULT_CONTENT_CARDS`），批量生成、预览和导出只包含封面与勾选卡片，用户可在批量节点逐张勾选/取消，最多选 17 张（`XHS_CONTENT_CARD_MAX`）；导出包按选中顺序重编号为 `01-cover.*`、`02-page-01.*`……金句卡提示词按 `金句整页`/`金句上下双格` 分别锁定标题区、插画区与安全边距，每格给出逐字文字行与画面描述；多来源卡片会按 `planSourceIndexes` 传最多两张参考图并在 prompt 中对应各格来源。封面版式由 `draft.coverLayout` 控制，默认 `independent`，可选 `two-panel`，两者都套用同款金句卡视觉模板（封面金句整页 / 封面金句双格），仍只输出 1 张封面；`coverVersionOf` 纳入版式，切换只重置封面计划和样图确认。内容卡全局版式由 `draft.contentLayout` 控制，默认 `follow`（严格按解析出的 single/double 原样出图，不改格数），可选 `single`（全部整页单格）或 `double`（优先上下双格，事实总数为奇数时最后一页单格）；`buildFactCards` 的规划提示词与 `parseFactCards` 校验按该模式约束，`sampleVersionOf` 纳入非默认版式，样图节点提供三选按钮；切换会重排内容卡计划并清空样图确认与已生成内容图。默认不选标题时，原标题即使以「第N集 |」开头也作为标题行保留，不被栏目噪声过滤丢弃；标题末尾短行（≤4 字）或出现拆开数字/量词/后续名词的断行（如「十万发 / 子弹」）时会自动均衡重排，重排优先避开数字、量词与名词边界；旧 `planVersion<4` 草稿保持可读，一键自动生成前会自动执行 `rebuildCardPlans()` 重新抽取、规划金句卡并清理旧样图/生成图；导出仍使用 `01-cover.*`、`02-page-01.*` 连续命名，`manifest.json` 升为 version 5 并在图片项附带 `layout`、`panelCount`、`panels` 与来源元数据。
- 结果预览的「导出 ZIP」由 `features/links/exportPackage.ts` 组装中文单套交付：`publish/title.txt`、`publish/body.md`、`publish/tags.txt`、`publish/publish.md`，图片按输出槽位命名为 `images/01-cover.*`、`02-page-01.*`，另有 `result.md/json` 和 `manifest.json`；实际扩展名按 MIME 统一，Markdown/JSON/manifest 中的文件名保持一致。manifest v5 带 `targetPlatform: xiaohongshu`、`spec`、`publish` 计数/校验、`imageFiles`（含 `layout`/`panelCount`/`panels`）和缺失图信息；缺图记为 `missing` 并在 toast 提示，发布硬错误（如图片 >18）会阻止导出。预览与导出口径统一由 `deliveryExportState` 计算（封面 + 已勾选交付卡片，不含未勾选已完成图）：弹窗显示已选交付生成数/总数，`generating` 单独显示「生成中」，导出 ZIP 仅在全部已选图片完成且无进行中任务时可用，`exportPackage` 也拦截未完成计划；批量节点显示已选交付总进度与本轮进度，预览节点不再无条件显示「结果已经备好」。
- 时间展示统一由 `src/lib/date-time.ts` 处理：详情/元信息用本地时区 24 小时制 `YYYY/MM/DD HH:mm:ss`，列表/历史用 `MM-DD HH:mm`，日期-only 用 `YYYY/MM/DD`，非法非空值显示 `—`；`contentVersion` / `analysisVersion` / `confirmedVersion` / `noteVisionVersion` 常存 ISO 快照时间，展示时用 `formatVersionStamp` 格式化，而 `coverVersion` / `sampleVersion` 等 hash 版本原样保留。存储值和比较逻辑保持原样；Markdown 发布说明使用本地可读时间，JSON / manifest 仍保留原始 ISO。
- `analysisVersion === contentVersion` 才允许人工确认，重新抓取会让已有分析和确认失效并清空旧样图/生成图；生成配置变化会重置样图确认。

### 美甲工作台（/nails）

`features/nails` 是本地单用户的美甲垂直工作台，支持两种模式：

- **上新图包（listing）**：上传 1-3 张穿戴甲设计图可选，默认 9 张计划：白底主图、全套平铺图（10 片两排）、手模佩戴图、生活场景图、细节特写图、双光线对比图（左右分屏展示光变）、尺寸/甲型卡、粘贴步骤卡和包装配件清单卡（Canvas 绘制 5 项标准清单：10 nails / 24 adhesive tabs / 1 mini nail file / 1 cuticle stick / 1 storage box）；可选附加品牌包装卡变第 10 张。卡片文字由 Canvas 绘制，只把照片类画面交给图片模型；不上传设计图时按规格文字生成概念款，先生成 hero 作为后续槽位的参考图保持款式一致。
- **定制预览（preview）**：手部照片与设计参考图均可选，生成整手佩戴预览、局部特写预览和定制规格卡。有手部照片时作为第一张参考图只修改指甲区域；不上传时生成通用手模预览或按规格文字起稿。

所有产出内容固定为英文：提示词模板、LLM 构思的设计概念与逐指细节、规格字段、上架文案、Canvas 合成卡与导出 manifest/spec/listing/batch 均为英文；界面标签保持中文，用户手动改填的中文原样保留。没有参考图时使用纯描述式英文提示词，不出现 "reference image" 等字样，避免图片模型追问上传参考图；上传设计图或先成功生成 hero 后，后续槽位再走带参考图的编辑提示词。

`lib/nail/` 存放不依赖 React 的纯逻辑：`presets.ts` 平台/规格/槽位定义（UI 中文标签 + 英文输出标签），`plan.ts` 槽位计划与尺寸，`prompt.ts` 全英文参考图角色（design/hand 可全为空的纯文字生图）、逐指概念块与硬约束，`concept.ts` LLM 构思概念（单款/批量 JSON 解析、五指定序校验、英文默认值映射与 `NC-` 唯一指纹），`batch.ts` 批次分组与批量草稿构建，`generate.ts` 复用 `lib/openai/images.ts` 的 `streamImage`，`compose.ts` 与 `layout.ts` 负责全英文 Canvas 合成卡，`analyze.ts` 调用视觉模型输出英文款式分析与文案，`export-package.ts` 生成 manifest/spec/listing 文案与批次清单。状态在 `features/nails/useNailWorkflow.ts`：「新建项目」先调用文本模型构思一款并回填表单默认值再建项目；「新建批次」一次由 LLM 独立构思 3/5/10 款不同英文设计，每款作为独立子项目保存并锁款出完整槽位图，批次内与本地历史通过 `nailRecipeHistory` 去重；失败时不落半成品草稿。批量生成沿用 2 worker、独立 AbortController 和 runEpoch 守卫，可「生成整批」并「导出整批」。导出由 `features/nails/exportPackage.ts` 打成 ZIP（单款为 `listing/` 或 `preview/` + `manifest.json` + `spec.json`，listing 额外带 `listing.md`；整批按 `01-款式名/` 子目录分款并附根目录 `batch.json`）。项目与源图只存在本地 IndexedDB，不引入账号、云同步或订单履约。

## UI 与样式

- 设计 token 在 `styles/index.css` 的 `:root` 中，通过 `@theme inline` 映射为 Tailwind 颜色（`bg-panel`、`text-ink-2`、`border-line`、`bg-canvas-paper` 等）。
- 配色采用单一暗色的「Dark Studio（暗房工作室）」：深炭底（`#0f1115`）、悬浮墨灰层（`#161920`）、主强调绿（`#7ee787`），而成片画布保持纸白（`--canvas-paper`），让图像作品成为唯一高光焦点。
- 工作流节点用双轴配色：阶段色（`--stage-capture/analyze/review/generate/deliver`）只负责身份，落在图标底、左边轨和 STEP 行阶段名；状态色只负责状态 chip、进度条和异常描边。已完成的连线保持中性灰，避免整片绿色抢掉阶段色。
- 色块强调底上的字用 `text-on-accent`，不要写硬编码黑白；遮罩层用 `bg-scrim/*`，不要写 `bg-black/*`。新增语义时优先扩 token，别落硬编码色。
- 外层导航采用左侧窄边栏 `AppRail`（移动端自动退化为顶栏）配合底部路由感知的 `StatusBar`。
- `components/ui` 提供 Button、IconButton、Input、Textarea、Select、Field、Badge、Spinner、EmptyState、Modal、PageHeader。
- 类名统一用 `lib/cn.ts` 的 `cn()` 合并。
- `Modal` 用 portal 渲染，处理 Esc、Tab 焦点环绕（Focus Trap）、点击遮罩、初始焦点、焦点恢复和 body 滚动锁定。

新增组件时优先放进 `components/ui`，带业务语义的组件放进对应 feature。

## 扩展一个 feature

以新增 `features/xxx` 为例：

1. 建目录：`features/xxx/XxxPage.tsx`、`features/xxx/index.ts`。
2. 需要状态时建 `features/xxx/useXxxStore.ts`，只依赖 `lib`。
3. 在 `app/router.tsx` 注册路由。
4. 在 `app/layout/AppRail.tsx` 的 `NAV_ITEMS` 加入口。
5. 需要持久化时，在 `lib/db` 加 repository，并按上面的步骤升 DB 版本。
6. 需要调用模型时，用 `lib/openai` + `lib/endpoints.ts`；不要在 feature 里读 `import.meta.env` 或拼端点。

不要在 feature 之间直接 import；共享逻辑上移到 `lib`。

## 决策记录

| 决策 | 理由 |
| --- | --- |
| pnpm | 安装快、严格依赖树，避免幽灵依赖 |
| Biome 替代 ESLint + Prettier | 一个工具完成 lint、format、import 排序，配置更少 |
| Zustand 而不是手写 store | 省掉 subscribe / selector / equality 样板，便于按领域拆分 |
| createHashRouter | 静态部署零配置；以后需要干净 URL 再换 |
| 端点默认 env + 本地覆盖 | 默认值、模型、Key 仍由 `.env` 管理；页面设置把覆盖写到 IndexedDB，避免修改 `.env` 后重启；baseUrl/model 默认用 define 注入，默认 Key 只在代理里注入，页面填写的 Key 只在浏览器直连时发送 |
| 测试用 Node 内置 runner | 纯逻辑测试不需要浏览器环境，`pnpm test:workflows` 直接跑 `*.test.mjs` |
| 不做生产 relay | 纯静态部署没有同源转发；开发/预览用 Vite proxy 按 `RELAY_TARGET*` 转发并注入 Key |
| 参考图默认走 `/images/edits` | 角色一致性靠参考图；只接受 JSON image 的中转用 `VITE_IMAGE_REF_MODE=generations` 兜底 |

## 当前缺口

- 离线测试覆盖操作链路与状态转换，不替代真实模型兼容性验证。
- 没有自动依赖边界校验，目录规则靠约定。
- 页面可切换端点并保存在当前浏览器 IndexedDB；换浏览器或清空站点数据后回到 `.env` 默认值，修改 `.env` 后仍需重启 dev server。
- 生产环境仍受 CORS 与鉴权限制；开发/预览用 `/api/relay*` 代理并注入 Key，静态部署没有。
- 角色卡和链接拆解数据只存在当前浏览器；换设备不同步，角色卡支持 ZIP 导出/导入。
- 弹窗状态只在内存；角色卡与链接拆解数据在 IndexedDB，刷新可恢复；运行中的模型请求不续跑。
