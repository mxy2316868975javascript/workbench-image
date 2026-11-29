# AI 生图工作台 · Image Workbench

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/mxy2316868975javascript/workbench-image/actions/workflows/ci.yml/badge.svg)](https://github.com/mxy2316868975javascript/workbench-image/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%3E%3D20.19-339933?logo=node.js&logoColor=white)](package.json)

纯浏览器端的 AI 生图工作台：支持文生图、图生图、批量生成、提示词模板与正文配图。图片、历史、设置和 API Key 只写入本机 IndexedDB，数据只存本机，自带 API Key（BYOK），没有后端存储。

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
- **提交提示**：底部显示当前模型与预计耗时，空提示词时按钮禁用；不再自动做端点预检，设置页保留手动“测试连接”。中文输入法组合中不会误触 ⌘Enter。
- **草稿恢复**：左栏输入自动保存，文字镜像到 localStorage，参考图存 IndexedDB；刷新或重开浏览器后恢复并提示，支持一键清空与 5 秒撤销。
- **操作日志**：底部抽屉分「操作 / 系统」两页。所有文本、视觉和生图请求按一次调用聚合成结构化操作，实时显示状态、模型、端点、耗时、tokens、HTTP 状态、回退与事件；支持按工作区、类型、状态、级别和关键词筛选，可复制、导出 JSON。操作与事件持久化到 IndexedDB，刷新后保留，未完成操作标记为已中断。日志只保存元数据与截断预览，不记录 API Key。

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

### 个人 IP 工坊（复刻 personal-ip-image-pack）

顶部「IP 工坊」有「快速创建」和「完整 IP 包」两种模式。完整模式按 [personal-ip-image-pack](https://github.com/DoraRabbitYan/personal-ip-image-pack) 的阶段、版本和交付契约重构：

- **快速创建（默认）**：一个表单填名称、风格、一张照片并确认授权，点一次「生成可用 IP」，自动完成建项目、授权、照片可用、原型候选、采用和冻结 v1。不生成资产包与交付包；冻结结果为「未质检」，不伪造 QA 通过，完成卡里可以补质检。从新建到能被反推选中约 3 次交互。
- **五步门禁**：选择风格 → 肖像授权与照片预检 → 建立并冻结原型 → 扩展独立资产 → 验收与版本化交付。未确认授权、主图不可用或风格不支持该资产形态时，store 层直接拒绝生成。
- **六种风格**：IP-01 简笔涂鸦 / IP-02 清透扁平 / IP-03 粉蜡笔撞色 / IP-04 彩铅换装 / IP-05 治愈手帐 / IP-06 粗线撞色。资产形态按 supported / conditional / unsupported 路由；内置风格参考图在权利台账中均为 `pending_clearance`，因此固定 `text_spec_only`，不把参考图传给生图端点。
- **照片与授权**：最多 1 张主身份图 + 1 张辅助图，本机压缩后存 IndexedDB；生成时才作为参考图发送到用户配置的端点。AI 预检只判断可用性并提取照片中可见的特征，不推断年龄、种族、健康、宗教、性取向等敏感属性。
- **人物原型**：填写 identity_lock / visual_lock / do_not_change / mutable_fields，生成 dN 候选；逐项 QA 通过并显式确认后冻结为 vN，`approved_anchor` 指向 `prototype-vN-r1.png`。修改人物锁必须派生 dN+1，不覆盖旧 vN。
- **独立资产**：头像、半身贴纸、全身、全身贴纸、换装、场景卡、封面卡；只把 approved_anchor 当人物参考，不再用原始照片重新设计。要求真实透明背景的资产会检测实际 alpha；不达标只能留在 rework。失败资产最多 2 次定向重做。
- **版本与交付**：dN / vN / rN 三级版本；预览拼图只能由 QA 通过的源资产拼成，不能替代 source_asset。交付包包含 `contracts/character-spec-vN.yaml`、`delivery-manifest-rN.json`、`acceptance-qa-rN.md`、独立 PNG 和可选 `previews/`；默认不含原始照片和 input-brief。
- **旧数据迁移**：旧版原创 IP 库会自动迁移为「旧版 IP」，保留原 id 和设定表，可继续在反推组图里选择；补齐授权、照片和原型后可升级为完整 IP。

### 反推重绘

「反推重绘」有两个模式，默认进入「组图策划」。

**最快路径：顶栏「做图文」**

顶栏的「做图文」是任务级入口：粘贴小红书链接后，一次点击依次完成解析笔记、下载原图、反推文案风格、生成新文章、创建配图项目并生成 shot list，停在可审阅的文章与策略上；确认后再去生成图片。

- 主题词可留空，默认用笔记标题。
- 原创 IP 可选；不选时使用小黑默认形象，不需要先去 IP 工坊冻结原型。
- 运行中可取消；某个阶段失败时会停在原地，可从那一步重试，已解析的笔记和已下载的图片会复用。
- 开始前会清空当前反推项目，有二次确认。

也可以继续手动走下面的五步。

**小红书 → 小黑配图（手动五步）**

1. **导入笔记**：从小红书链接或本地导入图片；同时读取笔记标题、作者和正文（caption）。弹窗会显示正文预览和字数；正文字段只做文案风格参考，不直接作为最终文章。
2. **定风格与 IP**：一起反推时优先用笔记正文总结 `articleStyle`，图片 OCR 只做补充；纯视觉风格 Prompt 只用于理解原笔记的画面节奏和选题结构，不会进入最终生图。需要固定原创角色时，再从「IP 工坊」选择已冻结 vN 的 `approved_anchor`；不选则使用小黑。
3. **写文案**：围绕新关键词写一篇新文章，保留原文语气、标题套路、段落节奏和结尾互动，但不复制原文事实、句子、人物或场景。文章可手动修改。
4. **一键转正文配图**：点「生成小黑配图并打开」，把新文章 + 可选 IP 快照 + 来源信息交给「正文配图」工作区；自动生成 4–8 条小黑 shot list。之后在反推侧修改文章，配图工作区会提示上游已更新，可一键同步，不需要重新创建项目。
5. **生成与交付**：在正文配图工作区逐张生成、自动质检、人工确认和导出 zip；最终画面仍使用小黑视觉 DNA（纯白底、黑手绘线、红橙蓝批注），你的 IP 只替换角色，16:9 白底补边不裁剪。

小红书视觉风格不会覆盖小黑 DNA；如果后续需要真正把原笔记画风带进最终画面，必须作为新的显式模式，不能改默认路径。旧版组图方案保留兼容：没有 `outputMode: xiaohei` 的方案仍可用原来的分段画面方案和出组图流程。

导入的原图可以点击缩略图全屏预览，左右切换全部导入图并下载。IP 工坊的项目、照片和资产存在本机 IndexedDB；IP 选择器只读取已冻结的 vN 原型。

**逐张反推**

保留原有的逐张反推和重绘：

- 批量上传 PNG / JPEG / WebP，数量不设上限；单张 20MB、总计 80MB。
- 每张图单独反推 Prompt，可编辑；重绘始终把原图作为参考图走 `/images/edits`。
- 全部反推 / 全部重绘 / 单张重试；结果进入历史，带「反推重绘」徽标，支持灯箱、下载、删除。

**通用**

- 反推优先使用「反推设置」里的视觉端点；未配置视觉模型或本地视觉 relay 未启用时，自动使用「正文配图」设置里的文本模型（该模型必须支持 `image_url` 图片输入）。
- 反推项目（原图、单张 Prompt、纯风格、IP 选择、文章、分段、画面方案、图上文案和任务映射）自动保存在本机 IndexedDB，刷新后恢复；IP 工坊单独保存项目、照片和资产，可跨项目复用。

### 服装拆解

针对上装/外套的独立工作区，把电商商品图拆成结构信息、部件图和一张可下载的拆解图。

- **五步流程**：上传拆解 → 拆解卡 → 部件图 → 拆解图 → 仿制改款。
- **多图输入**：正面 / 背面 / 细节最多 8 张，单张 20MB、总计 80MB；分析时最多提交 6 张。
- **证据等级**：每个部件标「可见 / 推定 / 假设」，图片没拍到的信息进 `unknowns`，不会伪装成确定结论。
- **结构化拆解**：品类（T恤 / 衬衫 / 针织 / 卫衣 / 夹克 / 大衣）、廓形、松量、领型、袖型、门襟、口袋、下摆、分割线、面料候选、工艺、辅料、配色、品牌标识与图案。面料只给候选，不给成分百分比；工艺只写可见的。
- **部件图**：按品类预设逐部件出图，白底隔离，参考图取正面 → 背面 → 细节，最多 3 张；唛头固定生成空白标，里布未识别时要求纯色无图案。生成走主生图端点。
- **拆解图**：Canvas 排版成 1600×2263（A4 比例），包含原图、部件网格、证据色标、色卡、面料/工艺/辅料和待确认项，页脚注明“不是生产纸样”。支持浅色/深色模板与 PNG / ZIP 导出（ZIP 内含 spec.json 和部件图）。
- **仿制改款**：换色 / 换面料 / 改细节 / 改松量四个方向，先生成「改动前后」清单和英文 Prompt，再生成图。至少一项改动才能生成；Prompt 固定排除 logo、图内文字、原图构图和独占印花。
- **端点**：视觉拆解与改款文案使用「服装拆解端点」，必须支持 `image_url` 图片输入；设置弹窗可分别测试文本与图片输入。生图仍使用主生图端点。
- **项目存储**：一件服装一个项目，源图、spec、部件、改款方案与拆解图保存在本机 IndexedDB，刷新后恢复。

### 正文配图（小黑 skill + 母版排版）

- **五步流程**：消化正文 → 先出配图策略 → 单张生成 → 检查与迭代 → 保存交付。
- **shot list**：保留放在哪段后、主题、核心意思、结构类型、小黑动作、建议元素、建议中文标注 7 个字段；`labels` 交给底部标注栏，不再让模型画进图里。默认 4-8 张，短文 1-3 张，长文不超过 9 张。
- **无字插画 + 排版层**：AI 只生成 16:9 无字线稿，顶部 12%、底部 20% 留白；标题、核心观点和 labels 由 Canvas 母版绘制，字号和位置固定。旧项目仍沿用上游 Prompt 并导出原图。
- **小黑 IP**：默认使用小黑；高级模式可切换原创 IP，只替换 IP 段，风格 DNA、颜色、约束和 QA 判定项不变。
- **16:9 插画，1600×900 成品**：AI 插画保持 16:9；成品页为 1600×900，插画居中，文案固定在底部。
- **质检与交付**：无字模板按 13 条必过项、10 条失败信号、6 条迭代方法质检；旧项目仍用上游 12/10/6 清单。导出 `<slug>-illustrations/01-topic.png`，新项目导出的是排版成品。
- **ADHD 卡片**：同一项目可切到「ADHD 卡片」，把正文或目标拆成 3/5/8/10 张行动卡。每张卡按 i-have-adhd（MIT）的输出规则排版：下一步行动在最前、具体时间估计、最多 5 条要点、可见完成标志、页眉重述「3 / 5」进度。默认纯文字零成本导出；每张卡可单独生成一张无字线稿放在右下角。导出 `pages/01.png…` + `行动清单.md`。
- **古风双格大字**：同一项目可切到「古风双格」，生成 4/6/8/10 页 3:4 竖图。每页上下两格满幅、无黑框；每格顶部一句 6-14 字粗黑大字，由 Canvas 绘制。固定圆脸古装小女孩跨页换装，第 1 页上格作为其余格子的角色参考。导出 `古风双格-<slug>/pages/01.png…` + `文案.md` + `分镜.md`。
- **古风双格文案**：默认「仿写链接句式」，可选混合 / 古今对照 / 诗句拆句，口吻自嘲 / 温柔 / 犀利，可指定人物，可贴参考文案只学句式。古今对照严格写成「真实历史人物大运未到的时候 / 也只能…」；诗句必须是原句上下半句并给出来处。也可切「保留我的原文」，按标点拆成上下句、一字不改，模型只配画面。严格模式下不符合所选句式的页面会被丢弃，不足 4 页会提示重试。单页可重写文案，发布文案可编辑。场景年代可选自动 / 现代 / 古风：现代文案保留同一人物脸和扁平画风，只换服装与场景，不再强制古装。
- **发布层**：标题从第 4 页取句，正文 3-5 句，标签 3 大词 + 3 小词，封面建议第 1 页；可一键生成或手改。
- **独立设置**：正文配图文本端点、Key、模型单独保存；生图仍走主设置。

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
| `VITE_TEXT_BASE_URL` | 文本端点（正文配图 shot list / 构图 / QA 回退） | `/api/relay/v1` |
| `VITE_TEXT_API_KEY` | 文本密钥（仅 dev 生效） | 空 |
| `VITE_TEXT_MODEL` | 文本模型 | `gpt-4o-mini` |
| `VITE_VISION_BASE_URL` | 反推视觉端点（必须支持图片输入） | `/api/relay-vision/v1` |
| `VITE_VISION_API_KEY` | 视觉密钥（仅 dev 生效） | 空 |
| `VITE_VISION_MODEL` | 视觉模型，反推必填 | 空 |
| `VITE_GARMENT_BASE_URL` | 服装拆解的视觉/文本端点（必须支持图片输入） | `/api/relay-garment/v1` |
| `VITE_GARMENT_API_KEY` | 服装拆解密钥（仅 dev 生效） | 空 |
| `VITE_GARMENT_MODEL` | 服装拆解模型 | 空 |
| `RELAY_TARGET` | 图片 relay 的上游地址（仅 dev / preview） | `https://api.openai.com` |
| `RELAY_TARGET_TEXT` | 文本 relay 的上游地址；文本 Base URL 配 `/api/relay-text/v1` 时使用 | 空 |
| `RELAY_TARGET_VISION` | 视觉 relay 的上游地址；反推 Base URL 配 `/api/relay-vision/v1` 时使用 | 空 |
| `RELAY_TARGET_GARMENT` | 服装拆解 relay 的上游地址；Base URL 配 `/api/relay-garment/v1` 时使用 | 空 |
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

服装拆解用第四个前缀，和反推 / 正文配图完全隔离：

```bash
VITE_GARMENT_BASE_URL=/api/relay-garment/v1
RELAY_TARGET_GARMENT=https://服装拆解端点
```

`RELAY_TARGET` / `RELAY_TARGET_TEXT` / `RELAY_TARGET_VISION` / `RELAY_TARGET_GARMENT` 只写 origin，不要带 `/v1`；relay 会保留前端请求里的 `/v1/...` 路径。四个上游都需要支持 HTTP/2；只支持 HTTP/1.1 的本地服务请改用直连 + CORS，或自建网关。

生产静态部署没有 relay，需要把设置里的 Base URL 换成支持 CORS 的端点，或自行托管带访问控制的转发层。

### 小红书链接导入（ego lite）

反推工作区的「从小红书导入」会把分享链接交给本机 [ego lite](https://lite.ego.app/) 打开，读取笔记页的 `__INITIAL_STATE__` 或 `.media-container` 图片，再由本地 `/api/xhs/image` 代理从 `*.xhscdn.com` / `*.rednotecdn.com` 下载。服务端不直接抓小红书接口，也不经过第三方解析服务。

前置条件：

1. 安装 ego lite 并完成首次初始化，确认 `ego-browser` 在 PATH 或 `~/.local/bin`。
2. 用 `npm run dev` / `npm run preview` 启动本地服务；静态部署没有 `/api/xhs` 接口。
3. 如果笔记要求登录或人机验证，先在 ego 浏览器里完成，再回来重试。

`/api/xhs` 只接受本机回环请求；图片代理只允许小红书 CDN、限制 25MB、校验图片魔数并带 `nosniff`。解析结果缓存 5 分钟，导入后的图片会按反推模块规则压成 WebP 并写入 IndexedDB。导入成功后会自动进入「定风格」，并记录来源笔记标题和作者。视频笔记、过期链接和无法登录的笔记会返回明确错误。可用 `EGO_BROWSER=/path/to/ego-browser` 指定可执行文件。

反推优先使用「反推设置」里的视觉端点；如果未配置视觉模型，或视觉端点仍是本地 `/api/relay-vision` 但没有设置 `RELAY_TARGET_VISION`，会直接使用「正文配图」设置中的文本端点/模型（`VITE_TEXT_BASE_URL` / `RELAY_TARGET_TEXT`，该模型必须支持 `image_url` 图片输入），不会先发 404。视觉端点实际返回 404 时也会自动回退。文章、分段和画面方案使用文本端点；组图图片和 IP 原型/资产使用主生图端点，默认先生成 1 张样张。

## 数据与隐私

- 图片、历史、设置、API Key 只写入当前浏览器的 IndexedDB；没有账号、没有后端数据库、没有遥测。
- 生成时，提示词与参考图会发送到你配置的模型端点；这是生图本身必需的网络请求。IP 的 approved_anchor 或授权照片作为角色参考图时也会发送到主生图端点。
- 部分模板库在首次点击加载时会访问 GitHub Raw / jsDelivr，只拉取模板文本与示例图地址，不上传你的提示词或图片。
- 从小红书导入时，分享链接只交给本机 ego lite 打开；解析出的图片经本地代理从 XHS CDN 下载，不经过第三方解析服务。
- API Key 在 IndexedDB 中不加密。任何能执行脚本的 XSS、恶意浏览器扩展或有权限的本地用户都可能读到它；建议使用限额、可随时吊销的 Key。
- 换浏览器、清理站点数据或使用隐私模式会导致本地数据不可用；需要迁移时请用「设置 → 数据备份」。

## 备份与恢复

设置面板提供「导出备份 / 导入备份」：

- 导出内容：全部任务、图片、自定义模板、正文配图项目、生图设置和正文配图设置。
- 默认排除：两个 API Key、模板库缓存、左栏草稿。
- 图片以 base64 写入单个 JSON，文件会比原始图片大约 33%；图片很多时建议分批或先清理历史。
- 导入会覆盖当前任务、图片、自定义模板和正文配图项目；设置合并，但保留当前浏览器里的 Key。v1 旧备份只恢复任务、图片、模板和文本设置，旧漫画项目会跳过。导入前会显示数量并二次确认。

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
- 个人 IP 工坊：`personal-ip-image-pack` 上游未提供 LICENSE 文件；按用户要求逐字复刻风格规范与提示词，来源和版权归属见 NOTICES。内置风格参考图未清权，本项目只使用文字规范。
- 早期版本中出现过的 AGPL / 非商业 / 无许可内容已移除，不再随本仓库分发；详见 NOTICES 的「已移除的内容」。

新增第三方内容前请先看 [CONTRIBUTING.md](CONTRIBUTING.md) 的许可规则：没有明确许可的内容不要合入。

## 已知限制

- 没有后端存储，也没有账号同步；数据只存在当前浏览器配置里。
- relay 只用于本机 dev/preview，不能当作生产转发层。
- 小红书导入依赖本机 ego lite 与 dev/preview 服务；登录 / 验证、视频笔记和过期链接无法自动解析。
- 运行时模板库依赖上游 GitHub / jsDelivr 可用性；首次加载需要联网，之后读本地缓存。
- 端点必须兼容 OpenAI 的图片生成 / 编辑协议；不同代理的事件格式可能不同。
- 图片备份是单文件 base64 JSON，超大历史可能超过浏览器内存或存储配额。
- 反推项目（原图、单张 Prompt、纯风格、IP 选择、文章、分段、画面方案、图上文案和任务映射）自动保存在本机，但暂不进入现有备份；生成结果任务会随历史一起备份。IP 工坊在模块内提供「导出交付包」和「完整备份（含照片，勿分享）」。
- 个人 IP 工坊的授权照片、原型和资产只存本机 IndexedDB；生图端点不一定支持真实透明背景或 1080×1350 等目标尺寸，manifest 会记录实际值，alpha required 不达标只能留在 rework。
- 独立「图片反推」的图片和 Prompt 保存在单独的 IndexedDB 草稿里，也不进入全局备份；模块内提供清空入口。
- 服装拆解项目（源图、spec、部件、改款方案、拆解图）只存本机 IndexedDB，暂不进入全局备份；「清空全部数据」不会删除它。
- 拆解图是图像推断的示意，不是生产纸样：尺寸、松量、缝份、克重、成分比例和缝纫参数都无法从商品图可靠反推，投产前必须由版师复核。
- 服装拆解依赖的多模态模型可能拒绝 `image_url` 或读错细节；先在设置里跑「测试文本与图片输入」，并核对每个部件的证据等级。
- 组图生成按分段逐张提交，会产生 N 次真实生图请求；默认先生成样张，完整 QA / 批量返修队列和 ZIP 导出暂未实现。
- 正文配图和 ADHD 卡片都用「无字插画 + 排版层」，文字不会交给生图模型；反推组图和旧版条漫仍由模型直接画字，可能出现错字。
- ADHD 卡片默认不生成插画，纯排版零成本；标题建议不超过 16 字、每卡最多 5 条要点，超出会降档或截断。单张配图用冬青/PingFang 系统黑体，不同系统的字形会有轻微差异。
- 旧 v2 方案升级会清空分段与旧图片的任务映射，旧图片保留在历史但不再进入组图灯箱。
- 图片反推的原图预览支持缩放、左右切换和下载；反推重绘的原图预览以左右切换为主，原图/结果对比仍使用单独的对比弹窗。
- 图片反推的「去生图」只填充 Prompt，不自动带原图参考；需要原图参考时用「反推重绘」的逐张模式。
- 目前一组图只支持一个 IP；多角色同框、IP 云同步和原型手动修图暂未实现。IP 工坊仍保持单项目单角色。
- 正文配图的 shot list、构图和 QA 回退依赖单独的文本端点，未配置时这些功能不可用；生图仍走主设置。

## 贡献

欢迎 issue 与 PR。流程、代码风格和第三方内容规则见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请不要开公开 issue，按 [SECURITY.md](SECURITY.md) 私密报告。

## 关键词 / Keywords

AI 生图、文生图、图生图、批量生图、提示词模板、本地优先、数据隐私、浏览器端、IndexedDB、BYOK；AI image generation, text-to-image, image-to-image, gpt-image, prompt templates, local-first, privacy-first, browser-only, bring your own key.

## 许可

[MIT](LICENSE) © 2026 Lemon。第三方内容许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
