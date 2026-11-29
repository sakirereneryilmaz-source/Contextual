import { create } from 'zustand'

export type ToastVariant = 'default' | 'success' | 'error' | 'info'

export interface Toast {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastState {
  toasts: Toast[]
  push: (toast: {
    title: string
    description?: string
    variant?: ToastVariant
    duration?: number
  }) => void
  dismiss: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: ({ title, description, variant = 'default', duration = 4200 }) => {
    const id = nextId++
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, title, description, variant }]
    }))
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
    }, duration)
  },
  dismiss: (id) => {
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
  }
}))

export function toast(input: {
  title: string
  description?: string
  variant?: ToastVariant
  duration?: number
}): void {
  useToastStore.getState().push(input)
}
