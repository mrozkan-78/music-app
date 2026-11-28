export type ParsedRecoveryUrl =
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'pkce'; code: string }
  | {
      kind: 'implicit';
      accessToken: string;
      refreshToken: string;
      type: string | null;
    };

function parseKeyValueParams(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  const cleaned = raw.replace(/^[?#]/, '');
  if (!cleaned) return result;

  for (const part of cleaned.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const rawKey = eqIdx >= 0 ? part.slice(0, eqIdx) : part;
    const rawVal = eqIdx >= 0 ? part.slice(eqIdx + 1) : '';
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
      const val = decodeURIComponent(rawVal.replace(/\+/g, ' '));
      if (key) result[key] = val;
    } catch {
      if (rawKey) result[rawKey] = rawVal;
    }
  }
  return result;
}

function mapRecoveryErrorToTurkish(
  errorCode?: string,
  errorDescription?: string
): string {
  const combined = `${errorCode ?? ''} ${errorDescription ?? ''}`.toLowerCase();
  if (combined.includes('otp_expired') || combined.includes('expired')) {
    return 'Şifre sıfırlama bağlantısının süresi dolmuş. Lütfen yeni bir bağlantı iste.';
  }
  if (
    combined.includes('access_denied') ||
    combined.includes('invalid') ||
    combined.includes('already been used')
  ) {
    return 'Şifre sıfırlama bağlantısı geçersiz veya daha önce kullanılmış. Lütfen yeni bir bağlantı iste.';
  }
  if (combined.includes('pkce') || combined.includes('code verifier')) {
    return 'Doğrulama bilgisi bulunamadı. Sıfırlama bağlantısını isteği yaptığın aynı telefonda açmalısın.';
  }
  return 'Şifre sıfırlama bağlantısı doğrulanamadı. Lütfen yeni bir bağlantı iste.';
}

export function isResetPasswordUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (lower.includes('reset-password')) return true;
  if (lower.includes('type=recovery')) return true;
  return false;
}

export function parseRecoveryUrl(url: string): ParsedRecoveryUrl {
  if (!url) return { kind: 'none' };

  const hashIdx = url.indexOf('#');
  const beforeHash = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
  const hashPart = hashIdx >= 0 ? url.slice(hashIdx + 1) : '';
  const queryIdx = beforeHash.indexOf('?');
  const queryPart = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';

  const queryParams = parseKeyValueParams(queryPart);
  const hashParams = parseKeyValueParams(hashPart);
  const params: Record<string, string> = { ...queryParams, ...hashParams };

  if (params.error || params.error_code || params.error_description) {
    return {
      kind: 'error',
      message: mapRecoveryErrorToTurkish(
        params.error_code || params.error,
        params.error_description
      ),
    };
  }

  if (params.code) {
    return {
      kind: 'pkce',
      code: params.code,
    };
  }

  if (params.access_token && params.refresh_token) {
    return {
      kind: 'implicit',
      accessToken: params.access_token,
      refreshToken: params.refresh_token,
      type: params.type ?? null,
    };
  }

  return { kind: 'none' };
}
