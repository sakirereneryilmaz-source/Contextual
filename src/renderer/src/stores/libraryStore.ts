import { create } from 'zustand'
import type { DocumentRecord, OpenPdfResult } from '@shared/types'
import { api, call } from '../services/ipc'

interface LibraryStore {
  documents: DocumentRecord[]
  loaded: boolean
  loading: boolean
  opening: boolean
  error: string | null
  load: () => Promise<void>
  openPdf: () => Promise<OpenPdfResult | null>
  openPath: (filePath: string) => Promise<OpenPdfResult | null>
  remove: (documentId: number) => Promise<void>
  updateMetadata: (input: {
    documentId: number
    pageCount: number
    title?: string
    hasTextLayer?: boolean
  }) => Promise<DocumentRecord>
  refreshOne: (documentId: number) => Promise<void>
}

export const useLibraryStore = create<LibraryStore>((set) => ({
  documents: [],
  loaded: false,
  loading: false,
  opening: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const documents = await call(() => api.documents.list())
      set({ documents, loaded: true, loading: false })
    } catch (error) {
      set({
        loading: false,
        loaded: true,
        error: error instanceof Error ? error.message : 'Your library could not be loaded.'
      })
    }
  },

  openPdf: async () => {
    if (useLibraryStore.getState().opening) {
      // If already opening, avoid duplicate dialogs
      return null
    }
    set({ opening: true })
    try {
      const result = await call(() => api.documents.openFromDialog())
      if (result) {
        set((state) => {
          const others = state.documents.filter((doc) => doc.id !== result.document.id)
          return { documents: [result.document, ...others] }
        })
      }
      return result
    } finally {
      set({ opening: false })
    }
  },

  openPath: async (filePath: string) => {
    if (useLibraryStore.getState().opening) return null
    set({ opening: true })
    try {
      const result = await call(() => api.documents.openFromPath(filePath))
      if (result) {
        set((state) => {
          const others = state.documents.filter((doc) => doc.id !== result.document.id)
          return { documents: [result.document, ...others] }
        })
      }
      return result
    } finally {
      set({ opening: false })
    }
  },

  remove: async (documentId) => {
    await call(() => api.documents.remove(documentId))
    set((state) => ({
      documents: state.documents.filter((document) => document.id !== documentId)
    }))
  },

  updateMetadata: async (input) => {
    const document = await call(() => api.documents.updateMetadata(input))
    set((state) => ({
      documents: state.documents.map((item) =>
        item.id === document.id ? document : item
      )
    }))
    return document
  },

  refreshOne: async (documentId) => {
    const document = await call(() => api.documents.get(documentId))
    set((state) => ({
      documents: state.documents.map((item) => (item.id === document.id ? document : item))
    }))
  }
}))
