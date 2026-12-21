'use client'

import React, { useEffect, useState } from 'react'
import { WorldBackdrop } from '@/components/game/hub/WorldBackdrop'
import { PRODUCT_DESCRIPTOR, PRODUCT_WORDMARK } from '@/lib/brand'
import { STAGING_PLAYTEST_EMAIL_SUFFIX } from '@/lib/staging-account'

interface AuthGateSheetProps {
  error: string | null
  entry?: 'orionids' | null
  allowStageGuest?: boolean
  onPlayAsGuest?: () => boolean
  onSignIn: (email: string, password: string) => Promise<void>
  /** Resolves 'verify' when an emailed code must finish sign-up. */
  onCreateAccount: (email: string, password: string) => Promise<'verify' | void>
  onVerifyAccount?: (code: string) => Promise<void>
  /** Resolves 'code' when the reset continues with an emailed code. */
  onRequestPasswordReset: (email: string) => Promise<'code' | void>
  /** Takes the reset-link token, or the emailed code in the 'reset-code' step. */
  onConfirmPasswordReset: (tokenOrCode: string, password: string) => Promise<void>
}

type GateMode = 'signin' | 'signup' | 'reset' | 'reset-code' | 'verify'

// iOS Safari's keyboard covers the lower fields and does not scroll the sheet
// for us; bring the focused input into view once the keyboard has animated in.
function revealOnFocus(e: React.FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget
  window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300)
}

export default function AuthGateSheet(props: AuthGateSheetProps) {
  return (
    <AuthGateSheetPanel {...props} />
  )
}

function AuthGateSheetPanel({ error, entry = null, allowStageGuest = false, onPlayAsGuest, onSignIn, onCreateAccount, onVerifyAccount, onRequestPasswordReset, onConfirmPasswordReset }: AuthGateSheetProps) {
  const [requestedEntry, setRequestedEntry] = useState<'orionids' | null>(entry)
  const [mode, setMode] = useState<GateMode>(() => {
    if (typeof window === 'undefined') return 'signin'
    return new URLSearchParams(window.location.search).get('gate') === 'signup' ? 'signup' : 'signin'
  })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordConfirmation, setPasswordConfirmation] = useState('')
  const [code, setCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [resetRequested, setResetRequested] = useState(false)
  // The reset email links to /game?reset_token=...; read it once and drop it
  // from the address bar so it is not kept in history or shared by accident.
  const [resetToken, setResetToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.search).get('reset_token')
  })
  const [passwordChanged, setPasswordChanged] = useState(false)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('reset_token')) return
    url.searchParams.delete('reset_token')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  }, [])
  // iOS leaves the layout viewport at full height when the keyboard opens, so
  // the bounded panel runs under it. Mirror the keyboard's height into a CSS
  // var so the sheet lifts above it and the panel scrolls internally.
  // The quick account creates a real backend identity. Keep it in dev builds
  // only; a production bundle opened on localhost still points at its deployed
  // PocketBase service and must not expose account creation shortcuts.
  const [isLocal, setIsLocal] = useState(false)
  useEffect(() => {
    setIsLocal(process.env.NODE_ENV === 'development')
    const fromUrl = new URLSearchParams(window.location.search).get('entry')
    if (entry === 'orionids' || fromUrl === 'orionids' || window.sessionStorage.getItem('landnam-entry') === 'orionids') {
      setRequestedEntry('orionids')
    }
  }, [entry])
  const [keyboardInset, setKeyboardInset] = useState<number | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    // Only treat a large gap as the keyboard; toolbar/URL-bar changes must
    // leave the panel at its normal size.
    const sync = () => {
      const inset = window.innerHeight - vv.height - vv.offsetTop
      setKeyboardInset(inset > 120 ? Math.round(inset) : null)
    }
    sync()
    vv.addEventListener('resize', sync)
    return () => vv.removeEventListener('resize', sync)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (mode === 'reset' && !resetToken) {
      await handlePasswordReset()
      return
    }
    if ((mode === 'signup' || mode === 'reset-code' || resetToken) && password !== passwordConfirmation) {
      setValidationError('Passwords do not match.')
      return
    }
    setValidationError(null)
    setSubmitting(true)
    try {
      if (resetToken) {
        await onConfirmPasswordReset(resetToken, password)
        setResetToken(null)
        setPassword('')
        setPasswordConfirmation('')
        setPasswordChanged(true)
        setMode('signin')
      } else if (mode === 'reset-code') {
        await onConfirmPasswordReset(code.trim(), password)
      } else if (mode === 'verify') {
        await onVerifyAccount?.(code.trim())
      } else if (mode === 'signin') {
        await onSignIn(email, password)
      } else if (await onCreateAccount(email, password) === 'verify') {
        setCode('')
        setMode('verify')
      }
    } catch {
      // error shown via props
    } finally {
      setSubmitting(false)
    }
  }

  // Forgot password opens its own email-only view: the player has no password to type.
  function openPasswordReset() {
    setValidationError(null)
    setResetRequested(false)
    setPassword('')
    setMode('reset')
  }

  async function handlePasswordReset() {
    if (!email.trim()) {
      setValidationError('Enter the email address for your account first.')
      return
    }
    setValidationError(null)
    setSubmitting(true)
    try {
      if (await onRequestPasswordReset(email.trim()) === 'code') {
        setCode('')
        setPassword('')
        setPasswordConfirmation('')
        setMode('reset-code')
      } else {
        setResetRequested(true)
      }
    } catch {
      // error shown via props
    } finally {
      setSubmitting(false)
    }
  }

  async function handleQuickAccount() {
    const id = Math.random().toString(36).slice(2, 10)
    const quickPassword = `Local-${Math.random().toString(36).slice(2, 12)}`
    setValidationError(null)
    setSubmitting(true)
    try {
      await onCreateAccount(`dev-${id}${STAGING_PLAYTEST_EMAIL_SUFFIX}`, quickPassword)
    } catch {
      // error shown via props
    } finally {
      setSubmitting(false)
    }
  }

  const awaitingCode = !resetToken && (mode === 'reset-code' || mode === 'verify')
  const needsEmail = !resetToken && !awaitingCode
  const needsPassword = mode !== 'reset' && mode !== 'verify'
  const needsConfirmation = mode === 'signup' || mode === 'reset-code' || Boolean(resetToken)
  const settingPassword = Boolean(resetToken) || mode === 'reset-code'

  return (
    <div
      className="ln-sheet ln-sheet--bottom auth-gate theme-blueprint"
      style={keyboardInset ? ({ '--gate-kb': `${keyboardInset}px` } as React.CSSProperties) : undefined}
    >
      <WorldBackdrop />
      <div className="auth-gate__scrim" aria-hidden="true" />
      <div className="auth-gate__brand" aria-hidden="true">
        <span className="auth-gate__brand-eyebrow">{PRODUCT_DESCRIPTOR}</span>
        <span className="auth-gate__brand-title">{PRODUCT_WORDMARK}</span>
        <span className="auth-gate__brand-line">Build rockets. Settle the galaxy. Use real science.</span>
      </div>
      <section className="ln-sheet__panel auth-gate__panel">
        <div className="ln-sheet__handle-wrap auth-gate__handle" aria-hidden="true">
          <div className="ln-sheet__handle" />
        </div>

        <div className="auth-gate__content">
          <div className="auth-gate__eyebrow">{PRODUCT_WORDMARK} · {PRODUCT_DESCRIPTOR}</div>
          <div className="auth-gate__heading">{settingPassword ? 'New Password' : mode === 'verify' ? 'Check Your Email' : mode === 'reset' ? 'Reset Password' : requestedEntry === 'orionids' ? 'Fly the Orionids' : mode === 'signin' ? 'Welcome Back' : 'New Space Program'}</div>
          {/* SSL-302: the subtitle used to stay on the "resume" line for both
              tabs — a brand-new player on Sign Up has nothing to resume. */}
          <p className="auth-gate__intro" data-testid="auth-gate-intro">
            {resetToken
              ? 'Choose a new password for your account.'
              : mode === 'reset-code'
              ? `Enter the code we emailed to ${email.trim()} and choose a new password.`
              : mode === 'verify'
              ? `Enter the code we emailed to ${email.trim()} to finish setting up your program.`
              : mode === 'reset'
              ? 'Enter your account email and we’ll email you how to choose a new password.'
              : requestedEntry === 'orionids'
              ? 'Sign in or create your program. We’ll take you straight into the Orionids launch, then the rest of Landnam stays open.'
              : mode === 'signin'
              ? 'Return to your launchpad and take on your agency’s next mission.'
              : 'Choose a landing site, build your launchpad, and grow your space program one mission at a time.'}
          </p>

          {!resetToken && (mode === 'signin' || mode === 'signup') && <div className="auth-gate__tabs" role="tablist" aria-label="Account access mode">
            {(['signin', 'signup'] as const).map(m => (
              <button key={m} type="button" className="auth-gate__tab ln-btn ln-btn--secondary" onClick={() => setMode(m)} role="tab" aria-selected={mode === m}>
                {m === 'signin' ? 'Sign In' : 'Sign Up'}
              </button>
            ))}
          </div>}

        <form onSubmit={handleSubmit} className="auth-gate__form">
          {needsEmail && <input
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            required
            autoComplete="email"
            placeholder="Email"
            data-testid="auth-gate-email"
            className="auth-gate__input"
            onFocus={revealOnFocus}
          />}
          {awaitingCode && (
            <input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={e => setCode(e.target.value)}
              required
              autoComplete="one-time-code"
              placeholder="Code from the email"
              data-testid="auth-gate-code"
              className="auth-gate__input"
              onFocus={revealOnFocus}
            />
          )}
          {needsPassword && <input
            type="password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            autoComplete={mode === 'signin' && !resetToken ? 'current-password' : 'new-password'}
            placeholder={settingPassword ? 'New password' : 'Password'}
            data-testid="auth-gate-password"
            className="auth-gate__input"
            onFocus={revealOnFocus}
          />}
          {needsConfirmation && (
            <input
              type="password"
              value={passwordConfirmation}
              onChange={e => setPasswordConfirmation(e.target.value)}
              required
              autoComplete="new-password"
              placeholder="Confirm password"
              data-testid="auth-gate-password-confirmation"
              className="auth-gate__input"
              onFocus={revealOnFocus}
            />
          )}
          {mode === 'signin' && !resetToken && (
            <button
              type="button"
              className="auth-gate__reset-link ln-btn ln-btn--ghost"
              data-testid="auth-gate-forgot-password"
              disabled={submitting}
              onClick={openPasswordReset}
            >
              Forgot password?
            </button>
          )}
          {(mode === 'reset' || awaitingCode) && !resetToken && (
            <button
              type="button"
              className="auth-gate__reset-link ln-btn ln-btn--ghost"
              data-testid="auth-gate-back-to-signin"
              disabled={submitting}
              onClick={() => { setValidationError(null); setCode(''); setMode('signin') }}
            >
              Back to sign in
            </button>
          )}

          {(error ?? validationError) && (
            <div className="auth-gate__error" role="alert">
              {error ?? validationError}
            </div>
          )}

          {passwordChanged && !(error ?? validationError) && (
            <div className="auth-gate__notice" role="status" data-testid="auth-gate-password-changed">
              Password updated. Sign in with your new password.
            </div>
          )}

          {resetRequested && !(error ?? validationError) && (
            <div className="auth-gate__notice" role="status">
              If that email has an account, we’ve sent password-reset instructions.
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (needsEmail && !email.trim()) || (needsPassword && !password) || (awaitingCode && !code.trim())}
            data-testid="auth-gate-submit"
            className="auth-gate__primary ln-btn ln-btn--primary ln-btn--block"
          >
            {submitting
              ? (settingPassword ? 'Saving…' : mode === 'verify' ? 'Checking…' : mode === 'reset' ? 'Sending…' : mode === 'signin' ? 'Opening program…' : 'Starting program…')
              : settingPassword
                ? 'Save Password'
                : mode === 'verify'
                ? 'Confirm Email'
                : mode === 'reset'
                ? 'Send Reset Link'
                : requestedEntry === 'orionids'
                ? 'Continue to Orionids'
                : (mode === 'signin' ? 'Return to Base' : 'Start Program')}
          </button>
        </form>

        {isLocal && (
          <div className="auth-gate__quick">
            <button type="button" className="auth-gate__quick-btn ln-btn ln-btn--secondary ln-btn--block" data-testid="auth-gate-quick-account" disabled={submitting} onClick={handleQuickAccount}>
              Local: create test account
            </button>
          </div>
        )}

        {allowStageGuest && (
          <div className="auth-gate__quick" data-testid="stage-guest-entry">
            <button
              type="button"
              className="auth-gate__quick-btn ln-btn ln-btn--secondary ln-btn--block"
              data-testid="auth-gate-play-as-guest"
              disabled={submitting}
              onClick={() => {
                if (!onPlayAsGuest?.()) setValidationError('Guest play is only available on the staging site without a signed-in account.')
              }}
            >
              Play as guest · save on this browser
            </button>
          </div>
        )}

        </div>
      </section>
    </div>
  )
}
