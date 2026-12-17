import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { renderTurnstile, type TurnstileHandle } from '../core/turnstile.js'
import type { TurnstileConfig } from '../core/types.js'
import { useAuthClient } from './useAuthClient.js'

export const TURNSTILE_QUERY_KEY = ['auth-client', 'turnstile-config'] as const

export type UseTurnstileOptions = {
  theme?: 'auto' | 'light' | 'dark'
  size?: 'normal' | 'flexible' | 'compact'
  language?: string
}

export type UseTurnstileResult = {
  // Panel requires Turnstile (config loaded and enabled).
  enabled: boolean
  // Config still loading — keep the submit button disabled.
  isLoading: boolean
  // Config could not be loaded — the form works without the widget (the server still refuses
  // a login without a token when Turnstile is enabled, so this never opens anything).
  configError: Error | null
  // Current single-use token (null until solved / after reset).
  token: string | null
  // Widget error code from Cloudflare (blocked script, …), null when fine.
  widgetError: string | null
  // true when login can be submitted: Turnstile not required, or a token is ready.
  ready: boolean
  // Callback ref for the widget container: <div ref={turnstile.ref} />.
  ref: (node: HTMLElement | null) => void
  reset: () => void
}

// Cloudflare Turnstile on the login form (2.4.0):
//
//   const turnstile = useTurnstile()
//   await login({ username, password, turnstileToken: turnstile.token })
//   <div ref={turnstile.ref} />  … <Button disabled={!turnstile.ready}>
//
// The widget is rendered only when the panel requires it. The token is single-use, so the
// widget is reset after every login attempt (client events `login` / `login-error`).
export function useTurnstile(options: UseTurnstileOptions = {}): UseTurnstileResult {
  const client = useAuthClient()
  const config = useQuery<TurnstileConfig, Error>({
    queryKey: TURNSTILE_QUERY_KEY,
    queryFn: () => client.getTurnstileConfig(),
    // Switched in the auth admin panel — read it again on every login page visit.
    staleTime: 0,
    retry: 1,
  })

  const [container, setContainer] = useState<HTMLElement | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [widgetError, setWidgetError] = useState<string | null>(null)
  const handle = useRef<TurnstileHandle | null>(null)

  const enabled = config.data?.enabled === true
  const siteKey = config.data?.siteKey
  const action = config.data?.action
  const { theme, size, language } = options

  useEffect(() => {
    if (!container || !enabled || !siteKey) return
    let cancelled = false
    setWidgetError(null)
    renderTurnstile(container, {
      siteKey,
      action,
      theme,
      size,
      language,
      onToken: (t) => {
        if (!cancelled) setToken(t)
      },
      onError: (code) => {
        if (!cancelled) setWidgetError(code)
      },
    })
      .then((h) => {
        if (cancelled) h.remove()
        else handle.current = h
      })
      .catch(() => {
        if (!cancelled) setWidgetError('script_load_failed')
      })

    return () => {
      cancelled = true
      handle.current?.remove()
      handle.current = null
      setToken(null)
    }
  }, [container, enabled, siteKey, action, theme, size, language])

  const reset = useCallback(() => {
    setToken(null)
    handle.current?.reset()
  }, [])

  // Single-use token: a new one after every attempt (wrong password, 2FA step, success).
  useEffect(() => {
    const offError = client.on('login-error', reset)
    const offLogin = client.on('login', reset)
    return () => {
      offError()
      offLogin()
    }
  }, [client, reset])

  return {
    enabled,
    isLoading: config.isLoading,
    configError: config.error ?? null,
    token,
    widgetError,
    // Fail-open only for the widget: a config read error must not block the login form.
    ready: !config.isLoading && (!enabled || token !== null),
    ref: setContainer,
    reset,
  }
}
