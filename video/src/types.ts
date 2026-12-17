export type GlyphPreset = 'hollow' | 'plain';

/** 单幕汉字的字形样式；配置驱动，方便后续按风格主题复用 */
export type GlyphStyleConfig = {
  /** hollow 为空心描边立体字，plain 为纯色填充；默认 hollow */
  preset?: GlyphPreset;
  /** 系统字体族；配置了 fontFile 时优先使用字体文件 */
  fontFamily?: string;
  /** 字重，默认 600 */
  fontWeight?: number;
  /** 设计稿字号（1080 宽画布），默认 168 */
  fontSize?: number;
  /** 字距（px），默认 0 */
  letterSpacing?: number;
  /** 字面填充色，默认 #ffffff */
  fill?: string;
  /** 描边色，默认 #141414 */
  strokeColor?: string;
  /** 描边宽度，默认 5 */
  strokeWidth?: number;
  /** 立体挤出颜色，默认跟随描边色 */
  extrudeColor?: string;
  /** 立体挤出偏移，0 表示关闭，默认 8 */
  extrudeOffset?: number;
  /** public 下的字体文件（ttf/otf/woff2），接入 AI 生成字体的入口 */
  fontFile?: string;
};

export type SceneConfig = {
  id?: string;
  /** public 下的参考图路径 */
  refImage: string;
  refAlt?: string;
  /** 本幕时长（秒） */
  duration: number;
  palette: {
    bg: string;
    fg: string;
    card?: string;
  };
  /** 覆盖 defaultGlyphStyle 的单幕字形样式 */
  glyphStyle?: GlyphStyleConfig;
};

export type PromoConfig = {
  id: string;
  size: {
    width: number;
    height: number;
  };
  fps: number;
  /** 下方网格展示的汉字，按行优先排列 */
  chars: string[];
  /** 所有幕共用的默认字形样式 */
  defaultGlyphStyle?: GlyphStyleConfig;
  /** public 下的配乐路径 */
  music?: string;
  scenes: SceneConfig[];
};
