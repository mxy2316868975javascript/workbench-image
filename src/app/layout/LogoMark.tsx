/**
 * 分裂式字标：两笔错位形成中缝，倒转 180° 后中缝落在底部，像两格分镜拼在一起。
 * 使用 currentColor，底色由外层琥珀渐变承载。
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth={3.6}
      strokeLinecap="butt"
      strokeLinejoin="bevel"
      aria-hidden="true"
      className={className}
    >
      <g transform="rotate(180 20 20)">
        <path d="M8.5 11L14.8 28.8L18.9 15.2" />
        <path d="M21.3 13.7L25.2 28.8L31.5 11" />
      </g>
    </svg>
  )
}
