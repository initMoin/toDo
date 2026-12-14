// Hosted Auth config confirmed read-only on October 9, 2026. This is the
// first-factor email OTP length; the TOTP authenticator challenge stays six.
export const EMAIL_CODE_LENGTH = 7;

export function normalizeEmailCodeInput(value: string): string {
  return value.replace(/\D/g, "").slice(0, EMAIL_CODE_LENGTH);
}

export function isValidEmailCode(value: string): boolean {
  return new RegExp(`^\\d{${EMAIL_CODE_LENGTH}}$`).test(value.trim());
}
