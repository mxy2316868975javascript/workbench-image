# 架构与扩展约定

本文描述 `release` 骨架的分层、依赖方向和后续扩展方式。对应代码位于 `src/`。

## 目标

先建立一个能长期扩展的壳：工具链、样式系统、布局、状态层、路由和 env 端点。业务模块按 feature 逐个接入，不一次性搬运旧实现。

当前不做：云端同步、账号、生产环境 relay、发布到小红书、产品图层、OpenAI tool calling、页面内端点配置。多项目、队列、历史、批量导出和备份已经接入。

## 运行时分层

```
main.tsx
└─ App
   └─ ErrorBoundary → ImageViewerProvider → RouterProvider（createHashRouter）
      ├─ AboutDialog
      └─ AppShell         AppRail + Outlet + ActivityPanel + StatusBar + ToastViewport
         ├─ HomePage
         ├─ CharactersPage    /characters
         ├─ DrawPage          /draw
         ├─ ComicStudioPage   /image
         ├─ PerlerPage        /perler
         ├─ LabPage           /lab
         ├─ PostsRoute        /posts
         ├─ WorkbenchPage     /posts/:id
         ├─ WorkflowGraphPage /posts/:id/workflow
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
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、漫画草稿模型、图文内容领域/工作流/渲染/导出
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
| `useLabFlowStore` | `features/lab/useLabFlowStore.ts` | `/lab` 的解析/生成领域状态、7 个节点状态、子步骤和选中节点 |
| `useWorkbenchStore` | `features/workbench/useWorkbenchStore.ts` | `/posts` 列表与 `/posts/:id` 工作台的图文、运行、选中页/格、检查器标签和异步动作 |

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

- 打点在 `lib/openai/chat.ts` 的 `streamChat` 和 `lib/openai/images.ts` 的 `streamImage`。放在生成器层而不是 hooks，因为生图页的五个脚本层直接调 `chatText`，不走 hook。
- 只在 6 个里程碑写一行：开始、首字、进度、完成、失败、取消。不逐 token 写。
- 只记任务名（`StreamOptions.logLabel`）、模型、耗时、字数/张数、HTTP 状态。**不记提示词正文**，日志也不落库，刷新即清空。
- 文案集中在 `lib/model-activity.ts` 的 `describeActivity()`，UI 不拼句子。新增调用点时传 `logLabel` 即可。

## 数据层

`lib/db/core.ts` 打开 IndexedDB，当前版本 8：

- `settings`：通用 KV store（无 keyPath，显式 key），保留主题等零散设置。
- `characters`：角色卡主记录，keyPath `id`，按 `updatedAt` / `nameLower` / `archived` 建索引。
- `characterImages`：封面、参考图和生成历史图，存 Blob，按 `characterId` 建索引。
- `projects`：项目元数据，按 `updatedAt` / `archived` 建索引。
- `projectDrafts`：每个项目一份草稿 JSON + 上次位置，keyPath `projectId`。
- `comicImages`：项目图片 Blob（selected / candidate / reference / mask），按 `projectId` / `pageId` / `createdAt` 建索引。
- `generationHistory`：每次生成的 prompt、seed、负向词、参数、得分、imageIds 和状态。
- `jobs`：批量生成任务，支持 queued / running / failed / canceled，刷新后 running 转回 queued。
- `usageDaily`：按天聚合调用次数、图片张数、token 和耗时。
- `labSessions`：创作台当前会话的小 JSON 快照（`id='current'`，无索引），只存链接、文案、分镜和节点状态，不存图片本体。
- `labSessionImages`：当前会话的原帖图片 Blob（`sessionId='current'`，无索引），与快照分离，文本编辑不重写大图。
- `contentPosts`：图文主记录，keyPath `id`，按 `updatedAt` / `status` / `workspaceId` 建索引。
- `contentImages`：图文候选图、已选图、成页图 Blob，按 `postId` / `pageId` / `createdAt` 建索引。
- `workflowDefinitions`：工作流定义（节点、边、版本、状态），按 `updatedAt` 建索引。
- `workflowRuns`：每篇图文的运行记录，按 `postId` / `workflowId` / `updatedAt` 建索引。
- `contentTemplates`：图文模板（画布、格子、文字区、token），按 `updatedAt` 建索引。
- `contentAssets`：图文素材，按 `type` / `updatedAt` 建索引。
- `exportPackages`：导出包记录（标题、正文、标签、manifest），按 `postId` / `createdAt` 建索引。
- `qaRecords`：QA 记录，按 `postId` / `checkedAt` 建索引；未审核记录的 `checkedAt` 为 `null`，不进该索引。
- `perlerProjects`：拼豆作品元数据、参数、摘要和缩略图，按 `updatedAt` 建索引。
- `perlerSources`：拼豆原图 Blob（归一化到最长边 2048），按 `projectId` 主键。
- `drawGenerations`：独立生图一次生成的模型、提示词、负向词、seed、参数、封面缩略图和图片 id，按 `createdAt` 建索引。
- `drawImages`：独立生图的结果图和参考图 Blob，用 `kind` 区分，按 `generationId` 建索引。

v5 迁移只新建这 8 张表，不改动 v1–v4 的 store；旧库升级不需要数据搬运。v6 不新增业务表，按 `STORE_SPECS` 幂等补齐全部 store 和索引，专门修复"版本号已经是 v5、但表或索引不完整"的历史库，避免启动后查询 `contentPosts` 等表时报 object store not found。v7 只新增 `perlerProjects` 和 `perlerSources`，v8 只新增 `drawGenerations` 和 `drawImages`，仍由 `ensureSchema` 幂等补齐。图文侧的仓储分散在 `lib/db/contentRepo.ts`、`contentImages.ts`、`workflowRepo.ts`、`exportPackages.ts` 和 `qaRepo.ts`，读取时统一做 sanitize（`sanitizeContentPost`、`sanitizeContentImageRecord`、`sanitizeWorkflowRun`、`sanitizeQARecord` 等），缺字段的旧记录补默认值，不阻塞启动。`contentTemplates` / `contentAssets` 目前只有表结构和类型，没有仓储实现。

端点配置不落库：端点和模型只从 env 读，API Key 由代理注入。角色卡仓储在 `lib/characters/repo.ts`，读取时用 `sanitizeCard` 修复旧记录，写入时卡片与图片在同一个事务提交，删除角色卡会一并清掉图片 Blob。

角色卡记录当前 `schemaVersion 8`，镜头新增 `promptMode`（`full` / `legacy`）、`negativePrompt`、`seed`、`candidateCount`、`view` 和卡片级 `threeViewsInitialized`；`full` 模式把 `prompt` 原样发送，`legacy` 旧卡继续用画风 + 角色卡 + 固定要求拼接，旧记录读取时补默认值。v8 另增 `CharacterPersona`（性格/语气/身份与世界观/内容边界）、`CharacterColor.role`（主色/辅色/点缀）和 `expressions` / `poses` 槽位（稳定 id、一句描述、可选 `imageId`）；表情/动作上传图以 `kind: expression | pose` 和 `assetId` 存在 `characterImages`，复制和备份导入时重映射槽位与镜头参考图 id。每张卡打开编辑器时由 `ensureThreeViewShots` 补正面/侧面/背面三个 `view` 槽位（`1024x1536`、`reference`、full），默认用封面当参考，按需生成；生成的图作为 reference 保存并带上 `shotId/label`，重开后可回显到对应槽位。参考图上限 8，镜头上限 12（导入 JSON 最多 9 + 3 个三视图）。小红书链接由本地 Vite 中间件 `scripts/xhs-extract.mjs` 读取分享页和配图，配图转 data URL 后交给 `VITE_TEXT_*` 多模态模型分析；分析结果里的原图会作为角色编辑器的初始参考图。角色资产库的「提示词生图」弹窗复用 `useShotGeneration` 单张生成，`buildPromptStudioDraft` 把结果整理成 full 镜头（含三视图槽位），生成图作为封面、上传图作为参考图，通过 `characters.save` 一次写入。内置示例「双马尾」「知性顾问」「干练主理人」「温柔专家」由 `features/characters/seed.ts` 在首次打开时写入，每个角色有独立 `settings` 标记，只注入一次；封面在 `public/seed/`，提示词在 `PROMPT_PRESETS` 的对应预设里。

角色卡试拍校准在 `lib/characters/calibrate.ts`：`calibrateCharacter` 按「出图 → `scoreImage` 评分 → `repairCard` 改卡 → 重拍」循环，出图、评分、修卡三个外部能力通过 `CalibrateDeps` 注入，测试用假实现覆盖首轮达标、多轮修复、评分不可用和 abort。校准强制用 `buildImagePrompt` 拼 legacy 提示词，因为 `full` 模式直接发 `shot.prompt`，卡片字段不参与出图，改卡就失去意义。`repair.ts` 只改 `face` / `outfit` / `markers` / `species` / `proportion` / `lineStyle` / `palette`，`locks` 只允许追加、不允许改写已有项；`validateDraft` 不检查这几个描述字段的长度，`applyRepair` 统一截到 300 字防止污染提示词。结果整卡应用回编辑器 draft，由用户手动保存，对话框内提供撤销恢复校准前的卡。

`lib/db/projectDraft.ts` 以项目为单位读写草稿；草稿只存图片 id，图片在 `comicImages`。旧版 `settings/comic-draft-v1` 由 `lib/db/migrate.ts` 在启动时迁移成默认项目，迁移失败保留旧 key 不覆盖。候选图在生成时立即落 Blob，确认选用只改 kind，不复制图片。生成历史在批次开始时先写 `running`，每张候选落库后更新 `imageIds`，页面中断后由 `markInterruptedGenerations` 收尾为 `aborted`，因此已落库的候选仍可回放。图片落库支持 data URL 和远程 URL（浏览器下载），失败返回结构化 code，UI 在对应画格显示未存档数量和重试入口。`lib/db/storage.ts` 负责请求持久化存储和读取配额，草稿在 `pagehide` / `visibilitychange` 时强制 flush。

漫画工作流的确认状态也写进草稿：`script.storyboardReviewedHash` 记录确认过的分镜版本，`publish.qaConfirmedHash` / `qaConfirmedAt` 记录人工 QA 版本，`publish.exportedHash` / `exportedAt` 记录最近导出。它们统一由 `lib/comic.ts` 的 `comicContentHash` 校验；hash 不匹配即视为待确认/待导出，因此刷新、切项目或改内容都不依赖内存状态。工作流的 `run` map 只保留本次会话的在途/失败节点，`layout` 的完成状态额外带一次渲染校验 hash。批量生图由 `features/comic/runPanelBatch.ts` 统一执行，画布队列和工作流内页只传不同参数。

`lib/db/labSession.ts` 存创作台当前会话：`labSessions` 放小 JSON，`labSessionImages` 放原帖图片 Blob；`labSessionSnapshot.ts` 负责去掉 `note/vision/content` 里的 data URL、按 index 回填和流程容错。刷新时运行中的节点恢复为中断错误，不续跑模型请求。

项目备份在 `lib/backup/project.ts`，导出草稿、已选图、封面、参考图、cast 用到的角色卡和角色图片；导入时重映射全部 id（含 `publish.coverImageId`），生成新项目。角色库备份在 `lib/backup/characters.ts`，导入重名加“副本 N”。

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
| `/draw` | `features/draw/DrawPage.tsx` |
| `/image` | `features/comic/ComicStudioPage.tsx` |
| `/perler` | `features/perler/PerlerPage.tsx` |
| `/lab` | `features/lab/LabPage.tsx` |
| `/posts` | `features/workbench/PostsRoute.tsx` |
| `/posts/:id` | `features/workbench/WorkbenchPage.tsx` |
| `/posts/:id/workflow` | `features/workbench/WorkflowGraphRoute.tsx` |
| `*` | `pages/NotFoundPage.tsx` |

关于弹窗挂在根布局内。

要换成 `BrowserRouter` 时，需要同时给部署环境补 history fallback（GitHub Pages 需要 404.html 方案）。

## 网络与错误

`lib/http.ts` 的 `readErrorDetail` 从非 2xx 响应里提取可读错误：优先取 OpenAI 兼容的 `error.message`，网关返回 HTML 错误页时只保留标题。请求本身的超时、非 JSON 响应和网络失败由 `lib/openai/transport.ts` 统一处理。

`lib/errors.ts` 定义 `AppError`（kind: network / http / timeout / aborted / storage / validation / unknown）和 `messageOf`。

`lib/endpoints.ts` 暴露 `ENDPOINTS`（image / text 的 baseUrl 和 model）。这些值由 `vite.config.ts` 的 `__WORKBENCH_ENDPOINTS__` define 注入，页面只读；API Key 不在其中。

开发/预览时 `vite.config.ts` 读取 `.env` 的 `RELAY_TARGET*` 和 `VITE_*_API_KEY`，把 `/api/relay`、`/api/relay-text` 转发到对应上游，并按前缀截掉本地路径。代理会在 Node 侧给上游请求加 `Authorization`，Key 不进前端 bundle。代理只存在于 dev/preview，静态构建没有转发；上游 SSE 直接透传，不缓冲。更长、更具体的路径排在 `/api/relay` 之前，避免被宽前缀吃掉。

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
- 长连接走 `postEventStream` 或 `postFormStream`，默认 30 秒连接超时、60 秒空闲超时。
- 用户取消与超时分开：取消抛 `aborted`，连接/空闲超时抛 `timeout`，非 2xx 抛 `http`。
- 端点返回非 SSE（整段 JSON）时按单次结果处理；返回 HTML 网关错误页时只提取标题。
- 值为 `undefined` 的字段不下发；`extra` 最后合并，可覆盖默认请求体。
- 图片有参考图时默认走 multipart `/images/edits`（字段 `image[]`，`input_fidelity=high`）；`referenceMode: 'generations'` 时退回 JSON `image: [dataUrl]`，由 `.env` 的 `VITE_IMAGE_REF_MODE` 控制。

`hooks/useImageStream.ts` 只做状态编排：维护 partial 列表、处理取消与新请求覆盖；不直接读 env 或 store，端点由调用方传入。

生图工具已按这个错误模型接入；后续业务沿用同一模型，不要在各业务里各自拼错误文案。

### 生图工具

`features/comic` 把一篇长文拆成五层：前四层走文本模型，第五层由应用确定性拼装，第六层是画布渲染。

| 层 | 位置 | 产物 |
| --- | --- | --- |
| L1 内容简报 | `features/comic/script.ts` | claim / audience / emotion / action / keywords |
| L2 情绪曲线 | 同上 | `StoryBeat[]`：purpose + summary + emotion |
| L3 页面规划 | 同上 | `PagePlanItem[]`：页数、关联转折、标题、目标 |
| L4 分镜 | 同上 | `StoryboardPage[]`：每页 2 格 headline + scene |
| L5 画面 prompt | `lib/comic.ts` 的 `buildPanelPrompt` | 画风 + 角色 + 场景 + 不要文字 + 顶部留白 |
| L6 渲染 | `features/comic/render.ts` | 1080×1440 canvas，PNG 导出 |

约定：

- L1–L4 每步只调一次 `chatText`，要求只输出 JSON；`script.ts` 负责剥 Markdown 围栏、取第一个对象/数组，并做字段收窄。
- L5 不让文本模型自由改写，否则角色和画风会漂；标题也不发给图片模型。
- 画布与导出共用 `renderComicPage`；标题用 `[[ ]]` 标橙色，默认 `ZCOOL KuaiLe`，可切 `Ma Shan Zheng` 或自定义 `FontFace`（字体 data URL 存草稿，只在本机）。
- `TitleFontConfig` 跟着 `ComicDraft` 走：`family` 选内置/自定义，自定义字体在 `PageCanvas` 里用 `FontFace` 加载，canvas 通过 `titleFontFamily` 取 family。
- `pagesFromStoryboard` 按 pageId 保留已选图；草稿只存已选图，不存全部候选。
- 画布一次渲染一页两格；页面条只切换已应用的分镜页，不做增删/排序/批量导出。`ComicDraft.pages` 是数组，后续加完整页面管理不需要迁移草稿。
- 角色卡通过 `lib/characters` 的 `buildCharacterPrompt` 和 `getCharacterImage` 导入，不直接依赖 `features/characters`。

### 独立生图（/draw）

`features/draw` 是不依赖漫画/角色上下文的通用生图页。请求由 `lib/draw/request.ts` 的纯函数 `buildDrawRequest` 组装，页面用 `useImageStream` 消费 partial/completed；`features/draw/useDrawStore.ts` 管表单、参考图和历史。结果与参考图 Blob 存在 `drawGenerations` / `drawImages`，保存时生成 360px 封面缩略图并 prune 到最近 24 组；历史详情按需读 Blob 并创建 object URL，切换/卸载时回收。结果图支持“用作参考图”（data URL、blob URL、http URL 统一经 `imageSourceToBlob` 转 Blob），历史里的“基于此图”会取第一张结果作参考图并回填提示词和参数。字段使用 `lib/draw/types.ts` 的 `normalizeDrawForm` 归一化，透明背景配 JPEG 会自动改成 PNG。

### 创作工作流（/lab）

`features/lab` 是 `/lab` 的固定节点工作流，用 `@xyflow/react`（React Flow 13）绘制。流程固定为 7 个节点、6 条边，不提供增删节点或改连线：

| 节点 | 触发 | 子步骤 |
| --- | --- | --- |
| 来源 | 用户点「解析链接」 | 校验链接 → 读取分享页与配图 |
| 图文解析 | 来源成功后 | 视觉模型逐图识别（真实 N/M）→ 汇总文字与描述 |
| 内容整理 | 解析结束后 | 结构整理（可跳过）→ 断句与分类 → 质量评估 |
| 角色确认 | 内容就绪后 | 读取角色卡库 → 匹配文案角色 → 确认角色（可跳过） |
| 分镜生成 | 用户点「生成分镜」 | 规划页数与格子 → 生成画面描述 → 校验 N 格 → 应用 |
| 保存项目 | 分镜成功后 | 创建项目 → 保存参考图 n/m → 写入草稿 → 设为当前 |
| 完成 | 保存成功后 | 打开生图工作台 |

约定：

- `workflow/model.ts` 只放纯类型、子步骤定义、reducer 和摘要派生，不依赖 React；`labFlow.test.mjs` 用 Node 内置测试覆盖状态迁移。
- `useLabFlowStore.ts` 持有领域状态和流程状态，异步解析/生成放在 store action 里；`AbortController` 由 store 持有，停止只中断当前请求。
- 子步骤进度只上报真实事件：`parseNoteImages` 的 `onProgress` 写视觉 N/M；链接读取是单次本地服务请求，只显示耗时，不伪造逐图下载进度。
- 节点坐标存 `localStorage` 的 `workbench-lab-flow-layout-v2`；当前创作快照存 `labSessions`，刷新恢复；运行中的请求不续跑，刷新后由 `sanitizeLabFlow` 把运行节点标成中断错误。切换路由仍保留内存状态，「重新开始」清空快照。
- 生成成功不自动跳转，由「打开生图工作台」显式进入 `/image`；项目创建仍走原有 `createProject` / `saveProjectDraft` / `setActiveProjectId` 链路。
- 画布节点只展示状态和摘要，编辑表单在右侧检查器；节点内不放大表单，避免和 React Flow 的拖拽/滚轮手势冲突。

### 拼豆图纸（/perler）

`features/perler` 是独立的本地工具，不调用模型：

- 管线在 `lib/perler`：上传归一化 → 居中正方形裁切 + 面积平均缩放 → CIELAB 最近色映射到固定色板 → 杂色合并 → 统计。纯函数都不依赖 React，`color/resample/quantize/result/patternLayout/pipeline` 有 Node 测试。
- 默认 29×29（单板，841 颗）、24 色、5mm 豆、取景 72%、色彩增强开、抖动关、杂色阈值 4；尺寸按用途给 16/24/29/40/58/80 六档，面板同时显示颗数和预计工时。
- 上传时用 128×128 灰度图的拉普拉斯方差评估细节，自动把网格抬到 29/40/58（只抬高、不缩小用户已选的大尺寸）；16–29 标记为图标/简笔，低于推荐时显示警告和“改用推荐”。
- 对比页用两张严格对齐的画布叠放，上层拼豆图用 `clip-path` 按 split 裁切；拖动只改裁切位置，不重绘 Canvas。取景范围（`cropScale`，默认 72%）同时作用于采样和对比页原图，小图靠它保留主体。
- 图纸由同一套 `renderPatternSheet` 生成屏幕预览和 2x 导出，带行列坐标、10 格粗线、图例，可选格内色号；导出格子尺寸按 5600px 上限反推。
- 作品历史：`perlerProjects` 存参数/缩略图，`perlerSources` 存归一化原图；修改参数后 600ms 防抖写库，切换作品/页面隐藏/卸载前 flush。当前作品 id 存 `localStorage` 的 `workbench-perler-current-v1`。
- 导出复用 `lib/zip` 的 `buildZip` / `downloadBlob`；ZIP 内含 preview、pattern、colors.csv、project.json 和 README。
- 色板是常见拼豆色的近似值，色号在色板内固定，不冒充品牌官方编号。

### 图文工作台与内容领域（/posts）

`features/workbench` 是 `/posts`、`/posts/:id` 和 `/posts/:id/workflow` 的业务壳，领域模型和纯逻辑放在 `lib/content`：

| 层 | 位置 | 内容 |
| --- | --- | --- |
| 领域类型 | `lib/content/types.ts` | `ContentPost`、`ContentPage`、`PanelSpec`、`TextBlock`、`Template`、`WorkflowDefinition`、`WorkflowRun`、`QARecord`、`ExportPackage` |
| 领域工厂/状态/校验 | `lib/content/domain/` | 新建单页两格图文、状态迁移、字段校验 |
| 文本生成 | `lib/content/generation/text.ts`、`prompts.ts` | 剧本、页面规划、画面脚本；只接受 JSON，解析后收窄 |
| 画面生成 | `lib/content/generation/image.ts` | 拼提示词、参考图、候选数；端点和模型由参数传入 |
| 渲染 | `lib/content/render/page.ts`、`layout.ts`、`template.ts` | 1080×1440 canvas、文字断行/溢出、模板 token |
| QA | `lib/content/qa/checks.ts` | 自动检查、人工项、`blocksExport` / `exportBlockers` |
| 导出 | `lib/content/export/manifest.ts`、`package.ts` | 页序、manifest、ZIP 打包、授权校验 |
| 工作流 | `lib/content/workflow/` | 单步 runner、注册表、默认 9 节点定义、执行器 |

模型：

- `ContentPost` 是聚合根，含 `script`、`pagePlan`、`pages`、`caption`、`tags`、`status` 和商业化预留字段（`workspaceId` / `createdBy` / `visibility`）。M1 固定 1 个 `ContentPage`，`ContentPage.panels` 固定 2 个 `PanelSpec`；页面和面板都用数组，后续加多页不需要改结构。
- `PanelSpec` 存场景、角色 id、动作、表情、道具、背景、构图、文字区、负向词、尺寸，以及 `selectedImageId` / `candidateImageIds` / `status` / `error`。画面只画无字场景，文字由 `TextBlock` 在渲染层叠加。
- `WorkflowDefinition` 是固定的 9 节点、8 条边：开始 → 剧本 → 页面规划 → 画面脚本 → 画面生成 → 排版 → QA → 导出 → 完成。`WorkflowRun` 存每个节点的 `status`、起止时间、摘要和错误，`currentNodeId` 指向当前节点。定义和运行分别落 `workflowDefinitions` / `workflowRuns`，同一篇图文复用一个当前版本的运行记录。

`WorkbenchApi` 是 UI 与外部能力的唯一接口：列出/读取/保存/新建图文、角色选项、剧本/规划/脚本/单格图、选图、排版、QA、导出和 `runWorkflow`。`useWorkbenchStore` 的默认实现全部抛“尚未接入”，`features/workbench/index.ts` 被 `/posts` 懒加载时调用 `installWorkbenchApi()` → `configureWorkbenchApi(workbenchApi)` 注入真实实现；组件不直接访问 IndexedDB、模型端点或导出模块。安装点放在路由边界而不是 `main.tsx`，是为了让内容生产引擎不进入首屏包。

Runner 约定：

- `runNextNode` 一次只执行一个节点，通过 `NodeRegistry` 按 `node.type` 取执行器；`start` / `end` / `human` / `tool` 有默认实现，`llm` 和 `image` 由 `features/workbench/workbenchApi.ts` 在集成层注册，未注册时返回明确错误，不伪造成功。
- 节点 `config.humanGate: true` 或 `type: 'human'` 时，成功后转 `waiting_human` 并暂停；`confirmNode` 确认后回到 `idle`，下一次 `runNextNode` 继续。`retryNode` 重置该节点和下游节点。
- `sanitizeWorkflowRun` 在读取时把 `running` 的节点和运行标成中断错误，保留 `waiting_human` / `success` / `error`；刷新不会续跑模型请求。
- `workbenchApi.runWorkflow` 在运行前先确认等待中的节点、重试失败节点，然后循环单步执行直到暂停、失败或完成（上限 20 步，避免死循环）。

QA 与导出：

- `runAutoChecks` 生成 `QARecord`，含高/中/低严重级别；`blocksExport` 只在“高严重级别且 failed”时返回 true，导出弹窗据此禁用按钮，`buildExportPackageZip` 也会二次校验并抛 `validation`。
- 导出前按模板重建文字块并渲染每页 PNG（不复用预览画布）；导出弹窗遇到缺少已选图的格子直接报错。ZIP 内固定为 `images/NN-page.png`、`title.txt`、`caption.txt`、`tags.txt`、`manifest.json`、`qa.json`。

绘制与依赖边界：

- 图文成页复用 `features/comic/render` 的绘制模式（canvas 圆角裁切、cover 绘制、文字描边与换行），但实现独立在 `lib/content/render`；`lib/content` 不 import `features/comic`，两边互不依赖。
- `features/workbench` 不 import `features/lab` 的内部文件；`/posts` 的工作流状态和 `/lab` 的节点状态各自独立。角色卡读取走 `lib/characters`，图片 Blob 走 `lib/db`，ZIP 和字体加载走 `lib`。

## UI 与样式

- 设计 token 在 `styles/index.css` 的 `:root` 中，通过 `@theme inline` 映射为 Tailwind 颜色（`bg-panel`、`text-ink-2`、`border-line`、`bg-canvas-paper` 等）。
- 配色采用单一暗色的「Dark Studio（暗房工作室）」：深炭底（`#0f1115`）、悬浮墨灰层（`#161920`）、暗房安全灯琥珀（`#f0883e`），而成片画布保持纸白（`--canvas-paper`），让图像作品成为唯一高光焦点。
- 色块强调底上的字用 `text-on-accent`，不要写硬编码黑白；遮罩层用 `bg-scrim/*`，不要写 `bg-black/*`。新增语义时优先扩 token，别落硬编码色。
- 外层导航采用左侧窄边栏 `AppRail`（移动端自动退化为顶栏）配合底部路由感知的 `StatusBar`。
- `components/ui` 提供 Button、IconButton、Input、Textarea、Select、Field、Badge、Spinner、EmptyState、Modal。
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
| 端点只读 env | 端点、模型、Key 都由 `.env` 管理，避免页面状态和多来源；baseUrl/model 用 define 注入，Key 只在代理里注入 |
| 测试用 Node 内置 runner | 纯逻辑测试不需要浏览器环境，`pnpm test:workflows` 直接跑 `*.test.mjs` |
| 不做生产 relay | 纯静态部署没有同源转发；开发/预览用 Vite proxy 按 `RELAY_TARGET*` 转发并注入 Key |
| 标题在应用内排版 | 图片模型画中文不可控；文字层可以改字不改图，导出时再合成 |
| 参考图默认走 `/images/edits` | 角色一致性靠参考图；只接受 JSON image 的中转用 `VITE_IMAGE_REF_MODE=generations` 兜底 |

## 当前缺口

- 离线测试覆盖操作链路与状态转换，不替代真实模型兼容性验证。
- 没有自动依赖边界校验，目录规则靠约定。
- 页面不能切换端点；修改 `.env` 后需要重启 dev server（`define` 在启动时取值）。
- 生产环境仍受 CORS 与鉴权限制；开发/预览用 `/api/relay*` 代理并注入 Key，静态部署没有。
- 生图一次只导出一页两格；多页批量导出、产品图层、局部重绘和长文自动拆页还没接。
- 图文工作台当前只做单页两格；多页 carousel、可编辑工作流、模板库和素材库还没接。
- 生图草稿、角色卡、创作台会话和图文只存在当前浏览器；换设备不同步，也没有导出/导入。
- 弹窗状态只在内存；生图草稿、角色卡、创作台会话和图文在 IndexedDB，刷新可恢复；运行中的模型请求不续跑。
