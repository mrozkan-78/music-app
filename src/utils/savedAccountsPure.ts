export interface SavedAccount {
  userId: string;
  email: string;
  fullName: string | null;
  username: string | null;
  localAvatarUri?: string | null;
  lastUsedAt: string;
}

export function sanitizeUserId(userId: string): string {
  return userId.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function getRefreshTokenSecureKey(userId: string): string {
  return `music_rt_${sanitizeUserId(userId)}`;
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return trimmed;

  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);

  if (local.length <= 2) {
    return `${local[0]}***${domain}`;
  }
  if (local.length <= 4) {
    return `${local.slice(0, 1)}***${local.slice(-1)}${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}${domain}`;
}

/**
 * Builds a strictly whitelisted SavedAccount entry for AsyncStorage.
 * Never allows refresh/access tokens or secret fields to be stored in AsyncStorage metadata.
 */
export function buildSavedAccountEntry(
  input: Omit<SavedAccount, 'lastUsedAt'> & { lastUsedAt?: string },
  prev?: SavedAccount | null,
  nowIso: string = new Date().toISOString()
): SavedAccount {
  return {
    userId: input.userId,
    email: input.email,
    fullName: input.fullName ?? prev?.fullName ?? null,
    username: input.username ?? prev?.username ?? null,
    localAvatarUri:
      input.localAvatarUri !== undefined
        ? input.localAvatarUri
        : (prev?.localAvatarUri ?? null),
    lastUsedAt: input.lastUsedAt ?? nowIso,
  };
}

export function upsertSavedAccountList(
  existing: readonly SavedAccount[],
  input: Omit<SavedAccount, 'lastUsedAt'> & { lastUsedAt?: string },
  nowIso: string = new Date().toISOString()
): SavedAccount[] {
  const prev = existing.find((item) => item.userId === input.userId) ?? null;
  const entry = buildSavedAccountEntry(input, prev, nowIso);
  return [entry, ...existing.filter((item) => item.userId !== input.userId)];
}
