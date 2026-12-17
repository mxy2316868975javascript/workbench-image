import React from 'react';
import {Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {GlyphStyleConfig, SceneConfig} from './types';
import {useFontFile} from './useFontFile';

// 设计稿基准尺寸，其他比例按等比缩放并居中
const DESIGN_WIDTH = 1080;
const DESIGN_HEIGHT = 1350;

// 时间轴（秒）：入场 → 光标点击 → 卡片归位 → 汉字逐字弹出 → 待机波动
const T = {
  cardEnter: 0.08,
  uploadIn: 0.16,
  cursorIn: 0.55,
  cursorArrive: 0.98,
  click: 1.02,
  compact: 1.16,
  gridReveal: 1.48,
  charStagger: 0.055,
  cursorExit: 2.0,
  cursorOut: 2.85,
  idleStart: 2.8,
} as const;

// 大参考卡片与归位后顶部卡片的几何（设计稿坐标）
const BIG_CARD = {x: 115, y: 600, width: 850, height: 400};
const TOP_CARD = {x: 235, y: 110, width: 610, height: 270};
const UPLOAD_BOX = {x: 315, y: 300, width: 450, height: 250};
const GRID = {x: 60, y: 450, width: 960, height: 790, cols: 4};
const CURSOR_TARGET = {x: 760, y: 930};

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** 把秒区间映射成 0~1 的进度 */
function seg(t: number, start: number, end: number): number {
  return interpolate(t, [start, end], [0, 1], clamp);
}

export const Scene: React.FC<{
  scene: SceneConfig;
  chars: string[];
  defaultGlyphStyle?: GlyphStyleConfig;
}> = ({scene, chars, defaultGlyphStyle}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const t = frame / fps;
  const style: GlyphStyleConfig = {...defaultGlyphStyle, ...scene.glyphStyle};

  const scale = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
  const stageLeft = (width - DESIGN_WIDTH * scale) / 2;
  const stageTop = (height - DESIGN_HEIGHT * scale) / 2;

  // 配置了字体文件就加载它，否则走配置里的系统字体
  const customFamily = style.fontFile ? `mixfont-${style.fontFile.replace(/[^a-zA-Z0-9]/g, '-')}` : '';
  useFontFile(customFamily, style.fontFile);
  const fontFamily =
    customFamily ||
    style.fontFamily ||
    "'PingFang SC', 'Hiragino Sans GB', 'Noto Sans SC', sans-serif";

  // 各路入场/转场弹簧
  const cardIn = spring({
    frame: frame - T.cardEnter * fps,
    fps,
    config: {damping: 15, stiffness: 120, mass: 0.9},
  });
  const uploadIn = spring({
    frame: frame - T.uploadIn * fps,
    fps,
    config: {damping: 16, stiffness: 140},
  });
  const compact = spring({
    frame: frame - T.compact * fps,
    fps,
    config: {damping: 16, stiffness: 120, mass: 0.9},
  });

  // 点击瞬间的按压脉冲
  const clickDt = t - T.click;
  const clickPulse = clickDt >= 0 && clickDt < 0.2 ? Math.sin((clickDt / 0.2) * Math.PI) : 0;

  // 参考卡片从大尺寸过渡到顶部小尺寸
  const card = {
    x: BIG_CARD.x + (TOP_CARD.x - BIG_CARD.x) * compact,
    y: BIG_CARD.y + (TOP_CARD.y - BIG_CARD.y) * compact,
    width: BIG_CARD.width + (TOP_CARD.width - BIG_CARD.width) * compact,
    height: BIG_CARD.height + (TOP_CARD.height - BIG_CARD.height) * compact,
  };

  // 上传框：点击时轻微放大，随后随卡片归位淡出
  const uploadOut = 1 - seg(t, T.compact, T.compact + 0.24);
  const uploadOpacity = Math.min(uploadIn, uploadOut);
  const uploadScale = (0.9 + 0.1 * uploadIn) * (1 + 0.05 * clickPulse) * (0.96 + 0.04 * uploadOut);

  // 光标路径：从右下移入 → 悬停点击 → 卡片归位后移出画面
  let cursorX = 0;
  let cursorY = 0;
  let cursorOpacity = 0;
  if (t >= T.cursorIn && t <= T.cursorOut) {
    const moveIn = seg(t, T.cursorIn, T.cursorArrive);
    const easeIn = 1 - (1 - moveIn) ** 3;
    cursorX = interpolate(easeIn, [0, 1], [900, CURSOR_TARGET.x]);
    cursorY = interpolate(easeIn, [0, 1], [1190, CURSOR_TARGET.y]);

    const moveOut = seg(t, T.cursorExit, T.cursorOut);
    const easeOut = moveOut * moveOut;
    cursorX += (1015 - CURSOR_TARGET.x) * easeOut;
    cursorY += (1255 - CURSOR_TARGET.y) * easeOut;

    cursorOpacity = Math.min(
      seg(t, T.cursorIn, T.cursorIn + 0.12),
      1 - seg(t, T.cursorOut - 0.35, T.cursorOut),
    );
  }
  const cursorScale = 1 - 0.16 * clickPulse;

  // 点击涟漪
  const rippleDt = t - T.click;
  const rippleActive = rippleDt >= 0 && rippleDt <= 0.42;
  const rippleP = rippleActive ? rippleDt / 0.42 : 0;
  const rippleRadius = 14 + 86 * (1 - (1 - rippleP) ** 2);
  const rippleOpacity = rippleActive ? (1 - rippleP) * 0.55 : 0;

  // 汉字网格：按行优先分布，逐个弹出
  const rows = Math.max(1, Math.ceil(chars.length / GRID.cols));
  const cellW = GRID.width / GRID.cols;
  const cellH = GRID.height / rows;

  const isHollow = (style.preset ?? 'hollow') === 'hollow';
  const fontSize = style.fontSize ?? 168;
  const strokeWidth = style.strokeWidth ?? 5;
  const extrude = style.extrudeOffset ?? 8;
  const fill = style.fill ?? '#ffffff';
  const strokeColor = style.strokeColor ?? '#141414';
  const extrudeColor = style.extrudeColor ?? strokeColor;

  const glyphTextStyle: React.CSSProperties = isHollow
    ? {
        color: fill,
        WebkitTextStroke: `${strokeWidth}px ${strokeColor}`,
        textShadow:
          extrude > 0
            ? [`${extrude * 0.55}px ${extrude * 0.55}px 0 ${extrudeColor}`, `${extrude}px ${extrude}px 0 ${extrudeColor}`].join(
                ', ',
              )
            : 'none',
      }
    : {
        color: fill,
        textShadow: extrude > 0 ? `${extrude * 0.6}px ${extrude * 0.6}px 0 ${extrudeColor}` : 'none',
      };

  const idleEnv = seg(t, T.idleStart, T.idleStart + 0.8);

  return (
    <div
      style={{
        position: 'absolute',
        left: stageLeft,
        top: stageTop,
        width: DESIGN_WIDTH,
        height: DESIGN_HEIGHT,
        transform: `scale(${scale})`,
        transformOrigin: '0 0',
      }}
    >
      {/* 参考上传虚线框 */}
      <div
        style={{
          position: 'absolute',
          left: UPLOAD_BOX.x,
          top: UPLOAD_BOX.y,
          width: UPLOAD_BOX.width,
          height: UPLOAD_BOX.height,
          borderRadius: 40,
          border: '4px dashed rgba(17,17,17,0.55)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: uploadOpacity,
          transform: `scale(${uploadScale})`,
        }}
      >
        <svg
          width={92}
          height={92}
          viewBox="0 0 64 64"
          fill="none"
          stroke="#161616"
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M32 8v28" />
          <path d="M20 20l12-12 12 12" />
          <path d="M13 38v12a6 6 0 0 0 6 6h26a6 6 0 0 0 6-6V38" />
        </svg>
      </div>

      {/* 参考图卡片 */}
      <div
        style={{
          position: 'absolute',
          left: card.x,
          top: card.y,
          width: card.width,
          height: card.height,
          borderRadius: 34 - 10 * compact,
          backgroundColor: scene.palette.card ?? '#ffffff',
          boxShadow: '0 22px 50px rgba(0,0,0,0.14), 0 4px 10px rgba(0,0,0,0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: cardIn,
          transform: `translateY(${(1 - cardIn) * 110}px) scale(${(0.92 + 0.08 * cardIn) * (1 - 0.03 * clickPulse)})`,
          transformOrigin: '50% 50%',
        }}
      >
        <Img
          src={staticFile(scene.refImage)}
          alt={scene.refAlt ?? ''}
          style={{width: '86%', height: '82%', objectFit: 'contain'}}
        />
      </div>

      {/* 汉字结果网格 */}
      {chars.map((char, index) => {
        const col = index % GRID.cols;
        const row = Math.floor(index / GRID.cols);
        const reveal = spring({
          frame: frame - (T.gridReveal + index * T.charStagger) * fps,
          fps,
          config: {damping: 13, stiffness: 130, mass: 0.7},
        });

        // 待机阶段每个字轻微起伏，像呼吸一样
        const phase = (t - T.idleStart) * 2.4 - index * 0.42;
        const idleY = Math.sin(phase) * 5 * idleEnv * reveal;
        const idleScale = 1 + Math.sin(phase) * 0.012 * idleEnv * reveal;

        return (
          <div
            key={`${char}-${index}`}
            style={{
              position: 'absolute',
              left: GRID.x + col * cellW,
              top: GRID.y + row * cellH,
              width: cellW,
              height: cellH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span
              style={{
                ...glyphTextStyle,
                display: 'inline-block',
                fontFamily,
                fontWeight: style.fontWeight ?? 600,
                fontSize,
                lineHeight: 1,
                letterSpacing: style.letterSpacing ?? 0,
                whiteSpace: 'nowrap',
                opacity: Math.min(1, reveal * 1.8),
                transform: `translateY(${(1 - reveal) * 70 + idleY}px) scale(${(0.35 + 0.65 * reveal) * idleScale}) rotate(${(1 - reveal) * -8}deg)`,
              }}
            >
              {char}
            </span>
          </div>
        );
      })}

      {/* 点击涟漪 */}
      {rippleActive ? (
        <div
          style={{
            position: 'absolute',
            left: CURSOR_TARGET.x - rippleRadius,
            top: CURSOR_TARGET.y - rippleRadius,
            width: rippleRadius * 2,
            height: rippleRadius * 2,
            borderRadius: '50%',
            border: '6px solid rgba(17,17,17,0.7)',
            opacity: rippleOpacity,
            boxSizing: 'border-box',
          }}
        />
      ) : null}

      {/* 鼠标光标 */}
      {cursorOpacity > 0 ? (
        <svg
          viewBox="0 0 32 40"
          width={64}
          height={80}
          style={{
            position: 'absolute',
            left: cursorX,
            top: cursorY,
            opacity: cursorOpacity,
            transform: `scale(${cursorScale})`,
            transformOrigin: '4px 3px',
            filter: 'drop-shadow(0 6px 10px rgba(0,0,0,0.22))',
          }}
        >
          <path
            d="M4 3 L4 30 L12 23 L18 36 L23 34 L17 21 L28 20 Z"
            fill="#ffffff"
            stroke="#141414"
            strokeWidth={2.6}
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </div>
  );
};
