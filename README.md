# Workbench Image

本地优先的 AI 生图工作台。当前是 `release` 分支上的骨架：应用壳、路由、视觉、env 端点、OpenAI 兼容流式客户端、技能运行页、角色卡资产库和生图工具；任务队列、历史记录和批量导出还没接。

## 当前状态

已包含：

- Vite 7 + React 19 + TypeScript 6 + Tailwind CSS 4
- Zustand：主题、弹窗、toast
- HashRouter：`/` 首页、`/skills` 技能页、`/characters` 角色卡、`/image` 生图工具、`*` 404
- env 端点：图片、文本、服装的 baseUrl / model 来自 `.env`，页面只读
- OpenAI 兼容客户端：`/chat/completions`、`/images/generations` 与 `/images/edits` 流式、非 SSE 兜底、取消与超时
- React hooks：`useChatStream` / `useImageStream`
- Skills：`skills/<id>/SKILL.md` + `references/`，`/skills` 页面选 skill、勾 reference、流式运行
- 角色卡：`/characters` 支持增删改查、收藏/归档、封面与参考图；可从会话分析 JSON 导入，按镜头流式出图；IndexedDB v2 持久化
- 生图工具：`/image` 长文→简报→情绪曲线→页面规划→分镜→两格画布，参考图走 `/images/edits`，导出 1080×1440 PNG
- 开发代理：按 `RELAY_TARGET*` 转发 `/api/relay*`，并从 env 注入 Authorization
- Biome 负责 lint、format 和 import 排序

未包含：

- 任务队列、生成历史、多页批量导出
- 产品图层、反推、正文配图、服装拆解等业务工作区
- 图像局部重绘与生产环境 relay
- OpenAI tool calling、skill 脚本执行
- 页面内端点配置
- 测试框架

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
| `/api/relay-garment` | `RELAY_TARGET_GARMENT` | `/api/relay-garment/v1/...` → `{RELAY_TARGET_GARMENT}/v1/...` | `VITE_GARMENT_API_KEY` |

代理只在 `pnpm dev` 和 `pnpm preview` 生效；Key 只在 Node 侧的 `vite.config.ts` 读取并注入 `Authorization`，不进前端 bundle。上游返回的 SSE 会直接透传，不缓冲。

## 脚本

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 启动开发服务器 |
| `pnpm build` | 类型检查并构建到 `dist/` |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | 只跑 `tsc -b` |
| `pnpm check` | Biome 检查 |
| `pnpm check:fix` | Biome 检查并自动修复 |
| `pnpm check:secrets` | 扫描源码、脚本和构建产物中的密钥特征 |

`dev`、`build`、`preview` 先运行 `scripts/vite-runner.mjs`：它会跳过无法加载 Rollup 的 Node（例如 ChatGPT.app 自带的 Node），优先使用 fnm / nvm / Homebrew 的版本。

## 端点配置

端点只在 `.env` 配置，页面不可编辑。

| 用途 | 前端可见 | 上游目标 | 代理注入 Key |
| --- | --- | --- | --- |
| 图片 | `VITE_DEFAULT_BASE_URL` / `VITE_DEFAULT_MODEL` | `RELAY_TARGET` | `VITE_DEFAULT_API_KEY` |
| 文本 | `VITE_TEXT_BASE_URL` / `VITE_TEXT_MODEL` | `RELAY_TARGET_TEXT` | `VITE_TEXT_API_KEY` |
| 服装 | `VITE_GARMENT_BASE_URL` / `VITE_GARMENT_MODEL` | `RELAY_TARGET_GARMENT` | `VITE_GARMENT_API_KEY` |

- `baseUrl` / `model` 由 `vite.config.ts` 的 `define` 注入前端；Key 只在 Node 侧代理里读取，不上前端 bundle。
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
- images：`streamImage` 产出 `partial` / `completed`，`generateImages` 返回最终图，`imageToDataUrl` 生成预览地址
- 端点不支持 SSE 时自动按整段 JSON 解析；用户取消抛 `aborted`，连接超时与流空闲超时抛 `timeout`
- 组件里用 `useChatStream` / `useImageStream` 管理内容、状态与中止
- 库本身仍支持显式 `apiKey`，供直连或自己的后端使用

开发/预览时 `/api/relay*` 由 Vite 按 `RELAY_TARGET*` 转发；纯静态部署没有同源代理，端点需自行允许 CORS。

## Skills

项目 skill 放在仓库根目录，每个 skill 一个目录：

```
skills/
  README.md
  <id>/
    SKILL.md
    references/**/*.md
```

- `/skills` 页面读取 `skills/*/SKILL.md`，正文作为 system prompt；`references/` 勾选后追加到 system
- 端点来自 `VITE_TEXT_*`；Key 由代理注入，页面不可配置
- 纯文本模式：不执行 `scripts/`，不提供搜索、子代理、文件写入
- 已安装 `shendeng`（CC-BY-NC-4.0）和 `book-distiller`（MIT），来源与 commit 见 [skills/README.md](skills/README.md)
- 新增 skill 需要重新构建才会进生产；开发时 Vite 会热更新

格式细节（frontmatter、`inputs`、`user` 模板）见 [skills/README.md](skills/README.md)。

## 角色卡

角色卡可以手填，也可以只贴一个小红书链接：本地 dev/preview 服务读取分享页和配图，`VITE_TEXT_*` 视觉模型提取字段、画风和镜头。

- 链接分析需要 `pnpm dev` 或 `pnpm preview`；`/api/xhs/extract` 只存在于本地服务，静态部署没有，弹窗里保留“手动粘贴分析 JSON”兜底。
- 服务端只放行小红书域名和 `xhscdn.com` 配图，限制重定向、响应体积和超时；Cookie 和 Key 都不进前端。
- JSON 字段：`source`、`character`、`style`、`shots`。`character` 对齐表单字段，`style` 是画风锁定，`shots` 是出图镜头清单（最多 6 个，其中一个封面）。
- 解析后先确认字段、画风和每张的完整提示词，再逐张流式生成；结果直接作为封面或参考图保存。
- 画风随角色卡持久化（`schemaVersion 2`），旧卡片读取时补空字符串。
- 生图结果优先要求端点返回 `b64_json`；只给 URL 且浏览器无法下载时会明确报错。

## 生图工具

`/image` 把一篇长文拆成五层，再落到两格画布：

1. **内容简报**：核心观点、目标读者、主要情绪、行动建议
2. **情绪曲线**：5–8 个转折，每个转折有 purpose 和一句话摘要
3. **页面规划**：决定做几页，每页关联一个情绪转折
4. **分镜**：每页固定 2 格，写短标题 + 可画的画面描述
5. **画面**：应用把画风、角色卡和场景拼成固定 prompt，图片模型只画无字画面

- 文本模型走 `VITE_TEXT_*`；图片模型走 `VITE_DEFAULT_*`。
- 参考图默认走 multipart `/images/edits`；中转只接受 JSON `image` 数组时设 `VITE_IMAGE_REF_MODE=generations`。
- 标题默认站酷快乐体，可切马善政毛笔楷书，或上传 ttf/otf/woff/woff2（≤8MB，只存本机）；`[[ ]]` 标橙色强调。
- 两类内置字体都是 OFL-1.1；字体只在 canvas 叠加，不发给图片模型；导出 1080×1440 PNG。
- 草稿存 IndexedDB `settings` 的 `comic-draft-v1`，只保留已选图和自定义字体，不保留全部候选。
- 画布一次渲染一页两格，可以切换已应用的分镜页；多页批量导出、产品图层、局部重绘和长文自动拆页都还没接。

## 目录

```
skills/       项目 skill：<id>/SKILL.md + references/
src/
  app/          应用壳、路由、全局弹窗与 Provider
  components/   UI primitives
  features/     业务模块，目前有 characters、comic 和 skills
  hooks/        React 流式消费 hooks：聊天与图片
  pages/        首页与 404
  store/        跨模块的 Zustand store：主题、弹窗、toast
  lib/          无 React 依赖的工具：DB、HTTP、错误、env 端点、OpenAI 客户端、skills 加载器、className
  styles/       Tailwind 入口与设计 token
```

依赖方向：`features → components/ui → lib`，`store` 不依赖组件。详见 [docs/architecture.md](docs/architecture.md)。

## 部署

`pnpm build` 输出 `dist/`，可以部署到任意静态托管。HashRouter 不需要服务器 rewrite；代价是 URL 带 `#`。

静态产物没有 `/api/relay*` 代理：带鉴权的端点需要自己的 relay 转发并注入 Key，或改用免鉴权端点。

## 文档

- [架构与扩展约定](docs/architecture.md)

## 许可

MIT，见 [LICENSE](LICENSE)。
