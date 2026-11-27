import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

export interface UserProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  bio: string | null;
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
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (
    email: string,
    password: string,
    fullName: string
  ) => Promise<AuthResult>;
  signOut: () => Promise<{ error: string | null }>;
  updateProfile: (input: ProfileUpdateInput) => Promise<{ error: string | null }>;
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
  const [isLoading, setIsLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, username, bio, created_at, updated_at')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as UserProfile);
    } else if (!error && !data) {
      setProfile({
        id: userId,
        full_name: null,
        username: null,
        bio: null,
      });
    }
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data: { session: initialSession } }) => {
        if (!active) return;
        setSession(initialSession);
        if (initialSession?.user) {
          await fetchProfile(initialSession.user.id);
        }
        if (active) setIsLoading(false);
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession?.user) {
        void fetchProfile(nextSession.user.id);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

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

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { error: mapAuthError(error.message) };
    }
    setProfile(null);
    return { error: null };
  }, []);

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

      const payload = {
        id: userId,
        full_name: input.full_name.trim() || null,
        username: trimmedUsername || null,
        bio: input.bio.trim() || null,
      };

      const { data, error } = await supabase
        .from('profiles')
        .upsert(payload)
        .select('id, full_name, username, bio, created_at, updated_at')
        .single();

      if (error) {
        return { error: mapAuthError(error.message) };
      }

      setProfile(data as UserProfile);
      return { error: null };
    },
    [session?.user?.id]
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
      isLoading,
      signIn,
      signUp,
      signOut,
      updateProfile,
      refreshProfile,
    }),
    [
      session,
      profile,
      isLoading,
      signIn,
      signUp,
      signOut,
      updateProfile,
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
