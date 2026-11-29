import { AppError } from '../errors'

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) {
    throw new AppError('INVALID_INPUT', 'Enter the AI provider base URL.')
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new AppError('INVALID_INPUT', 'The AI provider URL is not valid.')
  }

  if (url.username || url.password) {
    throw new AppError('INVALID_INPUT', 'Provider URLs must not include embedded credentials.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AppError('INVALID_INPUT', 'The AI provider URL must use HTTPS (or HTTP on localhost).')
  }

  const isLoopback =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1' ||
    url.hostname === '[::1]'

  if (url.protocol === 'http:' && !isLoopback) {
    throw new AppError(
      'INVALID_INPUT',
      'Unencrypted provider URLs are only allowed for local models on this computer.'
    )
  }

  return trimmed
}

export function isLoopbackUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return (
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '::1' ||
      url.hostname === '[::1]'
    )
  } catch {
    return false
  }
}
