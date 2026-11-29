# Workbench Image

本地优先的 AI 生图工作台。当前是 `release` 分支上的空骨架：应用壳、路由、主题、模型配置和一个 IP 工坊占位页，没有生图、任务队列或业务模块。

## 当前状态

已包含：

- Vite 7 + React 19 + TypeScript 6 + Tailwind CSS 4
- Zustand：主题、弹窗、toast、模型配置
- HashRouter：`/` 首页、`/ip` IP 工坊占位页、`*` 404
- 模型配置：端点、API Key、模型、并发、默认参数，保存到 IndexedDB
- 连接测试：请求 `GET /models`，返回的模型可以直接点选填入
- Biome 负责 lint、format 和 import 排序

未包含：

- 生图、任务队列、SSE、历史记录
- 反推、正文配图、服装拆解等业务工作区
- 测试框架
- 开发期 relay

## 快速开始

要求 Node >= 20.19、pnpm 11。

```bash
pnpm install
pnpm dev
```

打开 <http://127.0.0.1:5173>。首次启动没有配置端点时，设置弹窗会自动打开。

macOS 上如果 `node` 指向 ChatGPT.app 等自带 Node 的宿主应用，构建可能报 `different Team IDs`。这类 Node 启用了 hardened runtime，会拒绝加载 npm 包里的原生模块；请改用 fnm 或 nvm 安装的 Node。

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

## 模型配置

- 配置保存在 IndexedDB 数据库 `workbench` 的 `settings` store，键为 `model`。
- API Key 明文保存，不加密。任何能执行脚本的页面、浏览器扩展或有权限的本地用户都能读到，建议使用可随时吊销的限额 Key。
- 连接测试请求 `{baseUrl}/models`。端点需要兼容 OpenAI 协议，并允许浏览器跨域；纯静态部署没有同源代理。
- 端点、模型、并发和默认尺寸都会校验；校验失败时不会发请求。

## 目录

```
src/
  app/          应用壳、路由、全局弹窗与 Provider
  components/   UI primitives
  features/     业务模块，目前只有 ip
  pages/        首页与 404
  settings/     模型配置的类型、校验、store 和弹窗
  store/        跨模块的 Zustand store
  lib/          无 React 依赖的工具：DB、HTTP、错误、className
  styles/       Tailwind 入口与设计 token
```

依赖方向：`features → components/ui → lib`，`store` 不依赖组件。详见 [docs/architecture.md](docs/architecture.md)。

## 部署

`pnpm build` 输出 `dist/`，可以部署到任意静态托管。HashRouter 不需要服务器 rewrite；代价是 URL 带 `#`。

## 文档

- [架构与扩展约定](docs/architecture.md)

## 许可

MIT，见 [LICENSE](LICENSE)。
