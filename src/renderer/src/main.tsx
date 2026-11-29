import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ThemePreference } from '@shared/schemas/domain'
import { App } from './App'
import { applyThemeToDocument } from './hooks/useTheme'
import './index.css'

// Apply the last known theme before the first paint to avoid a flash of the
// wrong colour scheme while settings load from the main process.
try {
  const stored = window.localStorage.getItem('contextual-theme')
  const theme: ThemePreference =
    stored === 'light' || stored === 'dark' || stored === 'system' ? stored : 'system'
  applyThemeToDocument(theme)
} catch {
  applyThemeToDocument('system')
}

const container = document.getElementById('root')
if (!container) {
  throw new Error('The application root element is missing.')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
)
