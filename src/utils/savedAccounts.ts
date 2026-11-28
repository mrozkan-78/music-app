import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

export interface SavedAccount {
  userId: string;
  email: string;
  fullName: string | null;
  username: string | null;
  lastUsedAt: string;
}

const SAVED_ACCOUNTS_KEY = 'music_saved_accounts_v1';
const ACTIVE_USER_SECURE_KEY = 'music_active_uid_v1';

function getRefreshTokenSecureKey(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `music_rt_${safe}`;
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

export async function getSavedAccounts(): Promise<SavedAccount[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAccount[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.userId === 'string' && typeof item.email === 'string')
      .sort((a, b) => (b.lastUsedAt || '').localeCompare(a.lastUsedAt || ''));
  } catch {
    return [];
  }
}

export async function upsertSavedAccount(
  account: Omit<SavedAccount, 'lastUsedAt'> & { lastUsedAt?: string }
): Promise<SavedAccount[]> {
  const existing = await getSavedAccounts();
  const prev = existing.find((item) => item.userId === account.userId);
  const entry: SavedAccount = {
    userId: account.userId,
    email: account.email,
    fullName: account.fullName ?? prev?.fullName ?? null,
    username: account.username ?? prev?.username ?? null,
    lastUsedAt: account.lastUsedAt ?? new Date().toISOString(),
  };

  const next = [
    entry,
    ...existing.filter((item) => item.userId !== account.userId),
  ];

  try {
    await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore AsyncStorage write error
  }
  return next;
}

export async function removeSavedAccountMetadata(
  userId: string
): Promise<SavedAccount[]> {
  const existing = await getSavedAccounts();
  const next = existing.filter((item) => item.userId !== userId);
  try {
    await AsyncStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore AsyncStorage write error
  }
  return next;
}

export async function saveAccountRefreshToken(
  userId: string,
  refreshToken: string
): Promise<void> {
  if (Platform.OS === 'web' || !refreshToken) return;
  try {
    await SecureStore.setItemAsync(
      getRefreshTokenSecureKey(userId),
      refreshToken
    );
  } catch (err) {
    console.warn('[SavedAccounts] SecureStore save token error:', err);
  }
}

export async function getAccountRefreshToken(
  userId: string
): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    return await SecureStore.getItemAsync(getRefreshTokenSecureKey(userId));
  } catch {
    return null;
  }
}

export async function deleteAccountRefreshToken(userId: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.deleteItemAsync(getRefreshTokenSecureKey(userId));
  } catch {
    // Ignore delete errors
  }
}

export async function setActiveSessionUserId(
  userId: string | null
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (userId) {
      await SecureStore.setItemAsync(ACTIVE_USER_SECURE_KEY, userId);
    } else {
      await SecureStore.deleteItemAsync(ACTIVE_USER_SECURE_KEY);
    }
  } catch {
    // Ignore SecureStore errors
  }
}

export async function getActiveSessionUserId(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    return await SecureStore.getItemAsync(ACTIVE_USER_SECURE_KEY);
  } catch {
    return null;
  }
}

export async function removeSavedAccountCompletely(
  userId: string
): Promise<SavedAccount[]> {
  await deleteAccountRefreshToken(userId);
  return removeSavedAccountMetadata(userId);
}
