export interface WorkflowStep {
  id: string
  index: string
  title: string
  short: string
  tone: string
  estimate: string
}

export const WORKFLOW_STEPS = [
  {
    id: 'source',
    index: '01',
    title: '来源核查',
    short: '确认原文作者、发布时间和最早版本',
    tone: 'var(--stage-capture)',
    estimate: '约 10 分钟',
  },
  {
    id: 'layout',
    index: '02',
    title: '版式测量',
    short: '量出画布、单格、边距和格间距',
    tone: 'var(--stage-analyze)',
    estimate: '约 5 分钟',
  },
  {
    id: 'style',
    index: '03',
    title: '风格拆解',
    short: '把风格拆成纸张、字体、线条和色板',
    tone: 'var(--stage-analyze)',
    estimate: '约 5 分钟',
  },
  {
    id: 'assets',
    index: '04',
    title: '素材准备',
    short: '角色参考、风格参考、固定画布底',
    tone: 'var(--stage-review)',
    estimate: '约 3 分钟',
  },
  {
    id: 'generate',
    index: '05',
    title: '单格生成',
    short: '一格一调，满版插画，画面无字',
    tone: 'var(--stage-generate)',
    estimate: '单张 50–75 秒',
  },
  {
    id: 'compose',
    index: '06',
    title: '裁切合成',
    short: '检测边框、裁到外缘、按固定坐标合成',
    tone: 'var(--stage-generate)',
    estimate: '约 1 分钟/张',
  },
  {
    id: 'type',
    index: '07',
    title: '标题叠加',
    short: '统一 56px 吸管体，长标题换行不缩字',
    tone: 'var(--stage-review)',
    estimate: '约 1 分钟/张',
  },
  {
    id: 'qa',
    index: '08',
    title: '质检',
    short: '量边框、量字高、逐字核对、查泄漏',
    tone: 'var(--stage-review)',
    estimate: '约 3 分钟/张',
  },
  {
    id: 'deliver',
    index: '09',
    title: '交付打包',
    short: '成图、预览、压缩包、文案与生成记录',
    tone: 'var(--stage-deliver)',
    estimate: '约 2 分钟',
  },
] as const satisfies readonly WorkflowStep[]

export interface SpecRow {
  label: string
  value: string
}

export const LAYOUT_SPECS: SpecRow[] = [
  { label: '画布', value: '1080 × 1408 px' },
  { label: '单格外框', value: '1025 × 668 px' },
  { label: '上格位置', value: 'x=30, y=19' },
  { label: '下格位置', value: 'x=30, y=719' },
  { label: '格间距', value: '33 px' },
  { label: '边框外缘到画布', value: '左 30 / 右 26 / 上 19 / 下 22 px' },
  { label: '字体', value: '吸管体（Workbench Xiguan，回退 Songti SC / STSong / Noto Serif SC）' },
  { label: '字号', value: '56 px（封面 78 px），固定，不随字数缩放' },
  { label: '标题颜色', value: '#3B2A1E' },
  {
    label: '标题位置',
    value: '直接叠在满版插画顶部，顶端固定距格顶 39 px（封面 60 px），左右按墨迹居中，带浅色细描边/柔光',
  },
  { label: '实测字高', value: '单行约 50 px（封面约 70 px）' },
  { label: '单格生成', value: 'gpt-image-2.6 · 3840×2560 · n=1' },
  { label: '插画铺满', value: '单格插画铺满内框区域，顶部约 20% 保持简洁背景供叠字，不预留空白标题带或标题框' },
]

export const PROMPT_TEMPLATE = `参考图 1 中的蓝色卡通小海豚（大蓝眼睛、白色肚皮、白色纸尿裤正面印着一只蓝色小海豚、蓝色鱼鳍和尾巴），参考图 2 的复古博物图鉴画风（只借鉴它的墨线排线、水彩淡彩、低饱和土色配色和做旧羊皮纸质感，绝对不要画出参考图 2 里的任何物件），参考图 3 的单格版式、做旧羊皮纸、满版构图和墨线淡彩画法。

重新绘制一张横版单格插画，约 3:2 构图。做旧羊皮纸背景：米黄偏赭，带纸张纤维、细小黑点、淡淡污渍和轻微磨损；画面四周古典双线外边框由后期模板统一绘制，画面内部不要再画任何边框。

插画铺满整张画面，不要预留空白标题区，不要画标题框、色块底框、横幅或分隔线；画面顶部约 20% 保持简洁背景（墙面、天空、窗帘等低细节区域），主角脸部、关键道具和主要动作不要进入顶部 20%，方便后期在插画上直接叠加标题。

插画：{这一格的画面内容：角色动作 + 3–5 个象征性物件 + 构图关系}。

所有物件用 18–19 世纪自然史铜版画 / 老百科全书插画方式绘制：精细棕黑色墨线勾勒、密集交叉排线和点刻阴影、低饱和水彩 / 水粉淡彩上色（赭石、芥末黄、灰蓝、薰衣草紫、鼠尾草绿、砖红、旧金），有轻微立体感和投影，彼此错落叠放。角色保留参考图 1 的圆润可爱比例，但用复古图鉴的墨线淡彩方式重绘。

画面中不要出现任何可读文字、书页文字、标签文字、字母、数字、印章或水印。`

export const CURL_SNIPPET = `# 单格生成：第 1 张上格
curl -sS -m 300 -X POST "$IMAGE_BASE_URL/images/edits" \\
  -H "Authorization: Bearer $IMAGE_API_KEY" \\
  -F "model=gpt-image-2.6" \\
  -F "image[]=@ref/dolphin.png" \\
  -F "image[]=@ref/style_ref_clean.png" \\
  -F "prompt=<prompts/01_top_nt.txt" \\
  -F "size=3840x2560" -F "n=1" \\
  -o resp_01_top.json

# 解码 b64_json 为 PNG
python3 -c "import json,base64; d=json.load(open('resp_01_top.json')); open('01_top_nt.png','wb').write(base64.b64decode(d['data'][0]['b64_json']))"`

export const FFMPEG_SNIPPET = `# 1) 单格裁到边框外缘，再缩放到 1025×668
ffmpeg -y -i 01_top_nt.png \\
  -vf "crop=1502:990:17:16,scale=1025:668:flags=lanczos" \\
  panel_01_top.png

# 2) 叠到 1080×1408 的羊皮纸画布，坐标写死
ffmpeg -y -i parchment_canvas.png \\
  -i panel_01_top.png -i panel_01_bottom.png \\
  -filter_complex "[0][1]overlay=30:19[a];[a][2]overlay=30:719" \\
  -frames:v 1 -update 1 base_01.png`

export const PILLOW_SNIPPET = `from PIL import Image, ImageDraw, ImageFont

font = ImageFont.truetype(
    "public/fonts/XiguanTi-8821.otf", 56
)
color = (59, 42, 30)  # #3B2A1E
halo = (244, 234, 210)
cx = 30 + 1025 / 2

im = Image.open("base_01.png").convert("RGB")
draw = ImageDraw.Draw(im)

# 满版插画：标题直接叠在面板顶部，顶端固定距面板顶 39px，加浅色细描边保证可读
for text, panel_top in [
    ("心理学上有一个真相", 19),
    ("只要你把该做的事情做了", 719),
]:
    bbox = font.getbbox(text)
    x = cx - (bbox[2] - bbox[0]) / 2 - bbox[0]
    y = panel_top + 39 - bbox[1]
    draw.text((x, y), text, font=font, fill=color, stroke_width=3, stroke_fill=halo)

im.save("final/01.png")`

export const TREE_SNIPPET = `xhs_vintage/
├─ ref/
│  ├─ dolphin.png            # 角色参考
│  └─ style_ref_clean.png    # 风格参考，已裁掉标题和署名
├─ prompts/
│  ├─ 01_top_nt.txt
│  ├─ 01_bottom_nt.txt
│  ├─ 02_top_nt.txt
│  └─ 02_bottom_nt.txt
├─ parchment_canvas.png      # 1080×1408 固定画布底
├─ panel_*.png               # 裁切后的 1025×668 单格
├─ final/
│  ├─ 01.png
│  ├─ 02.png
│  └─ 预览_contact.jpg
├─ 文案清单.md
└─ 生成记录.md`

export interface Pitfall {
  title: string
  body: string
}

export const PITFALLS: Pitfall[] = [
  {
    title: '模型会按字数自动缩字',
    body: '同一套图里 01 上格字高 82px，02 上格 65px。改成无字生成，标题统一 56px 吸管体后期叠在插画上。',
  },
  {
    title: '参考图的文字和物件被带进来',
    body: '风格参考先裁掉标题、署名和带字区域；提示词里明确写“不要画出参考图里的物件”。',
  },
  {
    title: '每张边框位置漂移',
    body: '不依赖模型自己画框。检测单格内部插画区域，外框由合成层按模板坐标统一重绘，避免模型双线框/缺框造成上下格错位。',
  },
  {
    title: '长标题一行放不下',
    body: '保持 56px 字号不变，超过单行最大宽度就换行。不要为了塞进一行缩小字号。',
  },
  {
    title: '顶部被标题带占满',
    body: '生成阶段要求插画铺满整格，顶部约 20% 保持简洁背景供叠字；合成层把标题直接叠在满版插画上并加浅色细描边/柔光，不预留独立标题带或标题框，统一重绘模板外框，不保留模型内框和多余纸带。',
  },
  {
    title: '羊皮纸画布底偏深',
    body: '画布底调色到接近单格边缘的纸色，否则格与格之间的外框会明显偏橙。',
  },
  {
    title: '多图参考只传进去一张',
    body: 'curl 里字段写 image[]=@file；只写 image=@file 时接口只接收一张参考图。',
  },
]
