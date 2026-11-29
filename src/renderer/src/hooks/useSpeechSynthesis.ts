import { useCallback, useEffect, useRef, useState } from 'react'

export interface SpeechSynthesisState {
  speak: (text: string, accent?: 'en-US' | 'en-GB') => void
  stop: () => void
  isSpeaking: boolean
  supported: boolean
}

export function useSpeechSynthesis(): SpeechSynthesisState {
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [supported, setSupported] = useState(false)
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSupported(false)
      return
    }
    setSupported(true)

    const updateVoices = (): void => {
      voicesRef.current = window.speechSynthesis.getVoices()
    }

    updateVoices()
    window.speechSynthesis.onvoiceschanged = updateVoices

    return () => {
      window.speechSynthesis.cancel()
    }
  }, [])

  const stop = useCallback((): void => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
    }
  }, [])

  const speak = useCallback(
    (text: string, accent: 'en-US' | 'en-GB' = 'en-US'): void => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
      const clean = text.trim()
      if (!clean) return

      window.speechSynthesis.cancel()

      const utterance = new SpeechSynthesisUtterance(clean)
      utterance.rate = 0.9 // slightly slower for language learners
      utterance.pitch = 1.0

      const voices = voicesRef.current.length > 0 ? voicesRef.current : window.speechSynthesis.getVoices()

      // Find best matching voice for accent
      const matchingVoice =
        voices.find((v) => v.lang === accent && !v.name.includes('Bad')) ||
        voices.find((v) => v.lang.startsWith(accent.split('-')[0] ?? 'en')) ||
        voices.find((v) => v.lang.startsWith('en'))

      if (matchingVoice) {
        utterance.voice = matchingVoice
      }
      utterance.lang = accent

      utterance.onstart = () => setIsSpeaking(true)
      utterance.onend = () => setIsSpeaking(false)
      utterance.onerror = () => setIsSpeaking(false)

      utteranceRef.current = utterance
      window.speechSynthesis.speak(utterance)
    },
    []
  )

  return { speak, stop, isSpeaking, supported }
}
