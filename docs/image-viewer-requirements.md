# 图片预览组件需求文档

- 状态：v1.0，P0 + P1 已实现
- 日期：2026-12-01
- 适用仓库：workbench-image `release` 分支
- 技术约束：React 19 + TypeScript 6 + Tailwind CSS 4 + Zustand，当前无测试框架、无 UI 组件库
- 已确认：全量三期 / 引入 `yet-another-react-lightbox@3.33.1` / 全局 Provider + 受控组件 / 手工验收 / P0 接入全部现有图片入口

## 实现状态

- 代码：[`src/components/image-viewer/`](../src/components/image-viewer/)
- 依赖：`yet-another-react-lightbox@3.33.1`、`exifr@7.1.3`
- 已实现 P0：全局 Provider + 受控组件、Zoom/Rotate、自适应/1:1、翻转、背景切换、全屏、信息面板、下载/复制/新标签打开、重试、删除回调、焦点还原、滚动锁、键盘与手势。
- 已实现 P1：缩略图、幻灯片、EXIF、EyeDropper 取色、分享、下载当前视图、网格总览、快捷键帮助、工具条自动隐藏。
- 未实现：P2 的 360 全景、视频、标注、并排 4 图、直方图。
- 校验：`pnpm typecheck`、`pnpm check`、`pnpm build`、`pnpm check:secrets` 通过；viewer 独立 chunk gzip 约 31KB。

---

## 0. 一句话定义

一个全屏图片查看器：把应用内任意图片点开放大，支持浏览、缩放、平移、旋转、翻转、全屏、信息查看、下载/复制等文件操作，并提供缩略图、幻灯片、手势和完整键盘操作。

实现方式：**基于 `yet-another-react-lightbox` 封装**，保留它成熟的浏览、缩放、插件能力；翻转、复制、信息面板、业务动作由包装层和自定义渲染补齐。

交付形态：**受控组件 + 全局单例**。页面可直接 `<ImageViewer />`，也可通过 `useImageViewer()` 在任意位置打开。

---

## 1. 目标

1. 应用内所有 `<img>` 都能零成本接入，不需要每个页面自己写弹层。
2. 覆盖桌面端和移动端的主流预览交互，键盘与触屏都能完整操作。
3. 与现有视觉体系一致（象牙纸 + 暗房琥珀），不引入一个新的设计语言。
4. 图片数据源兼容 URL、data URL、Blob/File，以及 IndexedDB 里的本地资源。
5. 不破坏现有页面：不点击图片时组件零渲染成本，viewer 代码按需加载。

## 2. 非目标

- 不做图片编辑器（裁剪、滤镜、修复、生成）。
- 不做云端相册、账号体系、评论协作。
- 不做文件格式转换服务，下载只做浏览器端另存。
- 不追求 IE / 旧版 Edge 兼容。
- 不在本期做 360 全景、视频播放、标注；360 列入 P2，视频与标注暂不排期。

---

## 3. 使用场景

| # | 场景 | 关键诉求 |
| --- | --- | --- |
| S1 | 角色卡封面、参考图放大 | 快速看清细节，切换参考图 |
| S2 | 生成结果审片 | 1:1 看像素、旋转、下载、复制、继续编辑 |
| S3 | 漫画分镜/成页检查 | 大图平移、适应窗口、翻页浏览 |
| S4 | 多图快速过一遍 | 缩略图条、方向键、幻灯片 |
| S5 | 手机上看图 | 滑动切换、捏合缩放、下滑关闭 |

---

## 4. 功能清单与优先级

优先级定义：

- **P0**：本期必做，缺了就不算“图片预览”
- **P1**：第二批，完整体验
- **P2**：扩展能力，按需实现（可能需要额外依赖）
- **—**：明确不做

实现方见 6.7：库覆盖的部分只做配置和主题，库没有的部分在包装层自研。

### 4.1 打开与关闭

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| A1 | 点击图片打开 | P0 | 由业务传 `open()`，组件不自动劫持页面图片 |
| A2 | 受控 `open` / `index` | P0 | 支持受控和非受控两种用法 |
| A3 | 关闭：按钮 / Esc / 点遮罩 | P0 | 遮罩关闭可配置 |
| A4 | 打开/关闭过渡 | P0 | 淡入 + 轻微缩放，200ms |
| A5 | 缩略图共享元素过渡（FLIP） | P1 | 从缩略图位置放大，关闭回到原位 |
| A6 | 焦点还原 + 页面滚动锁定 | P0 | 关闭后焦点回到触发元素 |
| A7 | 多入口单例 | P0 | 全局只挂一个 viewer，避免多层弹层 |
| A8 | 下滑关闭（移动端） | P1 | 可关闭 |
| A9 | URL 深链接到某张图 | P2 | 需要业务路由配合 |

### 4.2 浏览与切换

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| B1 | 上一张 / 下一张按钮 | P0 | 首尾状态禁用或循环 |
| B2 | 键盘 ← / → | P0 | 输入框聚焦时不拦截 |
| B3 | 索引指示 `3 / 12` | P0 | 顶部显示 |
| B4 | 循环切换 | P0 | 默认开，可配置 |
| B5 | 相邻图片预加载 | P0 | 默认前后各 1 张 |
| B6 | 缩略图条 | P1 | 自动滚动到当前项，可开可关；超过 200 张默认隐藏 |
| B7 | 网格总览 | P1 | `G` 键，点击跳转 |
| B8 | 幻灯片自动播放 | P1 | 间隔可配、循环、暂停/继续 |
| B9 | 首尾边界反馈 | P1 | 不循环时轻微回弹/提示 |
| B10 | 万张级虚拟滚动 | P2 | 缩略图只渲染可视区 |

### 4.3 缩放与平移

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| C1 | 滚轮缩放（光标为锚点） | P0 | 触控板捏合等价处理 |
| C2 | 双击缩放 | P0 | 适应窗口 ↔ 2×，可配置 |
| C3 | 双指捏合缩放 | P0 | 以两指中点为锚点 |
| C4 | 拖动平移 + 边界约束 | P0 | 放大后拖动；默认不允许拖出空白 |
| C5 | 缩放按钮 / 百分比 / 重置 | P0 | 顶部或底部工具条 |
| C6 | 适应窗口 / 1:1 实际像素 | P0 | `0` / `1` 快捷键 |
| C7 | 惯性平移 | P1 | 松手后动量滑动 |
| C8 | 放大镜 / 像素网格 | P1 | 1:1 以上显示像素格 |
| C9 | 缩放动画 | P1 | 按钮缩放平滑过渡 |

### 4.4 旋转与翻转

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| D1 | 顺时针/逆时针 90° | P0 | 旋转后重新适配 |
| D2 | 水平/垂直翻转 | P0 | 可组合 |
| D3 | 一键重置变换 | P0 | 回到适应窗口、0°、无翻转 |
| D4 | EXIF Orientation 自动纠正 | P0 | 优先用浏览器原生纠正，避免二次旋转 |
| D5 | 任意角度旋转 | P1 | 拖拽旋转手柄或输入角度 |
| D6 | 旋转后的缩放/平移边界 | P0 | 按旋转后的包围盒计算 |

### 4.5 加载与显示

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| E1 | 加载骨架 / 进度 | P0 | 居中 spinner，远程图可显示进度 |
| E2 | 错误态 + 重试 | P0 | 显示原因，提供重试按钮 |
| E3 | 渐进加载 | P1 | 先缩略图/blurhash，再原图 |
| E4 | 透明背景棋盘格 | P0 | PNG/WebP 透明区域可辨 |
| E5 | 背景切换：暗房 / 纸色 / 棋盘 | P0 | 默认暗房 |
| E6 | 显示模式：适应 / 1:1 | P0 | 裁剪填充列为 P2 |
| E7 | 大图降采样 | P1 | 超过 4096px 时按需降采样，防内存爆炸 |
| E8 | 动图暂停/播放 | P1 | GIF / APNG / 动态 WebP |
| E9 | ICC 色彩管理 | P2 | 浏览器默认行为之外不做 |
| E10 | 超大图分块渲染 | P2 | 金字塔/瓦片，仅在确有需求时做 |

### 4.6 图片信息

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| F1 | 文件名 / 尺寸 / 格式 / 体积 | P0 | 体积仅在使用方提供时显示，不发额外请求 |
| F2 | EXIF 基础信息 | P1 | 相机、镜头、光圈、快门、ISO、拍摄时间 |
| F3 | GPS 默认隐藏 | P1 | 需手动展开，避免隐私泄漏 |
| F4 | 业务元数据（提示词等） | P1 | 通过 `meta` 字段透传展示 |
| F5 | 取色器 HEX/RGB | P1 | 点击图片取色，可复制 |
| F6 | 直方图 / 波形图 | P2 | 专业审片场景 |
| F7 | 鼠标坐标 / 色值实时显示 | P2 | 放大镜联动 |

### 4.7 文件与工作流

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| G1 | 下载原图 | P0 | 文件名净化，CORS 失败有兜底 |
| G2 | 复制图片到剪贴板 | P0 | `ClipboardItem`，不支持时降级提示 |
| G3 | 复制图片地址 | P0 | data URL 时复制提示词/元数据 |
| G4 | 新标签打开原图 | P0 | `rel="noopener"` |
| G5 | 删除（回调） | P0 | 删除动作交给业务；可配置二次确认 |
| G6 | 收藏 / 评分 | P1 | 通过 `meta` + 回调实现 |
| G7 | Web Share 分享 | P1 | 移动端优先 |
| G8 | 下载当前视图 | P1 | 包含旋转/翻转后的渲染结果 |
| G9 | 打印 | P2 | `window.print` 友好版式 |
| G10 | 批量选择 / 批量下载 | P2 | 属于画廊能力，超出单图预览 |
| G11 | 拖拽导出到桌面 | P2 | 浏览器限制多，非稳定能力 |
| G12 | AI 工作流动作 | P1 | 发送到图生图/局部重绘、设为封面/参考图、复制提示词 |
| G13 | 自定义动作槽 | P1 | 业务传入按钮，viewer 负责布局和图标 |

### 4.8 对比与审阅

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| H2 | 并排 2–4 张 | P2 | 需要多图布局 |
| H4 | 标注（箭头/文字/马赛克） | P2 | 需要持久化方案 |
| H5 | 评论 / 协作 | — | 无后端，不做 |

### 4.9 全屏与播放

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| I1 | Fullscreen API | P0 | `F` 键，Safari 走 webkit 前缀 |
| I2 | UI 自动隐藏/沉浸模式 | P1 | 无操作 3s 隐藏工具条，移动后恢复 |
| I3 | 幻灯片间隔 / 循环 / 暂停 | P1 | 与 B8 共用 |
| I4 | 360 全景 | P2 | 需要 WebGL/全景库 |
| I5 | 视频预览 | P2 | 不在“图片”范围内，可另做媒体查看器 |

### 4.10 手势

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| J1 | 单指左右滑切换 | P0 | 仅在适应窗口且未放大时生效 |
| J2 | 双指捏合缩放 | P0 | 锚点为两指中点 |
| J3 | 双击缩放 | P0 | 与 C2 共用 |
| J4 | 下滑关闭 | P1 | 与 A8 共用 |
| J5 | 长按菜单 | P2 | 移动端替代右键 |
| J6 | 触控板双指 / 捏合 | P0 | `ctrl+wheel` 视为捏合，横向滑动切换 |

### 4.11 无障碍

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| K1 | 完整键盘操作 | P0 | 见第 5 节键位表 |
| K2 | 焦点陷阱 + 关闭后还原 | P0 | Tab 只在 viewer 内循环 |
| K3 | ARIA 标签 / 切换播报 | P0 | `role="dialog"`、`aria-live` 播报索引 |
| K4 | 尊重 `prefers-reduced-motion` | P0 | 关闭动画 |
| K5 | 对比度与可见焦点 | P0 | 沿用全局 `:focus-visible` |
| K6 | 快捷键帮助面板 | P1 | `?` 打开 |
| K7 | 屏幕阅读器图片描述 | P0 | `alt` 必填，缺省用文件名 |

### 4.12 性能与鲁棒性

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| L1 | 预加载 + 请求去重 | P0 | 同一 URL 只请求一次 |
| L2 | ObjectURL 生命周期 | P0 | 关闭/卸载时 `revokeObjectURL` |
| L3 | 异步解码 | P1 | `img.decode()` 后再替换，避免闪白 |
| L4 | 加载超时 / 重试 | P0 | 默认 20s 超时，手动重试 |
| L5 | 长列表内存上限 | P0 | 只保留当前 ± 预加载窗口的解码结果 |
| L6 | viewer 代码懒加载 | P1 | 首次打开时动态 import |
| L7 | 离线缓存 | P2 | 交给浏览器 HTTP 缓存 |

### 4.13 安全

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| M1 | 协议白名单 | P0 | 只允许 `http:` `https:` `data:image/*` `blob:` |
| M2 | 下载文件名净化 | P0 | 去路径分隔符、控制字符，限长 |
| M3 | 不注入 HTML | P0 | 所有元数据按文本渲染，禁止 `dangerouslySetInnerHTML` |
| M4 | EXIF GPS 脱敏 | P1 | 默认折叠，复制元数据时排除 GPS |
| M5 | SVG 安全 | P0 | 只通过 `<img>` 加载，不内联执行脚本 |
| M6 | 远程下载 CORS 兜底 | P0 | fetch 失败时退回新标签打开并提示 |

### 4.14 工程与 API

| ID | 功能 | 优先级 | 说明 |
| --- | --- | --- | --- |
| N1 | 受控 Props | P0 | `images`、`open`、`index` |
| N2 | 命令式 Ref API | P0 | open/close/next/prev/zoom/download |
| N3 | 全局 Provider + hook | P0 | `useImageViewer().open(images, index)` |
| N4 | 事件回调 | P0 | onOpenChange/onIndexChange/onLoad/onError/onDownload/onDelete |
| N5 | 自定义槽（工具栏/底部/侧栏） | P1 | 业务动作按钮 |
| N6 | 文案覆盖（i18n） | P1 | 默认中文，可整体替换 |
| N7 | 视觉 token 复用 | P0 | 不新增一套颜色 |
| N8 | 单元测试 | — | 本期不做，按第 13 节手工验收 |
| N9 | 使用文档 + 示例 | P0 | 组件 README |

---

## 5. 交互规格

### 5.1 键盘映射

| 按键 | 行为 |
| --- | --- |
| `Esc` | 关闭 viewer |
| `←` / `PageUp` | 上一张 |
| `→` / `PageDown` | 下一张 |
| `Home` / `End` | 第一张 / 最后一张 |
| `+` / `=` | 放大 |
| `-` | 缩小 |
| `0` | 适应窗口 |
| `1` | 1:1 实际像素 |
| `R` / `Shift+R` | 顺时针 / 逆时针旋转 90° |
| `H` | 水平翻转 |
| `V` | 垂直翻转 |
| `F` | 进入/退出全屏 |
| `I` | 显示/隐藏信息面板 |
| `T` | 显示/隐藏缩略图条 |
| `G` | 网格总览 |
| `Space` | 播放/暂停幻灯片 |
| `D` | 下载当前图 |
| `C` | 复制当前图 |
| `?` | 快捷键帮助 |

规则：

- 焦点在 `input` / `textarea` / `select` / `contenteditable` 时不拦截，`Esc` 除外。
- YARL 核心已处理 `Esc`、`←/→`、遮罩点击、下拉关闭和指针滑动；包装层只补 `+/-/0/1/R/H/V/F/I/T/G/Space/D/C/?`，避免重复绑定。
- 所有快捷键在帮助面板里可查。
- 键盘操作与按钮操作走同一套命令，不出现两套逻辑。

### 5.2 鼠标 / 触控板

| 操作 | 行为 |
| --- | --- |
| 单击图片 | 显示/隐藏工具条（沉浸模式） |
| 双击图片 | 适应窗口 ↔ 2× 缩放 |
| 滚轮 / 双指捏合 | 缩放，以光标位置为锚点 |
| `Ctrl/Cmd + 滚轮` | 缩放（触控板捏合事件） |
| 放大后拖动 | 平移 |
| 横向双指滑动 | 上一张/下一张 |
| `Shift + 滚轮` | 水平平移 |
| 右键 | 保留浏览器默认菜单（可配置禁用） |

### 5.3 触屏

| 操作 | 行为 |
| --- | --- |
| 单指左右滑（适应窗口时） | 切换图片 |
| 单指拖动（放大时） | 平移 |
| 双指捏合 | 缩放，中点为锚点 |
| 双指拖动 | 平移 |
| 双击 | 适应窗口 ↔ 2× |
| 下滑（P1） | 关闭，位移超过 120px 或速度超过阈值触发 |
| 边缘回弹 | 0.15 阻尼，松手回弹 |

### 5.4 缩放与边界算法

- `naturalWidth/Height` 为图片原始像素。
- `fitScale = min(容器宽 / 原图宽, 容器高 / 原图高)`，小图不放大（fitScale 上限 1）。
- 缩放比例 `scale` 是**绝对比例**，`1` 表示 1 个图片像素对应 1 个 CSS 像素。
- 默认范围：`minScale = min(fitScale, 1) × 0.25`，`maxScale = 8`。
- 缩放锚点公式：
  `tx' = cx - (cx - tx) × (scale' / scale)`，`ty` 同理；`cx/cy` 是光标相对视口中心坐标。
- 平移边界：图片显示尺寸大于视口时，`tx ∈ [-(sw - W)/2, (sw - W)/2]`；小于视口时居中锁死。
- 旋转 90°/270° 后交换宽高，重新计算 fit 与边界。
- 容器尺寸变化（窗口 resize、侧栏开合）用 `ResizeObserver` 监听；处于适应窗口状态时自动重新适配，处于手动缩放时保持比例并 clamp。

与 YARL Zoom 的换算：

- YARL 的 `zoom = 1` 表示适应窗口，`minZoom` 按 fit 的倍数配置（默认设 `0.25`）。
- UI 百分比 = `zoom × fitScale × 100`，100% 始终表示原图像素 1:1。
- 1:1 对应 `zoom = 1 / fitScale`。
- 最大缩放用 `maxZoomPixelRatio: 8`，与“最多 8 倍原图像素”对齐。

### 5.5 状态与默认值

| 状态 | 默认行为 |
| --- | --- |
| 加载中 | 显示 spinner + 缩略图模糊底 |
| 加载失败 | 显示错误文案 + 重试 + 新标签打开 |
| 首张 | 上一张按钮禁用（循环关闭时） |
| 末张 | 下一张按钮禁用（循环关闭时） |
| 单张 | 隐藏切换按钮、缩略图条、索引显示 `1 / 1` |
| 图片小于视口 | 居中，不允许平移，双击仍可放大到 2× |
| 关闭时 | 重置变换（下次打开回到适应窗口） |

### 5.6 动画

| 动画 | 时长 | 曲线 |
| --- | --- | --- |
| 打开 / 关闭 | 200ms | ease-out |
| 遮罩淡入淡出 | 160ms | linear |
| 切换图片 | 180ms 淡入 / 220ms 滑动 | ease-out |
| 工具条显隐 | 150ms | ease |
| 缩放（按钮触发） | 180ms | ease-out |
| `prefers-reduced-motion` | 0ms | — |

所有动画只用 `transform` 和 `opacity`，不触发布局。

---

## 6. 组件 API 草案

### 6.1 数据结构

```ts
export interface ViewerImage {
  id: string
  /** 支持 http(s) / data:image / blob: 地址，或 Blob/File */
  src: string | Blob
  alt?: string
  title?: string
  /** 缩略图地址；缺省用 src */
  thumbnail?: string
  width?: number
  height?: number
  mimeType?: string
  byteSize?: number
  createdAt?: number
  /** 业务自定义数据：提示词、角色卡 id、生成参数等 */
  meta?: Record<string, string | number | boolean | null>
}
```

### 6.2 组件 Props

```ts
export interface ImageViewerProps {
  images: ViewerImage[]
  open: boolean
  index?: number                    // 受控索引
  defaultIndex?: number             // 非受控初始索引
  onOpenChange?: (open: boolean) => void
  onIndexChange?: (index: number) => void
  onLoad?: (image: ViewerImage) => void
  onError?: (image: ViewerImage, error: Error) => void
  onDownload?: (image: ViewerImage) => void | Promise<void>
  onDelete?: (image: ViewerImage) => void | Promise<void>
  actions?: ViewerAction[]          // 自定义工具条动作
  options?: Partial<ViewerOptions>
  className?: string
}
```

### 6.3 Options 默认值

```ts
export interface ViewerOptions {
  loop: boolean                        // true
  closeOnBackdrop: boolean             // true
  closeOnSwipeDown: boolean            // true
  showThumbnails: 'auto' | boolean     // 'auto'（2–200 张显示，超过 200 张隐藏）
  thumbnailPosition: 'bottom' | 'left' | 'right' // 'bottom'
  showInfo: boolean                    // true
  showToolbar: boolean                 // true
  allowDownload: boolean               // true
  allowCopy: boolean                   // true
  allowShare: boolean                  // true（能力检测通过时）
  allowDelete: boolean                 // false（由业务传 onDelete 时开启）
  zoom: {
    min?: number
    max?: number                       // 8
    wheel: boolean                     // true
    doubleClick: 'fit' | 'actual' | number // 'fit'
    step: number                       // 1.25
  }
  panBounds: 'contain' | 'free'        // 'contain'
  background: 'dark' | 'paper' | 'checker' // 'dark'
  slideshowInterval: number            // 3000
  preload: number                      // 1
  keyboard: boolean                    // true
  animations: boolean | 'auto'         // 'auto'
  i18n?: Partial<ViewerI18n>
}
```

### 6.4 命令式 API

```ts
export interface ImageViewerHandle {
  open(index?: number): void
  close(): void
  next(): void
  prev(): void
  goTo(index: number): void
  zoomIn(): void
  zoomOut(): void
  zoomTo(scale: number): void
  resetTransform(): void
  rotate(delta: 90 | -90): void
  flip(axis: 'x' | 'y'): void
  toggleFullscreen(): void
  download(): Promise<void>
}
```

实现映射：

- `open/close/next/prev/goTo` → YARL controller ref。
- `zoomIn/zoomOut/zoomTo` → Zoom 插件 ref。
- `rotate` → Rotate 插件 ref；`flip` 走包装层的翻转状态。
- `toggleFullscreen` → Fullscreen 插件 ref。
- `download` → 包装层 `extensions/download.ts`，不走插件默认逻辑。

### 6.5 全局用法

```tsx
// AppShell.tsx 挂一次
<ImageViewerProvider>
  <AppShellContent />
</ImageViewerProvider>

// 任意组件
const viewer = useImageViewer()
viewer.open(images, 0, { allowDelete: true, onDelete })
```

`useImageViewer()` 的接口：

```ts
export interface OpenViewerOptions extends Partial<ViewerOptions> {
  actions?: ViewerAction[]
  onDelete?: (image: ViewerImage) => void | Promise<void>
  onDownload?: (image: ViewerImage) => void | Promise<void>
  onIndexChange?: (index: number) => void
}

export interface ImageViewerApi {
  open(images: ViewerImage[], index?: number, options?: OpenViewerOptions): void
  close(): void
  next(): void
  prev(): void
  goTo(index: number): void
}
```

约定：

- 全局同一时间只允许一个 viewer 实例；重复 `open()` 直接替换当前数据，不叠加。
- Provider 不渲染任何东西；Host 用 `createPortal` 挂到 `document.body`。
- viewer 层级高于现有 `Modal`（z-50），低于 toast。

### 6.6 依赖选型

选定：**`yet-another-react-lightbox@3.33.1`**（MIT，零运行时依赖，React 19 peer 支持）。

| 维度 | yet-another-react-lightbox 3.33.1 | PhotoSwipe 5.4.4 |
| --- | --- | --- |
| React 集成 | 原生 React 组件，peer 支持 React 19 | 原生 JS，需手写生命周期和卸载 |
| 打包体积 | core 32.6KB / gzip 12.2KB | unpacked 1.2MB，封装层另计 |
| 开箱插件 | Zoom、Rotate、Thumbnails、Slideshow、Fullscreen、Download、Share、Counter、Captions、Video | 缩放/平移/缩略图/全屏/分享，旋转需自定义 |
| 视觉定制 | `styles`、`render` 槽位、CSS 覆盖 | CSS + API，定制成本更高 |
| 选择 | **采用** | 不采用 |

额外依赖：

| 包 | 用途 | 引入时机 |
| --- | --- | --- |
| `exifr@7.1.3`（MIT） | 读取 EXIF | P1，动态 import，不阻塞首屏 |

版本锁定在 `package.json` 精确版本，升级需单独回归缩略图、旋转和下载。

### 6.7 库能力映射

| 需求组 | 库覆盖 | 需要自己补的部分 |
| --- | --- | --- |
| 打开/关闭、遮罩、动画 | 核心 | 业务入口 |
| 浏览、方向键、指针滑动 | 核心 | 循环/边界文案 |
| 下滑/上滑关闭 | 核心 `closeOnPullDown` / `closeOnPullUp` | 阈值与开关配置 |
| 触控板横向滑动切换 | 无 | 包装层监听 `wheel` 的 `deltaX` |
| 焦点与页面滚动锁 | 核心 `controller.focus/aria` + `noScroll` | Tab 循环需实测，缺则补 focus trap；关闭后还原触发元素 |
| 预加载 | 核心 `carousel.preload` | 映射 `preload` 选项 |
| 缩放、平移、双击、捏合、边界 | Zoom 插件 | 配置 `scrollToZoom`、`minZoom`、`maxZoomPixelRatio`；百分比与 1:1 映射 |
| 旋转 90° | Rotate 插件 | 重置变换、旋转后的业务状态 |
| 水平/垂直翻转 | 无 | 自定义 slide 渲染 + CSS transform |
| 全屏 | Fullscreen 插件 | `F` 键映射 |
| 缩略图条 | Thumbnails 插件 | 主题样式、位置配置 |
| 幻灯片 | Slideshow 插件 | 间隔配置、空格键映射 |
| 下载 | Download 插件 | 文件名净化、CORS 兜底 |
| 分享 | Share 插件 | 能力检测 |
| 计数器/标题 | Counter / Captions 插件 | 中文文案 |
| 视频 | Video 插件（P2 免费用） | 本期不启用 |
| 复制图片/地址 | 无 | 自定义工具条按钮 |
| 信息面板 / EXIF | 无 | 自定义 overlay + `exifr` |
| 删除/收藏/AI 动作 | 无 | 自定义工具条按钮 + 回调 |
| 取色器/直方图/标注/360 | 无 | P1/P2 自研或另引库 |

结论：约 60% 由库覆盖，25% 由包装层补齐，15% 属于 P2 扩展。

### 6.8 代码结构

```text
src/components/image-viewer/
  index.ts                  # 对外导出
  types.ts                  # ViewerImage / options / handle
  ImageViewer.tsx           # 受控组件，映射 YARL Slide
  ImageViewerProvider.tsx   # 全局 Provider + Host
  useImageViewer.ts         # 命令式入口
  options.ts                # 默认配置 + 插件组合
  render/
    toolbar.tsx             # 复制、信息、删除、AI 动作按钮
    info-panel.tsx          # 尺寸/EXIF/业务元数据
  extensions/
    download.ts             # 文件名净化、CORS 兜底
    clipboard.ts            # 复制图片/地址
    exif.ts                 # exifr 懒加载与字段裁剪
  viewer.css                # 覆盖 YARL 样式，限定作用域
```

---

## 7. 数据源与加载

| 来源 | 处理 |
| --- | --- |
| http(s) URL | 直接作为 `<img src>`；预加载只做 `new Image()` |
| data URL | 直接使用；下载时转 Blob |
| Blob / File | `URL.createObjectURL`，关闭或换图时 revoke |
| IndexedDB Blob（角色卡） | 业务层转 ObjectURL 后传入，viewer 不直接读库 |
| Canvas / ImageBitmap | 本期不支持，P2 再评估 |

派生信息：

- 尺寸优先用 `ViewerImage.width/height`，缺省在 `onload` 后用 `naturalWidth/Height` 补。
- 文件体积只在业务提供 `byteSize` 时显示，**不发 HEAD 请求**。
- 文件名从 `title` 或 URL path 推导，下载时净化。
- 远程图片跨域时，下载/复制可能失败；失败后提示并提供“新标签打开”。

传给 YARL 前统一转换成它认识的 Slide：

| `ViewerImage` | YARL `Slide` | 处理 |
| --- | --- | --- |
| `src: string` | `src` | 协议白名单校验后透传 |
| `src: Blob` | `src` | `URL.createObjectURL`，关闭时 revoke |
| `thumbnail` | `thumbnail` | 缺省时用 `src` |
| `alt` | `alt` | 缺省取 `title` / 文件名 |
| `title` | `title` | Captions 插件显示 |
| `width/height` | `width/height` | 缺省由加载后补齐 |
| `meta` | 不传 | 留在包装层，供信息面板和动作使用 |
| `byteSize` | 不传 | 包装层信息面板使用 |
| 下载 | `download: { url, filename }` | 文件名净化；Blob 先转 URL |

YARL 不认识的业务字段全部留在包装层，避免污染库的 Slide 类型。

---

## 8. 现有页面接入点

P0 一次性接入下表全部入口。实施顺序：先接 `CharacterTile` 和 `GenerationPanel` 验证 data URL / 远程图，再铺其余页面。

| 页面 / 文件 | 触发元素 | 初始图集 | 建议附加动作 |
| --- | --- | --- | --- |
| `src/features/characters/components/CharacterTile.tsx` | 封面 | 封面 + 参考图 | 收藏、设为封面、删除 |
| `src/features/characters/components/CharacterEditor.tsx` | 封面/参考图缩略图 | 编辑中的图集 | 替换、删除 |
| `src/features/characters/components/GenerationPanel.tsx` | 生成结果 | 本次生成结果 | 下载、复制、用作参考图、发送到编辑 |
| `src/features/comic/components/PanelCard.tsx` | 分镜图 | 本页分镜 | 选用、重新生成、下载 |
| `src/features/comic/components/ComicCharacterCard.tsx` | 角色图 | 角色图集 | 下载、查看参考 |
| `src/features/comic/components/PageCanvas.tsx` | 成页预览 | 单张或本页 | 下载 PNG、1:1 检查 |

接入原则：

- 页面只负责“传数据 + 传动作”，不关心缩放/键盘/手势。
- 删除、收藏等业务动作通过回调回传，viewer 不直接改 store。
- 生成结果的图片通常是 data URL（b64）或远端临时地址；两种都要在验收里覆盖。

---

## 9. 视觉规范

实现约束：

- 引入顺序：YARL 的 `styles.css` → 插件 CSS → `viewer.css`，自有样式限定在 `.wb-viewer` 作用域内，不污染全局。
- 通过 `styles` prop 和 YARL 的 `--yarl__*` CSS 变量覆盖遮罩、按钮、缩略图和动画。
- 自定义按钮通过 `toolbar.buttons` + `render.button*` 注入，不另外做一套工具条。

视觉值：

- 遮罩：`var(--scrim)` 94% 不透明度，保持暗房感。
- 工具条文字：`--on-accent` 或白 90%；hover 背景 `white/10`。
- 强调色：`--accent` 用于当前缩略图描边、进度条、选中态。
- 按钮：桌面 32–36px，触屏命中区 ≥ 44px；圆角 `rounded-md`。
- 顶部栏 48px：左索引/标题，右操作按钮与关闭。
- 底部缩略图条 72px：64×64 缩略图，当前项 2px accent 描边。
- 图片区域四周留 48px，避免贴边；信息面板从右侧滑出 320px（窄屏改为底部抽屉）。
- 棋盘格：16px 方格，颜色 `#d9d1c2` / `#f3ede1`，暗房模式下降低对比。
- 字体、阴影、圆角全部复用现有 token。
- 移动端：顶部只留索引 + 关闭，操作收进底部工具条；缩略图条可横向滚动。

---

## 10. 无障碍要求

1. `role="dialog"`、`aria-modal="true"`、`aria-labelledby` 指向标题。
2. 打开时焦点进入关闭按钮或 viewer 容器；Tab 在内部循环；关闭后回到触发元素。YARL 自带焦点管理，Tab 循环若未覆盖由包装层补 focus trap。
3. 索引变化通过 `aria-live="polite"` 播报“第 3 张，共 12 张，文件名”。
4. 所有图标按钮有 `aria-label`；装饰图标 `aria-hidden`。
5. 支持 `prefers-reduced-motion`，动画时长为 0。
6. 焦点样式沿用全局 `:focus-visible`；暗底上的焦点环用 accent 高亮。
7. 图片 `alt` 必填：优先 `alt`，其次 `title`，最后文件名。
8. 快捷键帮助面板可通过键盘打开和关闭。

---

## 11. 性能指标

| 指标 | 目标 |
| --- | --- |
| 打开到首帧（本地 / 已缓存） | < 200ms |
| 打开到首帧（远程 1MB，p75） | < 1.5s |
| 相邻图切换（预加载命中） | < 100ms |
| 缩放/拖动帧率 | 60fps，主线程单帧 < 8ms |
| viewer 首屏 JS 增量 | < 35KB gzip（YARL core 12.2KB + 常用插件 + 包装层，懒加载 chunk） |
| 500 张图集 | 打开、切换不卡；不做虚拟化，缩略图条超过 200 张默认隐藏 |
| 内存 | 只保留当前 ± preload 的图片解码结果，关闭后释放 |

实现约束：

- `ImageViewerHost` 首次打开时才 `import()`，不进入首屏 bundle。
- 插件按需启用：P0/P1 只装 Zoom、Rotate、Thumbnails、Slideshow、Fullscreen、Download、Share、Counter、Captions；Video 留到 P2。
- 缩放/平移只改 `transform`，不改 `width/height/top/left`。
- `img.decode()` 完成后再显示，避免闪白（P1）。
- 预加载用独立 `Image` 对象，失败静默，不影响当前图。
- 关闭时取消未完成的加载与超时定时器。

---

## 12. 安全要求

1. `src` 协议白名单：`http:`、`https:`、`data:image/*`、`blob:`；其他一律拒绝并报错。
2. 文件名下载前净化：去掉 `/ \ : * ? " < > |` 和控制字符，限长 120 字符。
3. 元数据只按文本渲染，不拼接 HTML。
4. SVG 只用 `<img>` 加载；不内联、不用 `object`/`iframe`。
5. EXIF GPS 默认隐藏；复制元数据时排除 GPS。
6. 远程下载失败时回退到新标签打开，并给用户明确提示。
7. 所有外链 `target="_blank"` 加 `rel="noopener noreferrer"`。

---

## 13. 验收标准（P0）

1. 从任意页面点击图片能打开 viewer，按 Esc、点关闭按钮、点遮罩都能关闭，焦点回到原按钮。
2. 方向键、按钮、触屏左右滑动都能切换图片；首尾行为符合 `loop` 配置。
3. 滚轮缩放以光标为锚点；双击在适应窗口和 2× 之间切换；缩放范围被正确 clamp。
4. 放大后拖动不会拖出空白；缩小到适应窗口后图片居中且不可拖动。
5. 旋转 90° 后图片不裁切、边界正确；重置后回到适应窗口、0°、无翻转。
6. PNG 透明区域在棋盘格背景可见；暗房/纸色/棋盘三种背景可切换。
7. 图片加载失败时显示错误态和重试按钮；重试成功后正常显示。
8. 下载原图文件名正确且已净化；复制图片在支持的浏览器可用，不支持时有提示。
9. 打开 viewer 时页面不滚动；关闭后页面滚动位置不变。
10. 键盘可完成打开、切换、缩放、旋转、全屏、关闭全流程；Tab 不会跑到背景页面。
11. `prefers-reduced-motion` 下无过渡动画。
12. 500 张图集能正常打开和切换；连续切换 60 次后内存不持续增长，ObjectURL 已释放。

### 13.1 库集成专项

1. 首次打开才加载 viewer chunk；关闭后 portal 移除、`body` 滚动恢复。
2. 缩略图条与当前索引同步；点击缩略图能跳转。
3. Rotate 旋转后图片不裁切；同一 `src` 多张图共享旋转状态的行为已确认，不可接受时由包装层拆分唯一 `src`。
4. 下载文件名已净化；远程 CORS 失败时回退新标签打开。
5. 翻转在自定义 slide 中生效，缩放/平移不冲突。
6. 自定义工具条按钮在窄屏不溢出，超出时收进“更多”菜单。
7. 升级或替换插件 CSS 后，应用其他区域样式不受影响。
8. 版本锁定 `3.33.1`；依赖树里只有一份 React。

---

## 14. 里程碑与工期

| 阶段 | 内容 | 估算 |
| --- | --- | --- |
| M0 | 需求确认、接口定稿、安装并锁定 YARL 3.33.1 | 0.5–1 小时 |
| M1 | P0：Provider/受控组件、插件组合、暗房主题、翻转与复制、信息面板、下载兜底、键盘补齐、全部现有图片入口接入 | 10–14 小时（1.5–2 个工作日） |
| M2 | P1：缩略图主题、幻灯片、EXIF（exifr 懒加载）、取色器、AI 动作、自定义槽 | 10–14 小时（1.5–2 个工作日） |
| M3 | P2：360 全景、并排 2–4 张、直方图/波形；视频与标注暂不排期 | 按子集评估，3–5 天起 |
| 验收 | 按第 13 节手工走查，含 P0 与库集成专项 | 3–4 小时 |

P0 + P1 合计约 3–4 个工作日，不含 P2。

前提：库已覆盖浏览、缩放、旋转和基础插件，工期主要花在包装层、视觉定制和库未覆盖的功能上。

---

## 15. 决策记录

| # | 决策 | 结论 | 状态 |
| --- | --- | --- | --- |
| D1 | 功能档位 | 全量三期：P0 + P1 本次交付，P2 按子集排期 | ✅ 已确认 |
| D2 | 依赖策略 | 引入 `yet-another-react-lightbox@3.33.1`；EXIF 用 `exifr` 懒加载 | ✅ 已确认 |
| D3 | 接入形态 | 全局 Provider + 受控组件 | ✅ 已确认 |
| D4 | 测试 | 不做自动化测试，按第 13 节手工验收 | ✅ 已确认 |
| D5 | 默认背景 | 暗房深色，可切换纸色/棋盘 | ✅ 已确认 |
| D6 | 移动端优先级 | 手势与桌面同批，P1 补下滑关闭 | 默认采用 |
| D7 | 删除确认 | 默认二次确认，可配置 | 默认采用 |
| D8 | 图片规模 | 单页 ≤ 500 张，不做虚拟化；缩略图超过 200 张默认隐藏 | ✅ 已确认 |
| D9 | EXIF | 做基础字段，GPS 默认隐藏 | 默认采用 |
| D10 | P2 子集 | 优先 360 全景、并排 2–4 张、直方图/波形；视频与标注暂不排期 | ✅ 已确认 |

---

## 16. 风险

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| YARL 不提供翻转、复制、取色 | 这些功能要自己补 | 自定义 slide + 工具条按钮；P0 先验证翻转与 Zoom 是否冲突 |
| Rotate 插件按 `src` 共享旋转状态 | 同一张图出现多次会联动 | 包装层为每个条目生成唯一 `src` 或用唯一 key 拆分 |
| Rotate 会重置当前缩放 | 旋转后回到适应窗口 | 写进验收和帮助文案；如不可接受再自研 |
| Download 只下载原图 | 无法直接“下载当前视图” | P1 用 canvas 导出旋转/翻转后的结果；CORS 图给出限制提示 |
| 自定义工具条与插件按钮顺序冲突 | 工具条混乱、焦点顺序不稳定 | 全部通过 `toolbar.buttons` 声明顺序，不手工插 DOM |
| 插件 CSS 或版本升级回归 | 遮罩、缩略图样式漂移 | 锁定 3.33.1，样式限定 `.wb-viewer`，升级单独回归 |
| 远程图 CORS 限制 | 下载、复制、canvas 取色失败 | 降级为新标签打开 + 提示；取色器标注限制 |
| 500 张图集的缩略图 DOM 数量大 | 打开和滚动卡顿 | 超过 200 张默认隐藏缩略图条，提供开关；不做虚拟化 |
| iOS Safari 手势与页面滚动冲突 | 滑动切换/下滑关闭误触 | `touch-action: none` 仅作用于 viewer 容器；边缘手势加阈值 |
| 大图内存 | 手机崩溃 | 限制解码尺寸，超 4096px 降采样 |
| Fullscreen API 兼容 | Safari 旧版行为差异 | 前缀兼容 + 不支持时隐藏按钮 |
| EXIF 解析新增依赖 | 包体增加、首屏变慢 | `exifr` 只在打开信息面板时动态 import |
| 焦点陷阱库端未覆盖 | 键盘 Tab 可能跑到背景页面 | 打开时实测，缺则包装层补 focus trap |
| 动图与变换冲突 | 旋转/缩放后动画帧异常 | 动图仅支持 90° 旋转与缩放，任意角度禁用 |
| 现有页面图片是 data URL | 体积大、下载转换慢 | 下载转 Blob 时分块处理，避免主线程卡顿 |

---

## 17. 下一步

1. 安装并锁定 `yet-another-react-lightbox@3.33.1`；`exifr` 到 P1 再装。
2. 落 `types.ts`、`options.ts`、`ImageViewerProvider`、受控 `ImageViewer`，先跑通浏览/缩放/旋转/下载。
3. 先接 `CharacterTile` 与 `GenerationPanel`，验证 data URL 和远程图；再铺完第 8 节 6 个入口。
4. 按第 13 节做 P0 手工验收。
5. P1 补翻转、复制、信息/EXIF、取色和 AI 动作。
6. P2 只排 360 全景、并排 2–4 张、直方图/波形；视频与标注不做。
