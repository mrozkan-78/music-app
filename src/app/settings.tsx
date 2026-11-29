import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme, ThemeMode } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { formatStorageBytes, useDownloads } from '../context/DownloadContext';
import { usePlayer } from '../context/PlayerContext';
import { useAppTheme, useSettings } from '../context/SettingsContext';
import { triggerHaptic } from '../utils/haptics';
import { clearRecentSearches } from '../utils/search';
import { SLEEP_TIMER_PRESETS } from '../utils/settings';

const GITHUB_URL = 'https://github.com/mrozkan-78/music-app';

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: 'dark', label: 'Koyu', icon: 'moon-outline' },
  { value: 'light', label: 'Açık', icon: 'sunny-outline' },
  { value: 'system', label: 'Sistem', icon: 'phone-portrait-outline' },
];

export default function SettingsScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { settings, updateSettings, clearAppCaches } = useSettings();
  const { user, signOut, signOutCompletely, changePassword } = useAuth();
  const { downloadedList, totalDownloadedBytes, clearAllDownloads } =
    useDownloads();
  const { clearListeningHistory, showToast } = usePlayer();

  const [clearDownloadsVisible, setClearDownloadsVisible] = useState(false);
  const [clearHistoryVisible, setClearHistoryVisible] = useState(false);
  const [fullSignOutVisible, setFullSignOutVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const handleClearDownloads = async () => {
    setClearDownloadsVisible(false);
    setBusyAction(true);
    await clearAllDownloads();
    setBusyAction(false);
    triggerHaptic('medium');
    showToast('Tüm indirmeler silindi');
  };

  const handleClearSearchHistory = async () => {
    await clearRecentSearches(user?.id);
    triggerHaptic('light');
    showToast('Arama geçmişi temizlendi');
  };

  const handleClearListeningHistory = async () => {
    setClearHistoryVisible(false);
    setBusyAction(true);
    const { error } = await clearListeningHistory();
    setBusyAction(false);
    if (error) {
      showToast(error);
      return;
    }
    triggerHaptic('medium');
    showToast('Dinleme geçmişi temizlendi');
  };

  const handleClearCaches = async () => {
    setBusyAction(true);
    await clearAppCaches();
    setBusyAction(false);
    triggerHaptic('light');
    showToast('Önbellek temizlendi');
  };

  const handleChangePassword = async () => {
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError('Mevcut şifreni gir.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('Yeni şifre en az 8 karakter olmalıdır.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Yeni şifreler eşleşmiyor.');
      return;
    }

    setPasswordBusy(true);
    const { error } = await changePassword(currentPassword, newPassword);
    setPasswordBusy(false);

    if (error) {
      setPasswordError(error);
      return;
    }

    setPasswordModalVisible(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    triggerHaptic('success');
    showToast('Şifren güncellendi');
  };

  const handleSignOut = async () => {
    setBusyAction(true);
    const { error } = await signOut();
    setBusyAction(false);
    if (error) {
      showToast(error);
      return;
    }
    router.replace('/(tabs)/profile');
  };

  const handleFullSignOut = async () => {
    setFullSignOutVisible(false);
    setBusyAction(true);
    const { error } = await signOutCompletely();
    setBusyAction(false);
    if (error) {
      showToast(error);
      return;
    }
    router.replace('/(tabs)/profile');
  };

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
        <Text style={styles.topTitle}>Ayarlar</Text>
        <View style={styles.topSpacer} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Görünüm */}
        <Text style={styles.sectionHeader}>Görünüm</Text>
        <View style={styles.card}>
          <Text style={styles.rowTitle}>Tema</Text>
          <View style={styles.segmentedRow}>
            {THEME_OPTIONS.map((opt) => {
              const active = settings.themeMode === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => {
                    triggerHaptic('selection');
                    updateSettings({ themeMode: opt.value });
                  }}
                  style={({ pressed }) => [
                    styles.segmentBtn,
                    active && styles.segmentBtnActive,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Ionicons
                    name={opt.icon}
                    size={16}
                    color={
                      active
                        ? theme.colors.onAccent
                        : theme.colors.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* 2. Oynatma */}
        <Text style={styles.sectionHeader}>Oynatma</Text>
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.rowMeta}>
              <Text style={styles.rowTitle}>Dokunsal geri bildirim</Text>
              <Text style={styles.rowSubtitle}>
                Kaydırma ve aksiyonlarda hafif titreşim
              </Text>
            </View>
            <Switch
              value={settings.hapticsEnabled}
              onValueChange={(val) => updateSettings({ hapticsEnabled: val })}
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.accent,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.rowMeta}>
              <Text style={styles.rowTitle}>Sıra bitince radyoyla devam et</Text>
              <Text style={styles.rowSubtitle}>
                Çalma sırası bittiğinde benzer parçalarla otomatik devam eder
              </Text>
            </View>
            <Switch
              value={settings.continueWithRadio}
              onValueChange={(val) =>
                updateSettings({ continueWithRadio: val })
              }
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.accent,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.sleepBlock}>
            <Text style={styles.rowTitle}>
              Uyku zamanlayıcısı varsayılan süresi
            </Text>
            <View style={styles.presetRow}>
              {SLEEP_TIMER_PRESETS.map((mins) => {
                const active = settings.defaultSleepTimerMinutes === mins;
                return (
                  <Pressable
                    key={mins}
                    onPress={() => {
                      triggerHaptic('selection');
                      updateSettings({ defaultSleepTimerMinutes: mins });
                    }}
                    style={({ pressed }) => [
                      styles.presetChip,
                      active && styles.presetChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        active && styles.presetChipTextActive,
                      ]}
                    >
                      {mins} dk
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* 3. İndirmeler */}
        <Text style={styles.sectionHeader}>İndirmeler</Text>
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.rowMeta}>
              <Text style={styles.rowTitle}>Yalnızca Wi-Fi&apos;da indir</Text>
              <Text style={styles.rowSubtitle}>
                Hücresel veride indirmeden önce onay ister
              </Text>
            </View>
            <Switch
              value={settings.wifiOnlyDownloads}
              onValueChange={(val) =>
                updateSettings({ wifiOnlyDownloads: val })
              }
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.accent,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.infoRow}>
            <Text style={styles.rowTitle}>İndirilenlerin kullandığı alan</Text>
            <Text style={styles.infoValue}>
              {formatStorageBytes(totalDownloadedBytes)} ·{' '}
              {downloadedList.length} şarkı
            </Text>
          </View>

          <View style={styles.divider} />

          <Pressable
            onPress={() => setClearDownloadsVisible(true)}
            disabled={downloadedList.length === 0 || busyAction}
            style={({ pressed }) => [
              styles.actionRow,
              (downloadedList.length === 0 || busyAction) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="trash-outline"
              size={18}
              color={theme.colors.danger}
            />
            <Text style={[styles.actionRowText, { color: theme.colors.danger }]}>
              Tüm indirmeleri sil
            </Text>
          </Pressable>
        </View>

        {/* 4. Gizlilik */}
        <Text style={styles.sectionHeader}>Gizlilik</Text>
        <View style={styles.card}>
          <View style={styles.switchRow}>
            <View style={styles.rowMeta}>
              <Text style={styles.rowTitle}>Dinleme geçmişini kaydet</Text>
              <Text style={styles.rowSubtitle}>
                Kapalıyken dinlemeler kaydedilmez ve kişisel önerilerde kullanılmaz
              </Text>
            </View>
            <Switch
              value={settings.recordListeningHistory}
              onValueChange={(val) =>
                updateSettings({ recordListeningHistory: val })
              }
              trackColor={{
                false: theme.colors.border,
                true: theme.colors.accent,
              }}
              thumbColor={theme.colors.white}
            />
          </View>

          <View style={styles.divider} />

          <Pressable
            onPress={() => void handleClearSearchHistory()}
            style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
          >
            <Ionicons
              name="search-outline"
              size={18}
              color={theme.colors.textPrimary}
            />
            <Text style={styles.actionRowText}>Arama geçmişini temizle</Text>
          </Pressable>

          {user ? (
            <>
              <View style={styles.divider} />
              <Pressable
                onPress={() => setClearHistoryVisible(true)}
                disabled={busyAction}
                style={({ pressed }) => [
                  styles.actionRow,
                  busyAction && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={18}
                  color={theme.colors.danger}
                />
                <Text
                  style={[styles.actionRowText, { color: theme.colors.danger }]}
                >
                  Dinleme geçmişini temizle
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>

        {/* 5. Depolama */}
        <Text style={styles.sectionHeader}>Depolama</Text>
        <View style={styles.card}>
          <Pressable
            onPress={() => void handleClearCaches()}
            disabled={busyAction}
            style={({ pressed }) => [
              styles.actionRow,
              busyAction && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="sparkles-outline"
              size={18}
              color={theme.colors.textPrimary}
            />
            <View style={styles.rowMeta}>
              <Text style={styles.actionRowText}>Önbelleği temizle</Text>
              <Text style={styles.rowSubtitle}>
                İmzalı adres, renk, şarkı ve playlist önbellekleri (indirmeler ve
                oturum korunur)
              </Text>
            </View>
          </Pressable>
        </View>

        {/* 6. Hesap */}
        {user ? (
          <>
            <Text style={styles.sectionHeader}>Hesap</Text>
            <View style={styles.card}>
              <Pressable
                onPress={() => router.push('/edit-profile')}
                style={({ pressed }) => [
                  styles.actionRow,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.actionRowText}>Profili düzenle</Text>
                <Ionicons
                  name="chevron-forward"
                  size={17}
                  color={theme.colors.textMuted}
                />
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                onPress={() => {
                  setPasswordError(null);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                  setPasswordModalVisible(true);
                }}
                style={({ pressed }) => [
                  styles.actionRow,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="key-outline"
                  size={18}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.actionRowText}>Şifre değiştir</Text>
                <Ionicons
                  name="chevron-forward"
                  size={17}
                  color={theme.colors.textMuted}
                />
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                onPress={() => void handleSignOut()}
                disabled={busyAction}
                style={({ pressed }) => [
                  styles.actionRow,
                  busyAction && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="log-out-outline"
                  size={18}
                  color={theme.colors.textPrimary}
                />
                <Text style={styles.actionRowText}>Çıkış yap</Text>
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                onPress={() => setFullSignOutVisible(true)}
                disabled={busyAction}
                style={({ pressed }) => [
                  styles.actionRow,
                  busyAction && styles.disabled,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="exit-outline"
                  size={18}
                  color={theme.colors.danger}
                />
                <Text
                  style={[styles.actionRowText, { color: theme.colors.danger }]}
                >
                  Bu cihazdan tamamen çıkış yap
                </Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {/* 7. Hakkında */}
        <Text style={styles.sectionHeader}>Hakkında</Text>
        <View style={styles.card}>
          <View style={styles.infoRow}>
            <Text style={styles.rowTitle}>Uygulama sürümü</Text>
            <Text style={styles.infoValue}>v{appVersion}</Text>
          </View>

          <View style={styles.divider} />

          <Pressable
            onPress={() => void Linking.openURL(GITHUB_URL)}
            style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
          >
            <Ionicons
              name="logo-github"
              size={18}
              color={theme.colors.textPrimary}
            />
            <View style={styles.rowMeta}>
              <Text style={styles.actionRowText}>GitHub Deposu</Text>
              <Text numberOfLines={1} style={styles.rowSubtitle}>
                {GITHUB_URL}
              </Text>
            </View>
            <Ionicons
              name="open-outline"
              size={16}
              color={theme.colors.textMuted}
            />
          </Pressable>
        </View>
      </ScrollView>

      {/* Confirm: Clear Downloads */}
      <Modal
        visible={clearDownloadsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setClearDownloadsVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setClearDownloadsVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Tüm İndirmeleri Sil</Text>
            <Text style={styles.modalSubtitle}>
              İndirilen {downloadedList.length} şarkı (
              {formatStorageBytes(totalDownloadedBytes)}) cihazından silinecek.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClearDownloadsVisible(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleClearDownloads()}
                style={styles.modalDangerBtn}
              >
                <Text style={styles.modalDangerText}>Sil</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Confirm: Clear Listening History */}
      <Modal
        visible={clearHistoryVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setClearHistoryVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setClearHistoryVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Dinleme Geçmişini Temizle</Text>
            <Text style={styles.modalSubtitle}>
              Tüm dinleme geçmişin silinecek. Bu işlem geri alınamaz.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClearHistoryVisible(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleClearListeningHistory()}
                style={styles.modalDangerBtn}
              >
                <Text style={styles.modalDangerText}>Temizle</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Confirm: Full Device Sign-Out */}
      <Modal
        visible={fullSignOutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setFullSignOutVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setFullSignOutVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Bu Cihazdan Tamamen Çıkış</Text>
            <Text style={styles.modalSubtitle}>
              Oturumun kapatılacak, kayıtlı hızlı giriş kartın, yerel avatar
              kopyan ve oturum anahtarın bu cihazdan silinecek.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setFullSignOutVisible(false)}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleFullSignOut()}
                style={styles.modalDangerBtn}
              >
                <Text style={styles.modalDangerText}>Tamamen Çık</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Change Password */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setPasswordModalVisible(false)}
          />
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Şifre Değiştir</Text>
            <Text style={styles.modalSubtitle}>
              Güvenlik için önce mevcut şifreni doğrulaman gerekiyor.
            </Text>

            {passwordError ? (
              <Text style={styles.passwordErrorText}>{passwordError}</Text>
            ) : null}

            <TextInput
              value={currentPassword}
              onChangeText={setCurrentPassword}
              placeholder="Mevcut şifre"
              placeholderTextColor={theme.colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
            <TextInput
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Yeni şifre (en az 8 karakter)"
              placeholderTextColor={theme.colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Yeni şifre (tekrar)"
              placeholderTextColor={theme.colors.textMuted}
              secureTextEntry
              autoCapitalize="none"
              style={styles.input}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPasswordModalVisible(false)}
                disabled={passwordBusy}
                style={styles.modalCancelBtn}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleChangePassword()}
                disabled={passwordBusy}
                style={styles.modalPrimaryBtn}
              >
                {passwordBusy ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.onAccent}
                  />
                ) : (
                  <Text style={styles.modalPrimaryText}>Güncelle</Text>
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
      paddingBottom: 40,
    },
    sectionHeader: {
      marginTop: theme.spacing.md,
      marginBottom: theme.spacing.sm,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      color: theme.colors.textSecondary,
      paddingHorizontal: 4,
    },
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      padding: theme.spacing.md,
      gap: 12,
    },
    divider: {
      height: 1,
      backgroundColor: theme.colors.borderSubtle,
    },
    rowMeta: {
      flex: 1,
      marginRight: 10,
    },
    rowTitle: {
      fontSize: 15,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    rowSubtitle: {
      marginTop: 2,
      fontSize: 12,
      lineHeight: 17,
      color: theme.colors.textSecondary,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    segmentedRow: {
      flexDirection: 'row',
      gap: 8,
    },
    segmentBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    segmentBtnActive: {
      backgroundColor: theme.colors.accent,
      borderColor: theme.colors.accent,
    },
    segmentText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    segmentTextActive: {
      color: theme.colors.onAccent,
    },
    sleepBlock: {
      gap: 10,
    },
    presetRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    presetChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    presetChipActive: {
      backgroundColor: theme.colors.accent,
      borderColor: theme.colors.accent,
    },
    presetChipText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    presetChipTextActive: {
      color: theme.colors.onAccent,
    },
    infoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    infoValue: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    actionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 2,
    },
    actionRowText: {
      flex: 1,
      fontSize: 15,
      fontWeight: '500',
      color: theme.colors.textPrimary,
    },
    disabled: {
      opacity: 0.45,
    },
    pressed: {
      opacity: 0.72,
    },
    modalOverlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.lg,
    },
    modalBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.6)',
    },
    modalCard: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: theme.spacing.lg,
      gap: 10,
    },
    modalTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    modalSubtitle: {
      fontSize: 13,
      lineHeight: 19,
      color: theme.colors.textSecondary,
    },
    passwordErrorText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    input: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: theme.radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    modalActions: {
      marginTop: 6,
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
    },
    modalCancelBtn: {
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    modalCancelText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    modalDangerBtn: {
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.danger,
    },
    modalDangerText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.white,
    },
    modalPrimaryBtn: {
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.accent,
      minWidth: 92,
      alignItems: 'center',
    },
    modalPrimaryText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.onAccent,
    },
  });
}
