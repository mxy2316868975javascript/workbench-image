/** 只在本轮仍有效时发布结果或错误，不能依赖底层图片解码响应取消。 */
export async function runShotQueue<T, R>(
  shots: T[],
  signal: AbortSignal,
  prepare: (shot: T) => Promise<R>,
  publish: (shot: T, result: R) => void,
  fail: (shot: T, cause: unknown) => void,
) {
  for (const shot of shots) {
    if (signal.aborted) break
    try {
      const result = await prepare(shot)
      if (!signal.aborted) publish(shot, result)
    } catch (cause) {
      if (!signal.aborted) fail(shot, cause)
    }
  }
}
