// Cloudflare Turnstile (2.4.0) — framework-agnostic widget helper.
//
// The auth server (or the backend bundle) decides whether a panel requires Turnstile
// (client.getTurnstileConfig()). The token is single-use and valid ~300 s: after every login
// attempt (success or failure) the widget must be reset — the React / Vue `useTurnstile`
// hooks do it on the client's `login` / `login-error` events.
//
// CSP: the page must allow https://challenges.cloudflare.com in script-src and frame-src.

export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

type TurnstileRenderOptions = {
  sitekey: string
  action?: string
  theme?: 'auto' | 'light' | 'dark'
  size?: 'normal' | 'flexible' | 'compact'
  language?: string
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': (code: string) => boolean | void
  'refresh-expired': 'auto' | 'manual' | 'never'
}

export type TurnstileApi = {
  render(container: HTMLElement, options: TurnstileRenderOptions): string | undefined
  reset(widgetId?: string): void
  remove(widgetId?: string): void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

export type TurnstileWidgetOptions = {
  siteKey: string
  action?: string
  theme?: 'auto' | 'light' | 'dark'
  size?: 'normal' | 'flexible' | 'compact'
  language?: string
  // New token, or null when it expired / was reset / the widget failed.
  onToken: (token: string | null) => void
  // Cloudflare error code of the widget (e.g. blocked script, unsupported browser).
  onError?: (code: string) => void
}

export type TurnstileHandle = {
  // Clears the token (onToken(null)) and asks Cloudflare for a new one.
  reset(): void
  remove(): void
}

let loading: Promise<TurnstileApi> | null = null

// Loads the Cloudflare script once per page (explicit rendering).
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Turnstile needs a browser'))
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loading) return loading

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile)
      else {
        loading = null
        reject(new Error('Turnstile script loaded without window.turnstile'))
      }
    }
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('Cannot load the Turnstile script (blocked by CSP / ad blocker?)'))
    }
    document.head.appendChild(script)
  })
  return loading
}

export async function renderTurnstile(
  container: HTMLElement,
  options: TurnstileWidgetOptions,
): Promise<TurnstileHandle> {
  const api = await loadTurnstile()
  const widgetId = api.render(container, {
    sitekey: options.siteKey,
    action: options.action,
    theme: options.theme ?? 'auto',
    size: options.size ?? 'flexible',
    language: options.language,
    callback: (token) => options.onToken(token),
    'expired-callback': () => options.onToken(null),
    'error-callback': (code) => {
      options.onToken(null)
      options.onError?.(code)
      // false = let Turnstile retry / show its own message instead of throwing.
      return false
    },
    'refresh-expired': 'auto',
  })

  return {
    reset() {
      options.onToken(null)
      api.reset(widgetId)
    },
    remove() {
      api.remove(widgetId)
    },
  }
}

// Tests only: forget the cached loader.
export function __resetTurnstileLoaderForTests(): void {
  loading = null
}
