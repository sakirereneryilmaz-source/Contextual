/// <reference types="vite/client" />

import type { ContextualApi } from '@shared/types'

declare global {
  interface Window {
    contextual: ContextualApi
  }
}

export {}
