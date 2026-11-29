import React, { useEffect, useMemo, useState } from 'react';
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
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme } from '../context/SettingsContext';
import { triggerHaptic } from '../utils/haptics';
import { MAX_BIO_LENGTH, validateBio } from '../utils/validation';

export default function EditProfileScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, profile, updateProfile } = useAuth();
  const { showToast } = usePlayer();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setUsername(profile?.username ?? '');
    setBio(profile?.bio ?? '');
  }, [profile?.full_name, profile?.username, profile?.bio]);

  const remainingBio = Math.max(0, MAX_BIO_LENGTH - bio.length);

  const handleSave = async () => {
    setFeedback(null);
    const bioErr = validateBio(bio);
    if (bioErr) {
      setFeedback({ type: 'error', text: bioErr });
      return;
    }

    setSaving(true);
    const { error } = await updateProfile({
      full_name: fullName,
      username,
      bio,
    });
    setSaving(false);

    if (error) {
      setFeedback({ type: 'error', text: error });
      return;
    }

    triggerHaptic('success');
    showToast('Profil bilgilerin kaydedildi');
    router.back();
  };

  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Geri dön"
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={theme.colors.textPrimary}
            />
          </Pressable>
          <Text style={styles.topTitle}>Profili Düzenle</Text>
          <View style={styles.topSpacer} />
        </View>
        <View style={styles.centered}>
          <Text style={styles.emptyText}>
            Profilini düzenlemek için giriş yapmalısın.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Geri dön"
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>
        <Text style={styles.topTitle}>Profili Düzenle</Text>
        <View style={styles.topSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.formCard}>
            {feedback ? (
              <View
                style={[
                  styles.feedbackBox,
                  feedback.type === 'error'
                    ? styles.feedbackError
                    : styles.feedbackSuccess,
                ]}
              >
                <Ionicons
                  name={
                    feedback.type === 'error'
                      ? 'alert-circle-outline'
                      : 'checkmark-circle-outline'
                  }
                  size={17}
                  color={
                    feedback.type === 'error'
                      ? theme.colors.danger
                      : theme.colors.accent
                  }
                />
                <Text
                  style={[
                    styles.feedbackText,
                    feedback.type === 'error'
                      ? styles.feedbackErrorText
                      : styles.feedbackSuccessText,
                  ]}
                >
                  {feedback.text}
                </Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Ad Soyad</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Adın ve soyadın"
                placeholderTextColor={theme.colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Kullanıcı Adı</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder="en az 3 karakter"
                placeholderTextColor={theme.colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Biyografi</Text>
                <Text
                  style={[
                    styles.bioCounter,
                    remainingBio === 0 && styles.bioCounterLimit,
                  ]}
                >
                  Kalan: {remainingBio} / {MAX_BIO_LENGTH}
                </Text>
              </View>
              <TextInput
                value={bio}
                onChangeText={(text) => setBio(text.slice(0, MAX_BIO_LENGTH))}
                placeholder="Kısaca kendinden bahset (en fazla 80 karakter)"
                placeholderTextColor={theme.colors.textMuted}
                multiline
                maxLength={MAX_BIO_LENGTH}
                textAlignVertical="top"
                style={[styles.input, styles.bioInput]}
              />
            </View>

            <Pressable
              onPress={() => void handleSave()}
              disabled={saving}
              style={({ pressed }) => [
                styles.saveBtn,
                saving && styles.disabledBtn,
                pressed && !saving && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={theme.colors.onAccent} />
              ) : (
                <Text style={styles.saveBtnText}>Değişiklikleri Kaydet</Text>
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
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.lg,
    },
    emptyText: {
      fontSize: 14,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.xs,
      paddingBottom: theme.spacing.sm,
    },
    topTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    topSpacer: {
      width: 38,
    },
    iconBtn: {
      width: 38,
      height: 38,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      paddingBottom: 40,
    },
    formCard: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      padding: theme.spacing.md,
      gap: 14,
    },
    feedbackBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 11,
      borderRadius: theme.radius.md,
    },
    feedbackError: {
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
    },
    feedbackSuccess: {
      backgroundColor: theme.colors.accentSoft,
    },
    feedbackText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '500',
    },
    feedbackErrorText: {
      color: theme.colors.danger,
    },
    feedbackSuccessText: {
      color: theme.colors.accent,
    },
    field: {
      gap: 6,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    label: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    bioCounter: {
      fontSize: 12,
      fontWeight: '500',
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    bioCounterLimit: {
      color: theme.colors.danger,
      fontWeight: '600',
    },
    input: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      paddingHorizontal: 13,
      paddingVertical: 11,
      fontSize: 15,
      color: theme.colors.textPrimary,
    },
    bioInput: {
      minHeight: 84,
    },
    saveBtn: {
      marginTop: 4,
      height: 46,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    saveBtnText: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.onAccent,
    },
    disabledBtn: {
      opacity: 0.55,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
