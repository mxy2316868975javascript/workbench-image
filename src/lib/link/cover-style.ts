/** 封面默认风格要求：暖米白纸底、粗黑描边扁平暖色手绘拼贴纯插画（画面零文字，文字后期叠加）。 */
import { DEFAULT_LINK_STYLE_NOTE } from './style-presets.ts'

export const COVER_PAPER_COLOR = '#F7F1E6'

export const DEFAULT_COVER_STYLE_REQUIREMENT = [
  '参考图风格：暖米白纸底（#F7F1E6，轻微纸纹），整体暖色调。',
  '插画为粗黑闭合轮廓线的手绘扁平风格，线条干净利落、线宽均匀，平涂暖色块配少量简洁块面阴影；主色围绕暖米白纸底使用朱红、橙红、姜黄、赭石、暖棕与墨黑。',
  '围绕主题安排高密度多人物、多职业/生活/行业场景与前景放大的相关道具拼贴：人物表情生动、动作明确、前后错落，主体与道具形成前景/中景/背景层次，元素丰富但主次清楚。',
  '禁止水彩晕染、彩铅颗粒、厚涂油画、日系动漫、二次元大眼、网游立绘、写实照片、3D 渲染、霓虹高饱和色、极简纯色背景和大面积空白。',
  '硬性要求：交付的是纯插画底图，画面任何位置都不能出现文字、字母、数字、伪文字、书法字、标题、标签、招牌、印章或签名；顶部标题区域保持干净暖米白留白，所有文字由后期程序叠加。',
  '保留现有版式分区、边框/面板和安全边距，不要遮挡顶部留白区。',
].join('')

/** 用户明确填写/选择的画风补充；默认预设不算自定义覆盖。 */
export function customCoverStyleNote(styleNote?: string): string {
  const normalized = styleNote?.trim() ?? ''
  if (!normalized || normalized === DEFAULT_LINK_STYLE_NOTE) return ''
  return normalized
}

/** 封面生图统一使用的风格提示词，支持用户 styleNote 覆盖画风细节。 */
export function buildCoverStylePrompt(styleNote?: string): string {
  const custom = customCoverStyleNote(styleNote)
  if (!custom) {
    return `默认封面风格要求（最高优先级，覆盖冲突画风）：${DEFAULT_COVER_STYLE_REQUIREMENT}`
  }
  return [
    `默认封面风格基准：${DEFAULT_COVER_STYLE_REQUIREMENT}`,
    `用户画风补充（优先覆盖画风、材质、笔触细节，但必须保留版式框架、标题区、无文字、无水印等硬约束）：${custom}`,
  ].join('\n')
}
