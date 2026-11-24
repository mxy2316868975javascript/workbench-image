# AI 生图工作台 · Image Workbench

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/mxy2316868975javascript/workbench-image/actions/workflows/ci.yml/badge.svg)](https://github.com/mxy2316868975javascript/workbench-image/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D20.19-339933?logo=node.js&logoColor=white)](package.json)

纯浏览器端的 AI 生图工作台：支持文生图、图生图、批量生成、提示词模板与漫画工作室。图片、历史、设置和 API Key 只写入本机 IndexedDB，数据只存本机，自带 API Key（BYOK），没有后端存储。

本地演示：`npm run dev` 后打开 `http://localhost:5173/?demo=1` · [English](README.en.md) · [快速开始](#快速开始) · [第三方来源与许可](THIRD_PARTY_NOTICES.md)

> 本项目是独立开源项目，与 OpenAI 无隶属或官方合作关系。

## 目录

- [界面截图](#界面截图)
- [功能](#功能)
- [快速开始](#快速开始)
- [配置](#配置)
- [数据与隐私](#数据与隐私)
- [备份与恢复](#备份与恢复)
- [部署](#部署)
- [第三方来源与许可](#第三方来源与许可)
- [已知限制](#已知限制)
- [关键词 / Keywords](#关键词--keywords)
- [贡献](#贡献)
- [许可](#许可)

## 界面截图

| 深色主题 | 浅色主题 |
| --- | --- |
| ![AI 生图工作台深色主题](docs/screenshots/main-dark.png) | ![AI 生图工作台浅色主题](docs/screenshots/main-light.png) |

![AI 生图提示词模板库](docs/screenshots/templates.png)

![反推重绘：原图反推 Prompt 并以原图为参考重绘](docs/screenshots/reverse.png)

不配置 API Key 也可以打开 `?demo=1` 查看示例任务与图片；演示模式不会调用真实端点。GitHub Pages 部署完成后，同一参数可在 `https://mxy2316868975javascript.github.io/workbench-image/?demo=1` 使用。

## 功能

### 生成

- **流式输出**：`stream: true` 直连兼容 OpenAI 协议的端点，SSE 逐事件解析，进度块实时写入日志控制台。
- **批量生图**：1–10 张，全局并发数 1–6，队列自动调度、槽位复用，整批取消与失败重试。
- **图生图**：参考图走 `/images/edits`（multipart），支持点击选择、拖拽、剪贴板粘贴，最多 4 张；任务与历史记录带「图生图」标识，重新生成时参考图一并还原。
- **百分比进度**：每张卡片独立的百分比与进度条（时间渐近曲线 + SSE chunk 修正），批量任务显示整批均值。
- **提交预检**：提交前检查端点、Key、模型、透明背景与 JPEG 冲突、参考图数量/类型/体积，给出张数、预计时长与排队位置；中文输入法组合中不会误触 ⌘Enter。
- **草稿恢复**：左栏输入自动保存，文字镜像到 localStorage，参考图存 IndexedDB；刷新或重开浏览器后恢复并提示，支持一键清空与 5 秒撤销。
- **日志流**：底部可展开/全屏的日志抽屉，时间戳、级别着色、按单张图片过滤、自动滚动、复制。

### 历史与预览

- **历史记录**：按任务分组，查看、复制、编辑旧提示词、回填生成面板、重新生成、删除单图与整任务（级联），支持任务与图片批量删除。
- **灯箱预览**：从 IndexedDB 取原 Blob，滚轮缩放、拖拽平移、上下张切换、下载、复制提示词、元信息（耗时 / tokens / 改写后提示词）。
- **删除确认**：单图、整任务、批量删除与灯箱内删除统一确认；清空数据库需输入「清空」二次确认。
- **持久化**：刷新或关闭页面后历史与图片保留；中断的任务下次启动标记为失败，可手动重试；顶栏显示 IndexedDB 存储用量。

### 提示词模板与风格库

所有模板都从「模板」入口打开；运行时库首次使用时才联网拉取并缓存到本机。

- **跨境电商详情页 / 主图（ecom-pdp）**：来自 [1click-ecom-detailpage](https://github.com/coolqoo/1click-ecom-detailpage)，按产品 / 渠道 / 转化驱动力 / 卖点生成英文 Prompt，主图 5 种、详情页 10 种图片类型。
- **vane 玩法合集**：来自 [vane-gpt-image-skills](https://github.com/VaneAi888/vane-gpt-image-skills)，5 种玩法：表情包、电影海报、书页里的电影、宠物写真、微信红包封面。
- **电商执行卡（视觉文案 SOP）**：来自 [ecommerce-visual-copywriting-skill](https://github.com/feichanggege/ecommerce-visual-copywriting-skill)，6 种图片任务、KV1 规则、标题/副文案字数检查、证据账本与广告法提示。
- **文档配图（三风格）**：来自 [Document-illustrator-skill](https://github.com/op7418/Document-illustrator-skill)，渐变玻璃卡片、数字极简票券、扁平矢量插画。
- **cc2image 模板大全**：来自 [awesome-gpt-image-2](https://github.com/freestylefly/awesome-gpt-image-2)，13 分类 46 模板，编辑 `[]` 占位符即出 Prompt；按需拉取。
- **Gorden 图片型 PPT**：来自 [GordenSuperPPTSkills](https://github.com/GordenSun/GordenSuperPPTSkills)，七段式信息图结构、19 种视觉框架、9 种风格库；按上游要求保留署名。
- **PPT 逐页生图**：来自 [codex-ppt-skill](https://github.com/Ronnie2025/codex-ppt-skill)，全局风格块 + 逐页提示词，13 种版式。
- **cc2image 内容配图**：来自 [cc2image](https://github.com/izscc/cc2image)，封面 / 正文 / logo 三种模式，49 套中文内容风格 + 8 套图标风格。
- **小黑怪诞正文配图**：来自 [ian-xiaohei-illustrations](https://github.com/helloianneo/ian-xiaohei-illustrations)，固定 IP 角色 + 手绘线稿 + 红橙蓝批注。
- **花叔 Design 风格库**：来自 [huashu-design](https://github.com/alchaincyf/huashu-design)，92 种设计风格 + 9 款 AI 生图风格，按「Mood, Not Layout」产出短 Prompt；按需拉取。
- **极简 Zine 海报**：来自 [gc-minimal-zine-poster](https://github.com/LiamGvchi/gc-minimal-zine-poster)，纸感留白与单一高饱和色。
- **论文方法图解**：来自 [paper-craft-skills](https://github.com/zsyggg/paper-craft-skills)，sketchnote 与 paper-figure 两种风格。
- **手绘风格配方库**：来自 [hand-drawn-styles](https://github.com/threerocks/hand-drawn-styles)，23 个编号画风配方；按需拉取。
- **GPT Image 2 精选画廊**：来自 [GPT-Image2-Skill](https://github.com/wuyoscar/GPT-Image2-Skill)，171 条编号案例 + 提示词工艺原则；按需拉取。
- **自定义模板**：正文用 `{{key}}` 占位 + 字段定义，模板存 IndexedDB。

### 图片反推（独立入口）

顶部「图片反推」是单独的上传 → Prompt 模块，不进入组图策划，也不创建反推项目：

- 上传一张或多张 PNG / JPEG / WebP，逐张反推；单张 20MB，总计 80MB，最多 10 张。
- 每张图可单独反推、重新反推、编辑 Prompt、查看结构化分析。
- 结果支持「复制 Prompt」和「去生图」；「去生图」只把 Prompt 填入主生图面板并切到生图工作区，不自动把原图作为参考图。
- 图片和 Prompt 保存在本机独立草稿里，刷新后恢复最近一次；清空即删除。
- 复用同一套反推设置和文本端点回退，不新增模型配置。

需要原图参考重绘时，继续用下面的「反推重绘」逐张模式。

### 反推重绘

「反推重绘」有两个模式，默认进入「组图策划」：

**组图策划（推荐）**

1. **导入笔记**：从小红书链接或本地导入一组图片，记录来源笔记标题和作者。
2. **定风格与 IP**：一次分析整组图片，只生成纯视觉风格 Prompt（媒介、线条、配色、光线、单幅构图、情绪），不把原笔记角色、场景、剧情写进风格；再从「原创 IP 库」选择角色，或输入设定让 AI 生成六视图角色设定表。IP 只做画面主角，不进入文章正文。
3. **写文案与画面**：先按原文文案风格生成完整文章和 3–10 个分段；再基于最终文章、选中的 IP 和纯风格 Prompt，生成一条整组系列标题、每段中文图上短句、中文画面提示和英文单幅画面 Prompt。系列标题和短句由模型直接画进图里，可手动修改；正文或分段修改后，画面方案会标记过期，可一键重新生成。
4. **出组图**：每段一张单幅插画，图上有系列标题和这一段的短句；默认把 IP 设定表作为角色参考图走 `/images/edits`，可在确认卡关闭参考图。默认先生成 1 张样张，确认 IP 长相、文字和段落内容后再批量生成剩余图片。结果网格支持单张重新生成、查看、下载，也可导出方案 Markdown；灯箱会按分段顺序聚合所有已生成图片，支持左右箭头和键盘切换。

导入的原图可以点击缩略图全屏预览，左右切换全部导入图并下载。原创 IP 库存在本机 IndexedDB，可导出 / 导入 JSON；角色设定表只由 AI 生成，不支持上传。旧版 v2 组图方案可以保留文章，只重新生成画面方案来补齐图上文案；旧版风格总结缺少纯风格约束，需要重新一起反推。

**逐张反推**

保留原有的逐张反推和重绘：

- 批量上传 PNG / JPEG / WebP，数量不设上限；单张 20MB、总计 80MB。
- 每张图单独反推 Prompt，可编辑；重绘始终把原图作为参考图走 `/images/edits`。
- 全部反推 / 全部重绘 / 单张重试；结果进入历史，带「反推重绘」徽标，支持灯箱、下载、删除。

**通用**

- 反推优先使用「反推设置」里的视觉端点；未配置视觉模型或本地视觉 relay 未启用时，自动使用「漫画」设置里的文本模型（该模型必须支持 `image_url` 图片输入）。
- 反推项目（原图、单张 Prompt、纯风格、IP 选择、文章、分段、画面方案、图上文案和任务映射）自动保存在本机 IndexedDB，刷新后恢复；原创 IP 库单独保存在全局 IndexedDB，可跨项目复用。

### 漫画工作室

- **角色设定**：描述 + 参考图生成角色六宫格设定表，作为后续分镜的一致性参考。
- **AI 剧本与分镜**：文本端点与生图端点解耦，脚本、分镜、逐格生图、导出。
- **独立设置**：漫画文本端点、Key、模型单独保存，不混用生图配置。

### 界面

- 深色 / 浅色 / 跟随系统三档主题。
- 左右侧栏一键收起/展开，宽度过渡动画，偏好写入 localStorage。
- 窄屏（<1024px）自动切换「生成 / 看板」页签；多任务并行时最近 6 个任务持续可见。

## 快速开始

环境要求：Node.js >= 20.19（推荐 22 LTS）、npm 10+、较新的 Chrome / Edge / Safari / Firefox。

```bash
npm ci
cp .env.example .env.local   # 可选：填写端点与模型；不要写真实 Key
npm run dev                  # http://localhost:5173
```

首次打开若未配置端点或密钥，会自动弹出设置面板。所有配置（含密钥）只存本浏览器 IndexedDB。

常用命令：

```bash
npm run lint       # ESLint
npm test           # Vitest
npm run typecheck  # tsc
npm run build      # 类型检查 + 生产构建
npm run preview    # 本地预览 dist
```

## 配置

### 环境变量

| 变量 | 作用 | 默认值 |
| --- | --- | --- |
| `VITE_DEFAULT_BASE_URL` | 生图端点 Base URL | `/api/relay/v1` |
| `VITE_DEFAULT_API_KEY` | 生图密钥（仅 dev 生效） | 空 |
| `VITE_DEFAULT_MODEL` | 生图模型 | `gpt-image-1` |
| `VITE_TEXT_BASE_URL` | 文本端点（漫画脚本 / 分镜） | `/api/relay/v1` |
| `VITE_TEXT_API_KEY` | 文本密钥（仅 dev 生效） | 空 |
| `VITE_TEXT_MODEL` | 文本模型 | `gpt-4o-mini` |
| `VITE_VISION_BASE_URL` | 反推视觉端点（必须支持图片输入） | `/api/relay-vision/v1` |
| `VITE_VISION_API_KEY` | 视觉密钥（仅 dev 生效） | 空 |
| `VITE_VISION_MODEL` | 视觉模型，反推必填 | 空 |
| `RELAY_TARGET` | 图片 relay 的上游地址（仅 dev / preview） | `https://api.openai.com` |
| `RELAY_TARGET_TEXT` | 文本 relay 的上游地址；文本 Base URL 配 `/api/relay-text/v1` 时使用 | 空 |
| `RELAY_TARGET_VISION` | 视觉 relay 的上游地址；反推 Base URL 配 `/api/relay-vision/v1` 时使用 | 空 |
| `EGO_BROWSER` | `ego-browser` 可执行文件路径（小红书导入，仅 dev / preview） | PATH / `~/.local/bin` |

**密钥安全**：`VITE_*` 会被 Vite 打包进前端产物，等同于公开信息。生产构建检测到名称像密钥的 `VITE_*` 非空会直接失败；真实 Key 请在应用「设置」面板填写，只存 IndexedDB。开发环境可以用 `.env.local`，但不要提交。

### 内置 relay

部分上游不返回 CORS 头，浏览器无法直连。`server/relay-middleware.ts` 在 dev/preview 进程内用 `node:http2` 直连上游并逐字节 pipe，只转发、不存储。relay 只接受本机回环请求（`127.0.0.1` / `::1`），并校验 Host / Origin；不要用 `--host 0.0.0.0` 把 preview 暴露到局域网或公网。

图片和文本是两个不同上游时，用两个 relay 前缀：

```bash
VITE_DEFAULT_BASE_URL=/api/relay/v1
VITE_TEXT_BASE_URL=/api/relay-text/v1
RELAY_TARGET=https://图片端点
RELAY_TARGET_TEXT=https://文本端点
```

反推重绘的视觉端点再用第三个前缀：

```bash
VITE_VISION_BASE_URL=/api/relay-vision/v1
RELAY_TARGET_VISION=https://视觉端点
```

`RELAY_TARGET` / `RELAY_TARGET_TEXT` / `RELAY_TARGET_VISION` 只写 origin，不要带 `/v1`；relay 会保留前端请求里的 `/v1/...` 路径。三个上游都需要支持 HTTP/2；只支持 HTTP/1.1 的本地服务请改用直连 + CORS，或自建网关。

生产静态部署没有 relay，需要把设置里的 Base URL 换成支持 CORS 的端点，或自行托管带访问控制的转发层。

### 小红书链接导入（ego lite）

反推工作区的「从小红书导入」会把分享链接交给本机 [ego lite](https://lite.ego.app/) 打开，读取笔记页的 `__INITIAL_STATE__` 或 `.media-container` 图片，再由本地 `/api/xhs/image` 代理从 `*.xhscdn.com` / `*.rednotecdn.com` 下载。服务端不直接抓小红书接口，也不经过第三方解析服务。

前置条件：

1. 安装 ego lite 并完成首次初始化，确认 `ego-browser` 在 PATH 或 `~/.local/bin`。
2. 用 `npm run dev` / `npm run preview` 启动本地服务；静态部署没有 `/api/xhs` 接口。
3. 如果笔记要求登录或人机验证，先在 ego 浏览器里完成，再回来重试。

`/api/xhs` 只接受本机回环请求；图片代理只允许小红书 CDN、限制 25MB、校验图片魔数并带 `nosniff`。解析结果缓存 5 分钟，导入后的图片会按反推模块规则压成 WebP 并写入 IndexedDB。导入成功后会自动进入「定风格」，并记录来源笔记标题和作者。视频笔记、过期链接和无法登录的笔记会返回明确错误。可用 `EGO_BROWSER=/path/to/ego-browser` 指定可执行文件。

反推优先使用「反推设置」里的视觉端点；如果未配置视觉模型，或视觉端点仍是本地 `/api/relay-vision` 但没有设置 `RELAY_TARGET_VISION`，会直接使用「漫画」设置中的文本端点/模型（`VITE_TEXT_BASE_URL` / `RELAY_TARGET_TEXT`，该模型必须支持 `image_url` 图片输入），不会先发 404。视觉端点实际返回 404 时也会自动回退。文章、分段和画面方案使用文本端点；组图图片和 IP 设定表图片使用主生图端点，默认先生成 1 张样张。

## 数据与隐私

- 图片、历史、设置、API Key 只写入当前浏览器的 IndexedDB；没有账号、没有后端数据库、没有遥测。
- 生成时，提示词与参考图会发送到你配置的模型端点；这是生图本身必需的网络请求。原创 IP 的设定表作为角色参考图时也会发送到主生图端点。
- 部分模板库在首次点击加载时会访问 GitHub Raw / jsDelivr，只拉取模板文本与示例图地址，不上传你的提示词或图片。
- 从小红书导入时，分享链接只交给本机 ego lite 打开；解析出的图片经本地代理从 XHS CDN 下载，不经过第三方解析服务。
- API Key 在 IndexedDB 中不加密。任何能执行脚本的 XSS、恶意浏览器扩展或有权限的本地用户都可能读到它；建议使用限额、可随时吊销的 Key。
- 换浏览器、清理站点数据或使用隐私模式会导致本地数据不可用；需要迁移时请用「设置 → 数据备份」。

## 备份与恢复

设置面板提供「导出备份 / 导入备份」：

- 导出内容：全部任务、图片、自定义模板、漫画项目、生图设置和漫画设置。
- 默认排除：两个 API Key、模板库缓存、左栏草稿。
- 图片以 base64 写入单个 JSON，文件会比原始图片大约 33%；图片很多时建议分批或先清理历史。
- 导入会覆盖当前任务、图片、自定义模板和漫画项目；设置合并，但保留当前浏览器里的 Key。导入前会显示数量并二次确认。

## 部署

```bash
npm run build   # 输出 dist/
```

`dist/` 是纯静态文件。部署到 Vercel / Netlify / Cloudflare Pages / GitHub Pages 时，默认的 `/api/relay/v1` 不可用，需要在设置面板改成支持 CORS 的端点，或自建转发层。

GitHub Pages 演示由 `.github/workflows/pages.yml` 构建：设置仓库 Settings → Pages → Source 为 GitHub Actions，之后 push `main` 会部署只读演示（`https://mxy2316868975javascript.github.io/workbench-image/?demo=1`）。演示模式不读取任务与设置数据，也不调用真实 API；打开模板库时仍可能读取本地缓存或联网拉取。

## 第三方来源与许可

本项目代码以 [MIT](LICENSE) 发布。`src/lib/` 中整理或运行时加载的第三方提示词、模板、风格库与示例数据版权归各上游作者所有，按 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 列出的许可使用，不适用本项目的 MIT 许可。

- 运行时按需加载：`awesome-gpt-image-2`、`GPT-Image2-Skill`、`hand-drawn-styles`、`huashu-design`（均 MIT，URL 固定到 commit）。
- 代码内嵌模板：`1click-ecom-detailpage`、`vane-gpt-image-skills`、`cc2image`、`codex-ppt-skill`、`GordenSuperPPTSkills`、`ecommerce-visual-copywriting-skill`、`Document-illustrator-skill`、`paper-craft-skills`、`ian-xiaohei-illustrations`、`gc-minimal-zine-poster`。
- 早期版本中出现过的 AGPL / 非商业 / 无许可内容已移除，不再随本仓库分发；详见 NOTICES 的「已移除的内容」。

新增第三方内容前请先看 [CONTRIBUTING.md](CONTRIBUTING.md) 的许可规则：没有明确许可的内容不要合入。

## 已知限制

- 没有后端存储，也没有账号同步；数据只存在当前浏览器配置里。
- relay 只用于本机 dev/preview，不能当作生产转发层。
- 小红书导入依赖本机 ego lite 与 dev/preview 服务；登录 / 验证、视频笔记和过期链接无法自动解析。
- 运行时模板库依赖上游 GitHub / jsDelivr 可用性；首次加载需要联网，之后读本地缓存。
- 端点必须兼容 OpenAI 的图片生成 / 编辑协议；不同代理的事件格式可能不同。
- 图片备份是单文件 base64 JSON，超大历史可能超过浏览器内存或存储配额。
- 反推项目（原图、单张 Prompt、纯风格、IP 选择、文章、分段、画面方案、图上文案和任务映射）自动保存在本机，但暂不进入现有备份；生成结果任务会随历史一起备份。原创 IP 库可在 IP 库弹窗单独导出 / 导入 JSON。
- 独立「图片反推」的图片和 Prompt 保存在单独的 IndexedDB 草稿里，也不进入全局备份；模块内提供清空入口。
- 组图生成按分段逐张提交，会产生 N 次真实生图请求；默认先生成样张，完整 QA / 批量返修队列和 ZIP 导出暂未实现。
- 图上中文由模型直接绘制，可能出现错字、漏字或字形不稳；先看样张，改短句后重新生成。应用叠加文字暂未实现。
- 旧 v2 方案升级会清空分段与旧图片的任务映射，旧图片保留在历史但不再进入组图灯箱。
- 图片反推的原图预览支持缩放、左右切换和下载；反推重绘的原图预览以左右切换为主，原图/结果对比仍使用单独的对比弹窗。
- 图片反推的「去生图」只填充 Prompt，不自动带原图参考；需要原图参考时用「反推重绘」的逐张模式。
- 目前一组图只支持一个原创 IP；多角色同框、IP 库云同步和角色设定表手动修图暂未实现。
- 漫画工作室的文本能力依赖单独的文本端点，未配置时脚本 / 分镜功能不可用。

## 贡献

欢迎 issue 与 PR。流程、代码风格和第三方内容规则见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请不要开公开 issue，按 [SECURITY.md](SECURITY.md) 私密报告。

## 关键词 / Keywords

AI 生图、文生图、图生图、批量生图、提示词模板、本地优先、数据隐私、浏览器端、IndexedDB、BYOK；AI image generation, text-to-image, image-to-image, gpt-image, prompt templates, local-first, privacy-first, browser-only, bring your own key.

## 许可

[MIT](LICENSE) © 2026 Lemon。第三方内容许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
