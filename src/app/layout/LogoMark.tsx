/**
 * 取景框字标：四角框 + 中心方点。
 * 用 currentColor，放在琥珀方块里时自动取纸白；单独用时可取 accent。
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 8V5a2 2 0 0 1 2-2h3" />
      <path d="M16 3h3a2 2 0 0 1 2 2v3" />
      <path d="M21 16v3a2 2 0 0 1-2 2h-3" />
      <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="1.2" fill="currentColor" stroke="none" />
    </svg>
  )
}
