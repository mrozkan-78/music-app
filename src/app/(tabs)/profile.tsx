import React, { useMemo, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { triggerHaptic } from '../../utils/haptics';

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name?.trim() || email?.trim() || 'M').toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`;
  }
  return source.slice(0, 2);
}

export default function ProfileScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const {
    user,
    profile,
    isAdmin,
    isLoading,
    signOut,
    signOutCompletely,
    updateProfile,
    updateAvatar,
    removeAvatar,
  } = useAuth();
  const { songs, favoriteIds, clearListeningHistory } = usePlayer();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [avatarMenuVisible, setAvatarMenuVisible] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState<number | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [fullSignOutConfirmVisible, setFullSignOutConfirmVisible] =
    useState(false);
  const [clearConfirmVisible, setClearConfirmVisible] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setUsername(profile?.username ?? '');
    setBio(profile?.bio ?? '');
  }, [profile]);

  const handleSave = async () => {
    setFeedback(null);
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

    setFeedback({ type: 'success', text: 'Profil bilgilerin kaydedildi.' });
  };

  const handlePickAvatar = async (source: 'library' | 'camera') => {
    setAvatarMenuVisible(false);
    setFeedback(null);

    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setFeedback({
            type: 'error',
            text: 'Fotoğraf çekmek için kamera izni gerekiyor.',
          });
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setFeedback({
            type: 'error',
            text: 'Fotoğraf seçmek için galeri izni gerekiyor.',
          });
          return;
        }
      }

      const pickerResult =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.9,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.9,
            });

      if (pickerResult.canceled || !pickerResult.assets?.length) return;

      setAvatarBusy(true);
      setAvatarProgress(10);
      const { error } = await updateAvatar(
        pickerResult.assets[0].uri,
        (pct) => setAvatarProgress(pct)
      );
      setAvatarBusy(false);
      setAvatarProgress(null);

      if (error) {
        setFeedback({ type: 'error', text: error });
        return;
      }

      triggerHaptic('success');
      setFeedback({ type: 'success', text: 'Profil fotoğrafın güncellendi.' });
    } catch {
      setAvatarBusy(false);
      setAvatarProgress(null);
      setFeedback({
        type: 'error',
        text: 'Fotoğraf seçilirken bir hata oluştu. Lütfen tekrar dene.',
      });
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarMenuVisible(false);
    setFeedback(null);
    setAvatarBusy(true);
    const { error } = await removeAvatar();
    setAvatarBusy(false);

    if (error) {
      setFeedback({ type: 'error', text: error });
      return;
    }

    triggerHaptic('light');
    setFeedback({ type: 'success', text: 'Profil fotoğrafın kaldırıldı.' });
  };

  const handleSignOut = async () => {
    setFeedback(null);
    setSigningOut(true);
    const { error } = await signOut();
    setSigningOut(false);
    if (error) {
      setFeedback({ type: 'error', text: error });
    }
  };

  const handleFullSignOut = async () => {
    setFeedback(null);
    setFullSignOutConfirmVisible(false);
    setSigningOut(true);
    const { error } = await signOutCompletely();
    setSigningOut(false);
    if (error) {
      setFeedback({ type: 'error', text: error });
    }
  };

  const handleClearHistory = async () => {
    setFeedback(null);
    setClearingHistory(true);
    const { error } = await clearListeningHistory();
    setClearingHistory(false);
    setClearConfirmVisible(false);

    if (error) {
      setFeedback({ type: 'error', text: error });
      return;
    }

    setFeedback({ type: 'success', text: 'Dinleme geçmişin temizlendi.' });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
          <Text style={styles.loadingText}>Oturum kontrol ediliyor...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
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
          <View style={styles.pageHeaderRow}>
            <Text style={styles.pageTitle}>Profil</Text>
            <Pressable
              onPress={() => router.push('/settings')}
              hitSlop={10}
              style={({ pressed }) => [
                styles.settingsIconBtn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Ayarlar"
            >
              <Ionicons
                name="settings-outline"
                size={21}
                color={theme.colors.textPrimary}
              />
            </Pressable>
          </View>

          {!user ? (
            <View style={styles.guestCard}>
              <View style={styles.guestIconWrap}>
                <Ionicons
                  name="person-outline"
                  size={30}
                  color={theme.colors.accent}
                />
              </View>
              <Text style={styles.guestTitle}>Hesabına Bağlan</Text>
              <Text style={styles.guestSubtitle}>
                Giriş yaparak veya kayıt olarak profilini Supabase üzerinde
                sakla; oturumun cihazında kalıcı olarak açık kalsın.
              </Text>

              <View style={styles.guestActions}>
                <Pressable
                  onPress={() => router.push('/(auth)/login')}
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryBtnText}>Giriş Yap</Text>
                </Pressable>

                <Pressable
                  onPress={() => router.push('/(auth)/register')}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.secondaryBtnText}>Kayıt Ol</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View style={styles.userCard}>
                <Pressable
                  onPress={() => {
                    if (!avatarBusy) setAvatarMenuVisible(true);
                  }}
                  disabled={avatarBusy}
                  style={({ pressed }) => [
                    styles.avatarTrigger,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Profil fotoğrafını değiştir"
                >
                  <Avatar
                    avatarPath={profile?.avatar_path}
                    name={profile?.full_name}
                    email={user.email}
                    size={64}
                    showEditBadge={!avatarBusy}
                  />
                  {avatarBusy ? (
                    <View style={styles.avatarBusyOverlay}>
                      <ActivityIndicator
                        size="small"
                        color={theme.colors.textPrimary}
                      />
                      {avatarProgress !== null ? (
                        <Text style={styles.avatarProgressText}>
                          %{avatarProgress}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>

                <View style={styles.userInfo}>
                  <Text numberOfLines={1} style={styles.userName}>
                    {profile?.full_name || 'Müzik Sever'}
                  </Text>
                  <Text numberOfLines={1} style={styles.userEmail}>
                    {user.email}
                  </Text>
                  {profile?.username ? (
                    <Text style={styles.userHandle}>@{profile.username}</Text>
                  ) : null}
                  {profile?.bio?.trim() ? (
                    <Text style={styles.userBio}>{profile.bio.trim()}</Text>
                  ) : null}
                </View>
              </View>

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

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{favoriteIds.size}</Text>
                  <Text style={styles.statLabel}>Beğenilen</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{songs.length}</Text>
                  <Text style={styles.statLabel}>Toplam Şarkı</Text>
                </View>
              </View>

              <Pressable
                onPress={() => router.push('/stats')}
                style={({ pressed }) => [
                  styles.summaryCard,
                  pressed && styles.pressed,
                ]}
              >
                <View style={styles.summaryIconWrap}>
                  <Ionicons
                    name="stats-chart"
                    size={22}
                    color={theme.colors.accent}
                  />
                </View>
                <View style={styles.summaryMeta}>
                  <Text style={styles.summaryTitle}>Dinleme Özetin</Text>
                  <Text style={styles.summarySubtitle}>
                    Haftalık grafik, en çok dinlediklerin ve toplam süren
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.colors.textMuted}
                />
              </Pressable>

              {isAdmin ? (
                <Pressable
                  onPress={() => router.push('/admin/music')}
                  style={({ pressed }) => [
                    styles.summaryCard,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.summaryIconWrap}>
                    <Ionicons
                      name="cloud-upload-outline"
                      size={22}
                      color={theme.colors.accent}
                    />
                  </View>
                  <View style={styles.summaryMeta}>
                    <Text style={styles.summaryTitle}>Müzik Yönetimi</Text>
                    <Text style={styles.summarySubtitle}>
                      Yeni şarkı yükle, düzenle veya kaldır (Yönetici)
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={theme.colors.textMuted}
                  />
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => setClearConfirmVisible(true)}
                style={({ pressed }) => [
                  styles.clearHistoryBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={18}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.clearHistoryText}>
                  Dinleme Geçmişini Temizle
                </Text>
              </Pressable>

              <Pressable
                onPress={handleSignOut}
                disabled={signingOut}
                style={({ pressed }) => [
                  styles.signOutBtn,
                  (pressed || signingOut) && styles.pressed,
                ]}
              >
                {signingOut ? (
                  <ActivityIndicator color={theme.colors.danger} />
                ) : (
                  <>
                    <Ionicons
                      name="log-out-outline"
                      size={18}
                      color={theme.colors.danger}
                    />
                    <Text style={styles.signOutText}>Çıkış Yap</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                onPress={() => setFullSignOutConfirmVisible(true)}
                disabled={signingOut}
                style={({ pressed }) => [
                  styles.fullSignOutBtn,
                  (pressed || signingOut) && styles.pressed,
                ]}
              >
                <Ionicons
                  name="shield-outline"
                  size={16}
                  color={theme.colors.textSecondary}
                />
                <Text style={styles.fullSignOutText}>
                  Bu cihazdan tamamen çıkış
                </Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={avatarMenuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAvatarMenuVisible(false)}
      >
        <View style={styles.avatarSheetOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setAvatarMenuVisible(false)}
          />
          <View style={styles.avatarSheet}>
            <Text style={styles.avatarSheetTitle}>Profil Fotoğrafı</Text>

            <Pressable
              onPress={() => void handlePickAvatar('library')}
              style={({ pressed }) => [
                styles.avatarSheetItem,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="images-outline"
                size={20}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.avatarSheetItemText}>Galeriden seç</Text>
            </Pressable>

            <Pressable
              onPress={() => void handlePickAvatar('camera')}
              style={({ pressed }) => [
                styles.avatarSheetItem,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name="camera-outline"
                size={20}
                color={theme.colors.textPrimary}
              />
              <Text style={styles.avatarSheetItemText}>Kamerayla çek</Text>
            </Pressable>

            {profile?.avatar_path ? (
              <Pressable
                onPress={() => void handleRemoveAvatar()}
                style={({ pressed }) => [
                  styles.avatarSheetItem,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="trash-outline"
                  size={20}
                  color={theme.colors.danger}
                />
                <Text
                  style={[
                    styles.avatarSheetItemText,
                    { color: theme.colors.danger },
                  ]}
                >
                  Fotoğrafı kaldır
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={fullSignOutConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullSignOutConfirmVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setFullSignOutConfirmVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Bu Cihazdan Tamamen Çıkış</Text>
            <Text style={styles.modalSubtitle}>
              Oturumun kapatılacak, kayıtlı hızlı giriş kartın ve güvenli
              oturum anahtarın bu cihazdan silinecek. Tekrar giriş yapmak için
              şifreni girmen gerekecek.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setFullSignOutConfirmVisible(false)}
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleFullSignOut()}
                style={({ pressed }) => [
                  styles.modalConfirmBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalConfirmText}>Tamamen Çık</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={clearConfirmVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setClearConfirmVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setClearConfirmVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Dinleme Geçmişini Temizle</Text>
            <Text style={styles.modalSubtitle}>
              Tüm dinleme geçmişin kalıcı olarak silinecek ve Ana Sayfa&apos;daki
              öneri bölümleri sıfırlanacak. Devam etmek istiyor musun?
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClearConfirmVisible(false)}
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleClearHistory()}
                disabled={clearingHistory}
                style={({ pressed }) => [
                  styles.modalConfirmBtn,
                  (pressed || clearingHistory) && styles.pressed,
                ]}
              >
                {clearingHistory ? (
                  <ActivityIndicator size="small" color={theme.colors.white} />
                ) : (
                  <Text style={styles.modalConfirmText}>Temizle</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
    gap: 12,
  },
  loadingText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xl,
  },
  pageTitle: {
    fontSize: theme.typography.title,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.5,
    marginBottom: theme.spacing.lg,
  },
  guestCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.lg,
    alignItems: 'center',
  },
  guestIconWrap: {
    width: 60,
    height: 60,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.md,
  },
  guestTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  guestSubtitle: {
    marginTop: 8,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  guestActions: {
    width: '100%',
    gap: 10,
    marginTop: theme.spacing.lg,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.colors.accent,
  },
  userInfo: {
    flex: 1,
    marginLeft: 14,
  },
  userName: {
    fontSize: 17,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  userEmail: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  userHandle: {
    marginTop: 3,
    fontSize: 12,
    color: theme.colors.accent,
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: theme.spacing.lg,
  },
  statBox: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingVertical: 14,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  statLabel: {
    marginTop: 2,
    fontSize: theme.typography.micro,
    color: theme.colors.textSecondary,
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.28)',
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  summaryIconWrap: {
    width: 44,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  summaryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  summarySubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  formCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    gap: 12,
    marginBottom: theme.spacing.md,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  feedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    padding: 10,
  },
  feedbackError: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  feedbackSuccess: {
    backgroundColor: theme.colors.accentSoft,
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  feedbackText: {
    flex: 1,
    fontSize: theme.typography.caption,
  },
  feedbackErrorText: {
    color: '#FCA5A5',
  },
  feedbackSuccessText: {
    color: '#86EFAC',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  input: {
    minHeight: 44,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
  },
  bioInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  primaryBtn: {
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  clearHistoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 10,
  },
  clearHistoryText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.28)',
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.danger,
  },
  fullSignOutBtn: {
    marginTop: 10,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fullSignOutText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modalCard: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  modalSubtitle: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  modalConfirmBtn: {
    height: 40,
    paddingHorizontal: 20,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 84,
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.white,
  },
  pressed: {
    opacity: 0.72,
  },
  avatarTrigger: {
    position: 'relative',
  },
  avatarBusyOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 32,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  avatarProgressText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  avatarSheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  avatarSheet: {
    backgroundColor: theme.colors.surfaceElevated,
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: 32,
    gap: 6,
  },
  avatarSheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    marginBottom: 6,
  },
  avatarSheetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderRadius: theme.radius.md,
  },
  avatarSheetItemText: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.textPrimary,
  },
  pageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  settingsIconBtn: {
    width: 38,
    height: 38,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userBio: {
    marginTop: 5,
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.textSecondary,
  },
});
}
