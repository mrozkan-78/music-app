import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as SecureStore from 'expo-secure-store';
import {
  getRefreshTokenSecureKey,
  sanitizeUserId,
  SavedAccount,
  upsertSavedAccountList,
} from './savedAccountsPure';

export {
  buildSavedAccountEntry,
  getRefreshTokenSecureKey,
  maskEmail,
  sanitizeUserId,
  SavedAccount,
  upsertSavedAccountList,
} from './savedAccountsPure';

const SAVED_ACCOUNTS_KEY = 'music_saved_accounts_v1';
const ACTIVE_USER_SECURE_KEY = 'music_active_uid_v1';

function getSavedAvatarsDir(): Directory {
  const dir = new Directory(Paths.document, 'saved_avatars');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function getLocalAvatarFile(userId: string): File {
  return new File(getSavedAvatarsDir(), `${sanitizeUserId(userId)}.jpg`);
}

/**
 * Saves a compact 128x128 JPEG copy of the user's avatar inside the app document
 * directory so the signed-out "Bu hesapla devam et" card can render it locally.
 */
export async function saveLocalAccountAvatar(
  userId: string,
  sourceUri: string
): Promise<string | null> {
  if (Platform.OS === 'web' || !userId || !sourceUri) return null;

  let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
  let rendered: Awaited<
    ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
  > | null = null;

  try {
    context = ImageManipulator.manipulate(sourceUri);
    context.resize({ width: 128, height: 128 });
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.8,
    });

    const destFile = getLocalAvatarFile(userId);
    if (destFile.exists) {
      destFile.delete();
    }
    const srcFile = new File(saved.uri);
    srcFile.copy(destFile);
    return destFile.uri;
  } catch {
    return null;
  } finally {
    try {
      rendered?.release();
    } catch {
      // Ignore
    }
    try {
      context?.release();
    } catch {
      // Ignore
    }
  }
}

export async function deleteLocalAccountAvatar(userId: string): Promise<void> {
  if (Platform.OS === 'web' || !userId) return;
  try {
    const file = getLocalAvatarFile(userId);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup errors
  }
}

export function getExistingLocalAccountAvatarUri(userId: string): string | null {
  if (Platform.OS === 'web' || !userId) return null;
  try {
    const file = getLocalAvatarFile(userId);
    return file.exists ? file.uri : null;
  } catch {
    return null;
  }
}

export async function getSavedAccounts(): Promise<SavedAccount[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedAccount[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item && typeof item.userId === 'string' && typeof item.email === 'string'
      )
      .sort((a, b) => (b.lastUsedAt || '').localeCompare(a.lastUsedAt || ''));
  } catch {
    return [];
  }
}

export async function upsertSavedAccount(
  account: Omit<SavedAccount, 'lastUsedAt'> & { lastUsedAt?: string }
): Promise<SavedAccount[]> {
  const existing = await getSavedAccounts();
  const next = upsertSavedAccountList(existing, account);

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
  await Promise.all([
    deleteAccountRefreshToken(userId),
    deleteLocalAccountAvatar(userId),
  ]);
  return removeSavedAccountMetadata(userId);
}
