import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Link, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { maskEmail, SavedAccount } from '../../utils/savedAccounts';
import { validateEmail, validatePassword } from '../../utils/validation';

function getAccountInitials(account: SavedAccount): string {
  const source = (account.fullName?.trim() || account.email || 'M').toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`;
  return source.slice(0, 2);
}

export default function LoginScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    signIn,
    savedAccounts,
    signInWithSavedAccount,
    removeSavedAccount,
  } = useAuth();
  const passwordInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quickSigningId, setQuickSigningId] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleQuickSignIn = async (account: SavedAccount) => {
    setErrorMessage(null);
    setEmailError(null);
    setPasswordError(null);
    setQuickSigningId(account.userId);

    const { error, requiresPassword } = await signInWithSavedAccount(account);
    setQuickSigningId(null);

    if (error) {
      setErrorMessage(error);
      if (requiresPassword) {
        setEmail(account.email);
        setPassword('');
        setTimeout(() => passwordInputRef.current?.focus(), 100);
      }
      return;
    }

    router.replace('/(tabs)/profile');
  };

  const handleLogin = async () => {
    setErrorMessage(null);
    const eErr = validateEmail(email);
    const pErr = validatePassword(password, false);
    setEmailError(eErr);
    setPasswordError(pErr);
    if (eErr || pErr) return;

    setSubmitting(true);
    const { error } = await signIn(email, password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    router.replace('/(tabs)/profile');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => router.back()}
            style={styles.backBtn}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Geri dön"
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={theme.colors.textPrimary}
            />
          </Pressable>

          <View style={styles.header}>
            <View style={styles.badge}>
              <Ionicons
                name="musical-notes"
                size={24}
                color={theme.colors.accent}
              />
            </View>
            <Text style={styles.title}>Tekrar Hoş Geldin</Text>
            <Text style={styles.subtitle}>
              Hesabına giriş yap, oturumun cihazında güvenle saklansın.
            </Text>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={18}
                color={theme.colors.danger}
              />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.form}>
            <View style={styles.field}>
              <Text style={styles.label}>E-posta</Text>
              <TextInput
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (emailError) setEmailError(null);
                }}
                placeholder="ornek@eposta.com"
                placeholderTextColor={theme.colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, emailError && styles.inputError]}
              />
              {emailError ? (
                <Text style={styles.fieldError}>{emailError}</Text>
              ) : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Şifre</Text>
              <View
                style={[
                  styles.passwordWrap,
                  passwordError && styles.inputError,
                ]}
              >
                <TextInput
                  ref={passwordInputRef}
                  value={password}
                  onChangeText={(text) => {
                    setPassword(text);
                    if (passwordError) setPasswordError(null);
                  }}
                  placeholder="••••••••"
                  placeholderTextColor={theme.colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleLogin()}
                  style={styles.passwordInput}
                />
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={10}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.colors.textSecondary}
                  />
                </Pressable>
              </View>
              {passwordError ? (
                <Text style={styles.fieldError}>{passwordError}</Text>
              ) : null}

              <Pressable
                onPress={() => router.push('/(auth)/forgot-password')}
                hitSlop={8}
                style={styles.forgotWrap}
              >
                <Text style={styles.forgotText}>Şifremi unuttum</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => void handleLogin()}
              disabled={submitting || quickSigningId !== null}
              style={({ pressed }) => [
                styles.primaryBtn,
                (pressed || submitting || quickSigningId !== null) &&
                  styles.btnDisabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={theme.colors.background} />
              ) : (
                <Text style={styles.primaryBtnText}>Giriş Yap</Text>
              )}
            </Pressable>
          </View>

          {savedAccounts.length > 0 ? (
            <View style={styles.savedSection}>
              <Text style={styles.savedTitle}>Bu hesapla devam et</Text>
              <View style={styles.savedList}>
                {savedAccounts.map((account) => {
                  const isBusy = quickSigningId === account.userId;
                  return (
                    <View key={account.userId} style={styles.savedCard}>
                      <Pressable
                        onPress={() => void handleQuickSignIn(account)}
                        disabled={submitting || quickSigningId !== null}
                        style={({ pressed }) => [
                          styles.savedCardMain,
                          pressed && styles.btnDisabled,
                        ]}
                      >
                        <Avatar
                          localUri={account.localAvatarUri}
                          name={account.fullName}
                          email={account.email}
                          size={40}
                        />
                        <View style={styles.savedMeta}>
                          <Text numberOfLines={1} style={styles.savedName}>
                            {account.fullName || 'Kayıtlı Hesap'}
                          </Text>
                          <Text numberOfLines={1} style={styles.savedEmail}>
                            {maskEmail(account.email)}
                          </Text>
                        </View>
                        {isBusy ? (
                          <ActivityIndicator
                            size="small"
                            color={theme.colors.accent}
                          />
                        ) : (
                          <Ionicons
                            name="chevron-forward"
                            size={18}
                            color={theme.colors.textMuted}
                          />
                        )}
                      </Pressable>

                      <Pressable
                        onPress={() => void removeSavedAccount(account.userId)}
                        disabled={submitting || quickSigningId !== null}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.removeAccountBtn,
                          pressed && styles.btnDisabled,
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={14}
                          color={theme.colors.textSecondary}
                        />
                        <Text style={styles.removeAccountText}>
                          Bu cihazdan kaldır
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.footer}>
            <Text style={styles.footerText}>Henüz hesabın yok mu?</Text>
            <Link href="/(auth)/register" asChild>
              <Pressable hitSlop={8}>
                <Text style={styles.footerLink}>Kayıt Ol</Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  flex: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: 48,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.xl,
  },
  header: {
    marginBottom: theme.spacing.xl,
  },
  badge: {
    width: 50,
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  title: {
    fontSize: theme.typography.title,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    marginTop: 6,
    fontSize: theme.typography.body,
    color: theme.colors.textSecondary,
    lineHeight: 22,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: theme.spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: theme.typography.caption,
    color: '#FCA5A5',
  },
  form: {
    gap: theme.spacing.md,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: theme.typography.caption,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  input: {
    height: 48,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
  },
  inputError: {
    borderColor: 'rgba(239, 68, 68, 0.65)',
  },
  fieldError: {
    fontSize: 12,
    color: '#FCA5A5',
  },
  passwordInput: {
    flex: 1,
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
    paddingVertical: 0,
  },
  primaryBtn: {
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.sm,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.background,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: theme.spacing.xl,
  },
  footerText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  footerLink: {
    fontSize: theme.typography.caption,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  forgotWrap: {
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  savedSection: {
    marginTop: 26,
    gap: 10,
  },
  savedTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    letterSpacing: 0.2,
  },
  savedList: {
    gap: 10,
  },
  savedCard: {
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    overflow: 'hidden',
  },
  savedCardMain: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  savedAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.40)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedAvatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.accent,
  },
  savedMeta: {
    flex: 1,
  },
  savedName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  savedEmail: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  removeAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  removeAccountText: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
});
}
