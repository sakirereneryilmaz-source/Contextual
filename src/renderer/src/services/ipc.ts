import type { ContextualApi, IpcResult } from '@shared/types'

export class ApiError extends Error {
  readonly code: string
  readonly retryable: boolean

  constructor(code: string, message: string, retryable = false) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.retryable = retryable
  }
}

function resolveApi(): ContextualApi {
  if (typeof window === 'undefined' || !window.contextual) {
    throw new ApiError(
      'BRIDGE_UNAVAILABLE',
      'The secure application bridge is unavailable. Restart Contextual.'
    )
  }
  return window.contextual
}

export const api: ContextualApi = new Proxy({} as ContextualApi, {
  get(_target, property: string | symbol) {
    const bridge = resolveApi() as unknown as Record<string | symbol, unknown>
    return bridge[property]
  }
})

export async function call<T>(operation: () => Promise<IpcResult<T>>): Promise<T> {
  let result: IpcResult<T>
  try {
    result = await operation()
  } catch (error) {
    throw new ApiError(
      'IPC_FAILED',
      error instanceof Error ? error.message : 'The application could not complete the request.',
      true
    )
  }
  if (!result.ok) {
    throw new ApiError(result.error.code, result.error.message, result.error.retryable)
  }
  return result.data
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong. Please try again.'
}
