import { create } from 'zustand'
import type { AppInfo } from '@shared/types'

export type AppView = 'home' | 'documents' | 'reader' | 'vocabulary' | 'history' | 'settings'

interface AppStore {
  view: AppView
  activeDocumentId: number | null
  readerInitialPage: number | null
  readerFullscreen: boolean
  appInfo: AppInfo | null
  navigate: (view: AppView) => void
  openReader: (documentId: number, pageNumber?: number) => void
  closeReader: () => void
  clearReaderInitialPage: () => void
  setReaderFullscreen: (fullscreen: boolean) => void
  setAppInfo: (info: AppInfo) => void
}

export const useAppStore = create<AppStore>((set) => ({
  view: 'home',
  activeDocumentId: null,
  readerInitialPage: null,
  readerFullscreen: false,
  appInfo: null,
  navigate: (view) =>
    set(() => ({
      view,
      readerFullscreen: false,
      ...(view === 'reader' ? {} : { activeDocumentId: null, readerInitialPage: null })
    })),
  openReader: (documentId, pageNumber) =>
    set({
      view: 'reader',
      activeDocumentId: documentId,
      readerInitialPage: Number.isInteger(pageNumber) && (pageNumber ?? 0) > 0 ? pageNumber : null,
      readerFullscreen: false
    }),
  closeReader: () =>
    set({
      view: 'documents',
      activeDocumentId: null,
      readerInitialPage: null,
      readerFullscreen: false
    }),
  clearReaderInitialPage: () => set({ readerInitialPage: null }),
  setReaderFullscreen: (readerFullscreen) => set({ readerFullscreen }),
  setAppInfo: (appInfo) => set({ appInfo })
}))
