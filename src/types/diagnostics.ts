export const DIAGNOSTIC_EVENTS = [
  'auth.otp.send.started',
  'auth.otp.send.succeeded',
  'auth.otp.send.failed',
  'auth.otp.verify.started',
  'auth.otp.verify.succeeded',
  'auth.otp.verify.failed',
  'auth.otp.autofill.started',
  'auth.otp.autofill.succeeded',
  'auth.otp.autofill.failed',
  'auth.otp.bale_approval.succeeded',
  'auth.otp.bale_approval.expired',
  'auth.otp.bale_approval.poll_failed',
  'auth.password_setup.required',
  'auth.password_setup.not_required',
  'auth.password_setup.succeeded',
  'auth.password_setup.failed',
  'auth.password.change.started',
  'auth.password.change.succeeded',
  'auth.password.change.failed',
  'auth.passkey.register.started',
  'auth.passkey.register.succeeded',
  'auth.passkey.register.failed',
  'auth.passkey.login.started',
  'auth.passkey.login.succeeded',
  'auth.passkey.login.failed',
  'auth.passkey.availability.checked',
  'auth.passkey.availability.failed',
  'pwa.sw.register.started',
  'pwa.sw.register.succeeded',
  'pwa.sw.register.failed',
  'pwa.update.found',
  'pwa.update.check.failed',
  'pwa.sw.controller_changed',
  'pwa.installed',
  'pwa.sw.unsupported',
  'pwa.update.check.started',
  'pwa.update.check.succeeded',
  'pwa.version.check.started',
  'pwa.version.check.succeeded',
  'pwa.version.check.failed',
  'pwa.update.notice.storage.failed',
  'pwa.install_prompt.started',
  'pwa.install_prompt.accepted',
  'pwa.install_prompt.dismissed',
  'pwa.install_prompt.unavailable',
  'pwa.install_prompt.failed',
  'client.error',
  'client.unhandled_rejection',
  'server.otp.send.succeeded',
  'server.otp.send.started',
  'server.otp.send.partial_failure',
  'server.otp.send.failed',
  'server.otp.verify.started',
  'server.otp.verify.succeeded',
  'server.otp.verify.failed',
  'server.bale.login_approval.accepted',
  'server.bale.login_approval.rejected',
] as const;

export type DiagnosticEvent = (typeof DIAGNOSTIC_EVENTS)[number];
export type DiagnosticErrorEvent = Extract<
  DiagnosticEvent,
  `${string}.failed` | `${string}.error` | 'client.unhandled_rejection'
> | 'server.otp.send.partial_failure';

export function isDiagnosticEvent(value: unknown): value is DiagnosticEvent {
  return (
    typeof value === 'string' &&
    (DIAGNOSTIC_EVENTS as readonly string[]).includes(value)
  );
}
