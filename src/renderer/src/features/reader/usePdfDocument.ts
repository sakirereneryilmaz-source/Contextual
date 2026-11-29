import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getDocument,
  GlobalWorkerOptions,
  PasswordResponses,
  type PDFDocumentProxy
} from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export interface PdfPageSize {
  width: number
  height: number
}

export interface PasswordRequest {
  wrong: boolean
  submit: (password: string) => void
}

export interface PdfDocumentState {
  pdf: PDFDocumentProxy | null
  numPages: number
  firstPageSize: PdfPageSize | null
  loading: boolean
  error: string | null
  passwordRequest: PasswordRequest | null
  cancelPassword: () => void
  reload: () => void
}

function pdfAssetUrl(path: string): string {
  try {
    return new URL(`pdfjs/${path}`, document.baseURI).toString()
  } catch {
    return `/pdfjs/${path}`
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const name = error.name
    if (name === 'PasswordException') {
      return 'This PDF is password protected. Enter its password to read it.'
    }
    if (name === 'InvalidPDFException') {
      return 'This file is not a valid PDF, or it is damaged.'
    }
    if (name === 'MissingPDFException') {
      return 'The PDF could not be found on disk. It may have been moved or renamed.'
    }
    if (/worker/i.test(error.message)) {
      return 'The PDF rendering engine could not start. Restart Contextual and try again.'
    }
    return error.message
  }
  return 'The PDF could not be opened.'
}

export function usePdfDocument(url: string | null): PdfDocumentState {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [numPages, setNumPages] = useState(0)
  const [firstPageSize, setFirstPageSize] = useState<PdfPageSize | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [passwordRequest, setPasswordRequest] = useState<PasswordRequest | null>(null)
  const [generation, setGeneration] = useState(0)
  const taskRef = useRef<ReturnType<typeof getDocument> | null>(null)

  const reload = useCallback(() => setGeneration((current) => current + 1), [])

  const cancelPassword = useCallback(() => {
    void taskRef.current?.destroy()
    taskRef.current = null
    setPasswordRequest(null)
    setLoading(false)
    setError('A password is required to read this PDF. Reopen it when you are ready to enter it.')
    setPdf(null)
  }, [])

  useEffect(() => {
    if (!url) {
      setLoading(false)
      setError(null)
      setPdf(null)
      setNumPages(0)
      setFirstPageSize(null)
      setPasswordRequest(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    setPdf(null)
    setNumPages(0)
    setFirstPageSize(null)
    setPasswordRequest(null)

    const task = getDocument({
      url,
      cMapUrl: pdfAssetUrl('cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: pdfAssetUrl('standard_fonts/'),
      wasmUrl: pdfAssetUrl('wasm/'),
      iccUrl: pdfAssetUrl('iccs/'),
      enableXfa: false,
      disableAutoFetch: false,
      rangeChunkSize: 65536
    })
    taskRef.current = task

    task.onPassword = (updatePassword: (password: string) => void, reason: number) => {
      if (cancelled) return
      setPasswordRequest({
        wrong: reason === PasswordResponses.INCORRECT_PASSWORD,
        submit: (password: string) => {
          setPasswordRequest(null)
          updatePassword(password)
        }
      })
    }

    task.promise
      .then(async (document) => {
        if (cancelled) {
          await task.destroy()
          return
        }
        const firstPage = await document.getPage(1)
        if (cancelled) {
          await task.destroy()
          return
        }
        const viewport = firstPage.getViewport({ scale: 1 })
        setPdf(document)
        setNumPages(document.numPages)
        setFirstPageSize({ width: viewport.width, height: viewport.height })
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setLoading(false)
        setError(describeError(cause))
        setPdf(null)
      })

    return () => {
      cancelled = true
      taskRef.current = null
      void task.destroy()
    }
  }, [url, generation])

  return {
    pdf,
    numPages,
    firstPageSize,
    loading,
    error,
    passwordRequest,
    cancelPassword,
    reload
  }
}
