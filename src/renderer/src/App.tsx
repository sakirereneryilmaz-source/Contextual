import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { BookOpen, FileUp, Loader2 } from 'lucide-react'
import type { MenuCommand } from '@shared/types'
import { useAppStore } from './stores/appStore'
import { useLibraryStore } from './stores/libraryStore'
import { useSettingsStore } from './stores/settingsStore'
import { useTheme } from './hooks/useTheme'
import { useOpenPdf } from './hooks/useOpenPdf'
import { api } from './services/ipc'
import { toast } from './stores/toastStore'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Sidebar } from './components/layout/Sidebar'
import { Toaster } from './components/ui/Toaster'
import { BrandMark } from './components/layout/BrandMark'
import { HomePage } from './features/documents/HomePage'
import { DocumentsPage } from './features/documents/DocumentsPage'
import { VocabularyPage } from './features/vocabulary/VocabularyPage'
import { HistoryPage } from './features/reading/HistoryPage'
import { SettingsPage } from './features/settings/SettingsPage'
import { ReaderScreen } from './features/reader/ReaderScreen'

function BootSplash(): JSX.Element {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-canvas">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface shadow-card">
        <BrandMark size={34} />
      </div>
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <Loader2 size={13} className="animate-spin" aria-hidden />
        Preparing your reading space…
      </div>
    </div>
  )
}

export function App(): JSX.Element {
  const view = useAppStore((state) => state.view)
  const activeDocumentId = useAppStore((state) => state.activeDocumentId)
  const navigate = useAppStore((state) => state.navigate)
  const setAppInfo = useAppStore((state) => state.setAppInfo)
  const settings = useSettingsStore((state) => state.settings)
  const settingsLoaded = useSettingsStore((state) => state.loaded)
  const loadSettings = useSettingsStore((state) => state.load)
  const loadLibrary = useLibraryStore((state) => state.load)
  const openPdf = useOpenPdf()
  const [booted, setBooted] = useState(false)
  const [bootError, setBootError] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const dragCounter = useRef(0)
  const menuHandlerRef = useRef<((command: MenuCommand) => void) | null>(null)

  const handleDragEnter = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current += 1
    if (e.dataTransfer?.items && e.dataTransfer.items.length > 0) {
      setIsDragging(true)
    }
  }

  const handleDragLeave = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current -= 1
    if (dragCounter.current <= 0) {
      dragCounter.current = 0
      setIsDragging(false)
    }
  }

  const handleDragOver = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = async (e: React.DragEvent): Promise<void> => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = 0
    setIsDragging(false)

    const files = e.dataTransfer?.files
    if (!files || files.length === 0 || !files[0]) return
    const file = files[0]
    const filePath = api.getPathForFile
      ? api.getPathForFile(file)
      : (file as unknown as { path?: string }).path
    if (filePath) {
      await openPdf.openPath(filePath)
    }
  }

  useTheme(settings.theme)

  useEffect(() => {
    let cancelled = false

    const boot = async (): Promise<void> => {
      const results = await Promise.allSettled([
        loadSettings(),
        loadLibrary(),
        api.app.getInfo().then((result) => {
          if (result.ok) setAppInfo(result.data)
        })
      ])
      if (cancelled) return
      const failed = results.find((result) => result.status === 'rejected')
      if (failed && failed.status === 'rejected') {
        setBootError(
          failed.reason instanceof Error
            ? failed.reason.message
            : 'Contextual could not load your local settings.'
        )
      }
      setBooted(true)
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [loadSettings, loadLibrary, setAppInfo])

  // Keep platform-specific styling available to plain CSS without exposing
  // anything beyond a class name.
  useEffect(() => {
    const platform = window.contextual?.platform ?? 'other'
    document.documentElement.classList.add(`platform-${platform}`)
    return () => {
      document.documentElement.classList.remove(`platform-${platform}`)
    }
  }, [])

  // Refresh the library whenever the user leaves the reader so progress and
  // metadata are reflected immediately.
  const previousView = useRef(view)
  useEffect(() => {
    if (previousView.current === 'reader' && view !== 'reader') {
      void loadLibrary()
    }
    previousView.current = view
  }, [view, loadLibrary])

  // Menu commands are registered once; the ref keeps the latest closures.
  useEffect(() => {
    menuHandlerRef.current = (command: MenuCommand) => {
      if (command === 'open-pdf') {
        void openPdf()
      } else if (command === 'settings') {
        navigate('settings')
      } else if (command === 'find') {
        if (useAppStore.getState().view === 'reader') {
          window.dispatchEvent(new CustomEvent('contextual:find'))
        } else {
          toast({
            title: 'Open a document to search inside it',
            description: 'The find bar works within the document reader.',
            variant: 'info'
          })
        }
      }
    }
  })

  useEffect(() => {
    return api.menu.onCommand((command) => menuHandlerRef.current?.(command))
  }, [])

  if (!booted || !settingsLoaded) {
    return <BootSplash />
  }

  const isReader = view === 'reader' && activeDocumentId !== null

  return (
    <ErrorBoundary>
      <div
        className="relative flex h-full overflow-hidden bg-canvas text-ink"
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={(e) => void handleDrop(e)}
      >
        {isDragging ? (
          <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-canvas/90 backdrop-blur-sm border-2 border-dashed border-accent m-3 rounded-2xl">
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-surface p-8 shadow-popover">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-strong">
                <FileUp size={28} />
              </div>
              <p className="text-[16px] font-semibold text-ink">Belgeyi buraya bırakın</p>
              <p className="text-[12px] text-muted">
                PDF veya Word (.docx) dosyanız anında açılacaktır
              </p>
            </div>
          </div>
        ) : null}
        {!isReader ? <Sidebar /> : null}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
          {bootError ? (
            <div className="flex items-center gap-2 border-b border-warm/25 bg-warm/[0.08] px-5 py-2 text-[11.5px] text-muted">
              <BookOpen size={13} className="text-warm" aria-hidden />
              {bootError} Defaults are being used for this session.
            </div>
          ) : null}
          {view === 'home' ? <HomePage /> : null}
          {view === 'documents' ? <DocumentsPage /> : null}
          {view === 'vocabulary' ? <VocabularyPage /> : null}
          {view === 'history' ? <HistoryPage /> : null}
          {view === 'settings' ? <SettingsPage /> : null}
          {isReader ? <ReaderScreen documentId={activeDocumentId} /> : null}
          {view === 'reader' && activeDocumentId === null ? <DocumentsPage /> : null}
        </main>
        <Toaster />
      </div>
    </ErrorBoundary>
  )
}
