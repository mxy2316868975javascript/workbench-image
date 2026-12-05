import type { LabNodeStatus } from './model'

/** 动效时长和曲线；与 docs/image-viewer-requirements.md 的 150-220ms 规范保持一致。 */
export const MOTION = {
  fast: 0.15,
  base: 0.2,
  slow: 0.24,
  enter: 0.26,
  stagger: 0.045,
} as const

export const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1]

export interface StatusMotion {
  activate: boolean
  settle: boolean
  fail: boolean
  ready: boolean
}

/** 纯状态变化判定，方便单测；不能依赖 React 或 motion。 */
export function resolveStatusMotion(prev: LabNodeStatus, next: LabNodeStatus): StatusMotion {
  if (prev === next) return { activate: false, settle: false, fail: false, ready: false }
  return {
    activate: next === 'running' && prev !== 'running',
    settle: next === 'success' && prev !== 'success',
    fail: next === 'error' && prev !== 'error',
    ready: next === 'ready' && prev !== 'ready',
  }
}

/**
 * 入场只给“全新开始”或“重新开始”播放。
 * restored：本次页面是从上次会话恢复的；entrancePlayed：本次浏览器会话已经播过。
 */
export function shouldPlayEntrance(restored: boolean, entrancePlayed: boolean): boolean {
  return !restored && !entrancePlayed
}
