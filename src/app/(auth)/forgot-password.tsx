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
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { supabase } from '../../lib/supabase';
import { validateEmail } from '../../utils/validation';

const RESEND_COOLDOWN_SEC = 60;

export default function ForgotPasswordScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  const handleSendLink = async () => {
    if (submitting || cooldownSec > 0) return;
    setErrorMessage(null);
    setInfoMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    const emailErr = validateEmail(cleanEmail);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    setSubmitting(true);
    const redirectTo = Linking.createURL('reset-password');
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo,
    });
    setSubmitting(false);

    if (error) {
      const lower = error.message.toLowerCase();
      if (
        lower.includes('rate limit') ||
        lower.includes('over_email_send_rate_limit') ||
        lower.includes('too many') ||
        lower.includes('seconds')
      ) {
        setErrorMessage(
          'Saatlik e-posta gönderim sınırına ulaşıldı. Lütfen biraz bekleyip (en fazla 1 saat içinde) tekrar dene.'
        );
        setCooldownSec(RESEND_COOLDOWN_SEC);
        return;
      }
      if (
        lower.includes('failed to fetch') ||
        lower.includes('network request failed')
      ) {
        setErrorMessage(
          'İnternet bağlantısı kurulamadı. Bağlantını kontrol edip tekrar dene.'
        );
        return;
      }
    }

    // Never reveal whether the email address is registered
    setEmail(cleanEmail);
    setSent(true);
    setCooldownSec(RESEND_COOLDOWN_SEC);
    setInfoMessage(
      'Eğer bu e-posta adresi kayıtlıysa sıfırlama bağlantısı gönderildi. E-postadaki bağlantıyı bu telefonda aç.'
    );
  };

  const buttonDisabled = submitting || cooldownSec > 0;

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
                name="mail-outline"
                size={24}
                color={theme.colors.accent}
              />
            </View>
            <Text style={styles.title}>Şifre Sıfırlama</Text>
            <Text style={styles.subtitle}>
              Hesabına bağlı e-posta adresini gir, şifre sıfırlama bağlantısı
              gönderelim.
            </Text>
          </View>

          {infoMessage ? (
            <View style={styles.infoBox}>
              <Ionicons
                name="checkmark-circle-outline"
                size={18}
                color={theme.colors.accent}
              />
              <View style={styles.infoBody}>
                <Text style={styles.infoText}>{infoMessage}</Text>
                <Text style={styles.infoHint}>
                  Gelen kutunu ve spam klasörünü kontrol et. Bağlantıya bu
                  telefondan dokunduğunda uygulama doğrudan yeni şifre ekranında
                  açılır.
                </Text>
              </View>
            </View>
          ) : null}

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
                onChangeText={setEmail}
                placeholder="ornek@eposta.com"
                placeholderTextColor={theme.colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!submitting}
                returnKeyType="done"
                onSubmitEditing={() => void handleSendLink()}
                style={styles.input}
              />
            </View>

            <Pressable
              onPress={() => void handleSendLink()}
              disabled={buttonDisabled}
              style={({ pressed }) => [
                styles.primaryBtn,
                (pressed || buttonDisabled) && styles.btnDisabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color={theme.colors.background} />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {cooldownSec > 0
                    ? `Tekrar gönder (${cooldownSec} sn)`
                    : sent
                      ? 'Sıfırlama Bağlantısını Tekrar Gönder'
                      : 'Sıfırlama Bağlantısı Gönder'}
                </Text>
              )}
            </Pressable>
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
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    borderRadius: theme.radius.md,
    padding: 12,
    marginBottom: theme.spacing.md,
  },
  infoBody: {
    flex: 1,
    gap: 6,
  },
  infoText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
    color: theme.colors.accent,
  },
  infoHint: {
    fontSize: 12,
    lineHeight: 18,
    color: theme.colors.textSecondary,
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
