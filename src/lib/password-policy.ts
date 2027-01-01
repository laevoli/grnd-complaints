export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_BCRYPT_PASSWORD_BYTES = 72;

export function isPasswordInputSafe(password: unknown): password is string {
  if (typeof password !== "string") return false;
  return password.length >= 1
    && password.length <= MAX_PASSWORD_LENGTH
    && new TextEncoder().encode(password).byteLength <= MAX_BCRYPT_PASSWORD_BYTES;
}

export function isPasswordValid(password: unknown): password is string {
  return isPasswordInputSafe(password)
    && typeof password === "string"
    && password.length >= MIN_PASSWORD_LENGTH;
}

export function passwordError(password: unknown): string | null {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Пароль должен содержать не менее ${MIN_PASSWORD_LENGTH} символов`;
  }
  if (password.length > MAX_PASSWORD_LENGTH || new TextEncoder().encode(password).byteLength > MAX_BCRYPT_PASSWORD_BYTES) {
    return "Пароль слишком длинный. Ограничение bcrypt — 72 байта в UTF-8";
  }
  return null;
}
