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
         ├─ LinksPage         /links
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

`lib/db/core.ts` 打开 IndexedDB，当前版本 15：

- `settings`：通用 KV store（无 keyPath，显式 key），保留内置角色 seed 标记等零散设置。
- `characters`：角色卡主记录，keyPath `id`，按 `updatedAt` 建索引。
- `characterImages`：封面、参考图和生成历史图，存 Blob，按 `characterId` 建索引。
- `usageDaily`：按天聚合图片张数、token 和耗时。
- `linkProjects`：链接拆解记录，按 `updatedAt` 建索引。
- `linkImages`：链接拆解的原图与生成图 Blob，按 `draftId` 建索引。

v6 起按 `STORE_SPECS` 幂等补齐全部 store 和索引，修复“版本号已到、但表或索引不完整”的历史库。v10 删除已下线的图文、拼豆和独立生图模块遗留的 12 张表，v12 删除漫画与创作模块遗留的 6 张表（`projects`、`projectDrafts`、`comicImages`、`jobs`、`labSessions`、`labSessionImages`），v13 删除只写不读的 `generationHistory` 表并清理旧索引（`characters.by-name`、`characters.by-archived`、`linkImages.by-created`），v14 新增的模块表在 v15 随模块下线一并删除（表名加入 `REMOVED_STORES`）：`upgradeDatabase` 先 `deleteObjectStore`、清理 `REMOVED_INDEXES` 再 `ensureSchema`，`openWithRepair` 也会在检测到遗留表或旧索引时升一版清理，旧表数据不再保留。

端点配置不落库：端点和模型只从 env 读，API Key 由代理注入。角色卡仓储在 `lib/characters/repo.ts`，读取时用 `sanitizeCard` 修复旧记录，写入时卡片与图片在同一个事务提交，删除角色卡会一并清掉图片 Blob。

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
| `*` | `pages/NotFoundPage.tsx` |

旧地址 `/image`、`/lab` 保留为到 `/` 的重定向，避免旧书签落到 404。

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
- 长连接走 `postEventStream` 或 `postFormStream`，默认 30 秒连接超时、180 秒空闲超时；图片请求默认连接 180 秒、空闲 300 秒（可由 `.env` 覆盖）。
- 用户取消与超时分开：取消抛 `aborted`，连接/空闲超时抛 `timeout`，非 2xx 抛 `http`。
- 端点返回非 SSE（整段 JSON）时按单次结果处理；返回 HTML 网关错误页时只提取标题。
- 值为 `undefined` 的字段不下发；`extra` 最后合并，可覆盖默认请求体。
- 图片有参考图时默认走 multipart `/images/edits`（字段 `image[]`，`input_fidelity=high`）；`referenceMode: 'generations'` 时退回 JSON `image: [dataUrl]`，由 `.env` 的 `VITE_IMAGE_REF_MODE` 控制。

`hooks/useImageStream.ts` 只做状态编排：维护 partial 列表、处理取消与新请求覆盖；不直接读 env 或 store，端点由调用方传入。

业务模块已按这个错误模型接入；后续沿用同一模型，不要在各业务里各自拼错误文案。

### 链接拆解（/links）

`features/links` 是 `/links` 的固定节点工作流，只读取作品信息，不抓评论。流程固定为 14 个节点，抓取、下载、OCR、分析、封面标题全自动，停在人工确认；确认后分成中文和英文两条独立链路，各自生成、各自预览：

```
链接解析 → 登录平台 → 读取内容 → 清洗归档 → 解析图片 → 内容拆解 → 人工确认 ─┬→ 生成样图 → 批量生成 → 结果预览
                                                                        └→ 英文翻译 → 英文样图 → 英文批量 → 英文预览
```

封面标题和人工确认合并在同一个 `cover` 节点里（标题选择、封面文字编辑和文案确认都在这个面板）。连线由 `workflow/model.ts` 的 `LINK_EDGES` 显式定义（`analyze→cover`、`cover→sample`、`sample→batch`、`batch→preview`、`cover→translate`、`translate→en-sample`、`en-sample→en-batch`、`en-batch→en-preview`）；`batch` 只接收中文链路，英文链路不再汇入。

- 「开始」和「继续」共用 `workflow/model.ts` 的 `nextLinkStep(draft)` 推进：点「开始」后抓取、下载、OCR、分析、封面标题连续跑完，停在人工确认；「继续」每轮重读草稿后只执行一个动作，遇到确认或选择节点才停，不再一步一点。`finishJob` 在进入下载/OCR 前释放 `runningZh`，运行态由 `pipelineRunning` 表达，否则 `downloadSourceImages` 末尾的 `runVision` 会被自己的锁挡住。

- 后端 `scripts/link-extract.mjs` 通过 Vite 中间件提供 `/api/link/jobs`，每个任务起一个 ego-browser 子进程，按 `__LINK_EVENT__` / `__LINK_DATA__` 行协议回传状态和结果。
- 读取内容阶段只取标题、作者、发布时间、互动数、标签和图片 URL；图片不内联进 job 结果，前端通过 `/api/link/image` 本地代理逐张下载（白名单校验 + 重定向落点校验），按需转 data URL，因此张数不设上限。
- 原图、中文图和英文图都以 Blob 存入 `linkImages`（`kind: 'source' | 'sample' | 'generated' | 'sample-en' | 'generated-en'`），草稿只留 URL 和 `imageId`；刷新或从历史打开时由 `loadSourceImages` / `refreshGeneratedImages` 恢复，生成图按 kind 分组避免与原图同序号覆盖。
- 历史以项目为单位：项目键由 `lib/link/project-key.ts` 计算，优先 `platform + contentId`，没有 contentId 时回退规范化后的 `resolvedUrl` / `url`。「开始」不再预先新建记录，抓取完成时按 contentId 命中已有项目就切到该项目的 id 覆盖，并整批清空旧图；换新链接才新建项目。项目名存 `draft.projectName`，历史列表优先显示项目名，支持手动改名；`dedupeProjects` 在页面挂载时合并同链接的重复项目和空项目。同一槽位的生成图落库前会删除旧记录，重新 OCR 或重新分析会清空生成图但保留原图。
- 清洗归档只做配图去重和元数据整理，不做评论处理。
- 解析图片复用 `lib/noteVision` 的 `parseNoteImages` / `parseNoteStructure`，逐图 OCR 后用 `buildNoteContent` 整理成文案包，结果写 `draft.noteContent`（剥离 dataUrl）；结构化失败时保留 OCR 文字，走内容包兜底。
- 署名与水印分两层处理：文本层在抓取和 OCR 后收集 `draft.authorTerms`，清洗标题、说明文案、标签和所有 OCR 段落；图上由 `generationConfig.signature` 决定右下角绘制哪一行署名（空则不画）。生成后 `verifyImageText` 的 `extra` 行会再过一次 `findForeignAuthorHits`，命中第三方账号或署名就自动重生成一次（第二次不带参考图），仍命中则样图失败并清空该语言的样图版本，避免旧确认继续放行。
- 内容拆解先用规则摘要兜底，配置文本模型后补充 `summary` / `insights`；摘要和观察不出现作者名和账号。
- 封面标题节点（`cover`，与人工确认合并）在内容拆解之后运行：一次文本调用产出 `draft.coverBrief`（3 条标题、`coverLines` 多行封面文字、多主体 `coverVisual`、正文首句、2-4 段自动正文、结尾引导、5 个发布标签）。输入包含原封面 OCR 文字和画面描述，提示词要求原封面的系列名、期数原样保留，只重写主标题，并禁止模型写「本期 N 条」；三条候选标题和正文都围绕同一个核心事实，避免选中的标题与封面、正文脱节。`mergeCoverLines` 再做代码兜底：封面主标题一律用选中的候选标题，标题的前导条数会被剥掉，同一角色只留一条（原封面优先），中英文副标分角色；`coverTitleOf` 是交付标题的唯一入口，编辑封面主标题行会同步当前候选标题，主标题行不允许删除；标题候选可不选（`selectedTitle: null`），此时交付标题、翻译源标题和封面主标题行都沿用原标题。`parseCoverBrief` 要求 `coverLines`、`hook`、`caption`、`cta`、`tags` 完整，模型输出被截断时会抛错让 `chatJson` 提高 token 预算重试；`coverVisual` 允许为空，确认封面时回退到原封面画面描述。本期条数只由 `countEpisodeFacts` 从正文的 1./2./3. 编号里数出来，数不出来就不显示；`extractFacts` 从逐图文字和段落里抽出事实行，`groundCoverTitles` 要求每条候选标题与某条事实至少重合 4 个连续字，对不上就丢掉并用反差最强的事实原句补位，`sanitizeCandidateTitles` 再删掉没有依据的「N个」「第N条」。当封面不在 `imageUrls` 里（抖音），`runCover` 会先通过图片代理下载 `coverUrl`，用 `parseLinkCoverImage` 单独 OCR，把结果写进 `coverSource` 并记 `ocrVersion = contentVersion`，同一内容版本不重复调用；小红书封面就是第一张图，不触发额外 OCR。人工选中一条后写 `confirmedCoverVersion`，`coverLines` 可在节点里逐行改、加、删。`runVision` 在 OCR 完成后并行调用 `classifyCoverMode` 和 `buildImagePlans`，由 `lib/link/cover-detect.ts` 根据标题、正文和各页 OCR/描述判断首图是否为独立封面，写入 `draft.coverDetection`（`mode: first-image-cover | extra-cover`，记录 `auto/manual`、原因和 `contentVersion`）；平台单独提供的 `coverUrl`（抖音不在 `imageUrls` 中）固定判为 `extra-cover`，保留全部内容页。`confirmCover` 只更新 `role === 'cover'` 的计划，把多行封面文字和主体清单写进封面槽位，并用 `coverStructureOf` 把封面 `structure` 归一为按当前封面文字行数派生的自由构图；`extra-cover` 且没有原封面时不保存 `coverSource` 快照，也不展示原封面预览和恢复按钮。`loadProject` 的 `migrateCoverDraft` 会为无 `coverDetection` 的旧项目自动补判定：`first-image-cover` 原地补 `role/sourceIndex` 并保留旧样图状态，`extra-cover` 用 `noteContent.images` 重新整理全部内容页、恢复被覆盖的首图、清空封面建议/样图/批量/生成图并提示重新确认；`normalizeCoverPlanStructures` 只按 `role` 归一封面结构。手动切换封面布局走 `applyCoverMode`，会重排计划并清空封面建议、样图和已生成图片；旧数据通过 `getLinkProject` 清洗和 `linkRepo` v2 schema 兼容读取。「恢复原封面」可从快照还原。没有确认封面不允许生成样图。点选一条标题在首次选择时直接确认；已经确认过封面后再换标题只更新选择，需要再点「确认封面」才重置封面样图，避免误清已生成的样图和批量状态。「确认封面」按钮也用于改过封面行之后的重新确认。确认分析不再自动打开预览；封面已选好时直接生成样图，否则跳到封面节点。
- 工作流画布用 `workflow/canvasGraph.ts` 把节点投影成画布可见字段签名（status/summary/error/progress/运行子步骤/选中态），`useNodesState` 合并时复用未变节点引用并保留 React Flow 的 `measured`；边按 tone+handoff 缓存，流式 `substeps.detail` 变化不再触发节点重新测量、`visibility: hidden` 或边 SVG 重建。`fitView` 只在首次初始化与画布尺寸真实变化时执行。
- 计划索引语义：`LinkImagePlan.index` 是输出槽位序号（封面固定 0），`role` 区分 `cover/page`，`sourceIndex` 指向 `source.imageUrls`；`lib/link/plan-layout.ts` 的 `layoutPlansForCoverMode` 负责两种布局：`first-image-cover` 用首图作封面（输出 N 张，内容页保持原序号），`extra-cover` 额外增加封面槽位（输出 N+1 张，所有原图顺延为内容页）。样图固定取 `coverPlanOf(plans)`，按角色走封面版式与封面参考开关；内容页参考图取 `plan.sourceIndex` 对应原图，合成封面不带参考。中文链路允许在样图确认前对任意一张内容页单张生成看效果（`canGenerateSingleImage`：内容已确认且封面已确认）；单张只改 `status/imageId`，不进 `sampleVersion` 哈希；批量仍要求 `confirmedSampleVersion === sampleVersion`，已 done 的页会被 `isPlanComplete` 跳过。
- 所有 LLM 调用都有真实进度：`chatJson` 的 `onProgress` 通过流式 delta 上报首 token、已接收字符数和耗时，驱动 OCR、结构整理、内容分析和生成计划的子步骤；不伪造 `done/total`。
- 英文翻译由 `lib/link/translate.ts` 完成：输入标题、选中段落（带 id）、标签、摘要/观察和每图文字行，输出 `LinkTranslation`（标题、逐段英文、英文标签、摘要、观察、`imageLines`）；翻译预算 12k、重试上限 24k，`assertTranslationComplete` 校验段落覆盖和每图文字行，推理模型输出被截断时会触发重试而不是静默写入空行。
- 中文样图和英文样图是两个节点，各自只认自己的版本链：`sampleVersion` / `confirmedSampleVersion` 与 `enSampleVersion` / `confirmedEnSampleVersion`；英文样图要求 `translation` 已存在且未过期。
- 批量生成只处理 `role === 'page'` 的计划，封面固定走样图链路；`runImageTask` 为每张图维护独立 `AbortController`、独立 partial 和状态落库；中文 `batch` 只处理 `imagePlan`，英文 `en-batch` 只处理 `enImagePlan`，两边进度、失败状态和停止互不影响。批量用 2 个 worker 并发调 `runImageTask`，但每张都能单独「停止这张」或「重新生成」，停掉一张不会中断余下图片；「停止」只 abort 当前语言所有图片任务与批量 controller。批量收尾先把目标里残留的 `generating` 恢复为 `idle` 再 `persistDraft`，API 读库也会把异常 persisted `generating` 清洗成 `idle`，避免刷新后永久卡生成中。
- 运行态按链路拆成 `runningZh` / `runningEn`：中文生图与英文翻译/生图可以同时跑；抓取、OCR、重新分析这些公共阶段属于中文锁，启动时会中止英文链路，避免分析重跑与英文写入互相覆盖。`persistDraft` 在写入前读取最新的 `get().draft`，并发时不会用旧快照覆盖对方。
- 生成图上文字会剔除第三方作者署名、账号、水印行（`lib/link/author-filter.ts`）以及话题标签/栏目条等噪声行，提示词逐行用「」列出文字并要求逐字一致、禁止增删，负面约束会带上 `authorTerms` 里的具体账号，并要求右下角只绘制配置的署名；封面默认用 `generationConfig.coverUseReference` 带原封面参考图，内容页仍看 `useReference`。生成规格统一为小红书 3:4（1080x1440）：默认 `generationConfig.size` 为 `1080x1440`，图片接口按兼容竖版尺寸请求，成功后在浏览器侧用 canvas 按安全区居裁切并缩放为 1080x1440 再校对/落库；旧项目保存的 `1024x1536` 在读取清洗时迁移为 `1080x1440`，清空旧样图/生成图状态并提示重新生成。封面参考图只用于识别主体/主题信息，`input_fidelity` 使用 `low`，提示词要求重新设计构图、镜头、场景、背景、配色和装饰；内容页按 `LinkImagePlan.structure`（`layout` / `panels` / `textPlacement`）锁定分格数量、文字位置和阅读顺序，`illustration` 只描述表面重绘（背景、配色、光影、道具、材质、表情），不能用构图变化破坏版式。`buildImagePlans` 要求模型把 `textLines` 输出成 `{panel, text}` 对象数组，`textLineIndexes` 和每行归属由 `parsePageContent` 派生；旧格式的字符串行和 `textLineIndexes` 做作者过滤后的重映射、去重和补齐兜底，只有版式骨架缺失/分格数不一致才触发重试；输出仍包含所有页并参与样图版本 hash。没有 `structure` 的旧计划会由 `ensureImagePlans` 用已有 OCR 自动重建，并在批量/单张生成前被拦截。`coverVisual` 也要求新的画面安排而不是复述原封面。英文图提示词英文文字规则不变。图片生成遇到上游 HTTP 400 内容政策拦截时，由 `lib/link/policy-retry.ts` 与 `lib/link/generate.ts` 的 `optimizeLinkImagePrompt` 自动调用文本模型只改写主题、画面描述和画风说明，逐字保留图上文字行、版式结构锁、署名、尺寸规格、作者过滤和负面约束；优化后原参考图配置重试一次，若仍是内容政策 400 且原请求带参考图，再去掉参考图重试一次，最多 3 次图片调用。优化结果只用于当次生成，不写回草稿或改变 `sampleVersion`；优化失败也记录原因并走参考图回退，最终仍失败才把该图计划标成 `error` 并返回包含原始上游错误的提示。画风由 `generationConfig.styleNote` 控制，`lib/link/style-presets.ts` 提供手绘插画、日系漫画、扁平矢量、写实摄影、3D 黏土等明确的正负向预设，生成配置面板可一键写入并继续自定义；空值时使用加严后的默认手绘插画描述，提示词追加“画风一致性”约束，避免模型自行滑向水彩/彩铅儿童绘本风。
- 样图生成前会先做一次文字和水印校验，通过后才落库；`lib/link/verify.ts` 用视觉模型 OCR 生成图并与预期文字比对，中文写 `draft.sampleCheck`、英文写 `draft.enSampleCheck`；`text-compare.ts` 按归一化字符池判断，能容忍 OCR 拆行、并行和图中 logo 文字，并把配置署名等允许行排除在缺行/多余/错字之外。生图提示词会写明必须画出的文字总行数并要求逐行全部出现；封面和内容页若出现缺行或错字，会先去掉参考图自动重绘一次，仍不通过则保留结果并标记“需检查”。
- 最终交付物由 `lib/link/preview.ts` 的 `buildDelivery(draft, language)` 按语言派生：中文标题和标签优先取 `coverBrief`（标题走 `coverTitleOf`，与选中的封面主标题一致），正文优先用 `coverBrief.caption`（为空时回退 `noteContent.segments`，再回退 `caption.cleaned`），`coverLines`、`hook` / `cta` 一并输出；英文用 `translation`。`delivery.publish` 由 `lib/link/publish-spec.ts` 的 `buildLinkPublish` 统一生成小红书发布载荷：标题 ≤20 字、正文 + CTA + 话题行 ≤1000 字、话题 ≤10 个、图片 ≤18 张，超限时按段落/字符截断并写入 `warnings`，图片超限写入 `errors`；`buildMarkdown` / `buildJson` 同步接收语言并输出「小红书发布文案」区块，JSON 仍保留 `author` 等溯源字段。标题候选解析限制 20 字，英文翻译标题同样限制 20 字；标签统一去 `#`/去空白/去重并限制 10 个。标题、hook、段落、CTA、封面行和英文翻译中的 `#`/`＃` 话题由 `publish-spec.ts` 的 `splitTitleAndTags` / `stripHashtags` / `mergeXhsTags` / `cleanLinkSource` 在抓取、读库清洗、封面建议解析、翻译解析和交付派生时统一剥离并合并进 `tags`；`buildLinkPublish` 只在 `bodyWithTags` 末尾追加一次标签行，标题和正文本身不带话题，20 字计数与截断在剥离话题之后进行。旧数据通过 `linkRepo.sanitizeSource` / `sanitizeCoverBrief` / `sanitizeTranslation` 读库时自动修复。
- 结果预览的「导出 ZIP」由 `features/links/exportPackage.ts` 组装，一个包只含一种语言：`publish/title.txt`、`publish/body.txt`、`publish/tags.txt`、`publish/publish.md`，图片按输出槽位命名为 `images/01-cover.*`、`02-page-01.*`，另有 `result.md/json`（英文为 `result-en.*`）和 `manifest.json`；实际扩展名按 MIME 统一，Markdown/JSON/manifest 中的文件名保持一致。manifest v2 带 `targetPlatform: xiaohongshu`、`spec`、`publish` 计数/校验、`imageFiles` 和缺失图信息；缺图记为 `missing` 并在 toast 提示，发布硬错误（如图片 >18）会阻止导出。
- 时间展示统一由 `src/lib/date-time.ts` 处理：详情/元信息用本地时区 24 小时制 `YYYY/MM/DD HH:mm:ss`，列表/历史用 `MM-DD HH:mm`，日期-only 用 `YYYY/MM/DD`，非法非空值显示 `—`；`contentVersion` / `analysisVersion` / `confirmedVersion` / `translationVersion` / `noteVisionVersion` 常存 ISO 快照时间，展示时用 `formatVersionStamp` 格式化，而 `coverVersion` / `sampleVersion` 等 hash 版本原样保留。存储值和比较逻辑保持原样；Markdown 发布说明使用本地可读时间，JSON / manifest 仍保留原始 ISO。
- `analysisVersion === contentVersion` 才允许人工确认，重新抓取会让已有分析和确认失效，同时清空翻译和英文图；生成配置变化只清空对应语言的样图确认。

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
| 端点只读 env | 端点、模型、Key 都由 `.env` 管理，避免页面状态和多来源；baseUrl/model 用 define 注入，Key 只在代理里注入 |
| 测试用 Node 内置 runner | 纯逻辑测试不需要浏览器环境，`pnpm test:workflows` 直接跑 `*.test.mjs` |
| 不做生产 relay | 纯静态部署没有同源转发；开发/预览用 Vite proxy 按 `RELAY_TARGET*` 转发并注入 Key |
| 参考图默认走 `/images/edits` | 角色一致性靠参考图；只接受 JSON image 的中转用 `VITE_IMAGE_REF_MODE=generations` 兜底 |

## 当前缺口

- 离线测试覆盖操作链路与状态转换，不替代真实模型兼容性验证。
- 没有自动依赖边界校验，目录规则靠约定。
- 页面不能切换端点；修改 `.env` 后需要重启 dev server（`define` 在启动时取值）。
- 生产环境仍受 CORS 与鉴权限制；开发/预览用 `/api/relay*` 代理并注入 Key，静态部署没有。
- 角色卡和链接拆解数据只存在当前浏览器；换设备不同步，角色卡支持 ZIP 导出/导入。
- 弹窗状态只在内存；角色卡与链接拆解数据在 IndexedDB，刷新可恢复；运行中的模型请求不续跑。
