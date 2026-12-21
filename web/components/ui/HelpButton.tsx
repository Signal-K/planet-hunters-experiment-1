'use client'

import { forwardRef } from 'react'

/**
 * The shared "?" control (SSL-432). 44x44 tap target, 16px glyph. It only
 * opens help when tapped; nothing opens on its own.
 */
const HelpButton = forwardRef<HTMLButtonElement, { onClick: () => void; label?: string; testId?: string }>(
  function HelpButton({ onClick, label = 'Help', testId = 'help-button' }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className="ln-btn ln-btn--secondary ln-btn--icon"
        data-testid={testId}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={onClick}
        style={{ flex: '0 0 auto', pointerEvents: 'auto' }}
      >
        ?
      </button>
    )
  },
)

export default HelpButton
