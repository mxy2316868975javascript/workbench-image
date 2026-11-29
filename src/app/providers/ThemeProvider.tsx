import { type ReactNode, useEffect } from 'react'
import { useAppStore } from '@/store/appStore'

/** 把 themeMode 落到 html.dark，并在跟随系统时监听系统主题变化。 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const themeMode = useAppStore((state) => state.themeMode)
  const setResolvedTheme = useAppStore((state) => state.setResolvedTheme)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')

    const apply = () => {
      const resolved = themeMode === 'system' ? (media.matches ? 'dark' : 'light') : themeMode
      document.documentElement.classList.toggle('dark', resolved === 'dark')
      setResolvedTheme(resolved)
    }

    apply()
    if (themeMode !== 'system') return

    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [themeMode, setResolvedTheme])

  return <>{children}</>
}
