import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import {
  DbArtistRow,
  MAX_ARTIST_BIO_LENGTH,
  normalizeArtistKey,
  validateArtistBio,
} from '../../utils/artists';
import { extractDominantColorFromImageUri } from '../../utils/extractCoverColor';
import { useSignedMediaUrl } from '../../utils/signedMedia';
import {
  buildUniqueStoragePath,
  extractSongsBucketPath,
} from '../../utils/storage';

interface PickedArtistPhoto {
  uri: string;
  name: string;
  mimeType: string;
}

interface RenameMergeRpcResult {
  action: 'renamed' | 'merged' | 'noop';
  affected_songs: number;
  target_name: string;
  obsolete_image_url: string | null;
  source_artist_id: string | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'S').toUpperCase();
}

async function readUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('Seçilen fotoğraf okunamadı.');
  }
  return response.arrayBuffer();
}

async function prepareArtistPhoto512(uri: string): Promise<PickedArtistPhoto> {
  let context: ReturnType<typeof ImageManipulator.manipulate> | null = null;
  let rendered: Awaited<
    ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>
  > | null = null;

  try {
    context = ImageManipulator.manipulate(uri);
    context.resize({ width: 512, height: 512 });
    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.85,
    });
    return {
      uri: saved.uri,
      name: 'artist.jpg',
      mimeType: 'image/jpeg',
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
}

export default function AdminArtistEditScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const { songs, refreshSongs } = usePlayer();
  const params = useLocalSearchParams<{ name?: string }>();
  const initialName = useMemo(() => {
    const raw = Array.isArray(params.name) ? params.name[0] : params.name;
    return raw ? decodeURIComponent(raw).trim() : '';
  }, [params.name]);

  const [currentName, setCurrentName] = useState(initialName);
  const [dbRow, setDbRow] = useState<DbArtistRow | null>(null);
  const [allArtistNames, setAllArtistNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [bio, setBio] = useState('');
  const [pickedPhoto, setPickedPhoto] = useState<PickedArtistPhoto | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);

  const [newNameInput, setNewNameInput] = useState(initialName);
  const [confirmModal, setConfirmModal] = useState<{
    targetName: string;
    isMerge: boolean;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const resolvedExistingPhotoUri = useSignedMediaUrl(
    !removeExistingPhoto ? (dbRow?.image_url ?? null) : null
  );

  const loadArtistData = useCallback(
    async (artistNameToLoad: string) => {
      if (!artistNameToLoad) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const [artistRes, allRes] = await Promise.all([
          supabase
            .from('artists')
            .select('id, name, image_url, bio, dominant_color')
            .eq('name', artistNameToLoad)
            .maybeSingle(),
          supabase.from('artists').select('name'),
        ]);

        const row = (artistRes.data as DbArtistRow | null) ?? null;
        setDbRow(row);
        setBio(row?.bio ?? '');
        setPickedPhoto(null);
        setRemoveExistingPhoto(false);
        setNewNameInput(artistNameToLoad);

        const names = new Set<string>();
        for (const r of (allRes.data ?? []) as Array<{ name: string }>) {
          if (r.name?.trim()) names.add(r.name.trim());
        }
        for (const s of songs) {
          if (s.artist?.trim()) names.add(s.artist.trim());
        }
        setAllArtistNames(Array.from(names));
      } finally {
        setLoading(false);
      }
    },
    [songs]
  );

  useEffect(() => {
    if (initialName) {
      setCurrentName(initialName);
      void loadArtistData(initialName);
    }
  }, [initialName, loadArtistData]);

  const affectedSongCount = useMemo(
    () => songs.filter((s) => s.artist.trim() === currentName).length,
    [songs, currentName]
  );

  const possibleDuplicatePeers = useMemo(() => {
    const myKey = normalizeArtistKey(currentName);
    if (!myKey) return [];
    return allArtistNames.filter(
      (n) => n !== currentName && normalizeArtistKey(n) === myKey
    );
  }, [allArtistNames, currentName]);

  const trimmedNewName = newNameInput.trim();
  const targetExistsAsOther = useMemo(
    () =>
      Boolean(trimmedNewName) &&
      trimmedNewName !== currentName &&
      allArtistNames.includes(trimmedNewName),
    [allArtistNames, currentName, trimmedNewName]
  );

  const handlePickPhoto = async () => {
    setFeedback(null);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFeedback({
          type: 'error',
          text: 'Fotoğraf seçmek için galeri izni gerekiyor.',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) return;
      const prepared = await prepareArtistPhoto512(result.assets[0].uri);
      setPickedPhoto(prepared);
      setRemoveExistingPhoto(false);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Fotoğraf işlenemedi. Lütfen tekrar dene.',
      });
    }
  };

  const handleSaveProfile = async () => {
    setFeedback(null);
    const bioCheck = validateArtistBio(bio);
    if (!bioCheck.valid) {
      setFeedback({
        type: 'error',
        text: bioCheck.error || 'Biyografi geçersiz.',
      });
      return;
    }

    setSaving(true);
    let newlyUploadedPath: string | null = null;

    try {
      let imageUrl: string | null = removeExistingPhoto
        ? null
        : (dbRow?.image_url ?? null);
      let dominantColor: string | null = removeExistingPhoto
        ? null
        : (dbRow?.dominant_color ?? null);

      if (pickedPhoto) {
        const buffer = await readUriAsArrayBuffer(pickedPhoto.uri);
        const storagePath = buildUniqueStoragePath(
          'artists',
          `${currentName}.jpg`,
          'jpg'
        );

        const { error: uploadError } = await supabase.storage
          .from('songs')
          .upload(storagePath, buffer, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadError) {
          throw new Error(uploadError.message || 'Fotoğraf yüklenemedi.');
        }

        newlyUploadedPath = storagePath;
        imageUrl = storagePath;
        dominantColor = await extractDominantColorFromImageUri(pickedPhoto.uri);
      }

      const oldPath =
        (pickedPhoto || removeExistingPhoto) && dbRow?.image_url
          ? extractSongsBucketPath(dbRow.image_url)
          : null;

      const { data: upserted, error: upsertError } = await supabase
        .from('artists')
        .upsert(
          {
            name: currentName,
            image_url: imageUrl,
            bio: bio.trim() || null,
            dominant_color: dominantColor,
          },
          { onConflict: 'name' }
        )
        .select('id, name, image_url, bio, dominant_color')
        .single();

      if (upsertError) {
        throw new Error(upsertError.message || 'Sanatçı bilgileri kaydedilemedi.');
      }

      if (oldPath && oldPath !== newlyUploadedPath) {
        await supabase.storage.from('songs').remove([oldPath]);
      }

      setDbRow(upserted as DbArtistRow);
      setPickedPhoto(null);
      setRemoveExistingPhoto(false);
      setFeedback({
        type: 'success',
        text: 'Sanatçı profili başarıyla kaydedildi.',
      });
    } catch (err) {
      if (newlyUploadedPath) {
        await supabase.storage.from('songs').remove([newlyUploadedPath]);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Kaydetme sırasında bir hata oluştu.';
      setFeedback({ type: 'error', text: message });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRenameOrMerge = async () => {
    if (!confirmModal) return;
    setFeedback(null);
    setRenaming(true);

    try {
      const { targetName, isMerge } = confirmModal;
      const { data, error } = await supabase.rpc(
        'admin_rename_or_merge_artist',
        {
          p_old_name: currentName,
          p_new_name: targetName,
          p_merge: isMerge,
        }
      );

      if (error) {
        if (error.message?.includes('ARTIST_TARGET_EXISTS')) {
          setConfirmModal({ targetName, isMerge: true });
          setRenaming(false);
          return;
        }
        throw new Error(error.message || 'İşlem tamamlanamadı.');
      }

      const result = data as RenameMergeRpcResult | null;

      if (result?.source_artist_id) {
        await supabase
          .from('artists')
          .delete()
          .eq('id', result.source_artist_id);
      }

      if (result?.obsolete_image_url) {
        const obsoletePath = extractSongsBucketPath(result.obsolete_image_url);
        if (obsoletePath) {
          await supabase.storage.from('songs').remove([obsoletePath]);
        }
      }

      setConfirmModal(null);
      await refreshSongs();
      setCurrentName(targetName);
      await loadArtistData(targetName);

      const affected = result?.affected_songs ?? affectedSongCount;
      setFeedback({
        type: 'success',
        text:
          result?.action === 'merged'
            ? `"${currentName}" sanatçısı "${targetName}" ile birleştirildi (${affected} şarkı güncellendi).`
            : `Sanatçı adı "${targetName}" olarak güncellendi (${affected} şarkı güncellendi).`,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Ad değiştirme/birleştirme sırasında bir hata oluştu.';
      setConfirmModal(null);
      setFeedback({ type: 'error', text: message });
    } finally {
      setRenaming(false);
    }
  };

  if (authLoading || loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.accent} />
        </View>
      </SafeAreaView>
    );
  }

  if (!user || !isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            style={({ pressed }) => [
              styles.backBtn,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={theme.colors.textPrimary}
            />
          </Pressable>
          <Text style={styles.topTitle}>Sanatçı Düzenle</Text>
          <View style={styles.topSpacer} />
        </View>
        <View style={styles.centered}>
          <Ionicons
            name="shield-outline"
            size={44}
            color={theme.colors.textMuted}
          />
          <Text style={styles.deniedTitle}>Yönetici Yetkisi Gerekli</Text>
        </View>
      </SafeAreaView>
    );
  }

  const activePhotoUri = pickedPhoto?.uri ?? resolvedExistingPhotoUri;
  const remainingBioChars = MAX_ARTIST_BIO_LENGTH - bio.length;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Geri"
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>
        <Text numberOfLines={1} style={styles.topTitle}>
          {currentName || 'Sanatçı Düzenle'}
        </Text>
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/artist/[name]',
              params: { name: currentName },
            })
          }
          hitSlop={10}
          style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Sanatçı sayfasını önizle"
        >
          <Ionicons
            name="open-outline"
            size={18}
            color={theme.colors.textPrimary}
          />
        </Pressable>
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
                size={18}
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

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Sanatçı Profili</Text>
            <Text style={styles.subtitle}>
              {affectedSongCount} şarkı ·{' '}
              {dbRow ? 'Kayıtlı profil' : 'Henüz profil kaydı yok'}
            </Text>

            <View style={styles.photoRow}>
              {activePhotoUri ? (
                <Image
                  source={{ uri: activePhotoUri }}
                  style={styles.artistPhoto}
                />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Text style={styles.photoInitials}>
                    {getInitials(currentName)}
                  </Text>
                </View>
              )}

              <View style={styles.photoActions}>
                <Pressable
                  onPress={() => void handlePickPhoto()}
                  disabled={saving || renaming}
                  style={({ pressed }) => [
                    styles.secondaryBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name="image-outline"
                    size={16}
                    color={theme.colors.textPrimary}
                  />
                  <Text style={styles.secondaryBtnText}>
                    {activePhotoUri ? 'Fotoğrafı Değiştir' : 'Fotoğraf Seç'}
                  </Text>
                </Pressable>

                {activePhotoUri ? (
                  <Pressable
                    onPress={() => {
                      setPickedPhoto(null);
                      setRemoveExistingPhoto(true);
                    }}
                    disabled={saving || renaming}
                    style={({ pressed }) => [
                      styles.removeBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={14}
                      color={theme.colors.danger}
                    />
                    <Text style={styles.removeBtnText}>Fotoğrafı Kaldır</Text>
                  </Pressable>
                ) : null}

                <Text style={styles.photoHint}>
                  512×512 JPEG (EXIF temiz) · Baskın renk otomatik hesaplanır
                </Text>
              </View>
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Biyografi</Text>
                <Text
                  style={[
                    styles.charCount,
                    remainingBioChars <= 20 && styles.charCountWarn,
                  ]}
                >
                  {bio.length}/{MAX_ARTIST_BIO_LENGTH}
                </Text>
              </View>
              <TextInput
                value={bio}
                onChangeText={setBio}
                maxLength={MAX_ARTIST_BIO_LENGTH}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                placeholder="Sanatçı hakkında kısa bilgi..."
                placeholderTextColor={theme.colors.textMuted}
                style={[styles.input, styles.bioInput]}
                editable={!saving && !renaming}
              />
            </View>

            <Pressable
              onPress={() => void handleSaveProfile()}
              disabled={saving || renaming}
              style={({ pressed }) => [
                styles.primaryBtn,
                (saving || renaming) && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              {saving ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.background}
                />
              ) : (
                <>
                  <Ionicons
                    name="checkmark-outline"
                    size={18}
                    color={theme.colors.background}
                  />
                  <Text style={styles.primaryBtnText}>Profili Kaydet</Text>
                </>
              )}
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Adı Düzelt / Birleştir</Text>
            <Text style={styles.subtitle}>
              Ad değiştirildiğinde bu sanatçıya ait tüm şarkıların ({affectedSongCount}) sanatçı alanı da güncellenir.
            </Text>

            {possibleDuplicatePeers.length > 0 ? (
              <View style={styles.dupBox}>
                <Text style={styles.dupBoxTitle}>
                  Olası kopya sanatçılar bulundu:
                </Text>
                <View style={styles.dupChips}>
                  {possibleDuplicatePeers.map((peer) => (
                    <Pressable
                      key={peer}
                      onPress={() => {
                        setNewNameInput(peer);
                        setConfirmModal({ targetName: peer, isMerge: true });
                      }}
                      disabled={saving || renaming}
                      style={({ pressed }) => [
                        styles.dupChip,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="git-merge-outline"
                        size={14}
                        color={theme.isDark ? '#FBBF24' : '#B45309'}
                      />
                      <Text style={styles.dupChipText}>
                        "{peer}" ile birleştir
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Yeni Sanatçı Adı</Text>
              <TextInput
                value={newNameInput}
                onChangeText={setNewNameInput}
                placeholder="Sanatçı adı"
                placeholderTextColor={theme.colors.textMuted}
                style={styles.input}
                editable={!saving && !renaming}
              />
            </View>

            <Pressable
              onPress={() => {
                if (!trimmedNewName || trimmedNewName === currentName) return;
                setConfirmModal({
                  targetName: trimmedNewName,
                  isMerge: targetExistsAsOther,
                });
              }}
              disabled={
                saving ||
                renaming ||
                !trimmedNewName ||
                trimmedNewName === currentName
              }
              style={({ pressed }) => [
                styles.renameBtn,
                (saving ||
                  renaming ||
                  !trimmedNewName ||
                  trimmedNewName === currentName) &&
                  styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={
                  targetExistsAsOther
                    ? 'git-merge-outline'
                    : 'pencil-outline'
                }
                size={16}
                color={theme.colors.accent}
              />
              <Text style={styles.renameBtnText}>
                {targetExistsAsOther
                  ? `"${trimmedNewName}" ile Birleştir`
                  : 'Sanatçı Adını Değiştir'}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(confirmModal)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!renaming) setConfirmModal(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {confirmModal?.isMerge
                ? 'Sanatçıları Birleştir'
                : 'Sanatçı Adını Değiştir'}
            </Text>
            <Text style={styles.modalMessage}>
              {confirmModal?.isMerge
                ? `"${currentName}" sanatçısına ait ${affectedSongCount} şarkı "${confirmModal.targetName}" adına taşınacak. Hedef sanatçıdaki eksik fotoğraf/biyografi bu kayıttan tamamlanacak ve eski "${currentName}" kaydı kaldırılacak.`
                : `"${currentName}" adı "${confirmModal?.targetName}" olarak değiştirilecek ve ${affectedSongCount} şarkının sanatçı bilgisi güncellenecek.`}
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setConfirmModal(null)}
                disabled={renaming}
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>

              <Pressable
                onPress={() => void handleConfirmRenameOrMerge()}
                disabled={renaming}
                style={({ pressed }) => [
                  styles.modalConfirmBtn,
                  renaming && styles.disabledBtn,
                  pressed && styles.pressed,
                ]}
              >
                {renaming ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.background}
                  />
                ) : (
                  <Text style={styles.modalConfirmText}>
                    {confirmModal?.isMerge ? 'Birleştir' : 'Onayla'}
                  </Text>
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
      gap: 10,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.borderSubtle,
      gap: 10,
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
    },
    topTitle: {
      flex: 1,
      textAlign: 'center',
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    topSpacer: {
      width: 38,
    },
    deniedTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    content: {
      padding: theme.spacing.lg,
      paddingBottom: 48,
      gap: 16,
    },
    feedbackBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 12,
      borderRadius: theme.radius.md,
      borderWidth: 1,
    },
    feedbackError: {
      backgroundColor: 'rgba(239, 68, 68, 0.12)',
      borderColor: 'rgba(239, 68, 68, 0.35)',
    },
    feedbackSuccess: {
      backgroundColor: theme.colors.accentSoft,
      borderColor: 'rgba(34, 197, 94, 0.35)',
    },
    feedbackText: {
      flex: 1,
      fontSize: 13,
      lineHeight: 18,
    },
    feedbackErrorText: {
      color: theme.colors.danger,
    },
    feedbackSuccessText: {
      color: theme.colors.accent,
    },
    card: {
      backgroundColor: theme.colors.surface,
      borderRadius: theme.radius.lg,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      padding: theme.spacing.md,
      gap: 14,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    subtitle: {
      fontSize: 12,
      lineHeight: 17,
      color: theme.colors.textSecondary,
      marginTop: -6,
    },
    photoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    artistPhoto: {
      width: 88,
      height: 88,
      borderRadius: 44,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    photoPlaceholder: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: 'rgba(34, 197, 94, 0.35)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    photoInitials: {
      fontSize: 28,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    photoActions: {
      flex: 1,
      gap: 8,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      paddingHorizontal: 12,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignSelf: 'flex-start',
    },
    secondaryBtnText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    removeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      alignSelf: 'flex-start',
    },
    removeBtnText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.danger,
    },
    photoHint: {
      fontSize: 11,
      color: theme.colors.textMuted,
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
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    charCount: {
      fontSize: 11,
      color: theme.colors.textMuted,
      fontVariant: ['tabular-nums'],
    },
    charCountWarn: {
      color: theme.isDark ? '#FBBF24' : '#B45309',
      fontWeight: '700',
    },
    input: {
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      borderRadius: theme.radius.md,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    bioInput: {
      minHeight: 100,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 46,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.accent,
    },
    primaryBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.background,
    },
    dupBox: {
      padding: 10,
      borderRadius: theme.radius.md,
      backgroundColor: 'rgba(245, 158, 11, 0.12)',
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.35)',
      gap: 8,
    },
    dupBoxTitle: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.isDark ? '#FBBF24' : '#B45309',
    },
    dupChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    dupChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.45)',
    },
    dupChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    renameBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      height: 44,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: 'rgba(34, 197, 94, 0.35)',
    },
    renameBtnText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    disabledBtn: {
      opacity: 0.5,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.72)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: theme.spacing.lg,
    },
    modalCard: {
      width: '100%',
      maxWidth: 360,
      borderRadius: theme.radius.lg,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: theme.spacing.lg,
      gap: 12,
    },
    modalTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.textPrimary,
    },
    modalMessage: {
      fontSize: 14,
      lineHeight: 20,
      color: theme.colors.textSecondary,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 6,
    },
    modalCancelBtn: {
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
    },
    modalCancelText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textPrimary,
    },
    modalConfirmBtn: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.accent,
      minWidth: 96,
      alignItems: 'center',
    },
    modalConfirmText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.background,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
