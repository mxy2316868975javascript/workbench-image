import React from 'react';
import {AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig} from 'remotion';
import {Scene} from './Scene';
import type {PromoConfig} from './types';

/**
 * 多幕拼装：按 scenes 的 duration 依次排进时间线。
 * 每一幕自带纯色背景，配乐铺满全片。
 */
export const Promo: React.FC<PromoConfig> = (config) => {
  const {fps} = useVideoConfig();
  let cursor = 0;

  return (
    <AbsoluteFill style={{backgroundColor: '#000000'}}>
      {config.scenes.map((scene, index) => {
        const from = Math.round(cursor * fps);
        cursor += scene.duration;
        const durationInFrames = Math.round(scene.duration * fps);

        return (
          <Sequence
            key={scene.id ?? index}
            from={from}
            durationInFrames={durationInFrames}
            name={scene.id ?? `场景 ${index + 1}`}
          >
            <AbsoluteFill style={{backgroundColor: scene.palette.bg}}>
              {/* 轻微暗角和高光，避免纯色背景过于扁平 */}
              <AbsoluteFill
                style={{
                  background:
                    'radial-gradient(ellipse at 50% 42%, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 55%, rgba(0,0,0,0.06) 100%)',
                }}
              />
              <Scene scene={scene} chars={config.chars} defaultGlyphStyle={config.defaultGlyphStyle} />
            </AbsoluteFill>
          </Sequence>
        );
      })}
      {config.music ? <Audio src={staticFile(config.music)} volume={0.85} /> : null}
    </AbsoluteFill>
  );
};
