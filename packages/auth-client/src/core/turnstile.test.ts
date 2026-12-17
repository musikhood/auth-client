import { describe, it, expect, afterEach, vi } from 'vitest'
import { createAuthClient } from './client.js'
import { InvalidCredentialsError, LoginForbiddenError, TurnstileError } from './errors.js'
import { renderTurnstile, __resetTurnstileLoaderForTests, type TurnstileApi } from './turnstile.js'
import { BASE_URL, state } from '../test/server.js'

const client = () => createAuthClient({ baseUrl: BASE_URL })

afterEach(() => {
  delete window.turnstile
  __resetTurnstileLoaderForTests()
})

describe('login — Cloudflare Turnstile', () => {
  it('turnstileToken goes as turnstile_token (never as turnstileToken)', async () => {
    await client().login({ username: 'a@b.pl', password: 'pw', turnstileToken: 'cf-token' })

    expect(state.captured.login?.body).toMatchObject({
      username: 'a@b.pl',
      turnstile_token: 'cf-token',
    })
    expect(state.captured.login?.body).not.toHaveProperty('turnstileToken')
  })

  it('no token → no field (panels without Turnstile unchanged)', async () => {
    await client().login({ username: 'a@b.pl', password: 'pw', turnstileToken: null })

    expect(state.captured.login?.body).not.toHaveProperty('turnstile_token')
  })

  it('403 turnstile_failed → TurnstileError (not LoginForbiddenError / bad password)', async () => {
    state.loginResponse = {
      status: 403,
      body: { error: 'Weryfikacja nie powiodła się.', code: 'turnstile_failed' },
    }

    const err = await client()
      .login({ username: 'a@b.pl', password: 'pw' })
      .catch((e: unknown) => e)

    expect(err).toBeInstanceOf(TurnstileError)
    expect(err).not.toBeInstanceOf(LoginForbiddenError)
    expect(err).not.toBeInstanceOf(InvalidCredentialsError)
    expect((err as TurnstileError).unavailable).toBe(false)
    expect((err as TurnstileError).status).toBe(403)
  })

  it('503 turnstile_unavailable → TurnstileError.unavailable + retryAfter', async () => {
    state.loginResponse = {
      status: 503,
      body: { error: 'Chwilowo niedostępna.', code: 'turnstile_unavailable' },
      headers: { 'Retry-After': '30' },
    }

    const err = (await client()
      .login({ username: 'a@b.pl', password: 'pw' })
      .catch((e: unknown) => e)) as TurnstileError

    expect(err).toBeInstanceOf(TurnstileError)
    expect(err.unavailable).toBe(true)
    expect(err.retryAfter).toBe(30)
  })

  it('login-error is emitted (widgets reset on it)', async () => {
    state.loginResponse = { status: 403, body: { error: 'x', code: 'turnstile_failed' } }
    const c = client()
    const onError = vi.fn()
    c.on('login-error', onError)

    await c.login({ username: 'a@b.pl', password: 'pw' }).catch(() => undefined)

    expect(onError).toHaveBeenCalledOnce()
  })
})

describe('getTurnstileConfig', () => {
  it('enabled with site key and action', async () => {
    state.turnstileResponse = {
      status: 200,
      body: { enabled: true, siteKey: '1x00000000000000000000AA', action: 'login-panel' },
    }

    expect(await client().getTurnstileConfig()).toEqual({
      enabled: true,
      siteKey: '1x00000000000000000000AA',
      action: 'login-panel',
    })
  })

  it('disabled, incomplete or missing endpoint → enabled: false', async () => {
    state.turnstileResponse = { status: 200, body: { enabled: false } }
    expect(await client().getTurnstileConfig()).toEqual({ enabled: false })

    state.turnstileResponse = { status: 200, body: { enabled: true } }
    expect(await client().getTurnstileConfig()).toEqual({ enabled: false })

    state.turnstileResponse = { status: 404, body: { error: 'not found' } }
    expect(await client().getTurnstileConfig()).toEqual({ enabled: false })
  })

  it('401 from an older backend (route not public): no refresh, no session end', async () => {
    state.turnstileResponse = { status: 401, body: { error: 'JWT Token not found' } }
    const c = client()
    const onUnauthorized = vi.fn()
    c.on('unauthorized', onUnauthorized)

    await expect(c.getTurnstileConfig()).rejects.toBeTruthy()
    expect(state.refreshCalls).toBe(0)
    expect(onUnauthorized).not.toHaveBeenCalled()
  })

  it('backend down → throws (login would fail anyway)', async () => {
    state.turnstileResponse = { status: 503, body: { error: 'down', code: 'auth_unavailable' } }

    await expect(client().getTurnstileConfig()).rejects.toBeTruthy()
  })
})

describe('renderTurnstile', () => {
  it('renders explicitly with site key / action and forwards token, expiry and reset', async () => {
    let opts: Parameters<TurnstileApi['render']>[1] | undefined
    const api: TurnstileApi = {
      render: vi.fn((_el, o) => {
        opts = o
        return 'w1'
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    }
    window.turnstile = api
    const onToken = vi.fn()

    const handle = await renderTurnstile(document.createElement('div'), {
      siteKey: 'sk',
      action: 'login-panel',
      onToken,
    })
    expect(opts).toMatchObject({ sitekey: 'sk', action: 'login-panel', 'refresh-expired': 'auto' })

    opts?.callback('tok')
    opts?.['expired-callback']()
    expect(onToken.mock.calls).toEqual([['tok'], [null]])

    handle.reset()
    expect(onToken).toHaveBeenLastCalledWith(null)
    expect(api.reset).toHaveBeenCalledWith('w1')
    handle.remove()
    expect(api.remove).toHaveBeenCalledWith('w1')
  })
})
