# 架构与扩展约定

本文描述 `release` 骨架的分层、依赖方向和后续扩展方式。对应代码位于 `src/`。

## 目标

先建立一个能长期扩展的壳：工具链、样式系统、布局、状态层、路由和配置持久化。业务模块按 feature 逐个接入，不一次性搬运旧实现。

当前明确不做：生图、任务队列、历史记录、多工作区、服务端 relay。

## 运行时分层

```
main.tsx
└─ App
   ├─ ErrorBoundary          渲染错误兜底
   ├─ ThemeProvider          themeMode → html.dark
   ├─ HashRouter
   │  └─ AppRoutes
   │     └─ AppShell         TopBar + Outlet + StatusBar + ToastViewport
   │        ├─ HomePage
   │        ├─ IpStudioPage  占位页
   │        └─ NotFoundPage
   ├─ AboutDialog
   └─ SettingsDialog         模型配置
```

`App` 挂载时调用一次 `useSettingsStore.initialize()`：从 IndexedDB 读取配置，未配置时打开设置弹窗。

## 目录与依赖方向

```
src/
  app/          壳层：App、路由、布局、Provider、全局弹窗
  components/   components/ui 下的无业务组件
  features/     业务模块，每个模块只通过 index.ts 暴露公共 API
  pages/        不属于具体业务的页面
  settings/     模型配置：类型、校验、store、弹窗
  store/        跨模块 Zustand store
  lib/          无 React 依赖的工具
  styles/       Tailwind 入口与 CSS 变量
```

依赖规则：

- `lib` 不依赖 React、store 或组件。
- `store` 不依赖 React 组件，只依赖 `lib`。
- `components/ui` 只依赖 `lib`。
- `features/<name>` 可以依赖 `components/ui`、`lib`、自己的 store；不直接依赖另一个 feature 的内部文件。
- `settings` 是全局配置模块，可以被任意层引用；它不反向依赖 feature。

这些规则目前靠约定，没有自动校验。后续可加 dependency-cruiser 或 Biome 的 import 限制。

## 状态层

使用 Zustand，按领域拆 store：

| store | 位置 | 内容 |
| --- | --- | --- |
| `useAppStore` | `store/appStore.ts` | themeMode、resolvedTheme、当前弹窗、toast 队列 |
| `useSettingsStore` | `settings/useSettingsStore.ts` | 模型配置、字段错误、保存状态、连接测试状态 |

约定：

- store 只放跨组件状态。只在一个组件内使用的状态留在组件里。
- 异步流程放在 store 的 action 里，组件只触发动作和读状态。
- 派生值用 selector 计算，不额外存一份。
- 两个 store 之间不互相 import；需要协作时由组件或 `lib` 串起来。
- 后续业务量变大时，按 feature 建立独立 store，不要把所有状态塞进 `useAppStore`。

## 数据层

`lib/db/core.ts` 打开 IndexedDB，当前版本 1，只有一个 `settings` object store（无 keyPath，显式 key）。

`lib/db/settings.ts` 负责模型配置：

- `loadModelSettings()`：读取并合并默认值，损坏字段回退默认。
- `saveModelSettings()` / `deleteModelSettings()`。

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
| `/ip` | `features/ip/IpStudioPage.tsx` |
| `*` | `pages/NotFoundPage.tsx` |

设置和关于弹窗挂在 `App` 里，不属于任何路由，切换页面不会丢失状态。

要换成 `BrowserRouter` 时，需要同时给部署环境补 history fallback（GitHub Pages 需要 404.html 方案）。

## 网络与错误

`lib/http.ts` 的 `fetchJson` 统一处理：

- 15 秒超时（AbortController）
- 非 2xx 抛 `AppError`，读取 `error.message` 或 HTML 错误页的标题
- 非 JSON 响应给出明确提示
- 网络失败与超时分别归类

`lib/errors.ts` 定义 `AppError`（kind: network / http / timeout / storage / validation / unknown）和 `messageOf`。

`lib/models.ts` 只依赖 `fetchJson`，请求 `{baseUrl}/models`，返回去重排序后的模型 ID。

后续接入生图和文本请求时，建议沿用同一个错误模型；不要在各业务里各自拼错误文案。

## UI 与样式

- 设计 token 在 `styles/index.css` 的 `:root` 和 `.dark` 中，通过 `@theme inline` 映射为 Tailwind 颜色（`bg-panel`、`text-ink-2`、`border-line` 等）。
- 深色模式由 `html.dark` 驱动，`index.html` 在首屏前根据 localStorage 和系统偏好预设 class，避免闪烁。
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
6. 需要调用模型时，在 `lib` 建独立的请求模块，复用 `fetchJson` 和 `AppError`。

不要在 feature 之间直接 import；共享逻辑上移到 `lib`。

## 决策记录

| 决策 | 理由 |
| --- | --- |
| pnpm | 安装快、严格依赖树，避免幽灵依赖 |
| Biome 替代 ESLint + Prettier | 一个工具完成 lint、format、import 排序，配置更少 |
| Zustand 而不是手写 store | 省掉 subscribe / selector / equality 样板，便于按领域拆分 |
| HashRouter | 静态部署零配置；以后需要干净 URL 再换 |
| IndexedDB 存配置 | API Key 不落 localStorage；也为后续业务数据留位置 |
| 暂不引入测试框架 | 本轮只验证工具链和壳；测试在第一个业务接入时补 |
| 不做 relay | 纯静态骨架；端点是否需要代理由后续业务决定 |

## 当前缺口

- 没有测试。`typecheck` 和 Biome 只覆盖类型与静态规则，配置读写、路由和主题没有自动化回归。
- 没有自动依赖边界校验，目录规则靠约定。
- API Key 明文存 IndexedDB。
- 连接测试受 CORS 限制，错误提示能区分网络和 HTTP，但无法绕过浏览器策略。
- 主题和弹窗状态只在内存；主题偏好写 localStorage，弹窗状态刷新即丢。
