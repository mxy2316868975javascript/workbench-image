import React from 'react';
import type {CalculateMetadataFunction} from 'remotion';
import {Composition} from 'remotion';
import promoConfig from '../configs/promo-01.json';
import {Promo} from './Promo';
import type {PromoConfig} from './types';

const defaultConfig = promoConfig as PromoConfig;
const defaultDurationInFrames = Math.max(
  1,
  Math.round(defaultConfig.scenes.reduce((sum, scene) => sum + scene.duration, 0) * defaultConfig.fps),
);

/** --props 传入新配置时，按配置重算画布尺寸、帧率和总帧数 */
const calculateMetadata: CalculateMetadataFunction<PromoConfig> = ({props}) => {
  const fps = props.fps || 60;
  const totalSeconds = props.scenes.reduce((sum, scene) => sum + scene.duration, 0);
  return {
    fps,
    width: props.size.width,
    height: props.size.height,
    durationInFrames: Math.max(1, Math.round(totalSeconds * fps)),
  };
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Promo"
    component={Promo}
    width={defaultConfig.size.width}
    height={defaultConfig.size.height}
    fps={defaultConfig.fps}
    durationInFrames={defaultDurationInFrames}
    defaultProps={defaultConfig}
    calculateMetadata={calculateMetadata}
  />
);
