'use client'

import React from 'react'

interface ButtonProps {
  children: React.ReactNode
  onClick?: () => void
  disabled?: boolean
  /** Keeps an unavailable action discoverable so its handler can explain the
   * missing prerequisite, without claiming that it is currently operable. */
  ariaDisabled?: boolean
  full?: boolean
  testId?: string
  /** Physical target for the tutorial pointer. Kept on the actual button so
   *  the highlighted affordance remains directly operable. */
  coachId?: string
}

export function PrimaryBtn({ children, onClick, disabled, ariaDisabled = false, full = true, testId, coachId }: ButtonProps) {
  return (
    <button
      className={`ln-btn ln-btn--primary${full ? ' ln-btn--block' : ''}`}
      data-testid={testId}
      data-beacon={coachId}
      onClick={!disabled ? onClick : undefined}
      disabled={disabled}
      aria-disabled={ariaDisabled || undefined}
    >
      {children}
    </button>
  )
}

export function GhostBtn({ children, onClick, disabled, full = true, testId }: ButtonProps) {
  return (
    <button
      className={`ln-btn ln-btn--secondary${full ? ' ln-btn--block' : ''}`}
      data-testid={testId}
      onClick={!disabled ? onClick : undefined}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export default PrimaryBtn
