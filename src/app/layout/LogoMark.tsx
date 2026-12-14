import { useId } from 'react'

/**
 * 分裂式字标：两笔错位形成中缝，倒转 180° 后中缝落在底部，像两格分镜拼在一起。
 * 笔画用粉紫到青的品牌渐变，底色由外层深色 tile 承载，不再依赖 currentColor。
 */
export function LogoMark({ className }: { className?: string }) {
  // 同页可能同时挂载桌面侧栏和移动端顶栏两个实例，渐变 id 必须唯一
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')

  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <defs>
        {/* gradientTransform 抵消外层 rotate，保证渐变始终从左下粉紫走向右上青绿 */}
        <linearGradient
          id={gradientId}
          x1="5"
          y1="28"
          x2="35"
          y2="12"
          gradientUnits="userSpaceOnUse"
          gradientTransform="rotate(180 20 20)"
        >
          <stop offset="0" stopColor="#fca5fe" />
          <stop offset="0.28" stopColor="#dda0ff" />
          <stop offset="0.52" stopColor="#8ab2fe" />
          <stop offset="0.78" stopColor="#6cfcfe" />
          <stop offset="1" stopColor="#3cfcf4" />
        </linearGradient>
      </defs>
      <g
        transform="rotate(180 20 20)"
        stroke={`url(#${gradientId})`}
        strokeWidth={3.8}
        strokeLinecap="butt"
        strokeLinejoin="bevel"
      >
        <path d="M8.5 11L14.8 28.8L18.9 15.2" />
        <path d="M21.3 13.7L25.2 28.8L31.5 11" />
      </g>
    </svg>
  )
}
