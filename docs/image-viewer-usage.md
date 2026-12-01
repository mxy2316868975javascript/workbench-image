# Image Viewer

基于 `yet-another-react-lightbox@3.33.1` 的全屏图片查看器。P0 + P1 已实现，P2（360、视频、标注、并排、直方图）未接入。

## 全局用法

`App.tsx` 已挂 `ImageViewerProvider`，页面里直接：

```tsx
import { useImageViewer } from '@/components/image-viewer'

const viewer = useImageViewer()

viewer.open(
  [
    { id: 'a', src: url, title: '封面', downloadName: '封面' },
    { id: 'b', src: blobOrUrl, title: '参考图' },
  ],
  0,
  {
    allowDelete: true,
    actions: [
      {
        id: 'copy-prompt',
        label: '复制提示词',
        onSelect: (image) => navigator.clipboard.writeText(String(image.meta?.prompt ?? '')),
      },
    ],
    callbacks: {
      onDelete: async (image) => {
        // 业务删除逻辑
      },
    },
  },
)
```

受控用法：

```tsx
import { ImageViewer } from '@/components/image-viewer'

<ImageViewer
  images={images}
  open={open}
  index={index}
  onOpenChange={setOpen}
  onIndexChange={setIndex}
/>
```

## ViewerImage

| 字段 | 说明 |
| --- | --- |
| `id` | 必填，稳定标识 |
| `src` | `http(s)` / `data:image/*` / `blob:` 字符串，或 `Blob` |
| `alt` / `title` | 无障碍描述 / 工具条标题 |
| `thumbnail` | 缩略图地址，缺省用 `src` |
| `width` / `height` | 原始尺寸；不传会从图片加载结果补 |
| `mimeType` / `byteSize` | 信息面板使用；体积不发额外请求 |
| `downloadName` | 下载文件名，缺扩展名时自动补 |
| `meta` | 信息面板按文本展示的业务数据 |

## 交互

- 键盘：`Esc` 关闭；`←/→` 切换；`Home/End` 首尾；`+/-` 缩放；`0/1` 适应/1:1；`R/Shift+R` 旋转；`H/V` 翻转；`F` 全屏；`I` 信息；`T` 缩略图；`G` 网格；`Space` 幻灯片；`D` 下载；`C` 复制；`?` 快捷键。
- 鼠标/触屏：滚轮或捏合缩放，双击缩放，放大后拖动；左右滑动切换，下拉关闭。
- 顶部工具条 3 秒无操作自动隐藏，移动指针或按键恢复。

## 注意

- 查看器只 revoke 自己创建的 Blob URL，不会 revoke 调用方传入的地址；页面卸载或重新生成时由调用方管理生命周期。
- 下载、复制、EXIF、取色对远程图受 CORS 限制，失败会给出提示或降级到新标签打开。
- 单图集按 500 张设计；缩略图超过 200 张默认隐藏，不做虚拟化。

## 校验

```bash
pnpm typecheck
pnpm check
pnpm build
pnpm check:secrets
```
