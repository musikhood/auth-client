// Publiczny entrypoint core (framework-agnostic).
export { createAuthClient } from './core/client.js'
export type { AuthClient } from './core/client.js'
export { ENDPOINTS } from './core/http.js'
export { AUTH_CODES, DEVICE_FP_HEADER } from './core/http.js'
export {
  canonicalJson,
  collectDeviceComponents,
  createDeviceFingerprintProvider,
  hashComponents,
  normalizeComponents,
  parseUserAgent,
} from './core/device.js'
export type {
  DeviceComponents,
  DeviceFingerprint,
  DeviceFingerprintProvider,
} from './core/device.js'
export {
  AuthError,
  DeviceMismatchError,
  ForbiddenRoleError,
  InitialPasswordExpiredError,
  InvalidCredentialsError,
  LoginForbiddenError,
  MfaAlreadyEnabledError,
  MfaEnrollmentRequiredError,
  MfaInvalidCodeError,
  MfaRequiredError,
  MfaStepUpRequiredError,
  MfaTokenExpiredError,
  PanelAccessDeniedError,
  SessionExpiredError,
  TooManyAttemptsError,
  TurnstileError,
  isAuthErrorNamed,
} from './core/errors.js'
export type { AccountSetupStep, MfaInvalidCodeReason } from './core/errors.js'
export type {
  AuthClientConfig,
  AuthUser,
  LoginCredentials,
  TurnstileConfig,
  TokenResponse,
  LogoutResponse,
  AuthEvents,
  AuthEventName,
  AuthEventListener,
  MfaEnrollmentConfirmInput,
  MfaEnrollmentConfirmResult,
  MfaEnrollmentRequestInput,
  MfaEnrollmentRequiredPayload,
  MfaStage,
  MfaState,
  MfaStepUpInput,
  MfaVerifyInput,
} from './core/types.js'
// Cloudflare Turnstile (2.4.0) — framework-agnostic: ładowanie skryptu i render widgetu.
export { loadTurnstile, renderTurnstile, TURNSTILE_SCRIPT_URL } from './core/turnstile.js'
export type { TurnstileHandle, TurnstileWidgetOptions } from './core/turnstile.js'
