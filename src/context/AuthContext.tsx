import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import { parseRecoveryUrl } from '../utils/recoveryUrl';
import { validateBio } from '../utils/validation';
import {
  deleteAccountRefreshToken,
  deleteLocalAccountAvatar,
  getAccountRefreshToken,
  getActiveSessionUserId,
  getExistingLocalAccountAvatarUri,
  getSavedAccounts,
  removeSavedAccountCompletely,
  saveAccountRefreshToken,
  SavedAccount,
  saveLocalAccountAvatar,
  setActiveSessionUserId,
  upsertSavedAccount,
} from '../utils/savedAccounts';
import {
  invalidateSignedMediaUrl,
  resolveSignedMediaUrl,
} from '../utils/signedMedia';

export interface UserProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  bio: string | null;
  avatar_path: string | null;
  favorites_pinned_at: string | null;
  favorites_last_played_at: string | null;
  created_at?: string;
  updated_at?: string;
}

interface AuthResult {
  error: string | null;
  needsEmailConfirmation?: boolean;
}

interface ProfileUpdateInput {
  full_name: string;
  username: string;
  bio: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  isLoading: boolean;
  isRecoveryMode: boolean;
  isProcessingRecovery: boolean;
  recoveryError: string | null;
  savedAccounts: SavedAccount[];
  processRecoveryUrl: (
    url: string
  ) => Promise<{ ok: boolean; error: string | null }>;
  completePasswordReset: (
    newPassword: string
  ) => Promise<{ error: string | null }>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ error: string | null }>;
  clearRecoveryState: () => void;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signInWithSavedAccount: (
    account: SavedAccount
  ) => Promise<{ error: string | null; requiresPassword?: boolean }>;
  removeSavedAccount: (userId: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<AuthResult>;
  signOut: () => Promise<{ error: string | null }>;
  signOutCompletely: () => Promise<{ error: string | null }>;
  updateProfile: (input: ProfileUpdateInput) => Promise<{ error: string | null }>;
  updateAvatar: (
    localImageUri: string,
    onProgress?: (percent: number) => void
  ) => Promise<{ error: string | null }>;
  removeAvatar: () => Promise<{ error: string | null }>;
  setFavoritesPinned: (
    pinnedAt: string | null
  ) => Promise<{ error: string | null }>;
  touchFavoritesPlayed: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network request failed') ||
    lower.includes('fetch failed')
  ) {
    return 'İnternet bağlantısı kurulamadı. Bağlantını kontrol edip tekrar dene.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'E-posta veya şifre hatalı. Bilgilerini kontrol edip tekrar dene.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Giriş yapmadan önce e-posta adresine gönderilen doğrulama bağlantısına tıkla.';
  }
  if (lower.includes('user already registered')) {
    return 'Bu e-posta adresi ile zaten bir hesap bulunuyor.';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return 'Geçerli bir e-posta adresi gir.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Şifre en az 6 karakter olmalıdır.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Çok fazla deneme yaptın. Lütfen kısa bir süre bekleyip tekrar dene.';
  }
  if (lower.includes('duplicate key') && lower.includes('username')) {
    return 'Bu kullanıcı adı başka bir kullanıcı tarafından alınmış.';
  }
  return 'İşlem tamamlanamadı. Lütfen tekrar dene.';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [isProcessingRecovery, setIsProcessingRecovery] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccount[]>([]);
  const lastHandledRecoveryUrlRef = useRef<string | null>(null);

  const syncSavedAccountForSession = useCallback(
    async (nextSession: Session, profileOverride?: UserProfile | null) => {
      const nextUser = nextSession.user;
      if (!nextUser?.id || !nextUser.email) return;

      if (nextSession.refresh_token) {
        await saveAccountRefreshToken(nextUser.id, nextSession.refresh_token);
      }
      await setActiveSessionUserId(nextUser.id);

      const metaFullName =
        typeof nextUser.user_metadata?.full_name === 'string'
          ? nextUser.user_metadata.full_name
          : null;

      const updated = await upsertSavedAccount({
        userId: nextUser.id,
        email: nextUser.email,
        fullName: profileOverride?.full_name ?? metaFullName,
        username: profileOverride?.username ?? null,
      });
      setSavedAccounts(updated);
    },
    []
  );

  const fetchAdminStatus = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('admins')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      console.warn('[AuthContext] fetchAdminStatus error:', error.message);
      setIsAdmin(false);
      return;
    }

    setIsAdmin(Boolean(data));
  }, []);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select(
        'id, full_name, username, bio, avatar_path, favorites_pinned_at, favorites_last_played_at, created_at, updated_at'
      )
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      const loaded = data as UserProfile;
      setProfile(loaded);

      // Keep local thumbnail in sync for the signed-out "Bu hesapla devam et" card
      if (loaded.avatar_path && !getExistingLocalAccountAvatarUri(userId)) {
        void (async () => {
          const signed = await resolveSignedMediaUrl(loaded.avatar_path, {
            bucket: 'avatars',
          });
          if (!signed) return;
          const localUri = await saveLocalAccountAvatar(userId, signed);
          if (!localUri) return;
          const existingAccounts = await getSavedAccounts();
          const currentAcc = existingAccounts.find((a) => a.userId === userId);
          if (currentAcc) {
            const nextAccounts = await upsertSavedAccount({
              userId,
              email: currentAcc.email,
              fullName: loaded.full_name ?? currentAcc.fullName,
              username: loaded.username ?? currentAcc.username,
              localAvatarUri: localUri,
            });
            setSavedAccounts(nextAccounts);
          }
        })();
      }
    } else if (!error && !data) {
      setProfile({
        id: userId,
        full_name: null,
        username: null,
        bio: null,
        avatar_path: null,
        favorites_pinned_at: null,
        favorites_last_played_at: null,
      });
    }
  }, []);

  useEffect(() => {
    let active = true;

    const init = async () => {
      try {
        const accounts = await getSavedAccounts();
        if (active) setSavedAccounts(accounts);

        const {
          data: { session: initialSession },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          console.warn('[AuthContext] getSession error:', sessionError.message);
        }

        if (!active) return;

        if (initialSession?.user) {
          setSession(initialSession);
          void syncSavedAccountForSession(initialSession);
          setIsLoading(false);
          return;
        }

        // Fallback recovery if AsyncStorage lost the session on Expo Go reload
        // while the user did NOT explicitly sign out.
        const activeUid = await getActiveSessionUserId();
        if (active && activeUid) {
          const savedRefreshToken = await getAccountRefreshToken(activeUid);
          if (savedRefreshToken) {
            const { data: refreshed, error: refreshError } =
              await supabase.auth.refreshSession({
                refresh_token: savedRefreshToken,
              });
            if (active && !refreshError && refreshed.session?.user) {
              setSession(refreshed.session);
              void syncSavedAccountForSession(refreshed.session);
              setIsLoading(false);
              return;
            }
            if (refreshError) {
              console.warn(
                '[AuthContext] SecureStore recovery failed:',
                refreshError.message
              );
              await deleteAccountRefreshToken(activeUid);
              await setActiveSessionUserId(null);
            }
          }
        }

        if (active) {
          setSession(null);
          setIsLoading(false);
        }
      } catch (err) {
        console.warn('[AuthContext] init error:', err);
        if (active) setIsLoading(false);
      }
    };

    void init();

    // Keep onAuthStateChange free of database queries to avoid deadlocks/races
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      if (nextSession?.user) {
        void syncSavedAccountForSession(nextSession);
      } else if (event === 'SIGNED_OUT') {
        setProfile(null);
        setIsAdmin(false);
        setIsRecoveryMode(false);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [syncSavedAccountForSession]);

  // Fetch profile & admin status in a dedicated effect outside onAuthStateChange
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) {
      setProfile(null);
      setIsAdmin(false);
      return;
    }

    void Promise.all([fetchProfile(userId), fetchAdminStatus(userId)]);
  }, [session?.user?.id, fetchProfile, fetchAdminStatus]);

  // Keep saved account card name/username up to date when profile loads/changes
  useEffect(() => {
    if (!session?.user?.id || !session.user.email || !profile) return;
    if (profile.id !== session.user.id) return;
    void upsertSavedAccount({
      userId: session.user.id,
      email: session.user.email,
      fullName: profile.full_name,
      username: profile.username,
    }).then((updated) => {
      setSavedAccounts(updated);
    });
  }, [session?.user?.id, session?.user?.email, profile]);

  const clearRecoveryState = useCallback(() => {
    setIsRecoveryMode(false);
    setIsProcessingRecovery(false);
    setRecoveryError(null);
    lastHandledRecoveryUrlRef.current = null;
  }, []);

  const processRecoveryUrl = useCallback(
    async (url: string): Promise<{ ok: boolean; error: string | null }> => {
      if (!url) return { ok: false, error: null };
      if (lastHandledRecoveryUrlRef.current === url) {
        return { ok: isRecoveryMode, error: recoveryError };
      }

      const parsed = parseRecoveryUrl(url);
      if (parsed.kind === 'none') {
        return { ok: false, error: null };
      }

      lastHandledRecoveryUrlRef.current = url;
      setRecoveryError(null);

      if (parsed.kind === 'error') {
        setIsRecoveryMode(false);
        setRecoveryError(parsed.message);
        return { ok: false, error: parsed.message };
      }

      setIsProcessingRecovery(true);
      try {
        if (parsed.kind === 'pkce') {
          const { data, error } = await supabase.auth.exchangeCodeForSession(
            parsed.code
          );
          if (error || !data.session) {
            const msg =
              'Sıfırlama bağlantısı doğrulanamadı veya süresi dolmuş. Bağlantıyı isteği yaptığın aynı telefonda açtığından emin ol.';
            setRecoveryError(msg);
            setIsRecoveryMode(false);
            return { ok: false, error: msg };
          }
          setSession(data.session);
          setIsRecoveryMode(true);
          return { ok: true, error: null };
        }

        const { data, error } = await supabase.auth.setSession({
          access_token: parsed.accessToken,
          refresh_token: parsed.refreshToken,
        });
        if (error || !data.session) {
          const msg =
            'Sıfırlama bağlantısının süresi dolmuş veya geçersiz. Lütfen yeni bir bağlantı iste.';
          setRecoveryError(msg);
          setIsRecoveryMode(false);
          return { ok: false, error: msg };
        }
        setSession(data.session);
        setIsRecoveryMode(true);
        return { ok: true, error: null };
      } catch {
        const msg =
          'Bağlantı işlenirken bir sorun oluştu. İnternet bağlantını kontrol edip tekrar dene.';
        setRecoveryError(msg);
        setIsRecoveryMode(false);
        return { ok: false, error: msg };
      } finally {
        setIsProcessingRecovery(false);
      }
    },
    [isRecoveryMode, recoveryError]
  );

  const completePasswordReset = useCallback(
    async (newPassword: string): Promise<{ error: string | null }> => {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        const lower = error.message.toLowerCase();
        if (
          lower.includes('same password') ||
          lower.includes('different from')
        ) {
          return { error: 'Yeni şifren önceki şifrenden farklı olmalıdır.' };
        }
        if (lower.includes('weak') || lower.includes('at least')) {
          return { error: 'Yeni şifre en az 8 karakter olmalıdır.' };
        }
        return {
          error:
            'Şifre güncellenemedi. Sıfırlama oturumun sona ermiş olabilir, lütfen yeni bağlantı iste.',
        };
      }

      const {
        data: { session: latestSession },
      } = await supabase.auth.getSession();
      if (latestSession?.user) {
        setSession(latestSession);
        await syncSavedAccountForSession(latestSession);
      }

      setIsRecoveryMode(false);
      setRecoveryError(null);
      return { error: null };
    },
    [syncSavedAccountForSession]
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        return { error: mapAuthError(error.message) };
      }
      return { error: null };
    },
    []
  );

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      fullName: string
    ): Promise<AuthResult> => {
      const trimmedName = fullName.trim();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          data: {
            full_name: trimmedName || undefined,
          },
        },
      });

      if (error) {
        return { error: mapAuthError(error.message) };
      }

      if (data.session?.user && trimmedName) {
        await supabase.from('profiles').upsert({
          id: data.session.user.id,
          full_name: trimmedName,
        });
        await fetchProfile(data.session.user.id);
      }

      return {
        error: null,
        needsEmailConfirmation: !data.session,
      };
    },
    [fetchProfile]
  );

  const signInWithSavedAccount = useCallback(
    async (
      account: SavedAccount
    ): Promise<{ error: string | null; requiresPassword?: boolean }> => {
      const refreshToken = await getAccountRefreshToken(account.userId);
      if (!refreshToken) {
        return {
          error:
            'Bu hesap için kayıtlı oturum bulunamadı. Lütfen şifrenle giriş yap.',
          requiresPassword: true,
        };
      }

      try {
        const { data, error } = await supabase.auth.refreshSession({
          refresh_token: refreshToken,
        });

        if (error || !data.session?.user) {
          await deleteAccountRefreshToken(account.userId);
          return {
            error:
              'Kayıtlı oturumun süresi dolmuş veya geçersiz. Lütfen şifrenle giriş yap.',
            requiresPassword: true,
          };
        }

        await syncSavedAccountForSession(data.session);
        return { error: null };
      } catch {
        await deleteAccountRefreshToken(account.userId);
        return {
          error:
            'Kayıtlı oturum doğrulanamadı. Lütfen şifrenle giriş yap.',
          requiresPassword: true,
        };
      }
    },
    [syncSavedAccountForSession]
  );

  const removeSavedAccount = useCallback(async (userId: string) => {
    const next = await removeSavedAccountCompletely(userId);
    setSavedAccounts(next);
  }, []);

  const signOut = useCallback(async () => {
    await setActiveSessionUserId(null);
    // Use local scope so the saved refresh token stays valid for one-tap re-login
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      return { error: mapAuthError(error.message) };
    }
    setProfile(null);
    setIsAdmin(false);
    return { error: null };
  }, []);

  const signOutCompletely = useCallback(async () => {
    const currentUid = session?.user?.id;
    await setActiveSessionUserId(null);
    if (currentUid) {
      const next = await removeSavedAccountCompletely(currentUid);
      setSavedAccounts(next);
    }
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) {
      // Fallback to local sign-out if network is unavailable
      await supabase.auth.signOut({ scope: 'local' });
    }
    setProfile(null);
    setIsAdmin(false);
    return { error: null };
  }, [session?.user?.id]);

  const updateProfile = useCallback(
    async (input: ProfileUpdateInput): Promise<{ error: string | null }> => {
      const userId = session?.user?.id;
      if (!userId) {
        return { error: 'Oturum bulunamadı.' };
      }

      const trimmedUsername = input.username.trim();
      if (trimmedUsername.length > 0 && trimmedUsername.length < 3) {
        return { error: 'Kullanıcı adı en az 3 karakter olmalıdır.' };
      }

      const bioError = validateBio(input.bio);
      if (bioError) {
        return { error: bioError };
      }

      const payload = {
        id: userId,
        full_name: input.full_name.trim() || null,
        username: trimmedUsername || null,
        bio: input.bio.trim() || null,
      };

      const { data, error } = await supabase
        .from('profiles')
        .upsert(payload)
        .select(
          'id, full_name, username, bio, avatar_path, favorites_pinned_at, favorites_last_played_at, created_at, updated_at'
        )
        .single();

      if (error) {
        return { error: mapAuthError(error.message) };
      }

      setProfile(data as UserProfile);
      return { error: null };
    },
    [session?.user?.id]
  );

  const setFavoritesPinned = useCallback(
    async (pinnedAt: string | null): Promise<{ error: string | null }> => {
      const userId = session?.user?.id;
      if (!userId) {
        return { error: 'Oturum bulunamadı.' };
      }

      const previous = profile;
      setProfile((prev) =>
        prev
          ? { ...prev, favorites_pinned_at: pinnedAt }
          : {
              id: userId,
              full_name: null,
              username: null,
              bio: null,
              avatar_path: null,
              favorites_pinned_at: pinnedAt,
              favorites_last_played_at: null,
            }
      );

      const { error } = await supabase
        .from('profiles')
        .upsert({ id: userId, favorites_pinned_at: pinnedAt });

      if (error) {
        setProfile(previous);
        return { error: 'Sabitleme durumu güncellenemedi. Lütfen tekrar dene.' };
      }

      return { error: null };
    },
    [session?.user?.id, profile]
  );

  const touchFavoritesPlayed = useCallback(async () => {
    const userId = session?.user?.id;
    if (!userId) return;
    const now = new Date().toISOString();
    setProfile((prev) =>
      prev ? { ...prev, favorites_last_played_at: now } : prev
    );
    await supabase
      .from('profiles')
      .upsert({ id: userId, favorites_last_played_at: now });
  }, [session?.user?.id]);

  const updateAvatar = useCallback(
    async (
      localImageUri: string,
      onProgress?: (percent: number) => void
    ): Promise<{ error: string | null }> => {
      const currentUser = session?.user;
      if (!currentUser?.id) {
        return { error: 'Profil fotoğrafı yüklemek için giriş yap.' };
      }

      let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
      let rendered: Awaited<
        ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
      > | null = null;

      try {
        onProgress?.(20);
        // Resize to 512x512 JPEG — re-encoding strips EXIF & GPS location metadata
        context = ImageManipulator.manipulate(localImageUri);
        context.resize({ width: 512, height: 512 });
        rendered = await context.renderAsync();
        const saved = await rendered.saveAsync({
          format: SaveFormat.JPEG,
          compress: 0.85,
        });

        onProgress?.(45);
        const response = await fetch(saved.uri);
        if (!response.ok) {
          return { error: 'Seçilen görsel okunamadı.' };
        }
        const arrayBuffer = await response.arrayBuffer();
        if (arrayBuffer.byteLength > 5 * 1024 * 1024) {
          return { error: 'Görsel boyutu 5 MB sınırını aşıyor.' };
        }

        const newPath = `${currentUser.id}/${Date.now()}.jpg`;
        const oldPath = profile?.avatar_path ?? null;

        onProgress?.(70);
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(newPath, arrayBuffer, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadError) {
          return {
            error:
              uploadError.message || 'Profil fotoğrafı yüklenemedi. Tekrar dene.',
          };
        }

        onProgress?.(85);
        const { error: dbError } = await supabase
          .from('profiles')
          .upsert({ id: currentUser.id, avatar_path: newPath });

        if (dbError) {
          await supabase.storage.from('avatars').remove([newPath]);
          return { error: 'Profil güncellenemedi. Lütfen tekrar dene.' };
        }

        if (oldPath && oldPath !== newPath) {
          invalidateSignedMediaUrl(oldPath, 'avatars');
          await supabase.storage.from('avatars').remove([oldPath]);
        }

        // Save compact local copy for signed-out "Bu hesapla devam et" card
        const localThumbUri = await saveLocalAccountAvatar(
          currentUser.id,
          saved.uri
        );
        if (currentUser.email) {
          const updatedAccounts = await upsertSavedAccount({
            userId: currentUser.id,
            email: currentUser.email,
            fullName: profile?.full_name ?? null,
            username: profile?.username ?? null,
            localAvatarUri: localThumbUri,
          });
          setSavedAccounts(updatedAccounts);
        }

        setProfile((prev) =>
          prev
            ? { ...prev, avatar_path: newPath }
            : {
                id: currentUser.id,
                full_name: null,
                username: null,
                bio: null,
                avatar_path: newPath,
                favorites_pinned_at: null,
                favorites_last_played_at: null,
              }
        );

        onProgress?.(100);
        return { error: null };
      } catch {
        return {
          error: 'Profil fotoğrafı işlenemedi. Lütfen başka bir görsel dene.',
        };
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
    },
    [session?.user, profile]
  );

  const removeAvatar = useCallback(async (): Promise<{
    error: string | null;
  }> => {
    const currentUser = session?.user;
    if (!currentUser?.id) {
      return { error: 'Oturum bulunamadı.' };
    }

    const oldPath = profile?.avatar_path ?? null;
    const { error: dbError } = await supabase
      .from('profiles')
      .upsert({ id: currentUser.id, avatar_path: null });

    if (dbError) {
      return { error: 'Profil fotoğrafı kaldırılamadı. Tekrar dene.' };
    }

    if (oldPath) {
      invalidateSignedMediaUrl(oldPath, 'avatars');
      await supabase.storage.from('avatars').remove([oldPath]);
    }

    await deleteLocalAccountAvatar(currentUser.id);
    if (currentUser.email) {
      const updatedAccounts = await upsertSavedAccount({
        userId: currentUser.id,
        email: currentUser.email,
        fullName: profile?.full_name ?? null,
        username: profile?.username ?? null,
        localAvatarUri: null,
      });
      setSavedAccounts(updatedAccounts);
    }

    setProfile((prev) => (prev ? { ...prev, avatar_path: null } : prev));
    return { error: null };
  }, [session?.user, profile]);

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ error: string | null }> => {
      const currentUser = session?.user;
      if (!currentUser?.email) {
        return { error: 'Şifre değiştirmek için oturum açık olmalıdır.' };
      }
      if (!currentPassword) {
        return { error: 'Mevcut şifreni girmelisin.' };
      }
      if (newPassword.length < 8) {
        return { error: 'Yeni şifre en az 8 karakter olmalıdır.' };
      }
      if (newPassword === currentPassword) {
        return { error: 'Yeni şifre mevcut şifrenle aynı olamaz.' };
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: currentUser.email,
        password: currentPassword,
      });

      if (verifyError) {
        return { error: 'Mevcut şifre hatalı.' };
      }

      const { data: updatedData, error: updateError } =
        await supabase.auth.updateUser({ password: newPassword });

      if (updateError) {
        return { error: mapAuthError(updateError.message) };
      }

      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData.session) {
        setSession(sessionData.session);
        await syncSavedAccountForSession(sessionData.session, profile);
      } else if (updatedData.user) {
        // Keep current session reference
      }

      return { error: null };
    },
    [session?.user, profile, syncSavedAccountForSession]
  );

  const refreshProfile = useCallback(async () => {
    if (session?.user?.id) {
      await fetchProfile(session.user.id);
    }
  }, [session?.user?.id, fetchProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      isAdmin,
      isLoading,
      isRecoveryMode,
      isProcessingRecovery,
      recoveryError,
      savedAccounts,
      processRecoveryUrl,
      completePasswordReset,
      changePassword,
      clearRecoveryState,
      signIn,
      signInWithSavedAccount,
      removeSavedAccount,
      signUp,
      signOut,
      signOutCompletely,
      updateProfile,
      updateAvatar,
      removeAvatar,
      setFavoritesPinned,
      touchFavoritesPlayed,
      refreshProfile,
    }),
    [
      session,
      profile,
      isAdmin,
      isLoading,
      isRecoveryMode,
      isProcessingRecovery,
      recoveryError,
      savedAccounts,
      processRecoveryUrl,
      completePasswordReset,
      changePassword,
      clearRecoveryState,
      signIn,
      signInWithSavedAccount,
      removeSavedAccount,
      signUp,
      signOut,
      signOutCompletely,
      updateProfile,
      updateAvatar,
      removeAvatar,
      setFavoritesPinned,
      touchFavoritesPlayed,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
