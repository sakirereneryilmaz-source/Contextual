import { useCallback } from 'react'
import { useAppStore } from '../stores/appStore'
import { useLibraryStore } from '../stores/libraryStore'
import { toast } from '../stores/toastStore'
import { errorMessage } from '../services/ipc'

export function useOpenPdf(): {
  openDialog: () => Promise<void>
  openPath: (filePath: string) => Promise<void>
} & (() => Promise<void>) {
  const openPdf = useLibraryStore((state) => state.openPdf)
  const openPathStore = useLibraryStore((state) => state.openPath)
  const openReader = useAppStore((state) => state.openReader)

  const handleResult = useCallback(
    (result: { document: { id: number }; isNew: boolean } | null) => {
      if (!result) return
      openReader(result.document.id)
      if (result.isNew) {
        toast({
          title: 'Document added to your library',
          description: 'Hover over any word to see it explained in context.',
          variant: 'success'
        })
      }
    },
    [openReader]
  )

  const openDialog = useCallback(async () => {
    try {
      const result = await openPdf()
      handleResult(result)
    } catch (error) {
      toast({
        title: 'The document could not be opened',
        description: errorMessage(error),
        variant: 'error',
        duration: 6200
      })
    }
  }, [openPdf, handleResult])

  const openPath = useCallback(
    async (filePath: string) => {
      try {
        const result = await openPathStore(filePath)
        handleResult(result)
      } catch (error) {
        toast({
          title: 'The document could not be opened',
          description: errorMessage(error),
          variant: 'error',
          duration: 6200
        })
      }
    },
    [openPathStore, handleResult]
  )

  const callable = openDialog as {
    openDialog: () => Promise<void>
    openPath: (filePath: string) => Promise<void>
  } & (() => Promise<void>)

  callable.openDialog = openDialog
  callable.openPath = openPath

  return callable
}
