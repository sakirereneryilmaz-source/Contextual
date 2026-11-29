import type { IpcErrorPayload } from '@shared/types'

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'FILE_NOT_FOUND'
  | 'INVALID_PDF'
  | 'PDF_TOO_LARGE'
  | 'INVALID_DOCUMENT'
  | 'DOCUMENT_TOO_LARGE'
  | 'INVALID_DOCX'
  | 'DOCX_EMPTY'
  | 'NOT_A_WORD_DOCUMENT'
  | 'NOT_A_PDF'
  | 'CONTENT_MISSING'
  | 'SECURE_STORAGE_UNAVAILABLE'
  | 'AI_NOT_CONFIGURED'
  | 'AI_AUTH'
  | 'AI_RATE_LIMIT'
  | 'AI_TIMEOUT'
  | 'AI_NETWORK'
  | 'AI_INVALID_RESPONSE'
  | 'AI_REQUEST_FAILED'
  | 'AI_CANCELLED'
  | 'DATABASE_ERROR'
  | 'UNKNOWN'

const RETRYABLE: ReadonlySet<ErrorCode> = new Set([
  'AI_RATE_LIMIT',
  'AI_TIMEOUT',
  'AI_NETWORK',
  'AI_INVALID_RESPONSE',
  'AI_REQUEST_FAILED'
])

export class AppError extends Error {
  readonly code: ErrorCode
  readonly retryable: boolean
  override readonly cause?: unknown

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown; retryable?: boolean }) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.retryable = options?.retryable ?? RETRYABLE.has(code)
    this.cause = options?.cause
  }
}

export function toIpcError(error: unknown): IpcErrorPayload {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable
    }
  }

  // Never leak stack traces or provider response bodies to the renderer.
  console.error('[contextual] unexpected error:', error)
  return {
    code: 'UNKNOWN',
    message: 'Something went wrong. Please try again.',
    retryable: true
  }
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const name = 'name' in error ? String((error as { name?: unknown }).name) : ''
  return name === 'AbortError'
}
