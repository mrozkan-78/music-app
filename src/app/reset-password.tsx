import React, { useMemo, useEffect, useState } from 'react';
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
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { isResetPasswordUrl } from '../utils/recoveryUrl';

const MIN_RESET_PASSWORD_LENGTH = 8;

export default function ResetPasswordScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    user,
    isRecoveryMode,
    isProcessingRecovery,
    recoveryError,
    processRecoveryUrl,
    completePasswordReset,
    clearRecoveryState,
  } = useAuth();
  const incomingUrl = Linking.useURL();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (incomingUrl && isResetPasswordUrl(incomingUrl)) {
      void processRecoveryUrl(incomingUrl);
    }
  }, [incomingUrl, processRecoveryUrl]);

  const handleSubmit = async () => {
    setFormError(null);

    if (newPassword.length < MIN_RESET_PASSWORD_LENGTH) {
      setFormError(
        `Yeni şifre en az ${MIN_RESET_PASSWORD_LENGTH} karakter olmalıdır.`
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setFormError('Girdiğin şifreler birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    const { error } = await completePasswordReset(newPassword);
    setSubmitting(false);

    if (error) {
      setFormError(error);
      return;
    }

    router.replace('/(tabs)');
  };

  const canSetPassword = Boolean(user && (isRecoveryMode || !recoveryError));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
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
          <View style={styles.header}>
            <View style={styles.badge}>
              <Ionicons
                name="key-outline"
                size={24}
                color={theme.colors.accent}
              />
            </View>
            <Text style={styles.title}>Yeni Şifre Belirle</Text>
            <Text style={styles.subtitle}>
              Hesabın için en az {MIN_RESET_PASSWORD_LENGTH} karakterli yeni bir
              şifre belirle.
            </Text>
          </View>

          {isProcessingRecovery ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="large" color={theme.colors.accent} />
              <Text style={styles.stateText}>
                Sıfırlama bağlantısı doğrulanıyor...
              </Text>
            </View>
          ) : recoveryError || !canSetPassword ? (
            <View style={styles.stateBox}>
              <Ionicons
                name="alert-circle-outline"
                size={40}
                color={theme.colors.danger}
              />
              <Text style={styles.errorTitle}>Bağlantı Geçersiz</Text>
              <Text style={styles.stateText}>
                {recoveryError ||
                  'Geçerli bir şifre sıfırlama oturumu bulunamadı. Lütfen e-postana yeni bir bağlantı iste ve bu telefonda aç.'}
              </Text>
              <Pressable
                onPress={() => {
                  clearRecoveryState();
                  router.replace('/(auth)/forgot-password');
                }}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  styles.stateBtn,
                  pressed && styles.btnDisabled,
                ]}
              >
                <Text style={styles.primaryBtnText}>Yeni Bağlantı İste</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.form}>
              {formError ? (
                <View style={styles.errorBox}>
                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color={theme.colors.danger}
                  />
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <Text style={styles.label}>
                  Yeni Şifre (en az {MIN_RESET_PASSWORD_LENGTH} karakter)
                </Text>
                <View style={styles.passwordWrap}>
                  <TextInput
                    value={newPassword}
                    onChangeText={setNewPassword}
                    placeholder="••••••••"
                    placeholderTextColor={theme.colors.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!submitting}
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
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>Yeni Şifre (Tekrar)</Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="••••••••"
                  placeholderTextColor={theme.colors.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  editable={!submitting}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleSubmit()}
                  style={styles.input}
                />
              </View>

              <Pressable
                onPress={() => void handleSubmit()}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  (pressed || submitting) && styles.btnDisabled,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color={theme.colors.background} />
                ) : (
                  <Text style={styles.primaryBtnText}>Şifreyi Güncelle</Text>
                )}
              </Pressable>
            </View>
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
    paddingTop: theme.spacing.xl,
    paddingBottom: 48,
  },
  header: {
    marginBottom: theme.spacing.lg,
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
    letterSpacing: -0.4,
  },
  subtitle: {
    marginTop: 6,
    fontSize: theme.typography.caption,
    lineHeight: 20,
    color: theme.colors.textSecondary,
  },
  stateBox: {
    marginTop: theme.spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    padding: theme.spacing.lg,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    gap: 12,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  stateText: {
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  stateBtn: {
    width: '100%',
    marginTop: 4,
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
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: '#FCA5A5',
  },
  form: {
    gap: 16,
  },
  field: {
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  input: {
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 14,
    fontSize: 15,
    color: theme.colors.textPrimary,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: 14,
  },
  passwordInput: {
    flex: 1,
    fontSize: 15,
    color: theme.colors.textPrimary,
  },
  primaryBtn: {
    height: 50,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.background,
  },
});
}
