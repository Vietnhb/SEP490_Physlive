export const STRONG_PASSWORD_HINT = "Ít nhất 8 ký tự, gồm 1 chữ in hoa, 1 chữ số và 1 ký tự đặc biệt.";

/** Same rule as the backend, for a password a person chooses for themselves. Empty string when it is acceptable. */
export function strongPasswordError(password: string): string {
  if (password.length < 8 || !/\p{Lu}/u.test(password) || !/\p{Nd}/u.test(password) || !/[^\p{L}\p{M}\p{N}\s]/u.test(password))
    return STRONG_PASSWORD_HINT;
  if (new TextEncoder().encode(password).length > 72) return "Mật khẩu quá dài. Vui lòng dùng mật khẩu ngắn hơn.";
  return "";
}
