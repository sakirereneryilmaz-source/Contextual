import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  TranslationLookupResponse,
  VocabularyEntry
} from '@shared/types'
import type { AppSettings } from '@shared/schemas/domain'
import { api, ApiError, call } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import type { WordHover } from './PdfPage'
import type { PageWord } from './wordEngine'

export interface LookupSnapshot {
  word: PageWord
  pageNumber: number | null
  pageRect: DOMRect
  contextSentence: string
  contextParagraph: string
}

export type LookupStatus = 'loading' | 'success' | 'error'

export interface HoverTranslationState {
  popupTarget: LookupSnapshot | null
  status: LookupStatus | null
  response: TranslationLookupResponse | null
  errorCode: string | null
  errorMessage: string | null
  savedEntryId: number | null
  saving: boolean
  pinned: boolean
  closePopup: () => void
  togglePin: () => void
  retry: () => void
  save: () => Promise<VocabularyEntry | null>
  cancelClose: () => void
  scheduleClose: () => void
}

interface UseHoverTranslationOptions {
  documentId: number
  hoverTarget: WordHover | null
  settings: AppSettings
}

export function useHoverTranslation({
  documentId,
  hoverTarget,
  settings
}: UseHoverTranslationOptions): HoverTranslationState {
  const [popupTarget, setPopupTarget] = useState<LookupSnapshot | null>(null)
  const [status, setStatus] = useState<LookupStatus | null>(null)
  const [response, setResponse] = useState<TranslationLookupResponse | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [savedEntryId, setSavedEntryId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [pinned, setPinned] = useState(false)

  const targetRef = useRef<WordHover | null>(hoverTarget)
  const popupRef = useRef<LookupSnapshot | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const closeTimer = useRef<number | null>(null)
  const requestIdRef = useRef<string | null>(null)
  const pinnedRef = useRef(false)
  const lastHoverKey = useRef<string | null>(null)
  const triggerKey = useRef<string | null>(null)

  targetRef.current = hoverTarget
  pinnedRef.current = pinned
  popupRef.current = popupTarget

  const clearHoverTimer = useCallback(() => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current)
      hoverTimer.current = null
    }
  }, [])

  const clearCloseTimer = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const cancelActiveRequest = useCallback(() => {
    const requestId = requestIdRef.current
    if (!requestId) return
    requestIdRef.current = null
    void call(() => api.dictionary.cancel(requestId)).catch(() => {
      // Cancellation is best-effort; stale responses are ignored by request id.
    })
  }, [])

  const closePopup = useCallback(() => {
    clearHoverTimer()
    clearCloseTimer()
    cancelActiveRequest()
    triggerKey.current = null
    setPopupTarget(null)
    setStatus(null)
    setResponse(null)
    setErrorCode(null)
    setErrorMessage(null)
    setSavedEntryId(null)
    setPinned(false)
  }, [cancelActiveRequest, clearCloseTimer, clearHoverTimer])

  const scheduleClose = useCallback(() => {
    if (pinnedRef.current) return
    clearCloseTimer()
    closeTimer.current = window.setTimeout(() => closePopup(), 280)
  }, [clearCloseTimer, closePopup])

  const cancelClose = useCallback(() => {
    clearCloseTimer()
  }, [clearCloseTimer])

  const runLookup = useCallback(
    async (target: WordHover) => {
      if (requestIdRef.current) cancelActiveRequest()
      const requestId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `lookup-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
      requestIdRef.current = requestId
      const snapshot: LookupSnapshot = {
        word: target.word,
        pageNumber: target.pageNumber,
        pageRect: target.pageRect,
        contextSentence: target.word.sentence,
        contextParagraph: target.word.paragraph
      }
      triggerKey.current =
        target.key ?? `${target.pageNumber}:${target.word.start}:${target.word.end}`
      setPopupTarget(snapshot)
      setStatus('loading')
      setResponse(null)
      setErrorCode(null)
      setErrorMessage(null)
      setSavedEntryId(null)

      try {
        const result = await call(() =>
          api.dictionary.lookup({
            requestId,
            word: target.word.lookupText,
            sentence: target.word.sentence,
            paragraph: target.word.paragraph,
            documentId,
            pageNumber: target.pageNumber
          })
        )
        if (requestIdRef.current !== requestId) return
        requestIdRef.current = null
        setResponse(result)
        setSavedEntryId(result.savedEntryId)
        setStatus('success')
      } catch (error) {
        if (requestIdRef.current !== requestId) return
        requestIdRef.current = null
        if (error instanceof ApiError && error.code === 'AI_CANCELLED') {
          return
        }
        setStatus('error')
        setErrorCode(error instanceof ApiError ? error.code : 'UNKNOWN')
        setErrorMessage(
          error instanceof Error ? error.message : 'The lookup could not be completed.'
        )
      }
    },
    [cancelActiveRequest, documentId]
  )

  // Hover timing is keyed on the word identity, not raw pointer events, so
  // tiny movements inside one word never restart the delay.
  const hoverKey = hoverTarget
    ? (hoverTarget.key ?? `${hoverTarget.pageNumber}:${hoverTarget.word.start}:${hoverTarget.word.end}`)
    : null
  lastHoverKey.current = hoverKey

  useEffect(() => {
    if (!hoverTarget) {
      // The card is sticky: leaving a word no longer dismisses it. It stays
      // until the reader clicks elsewhere, presses Escape, or closes it.
      clearHoverTimer()
      return
    }
    clearCloseTimer()
    if (pinnedRef.current) return

    const key = hoverKey
    if (!key) return
    if (triggerKey.current === key && popupRef.current) return

    clearHoverTimer()
    hoverTimer.current = window.setTimeout(() => {
      hoverTimer.current = null
      const target = targetRef.current
      if (!target) return
      void runLookup(target)
    }, settings.hoverDelayMs)

    return () => {
      clearHoverTimer()
    }
  }, [
    hoverKey,
    hoverTarget,
    settings.hoverDelayMs,
    pinned,
    clearCloseTimer,
    clearHoverTimer,
    runLookup,
    scheduleClose
  ])

  useEffect(() => {
    return () => {
      clearHoverTimer()
      clearCloseTimer()
      const requestId = requestIdRef.current
      if (requestId) {
        requestIdRef.current = null
        void call(() => api.dictionary.cancel(requestId)).catch(() => undefined)
      }
    }
  }, [clearCloseTimer, clearHoverTimer])

  const togglePin = useCallback(() => {
    setPinned((current) => {
      const next = !current
      pinnedRef.current = next
      if (next) {
        clearCloseTimer()
      } else if (!targetRef.current && popupRef.current) {
        scheduleClose()
      }
      return next
    })
  }, [clearCloseTimer, scheduleClose])

  const retry = useCallback(() => {
    const target = popupRef.current
    if (!target) return
    const hover: WordHover = {
      word: target.word,
      pageNumber: target.pageNumber,
      pageRect: target.pageRect
    }
    void runLookup(hover)
  }, [runLookup])

  const save = useCallback(async (): Promise<VocabularyEntry | null> => {
    const target = popupRef.current
    const current = response
    if (!target || !current || status !== 'success') return null
    if (savedEntryId) {
      return null
    }
    setSaving(true)
    try {
      const result = await call(() =>
        api.vocabulary.save({
          documentId,
          pageNumber: target.pageNumber,
          contextSentence: target.contextSentence,
          contextParagraph: target.contextParagraph,
          word: target.word.text,
          result: current.result
        })
      )
      setSavedEntryId(result.entry.id)
      if (settings.saveNotifications) {
        toast({
          title: result.alreadySaved ? 'Already in your vocabulary' : 'Saved to vocabulary',
          description: result.alreadySaved
            ? 'This contextual sense was already in your notebook.'
            : `${result.entry.word} — ${result.entry.contextualMeaning}`,
          variant: 'success'
        })
      }
      return result.entry
    } catch (error) {
      toast({
        title: 'The word could not be saved',
        description: error instanceof Error ? error.message : 'Please try again.',
        variant: 'error'
      })
      return null
    } finally {
      setSaving(false)
    }
  }, [documentId, response, savedEntryId, settings.saveNotifications, status])

  return {
    popupTarget,
    status,
    response,
    errorCode,
    errorMessage,
    savedEntryId,
    saving,
    pinned,
    closePopup,
    togglePin,
    retry,
    save,
    cancelClose,
    scheduleClose
  }
}
