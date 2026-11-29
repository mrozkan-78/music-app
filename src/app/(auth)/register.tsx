import React, { useMemo, useState } from 'react';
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
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { validateEmail, validatePassword } from '../../utils/validation';

export default function RegisterScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { signUp } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const handleRegister = async () => {
    setErrorMessage(null);
    const eErr = validateEmail(email);
    const pErr = validatePassword(password, true);
    setEmailError(eErr);
    setPasswordError(pErr);
    if (eErr || pErr) return;

    setSubmitting(true);
    const { error, needsEmailConfirmation } = await signUp(
      email,
      password,
      fullName
    );
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    if (needsEmailConfirmation) {
      setConfirmationSent(true);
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
                name="person-add-outline"
                size={23}
                color={theme.colors.accent}
              />
            </View>
            <Text style={styles.title}>Hesap Oluştur</Text>
            <Text style={styles.subtitle}>
              Profilini oluştur ve müzik deneyimini tüm oturumlarda koru.
            </Text>
          </View>

          {confirmationSent ? (
            <View style={styles.successBox}>
              <Ionicons
                name="mail-unread-outline"
                size={24}
                color={theme.colors.accent}
              />
              <Text style={styles.successTitle}>
                E-posta Doğrulaması Gönderildi
              </Text>
              <Text style={styles.successText}>
                {email.trim()} adresine gönderilen doğrulama bağlantısına
                tıkladıktan sonra giriş yapabilirsin.
              </Text>
              <Pressable
                onPress={() => router.replace('/(auth)/login')}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Giriş Ekranına Git</Text>
              </Pressable>
            </View>
          ) : (
            <>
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
                  <Text style={styles.label}>Ad Soyad</Text>
                  <TextInput
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Örn. Deniz Yılmaz"
                    placeholderTextColor={theme.colors.textMuted}
                    autoCapitalize="words"
                    style={styles.input}
                  />
                </View>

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
                  <Text style={styles.label}>Şifre (en az 6 karakter)</Text>
                  <View
                    style={[
                      styles.passwordWrap,
                      passwordError && styles.inputError,
                    ]}
                  >
                    <TextInput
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
                      onSubmitEditing={() => void handleRegister()}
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
                </View>

                <Pressable
                  onPress={() => void handleRegister()}
                  disabled={submitting}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    (pressed || submitting) && styles.btnDisabled,
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color={theme.colors.background} />
                  ) : (
                    <Text style={styles.primaryBtnText}>Kayıt Ol</Text>
                  )}
                </Pressable>
              </View>

              <View style={styles.footer}>
                <Text style={styles.footerText}>Zaten bir hesabın var mı?</Text>
                <Link href="/(auth)/login" asChild>
                  <Pressable hitSlop={8}>
                    <Text style={styles.footerLink}>Giriş Yap</Text>
                  </Pressable>
                </Link>
              </View>
            </>
          )}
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
  successBox: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.lg,
    padding: theme.spacing.lg,
    gap: 10,
  },
  successTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  successText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: 6,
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
});
}
