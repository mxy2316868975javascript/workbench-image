# 架构与扩展约定

本文描述 `release` 骨架的分层、依赖方向和后续扩展方式。对应代码位于 `src/`。

## 目标

先建立一个能长期扩展的壳：工具链、样式系统、布局、状态层、路由和 env 端点。业务模块按 feature 逐个接入，不一次性搬运旧实现。

当前明确不做：多页批量导出、产品图层、任务队列、历史记录、多工作区、生产环境 relay、OpenAI tool calling、页面内端点配置。

## 运行时分层

```
main.tsx
└─ App
   ├─ ErrorBoundary          渲染错误兜底
   ├─ HashRouter
   │  └─ AppRoutes
   │     └─ AppShell         TopBar + Outlet + StatusBar + ToastViewport
   │        ├─ HomePage
   │        ├─ SkillsPage        /skills
   │        ├─ CharactersPage    /characters
   │        ├─ ComicStudioPage   /image
   │        └─ NotFoundPage
   └─ AboutDialog
```

## 目录与依赖方向

```
skills/        项目 skill：<id>/SKILL.md + references/（构建时打包）
src/
  app/          壳层：App、路由、布局、Provider、全局弹窗
  components/   components/ui 下的无业务组件
  features/     业务模块，每个模块只通过 index.ts 暴露公共 API
  hooks/        React 流式消费 hooks，不依赖 store
  pages/        不属于具体业务的页面
  store/        跨模块 Zustand store
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、skills 加载器、漫画草稿模型
  styles/       Tailwind 入口与 CSS 变量
```

依赖规则：

- `lib` 不依赖 React、store 或组件。
- `store` 不依赖 React 组件，只依赖 `lib`。
- `components/ui` 只依赖 `lib`。
- `hooks` 只依赖 React 与 `lib`；不依赖 store，跨 store 的组合由 feature 完成。
- `features/<name>` 可以依赖 `components/ui`、`hooks`、`lib`、`store/appStore`（只做全局弹窗/toast 等 UI 动作）和自己的 store；不直接依赖另一个 feature 的内部文件。
- 端点只从 `lib/endpoints.ts` 读，页面不可配置；不要在组件里直接读 `import.meta.env`。
- 仓库根目录 `skills/` 是内容目录，只有 `lib/skills.ts` 通过 Vite glob 读取；不要从组件里直接 import Markdown。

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

- 打点在 `lib/openai/chat.ts` 的 `streamChat` 和 `lib/openai/images.ts` 的 `streamImage`。放在生成器层而不是 hooks，因为生图页的五个脚本层直接调 `chatText`，不走 hook。
- 只在 6 个里程碑写一行：开始、首字、进度、完成、失败、取消。不逐 token 写。
- 只记任务名（`StreamOptions.logLabel`）、模型、耗时、字数/张数、HTTP 状态。**不记提示词正文**，日志也不落库，刷新即清空。
- 文案集中在 `lib/model-activity.ts` 的 `describeActivity()`，UI 不拼句子。新增调用点时传 `logLabel` 即可。

## 数据层

`lib/db/core.ts` 打开 IndexedDB，当前版本 2：

- `settings`：v1 的通用 KV store（无 keyPath，显式 key）；当前存生图草稿 `comic-draft-v1`。
- `characters`：角色卡主记录，keyPath `id`，按 `updatedAt` / `nameLower` / `archived` 建索引。
- `characterImages`：封面与参考图，存 Blob，按 `characterId` 建索引。

端点配置不落库：端点和模型只从 env 读，API Key 由代理注入。角色卡仓储在 `lib/characters/repo.ts`，读取时用 `sanitizeCard` 修复旧记录，写入时卡片与图片在同一个事务提交，删除角色卡会一并清掉图片 Blob。

角色卡记录当前 `schemaVersion 2`，新增 `style` 字段保存出图画风；IndexedDB 结构不变，旧记录读取时补空字符串。小红书链接由本地 Vite 中间件 `scripts/xhs-extract.mjs` 读取分享页和配图，配图转 data URL 后交给 `VITE_TEXT_*` 多模态模型分析；应用不直接跨域请求小红书。静态构建没有这个中间件，前端退回手动粘贴 JSON。

生图草稿由 `lib/db/comicDraft.ts` 读写 `settings`，key 为 `comic-draft-v1`；只存已选图，不存全部候选，读取时用 `sanitizeComicDraft` 做宽松收窄，坏草稿回退默认值。

加新表时：

1. 在 `core.ts` 的 `WorkbenchDB` 里声明 store 和索引。
2. 提升 `DB_VERSION`，在 `upgrade` 里加 `if (oldVersion < N)` 分支。
3. 新建对应的 repository 文件，不要在其他地方直接调用 `getDB()`。
4. 读取时做 sanitize，旧记录或缺字段不能阻塞启动。

## 路由

使用 `HashRouter`。原因是静态托管不需要服务器 rewrite；代价是 URL 带 `#`。

当前路由：

| 路径 | 组件 |
| --- | --- |
| `/` | `pages/HomePage.tsx` |
| `/skills` | `features/skills/SkillsPage.tsx` |
| `/ip` | 重定向到 `/characters` |
| `/characters` | `features/characters/CharactersPage.tsx` |
| `/image` | `features/comic/ComicStudioPage.tsx` |
| `*` | `pages/NotFoundPage.tsx` |

关于弹窗挂在 `App` 里，不属于任何路由；技能页在路由内，切换页面会卸载正在运行的流。

要换成 `BrowserRouter` 时，需要同时给部署环境补 history fallback（GitHub Pages 需要 404.html 方案）。

## 网络与错误

`lib/http.ts` 的 `fetchJson` 统一处理：

- 15 秒超时（AbortController）
- 非 2xx 抛 `AppError`，读取 `error.message` 或 HTML 错误页的标题
- 非 JSON 响应给出明确提示
- 网络失败与超时分别归类

`lib/errors.ts` 定义 `AppError`（kind: network / http / timeout / aborted / storage / validation / unknown）和 `messageOf`。

`lib/models.ts` 只依赖 `fetchJson`，请求 `{baseUrl}/models`，返回去重排序后的模型 ID。

`lib/endpoints.ts` 暴露 `ENDPOINTS`（image / text / garment 的 baseUrl 和 model）。这些值由 `vite.config.ts` 的 `__WORKBENCH_ENDPOINTS__` define 注入，页面只读；API Key 不在其中。

开发/预览时 `vite.config.ts` 读取 `.env` 的 `RELAY_TARGET*` 和 `VITE_*_API_KEY`，把 `/api/relay`、`/api/relay-text`、`/api/relay-garment` 转发到对应上游，并按前缀截掉本地路径。代理会在 Node 侧给上游请求加 `Authorization`，Key 不进前端 bundle。代理只存在于 dev/preview，静态构建没有转发；上游 SSE 直接透传，不缓冲。更长、更具体的路径排在 `/api/relay` 之前，避免被宽前缀吃掉。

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
- `fetchJson` 只用于短请求；长连接走 `postEventStream` 或 `postFormStream`，默认 30 秒连接超时、60 秒空闲超时。
- 用户取消与超时分开：取消抛 `aborted`，连接/空闲超时抛 `timeout`，非 2xx 抛 `http`。
- 端点返回非 SSE（整段 JSON）时按单次结果处理；返回 HTML 网关错误页时只提取标题。
- 值为 `undefined` 的字段不下发；`extra` 最后合并，可覆盖默认请求体。
- 图片有参考图时默认走 multipart `/images/edits`（字段 `image[]`，`input_fidelity=high`）；`referenceMode: 'generations'` 时退回 JSON `image: [dataUrl]`，由 `.env` 的 `VITE_IMAGE_REF_MODE` 控制。

`hooks/useChatStream.ts` 与 `hooks/useImageStream.ts` 只做状态编排：累积增量、维护 partial 列表、处理取消与新请求覆盖；不直接读 env 或 store，端点由调用方传入。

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

### 项目 Skills

`skills/` 是仓库根目录的内容目录，每个 skill 一个子目录：

| 文件 | 作用 |
| --- | --- |
| `skills/<id>/SKILL.md` | frontmatter + 正文；正文作为 system prompt |
| `skills/<id>/references/**/*.md` | 可选参考资料，页面勾选后追加到 system |
| `skills/<id>/scripts/` | 只保留，不在浏览器执行 |

约定：

- `lib/skills.ts` 用 `import.meta.glob('/skills/*/SKILL.md', ...)` 构建时打包；references 用懒 glob，按需加载。
- 只匹配一层 `skills/*/SKILL.md`，`examples/` 里的嵌套 SKILL.md 不会变成独立 skill。
- frontmatter 标准字段是 `name` / `description` / `license` / `metadata.displayName`；项目扩展 `inputs` / `user` / `model` / `temperature` / `maxTokens`。
- 页面 `features/skills` 用 `hooks/useChatStream` + `ENDPOINTS.text`；端点来自 `VITE_TEXT_*`，页面不可配置，Key 由代理注入。
- 纯文本模式：不执行 `scripts/`，不提供搜索、子代理、文件写入。
- 路由用 `React.lazy` 按需加载，把 `yaml` 和 SKILL.md 内容拆出首屏 chunk。

已安装来源、commit 与许可见根目录 `skills/README.md`。

## UI 与样式

- 设计 token 在 `styles/index.css` 的 `:root` 中，通过 `@theme inline` 映射为 Tailwind 颜色（`bg-panel`、`text-ink-2`、`border-line` 等）。
- 配色是单一浅色的「摄影纸」：象牙纸底、银盐墨字、安全灯琥珀强调，`body` 底色叠一层细颗粒噪点（只铺页面底，卡片保持平滑）。没有深色模式，也不再读系统主题。
- 纸面色块上的字用 `text-on-accent`，不要写 `text-white`；遮罩层用 `bg-scrim/*`，不要写 `bg-black/*`。新增这两类语义时优先扩 token，别落硬编码色。
- `components/ui` 提供 Button、IconButton、Input、Textarea、Select、Field、Badge、Spinner、EmptyState、Modal。
- 类名统一用 `lib/cn.ts` 的 `cn()` 合并。
- `Modal` 用 portal 渲染，处理 Esc、点击遮罩、初始焦点、焦点恢复和 body 滚动锁定。

新增组件时优先放进 `components/ui`，带业务语义的组件放进对应 feature。

## 扩展一个 feature

以新增 `features/xxx` 为例：

1. 建目录：`features/xxx/XxxPage.tsx`、`features/xxx/index.ts`。
2. 需要状态时建 `features/xxx/useXxxStore.ts`，只依赖 `lib`。
3. 在 `app/router.tsx` 注册路由。
4. 在 `app/layout/TopBar.tsx` 的 `NAV_ITEMS` 加入口。
5. 需要持久化时，在 `lib/db` 加 repository，并按上面的步骤升 DB 版本。
6. 需要调用模型时，用 `lib/openai` + `lib/endpoints.ts`；不要在 feature 里读 `import.meta.env` 或拼端点。

不要在 feature 之间直接 import；共享逻辑上移到 `lib`。

## 决策记录

| 决策 | 理由 |
| --- | --- |
| pnpm | 安装快、严格依赖树，避免幽灵依赖 |
| Biome 替代 ESLint + Prettier | 一个工具完成 lint、format、import 排序，配置更少 |
| Zustand 而不是手写 store | 省掉 subscribe / selector / equality 样板，便于按领域拆分 |
| HashRouter | 静态部署零配置；以后需要干净 URL 再换 |
| 端点只读 env | 端点、模型、Key 都由 `.env` 管理，避免页面状态和多来源；baseUrl/model 用 define 注入，Key 只在代理里注入 |
| 暂不引入测试框架 | 本轮只验证工具链和壳；测试在第一个业务接入时补 |
| 不做生产 relay | 纯静态部署没有同源转发；开发/预览用 Vite proxy 按 `RELAY_TARGET*` 转发并注入 Key |
| Skills 用目录式 SKILL.md | 兼容社区 agent skill；references 按需加载，scripts 只在仓库保留 |
| 标题在应用内排版 | 图片模型画中文不可控；文字层可以改字不改图，导出时再合成 |
| 参考图默认走 `/images/edits` | 角色一致性靠参考图；只接受 JSON image 的中转用 `VITE_IMAGE_REF_MODE=generations` 兜底 |

## 当前缺口

- 没有测试。`typecheck` 和 Biome 只覆盖类型与静态规则，env 端点、路由和主题没有自动化回归。
- 没有自动依赖边界校验，目录规则靠约定。
- 页面不能切换端点；修改 `.env` 后需要重启 dev server（`define` 在启动时取值）。
- 生产环境仍受 CORS 与鉴权限制；开发/预览用 `/api/relay*` 代理并注入 Key，静态部署没有。
- Skills 只做纯文本提示词执行；不执行 `scripts/`，不提供搜索、子代理或文件写入。
- 生图一次只导出一页两格；多页批量导出、产品图层、局部重绘和长文自动拆页还没接。
- 生图草稿和角色卡只存在当前浏览器；换设备不同步，也没有导出/导入。
- 弹窗状态只在内存；生图草稿和角色卡在 IndexedDB，刷新可恢复。
