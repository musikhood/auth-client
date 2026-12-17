import { describe, it, expect, afterEach, vi } from 'vitest'
import { act, render, waitFor } from '@testing-library/react'
import { createAuthClient } from '../core/client.js'
import { __resetTurnstileLoaderForTests, type TurnstileApi } from '../core/turnstile.js'
import { AuthProvider } from './AuthProvider.js'
import { useTurnstile, type UseTurnstileResult } from './useTurnstile.js'
import { BASE_URL, state } from '../test/server.js'

afterEach(() => {
  delete window.turnstile
  __resetTurnstileLoaderForTests()
})

function fakeTurnstile() {
  const callbacks: Array<(token: string) => void> = []
  const api: TurnstileApi = {
    render: vi.fn((_el, o) => {
      callbacks.push(o.callback)
      return `w${callbacks.length}`
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  }
  window.turnstile = api
  return { api, solve: (token: string) => callbacks.at(-1)?.(token) }
}

function mount() {
  const client = createAuthClient({ baseUrl: BASE_URL })
  const result: { current: UseTurnstileResult | null } = { current: null }
  function Form() {
    const turnstile = useTurnstile()
    result.current = turnstile
    return <div ref={turnstile.ref} data-testid="widget" />
  }
  render(
    <AuthProvider client={client}>
      <Form />
    </AuthProvider>,
  )
  return { client, result }
}

describe('useTurnstile', () => {
  it('panel without Turnstile: nothing rendered, ready right away', async () => {
    const { api } = fakeTurnstile()
    const { result } = mount()

    await waitFor(() => expect(result.current?.ready).toBe(true))
    expect(result.current?.enabled).toBe(false)
    expect(api.render).not.toHaveBeenCalled()
  })

  it('config read failure (proxy / old backend): form stays usable, no widget', async () => {
    state.turnstileResponse = { status: 403, body: { error: 'blocked' } }
    const { api } = fakeTurnstile()
    const { result } = mount()

    await waitFor(() => expect(result.current?.ready).toBe(true), { timeout: 3000 })
    expect(result.current?.enabled).toBe(false)
    expect(result.current?.configError).toBeTruthy()
    expect(api.render).not.toHaveBeenCalled()
  })

  it('enabled: not ready until solved, token reset after a login attempt', async () => {
    state.turnstileResponse = {
      status: 200,
      body: { enabled: true, siteKey: 'sk', action: 'login-panel' },
    }
    state.loginResponse = {
      status: 401,
      body: { error: 'Invalid credentials', code: 'invalid_credentials' },
    }
    const { api, solve } = fakeTurnstile()
    const { client, result } = mount()

    await waitFor(() => expect(api.render).toHaveBeenCalledOnce())
    expect(result.current?.enabled).toBe(true)
    expect(result.current?.ready).toBe(false)

    act(() => solve('cf-token'))
    await waitFor(() => expect(result.current?.token).toBe('cf-token'))
    expect(result.current?.ready).toBe(true)

    await act(async () => {
      await client
        .login({ username: 'a@b.pl', password: 'bad', turnstileToken: result.current?.token })
        .catch(() => undefined)
    })

    expect(state.captured.login?.body).toMatchObject({ turnstile_token: 'cf-token' })
    expect(api.reset).toHaveBeenCalledWith('w1')
    expect(result.current?.token).toBeNull()
    expect(result.current?.ready).toBe(false)
  })
})
