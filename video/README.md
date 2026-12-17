# video

用 Remotion 渲染“参考图 → 同风格中文字体”竖屏演示片。当前包含 1 组 `hello outline` 样例，规格 1080×1350、60fps、14.4 秒、H.264 + AAC。

## 命令

在 `video/` 目录执行：

| 命令 | 作用 |
| --- | --- |
| `pnpm render` | 按 `configs/promo-01.json` 渲染到 `out/promo-01.mp4` |
| `pnpm studio` | 打开 Remotion Studio 预览和逐帧调试 |
| `pnpm typecheck` | 对 `video/` 做 TypeScript 检查 |
| `node scripts/remotion-runner.mjs render src/index.ts Promo out/xxx.mp4 --props=configs/xxx.json` | 换一份配置渲染 |

也可以在仓库根目录执行 `pnpm --filter workbench-image-video render`。

渲染依赖 `remotion.config.ts` 和 `scripts/remotion-runner.mjs` 里的两项处理：

- 默认 Node 若来自 ChatGPT.app 等宿主应用，Remotion 的 headless 浏览器会启动失败，启动器会自动改用 fnm / nvm / Homebrew 的 Node，也可以用 `NODE_BINARY` 指定。
- 本机 Remotion 自带的 headless shell 启动后不渲染页面，配置会优先使用系统 Chrome（Google Chrome / Chromium / Edge），找不到时回退默认浏览器。

## 配置

一条视频对应一个 JSON 文件，字段定义在 `src/types.ts`。样例 `configs/promo-01.json`：

```json
{
  "id": "promo-01",
  "size": { "width": 1080, "height": 1350 },
  "fps": 60,
  "chars": ["春", "风", "拂", "面", "鸟", "语", "花", "香", "万", "物", "生", "长"],
  "music": "assets/bgm/sample-beat.mp3",
  "defaultGlyphStyle": {
    "preset": "hollow",
    "fontFamily": "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', sans-serif",
    "fontWeight": 600,
    "fontSize": 168,
    "fill": "#ffffff",
    "strokeColor": "#141414",
    "strokeWidth": 5,
    "extrudeOffset": 8
  },
  "scenes": [
    {
      "id": "hello-outline",
      "refImage": "assets/ref/hello-outline.svg",
      "refAlt": "hello outline",
      "duration": 14.4,
      "palette": { "bg": "#C7FF3D", "fg": "#111111", "card": "#ffffff" }
    }
  ]
}
```

关键字段：

| 字段 | 说明 |
| --- | --- |
| `size` | 输出画布尺寸；内部按 1080×1350 设计稿等比缩放并居中 |
| `fps` | 帧率，样例为 60 |
| `chars` | 下方网格的汉字，按行优先排列，默认每行 4 个 |
| `music` | `public/` 下的配乐路径，省略则静音 |
| `defaultGlyphStyle` | 全部场景共用的字形样式，`scenes[].glyphStyle` 可覆盖 |
| `glyphStyle.fontFile` | `public/` 下的字体文件（ttf/otf/woff2），接入生成字体的入口；配置后优先于 `fontFamily` |
| `scenes[].refImage` | `public/` 下的参考图 |
| `scenes[].duration` | 本幕秒数，总时长等于各幕之和 |
| `scenes[].palette` | `bg` 背景、`fg` 前景、`card` 参考卡片底色 |

## 替换素材

1. 参考图放到 `public/assets/ref/`，在 `scenes[].refImage` 填相对 `public/` 的路径。
2. 生成好的中文字体放到 `public/assets/fonts/`，在 `glyphStyle.fontFile` 填路径，例如 `"assets/fonts/hello-outline.ttf"`。没有字体文件时使用 `fontFamily` 指定的系统字体。
3. 配乐放到 `public/assets/bgm/`，在 `music` 填路径。样例配乐由 `scripts/make-sample-bgm.py` 合成，无版权素材，可重新生成：

```bash
cd video
python3 scripts/make-sample-bgm.py public/assets/bgm/sample-beat.wav
ffmpeg -y -i public/assets/bgm/sample-beat.wav -codec:a libmp3lame -b:a 128k public/assets/bgm/sample-beat.mp3
rm public/assets/bgm/sample-beat.wav
```

## 单幕时间轴

时间常量在 `src/Scene.tsx` 顶部：

| 时间（秒） | 动作 |
| --- | --- |
| 0.08 | 参考卡片上浮入场 |
| 0.16 | 虚线上传框入场 |
| 0.55–0.98 | 光标移入并悬停在卡片上 |
| 1.02 | 点击，触发涟漪 |
| 1.16 | 卡片收缩归位到顶部 |
| 1.48 起 | 12 个汉字按 0.055 秒间隔逐个弹出 |
| 2.0–2.85 | 光标移出 |
| 2.8 后 | 汉字进入轻微波动的待机动画 |

## 当前范围

- 已实现：单幕与多幕时间线、配置驱动尺寸/配色/字体/汉字、空心描边字形、示例配乐。
- 未实现：幕间转场动画（多幕目前是硬切）、字形 PNG 贴图来源、批量配置目录渲染。加第二幕时给 `scenes` 增加一项并用 `--props` 指向新配置即可。
