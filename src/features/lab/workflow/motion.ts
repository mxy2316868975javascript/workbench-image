import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { LabNodeStatus } from './model'
import { resolveStatusMotion } from './motionModel'

export * from './motionModel'

export interface NodeMotion {
  /** 进入 running 的次数，变化时播放一次激活环 */
  activate: number
  /** 进入 success 的次数，变化时播放一次完成环 */
  settle: number
  /** 进入 error 的次数，变化时播放一次红环 */
  fail: number
  /** 错误抖动是否正在播放 */
  shake: boolean
  reduce: boolean
}

/** 节点级一次性动效：跳过首帧，避免恢复会话时整屏重播。 */
export function useNodeMotion(status: LabNodeStatus): NodeMotion {
  const reduced = useReducedMotion() === true
  const prev = useRef(status)
  const first = useRef(true)
  const shakeTimer = useRef<number | null>(null)
  const [activate, setActivate] = useState(0)
  const [settle, setSettle] = useState(0)
  const [fail, setFail] = useState(0)
  const [shake, setShake] = useState(false)

  useEffect(() => {
    if (first.current) {
      first.current = false
      prev.current = status
      return
    }

    const from = prev.current
    prev.current = status
    if (from === status || reduced) return

    const motion = resolveStatusMotion(from, status)
    if (motion.activate) setActivate((value) => value + 1)
    if (motion.settle) setSettle((value) => value + 1)
    if (!motion.fail) return

    setFail((value) => value + 1)
    setShake(true)
    if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current)
    shakeTimer.current = window.setTimeout(() => {
      shakeTimer.current = null
      setShake(false)
    }, 260)
  }, [status, reduced])

  useEffect(
    () => () => {
      if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current)
    },
    [],
  )

  return { activate, settle, fail, shake, reduce: reduced }
}
