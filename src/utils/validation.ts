const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'E-posta adresi boş bırakılamaz.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Geçerli bir e-posta adresi gir (örn. ad@eposta.com).';
  }
  return null;
}

export function validatePassword(
  password: string,
  requireMinLength = true
): string | null {
  if (!password) {
    return 'Şifre alanı boş bırakılamaz.';
  }
  if (requireMinLength && password.length < 6) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  return null;
}
