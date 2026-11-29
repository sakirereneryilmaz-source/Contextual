import type { JSX } from 'react'
export function BrandMark({ size = 30 }: { size?: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
      className="text-accent"
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path
        d="M8.5 10.2c2.6-.9 5.1-.4 7.5 1.5 2.4-1.9 4.9-2.4 7.5-1.5v12.1c-2.7-.9-5.2-.4-7.5 1.5-2.3-1.9-4.8-2.4-7.5-1.5V10.2Z"
        stroke="white"
        strokeWidth="1.45"
        strokeLinejoin="round"
      />
      <path d="M16 11.7v12.1" stroke="white" strokeWidth="1.45" />
      <circle cx="22.7" cy="21.2" r="2.8" fill="#E8D3AA" stroke="currentColor" strokeWidth="1.4" />
      <path d="M21.5 21.2h2.4M22.7 20v2.4" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  )
}
