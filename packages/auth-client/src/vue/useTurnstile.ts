import { computed, onScopeDispose, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { renderTurnstile, type TurnstileHandle } from '../core/turnstile.js'
import type { TurnstileConfig } from '../core/types.js'
import { useAuthClient } from './useAuthClient.js'

export const TURNSTILE_QUERY_KEY = ['auth-client', 'turnstile-config'] as const

export type UseTurnstileOptions = {
  theme?: 'auto' | 'light' | 'dark'
  size?: 'normal' | 'flexible' | 'compact'
  language?: string
}

export type UseTurnstileReturn = {
  enabled: ComputedRef<boolean>
  isLoading: ComputedRef<boolean>
  configError: ComputedRef<Error | null>
  token: ShallowRef<string | null>
  widgetError: ShallowRef<string | null>
  // true when login can be submitted: Turnstile not required, or a token is ready.
  ready: ComputedRef<boolean>
  // Template ref for the widget container: <div :ref="turnstile.container" />.
  container: ShallowRef<HTMLElement | null>
  reset: () => void
}

// Cloudflare Turnstile on the login form (2.4.0) — Vue counterpart of the React hook:
//
//   const turnstile = useTurnstile()
//   await login({ username, password, turnstileToken: turnstile.token.value })
//   <div :ref="(el) => (turnstile.container.value = el as HTMLElement | null)" />
//
// The widget is rendered only when the panel requires it and is reset after every login
// attempt (client events `login` / `login-error`) — the token is single-use.
export function useTurnstile(options: UseTurnstileOptions = {}): UseTurnstileReturn {
  const client = useAuthClient()
  const config = useQuery<TurnstileConfig, Error>({
    queryKey: TURNSTILE_QUERY_KEY,
    queryFn: () => client.getTurnstileConfig(),
    staleTime: 0,
    retry: 1,
  })

  const container = shallowRef<HTMLElement | null>(null)
  const token = shallowRef<string | null>(null)
  const widgetError = shallowRef<string | null>(null)
  let handle: TurnstileHandle | null = null
  let generation = 0

  const enabled = computed(() => config.data.value?.enabled === true)

  const teardown = () => {
    generation += 1
    handle?.remove()
    handle = null
    token.value = null
  }

  watch(
    [container, () => config.data.value?.siteKey, () => config.data.value?.action, enabled],
    ([el, siteKey, action, isEnabled]) => {
      teardown()
      if (!el || !isEnabled || !siteKey) return
      const current = generation
      widgetError.value = null
      renderTurnstile(el, {
        siteKey,
        action,
        ...options,
        onToken: (t) => {
          if (current === generation) token.value = t
        },
        onError: (code) => {
          if (current === generation) widgetError.value = code
        },
      })
        .then((h) => {
          if (current !== generation) h.remove()
          else handle = h
        })
        .catch(() => {
          if (current === generation) widgetError.value = 'script_load_failed'
        })
    },
    { immediate: true },
  )

  const reset = () => {
    token.value = null
    handle?.reset()
  }

  const offError = client.on('login-error', reset)
  const offLogin = client.on('login', reset)
  onScopeDispose(() => {
    offError()
    offLogin()
    teardown()
  })

  return {
    enabled,
    isLoading: computed(() => config.isLoading.value),
    configError: computed(() => config.error.value ?? null),
    token,
    widgetError,
    // Fail-open only for the widget: a config read error must not block the login form.
    ready: computed(() => !config.isLoading.value && (!enabled.value || token.value !== null)),
    container,
    reset,
  }
}
