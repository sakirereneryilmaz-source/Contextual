import { useEffect } from 'react'
import type { ThemePreference } from '@shared/schemas/domain'

export function applyThemeToDocument(theme: ThemePreference): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark)
  root.classList.toggle('dark', isDark)
  root.dataset.theme = theme
}

export function useTheme(theme: ThemePreference): void {
  useEffect(() => {
    applyThemeToDocument(theme)
    if (theme !== 'system') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (): void => applyThemeToDocument('system')
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [theme])
}
