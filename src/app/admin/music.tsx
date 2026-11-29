import React, { useMemo, useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../../components/CoverArt';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';
import { useAuth } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { supabase } from '../../lib/supabase';
import { Song } from '../../types/music';
import { extractDominantColorFromImageUri } from '../../utils/extractCoverColor';
import {
  resolveSignedMediaUrl,
  useSignedMediaUrl,
} from '../../utils/signedMedia';
import {
  buildUniqueStoragePath,
  extractSongsBucketPath,
} from '../../utils/storage';

interface PickedAudio {
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
}

interface PickedImage {
  uri: string;
  name: string;
  mimeType: string;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function readUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error('Seçilen dosya okunamadı.');
  }
  return response.arrayBuffer();
}

export default function AdminMusicScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const { songs, songsLoading, refreshSongs } = usePlayer();

  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [pickedAudio, setPickedAudio] = useState<PickedAudio | null>(null);
  const [pickedCover, setPickedCover] = useState<PickedImage | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [backfillingColors, setBackfillingColors] = useState(false);
  const [backfillLabel, setBackfillLabel] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setEditingSong(null);
    setTitle('');
    setArtist('');
    setAlbum('');
    setTrackNumber('');
    setLyrics('');
    setPickedAudio(null);
    setPickedCover(null);
    setRemoveExistingCover(false);
    setProgress(null);
  }, []);

  const startEditing = useCallback((song: Song) => {
    setFeedback(null);
    setEditingSong(song);
    setTitle(song.title);
    setArtist(song.artist);
    setAlbum(song.album ?? '');
    setTrackNumber(song.trackNumber !== null ? String(song.trackNumber) : '');
    setLyrics(song.lyrics ?? '');
    setPickedAudio(null);
    setPickedCover(null);
    setRemoveExistingCover(false);
    setProgress(null);
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshSongs();
    setRefreshing(false);
  }, [refreshSongs]);

  const handlePickAudio = async () => {
    setFeedback(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/mpeg', 'audio/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setPickedAudio({
        uri: asset.uri,
        name: asset.name || 'parca.mp3',
        mimeType: asset.mimeType || 'audio/mpeg',
        size: asset.size,
      });

      if (!title.trim() && asset.name) {
        const inferred = asset.name.replace(/\.[^.]+$/, '').trim();
        if (inferred) setTitle(inferred);
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Ses dosyası seçilemedi. Lütfen tekrar dene.',
      });
    }
  };

  const handlePickCover = async () => {
    setFeedback(null);
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFeedback({
          type: 'error',
          text: 'Kapak görseli seçmek için galeri izni gerekiyor.',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType || 'image/jpeg';
      const ext = mimeType.includes('png')
        ? 'png'
        : mimeType.includes('webp')
          ? 'webp'
          : 'jpg';

      setPickedCover({
        uri: asset.uri,
        name: asset.fileName || `kapak.${ext}`,
        mimeType,
      });
      setRemoveExistingCover(false);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Kapak görseli seçilemedi. Lütfen tekrar dene.',
      });
    }
  };

  const handleSubmit = async () => {
    setFeedback(null);
    const cleanTitle = title.trim();
    const cleanArtist = artist.trim();
    const cleanAlbum = album.trim() || null;
    const cleanLyrics = lyrics.trim() || null;

    if (!cleanTitle) {
      setFeedback({ type: 'error', text: 'Şarkı başlığı zorunludur.' });
      return;
    }
    if (!cleanArtist) {
      setFeedback({ type: 'error', text: 'Sanatçı adı zorunludur.' });
      return;
    }

    let parsedTrackNumber: number | null = null;
    if (trackNumber.trim()) {
      const n = Number.parseInt(trackNumber.trim(), 10);
      if (!Number.isFinite(n) || n <= 0) {
        setFeedback({
          type: 'error',
          text: 'Parça numarası pozitif bir tam sayı olmalıdır.',
        });
        return;
      }
      parsedTrackNumber = n;
    }

    if (!editingSong && !pickedAudio) {
      setFeedback({
        type: 'error',
        text: 'Lütfen yüklenecek bir MP3 / ses dosyası seç.',
      });
      return;
    }

    setSubmitting(true);
    const uploadedPaths: string[] = [];

    try {
      let audioUrl = editingSong?.audioUrl ?? '';
      let coverUrl: string | null = editingSong
        ? removeExistingCover
          ? null
          : editingSong.coverUrl
        : null;
      let dominantColor: string | null = editingSong
        ? removeExistingCover
          ? null
          : (editingSong.dominantColor ?? null)
        : null;

      if (pickedAudio) {
        setProgress({ percent: 15, label: 'Ses dosyası hazırlanıyor...' });
        const audioBuffer = await readUriAsArrayBuffer(pickedAudio.uri);
        const audioPath = buildUniqueStoragePath(
          'audio',
          pickedAudio.name,
          'mp3'
        );

        setProgress({ percent: 45, label: 'Ses dosyası yükleniyor...' });
        const { error: audioUploadError } = await supabase.storage
          .from('songs')
          .upload(audioPath, audioBuffer, {
            contentType: pickedAudio.mimeType || 'audio/mpeg',
            upsert: false,
          });

        if (audioUploadError) {
          throw new Error(
            audioUploadError.message || 'Ses dosyası yüklenemedi.'
          );
        }

        uploadedPaths.push(audioPath);
        audioUrl = audioPath;
      }

      if (pickedCover) {
        setProgress({ percent: 68, label: 'Kapak görseli yükleniyor...' });
        const coverBuffer = await readUriAsArrayBuffer(pickedCover.uri);
        const fallbackExt = pickedCover.mimeType.includes('png')
          ? 'png'
          : pickedCover.mimeType.includes('webp')
            ? 'webp'
            : 'jpg';
        const coverPath = buildUniqueStoragePath(
          'covers',
          pickedCover.name,
          fallbackExt
        );

        const { error: coverUploadError } = await supabase.storage
          .from('songs')
          .upload(coverPath, coverBuffer, {
            contentType: pickedCover.mimeType || 'image/jpeg',
            upsert: false,
          });

        if (coverUploadError) {
          throw new Error(
            coverUploadError.message || 'Kapak görseli yüklenemedi.'
          );
        }

        uploadedPaths.push(coverPath);
        coverUrl = coverPath;

        setProgress({ percent: 78, label: 'Kapak rengi hesaplanıyor...' });
        dominantColor = await extractDominantColorFromImageUri(pickedCover.uri);
      }

      setProgress({
        percent: 88,
        label: editingSong
          ? 'Şarkı bilgileri güncelleniyor...'
          : 'Şarkı veritabanına kaydediliyor...',
      });

      if (editingSong) {
        const oldCoverPath =
          (pickedCover || removeExistingCover) && editingSong.coverUrl
            ? extractSongsBucketPath(editingSong.coverUrl)
            : null;
        const oldAudioPath =
          pickedAudio && editingSong.audioUrl
            ? extractSongsBucketPath(editingSong.audioUrl)
            : null;

        const { error: updateError } = await supabase
          .from('songs')
          .update({
            title: cleanTitle,
            artist: cleanArtist,
            album: cleanAlbum,
            track_number: parsedTrackNumber,
            lyrics: cleanLyrics,
            audio_url: audioUrl,
            cover_url: coverUrl,
            dominant_color: dominantColor,
          })
          .eq('id', editingSong.id);

        if (updateError) {
          throw new Error(updateError.message || 'Şarkı güncellenemedi.');
        }

        const obsoletePaths = [oldAudioPath, oldCoverPath].filter(
          (p): p is string => Boolean(p)
        );
        if (obsoletePaths.length > 0) {
          await supabase.storage.from('songs').remove(obsoletePaths);
        }

        setProgress({ percent: 100, label: 'Güncellendi!' });
        await refreshSongs();
        resetForm();
        setFeedback({ type: 'success', text: 'Şarkı başarıyla güncellendi.' });
      } else {
        const { error: insertError } = await supabase.from('songs').insert({
          title: cleanTitle,
          artist: cleanArtist,
          album: cleanAlbum,
          track_number: parsedTrackNumber,
          lyrics: cleanLyrics,
          audio_url: audioUrl,
          cover_url: coverUrl,
          dominant_color: dominantColor,
        });

        if (insertError) {
          throw new Error(insertError.message || 'Şarkı kaydedilemedi.');
        }

        setProgress({ percent: 100, label: 'Yükleme tamamlandı!' });
        await refreshSongs();
        resetForm();
        setFeedback({ type: 'success', text: 'Yeni şarkı başarıyla eklendi.' });
      }
    } catch (err) {
      if (uploadedPaths.length > 0) {
        await supabase.storage.from('songs').remove(uploadedPaths);
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'İşlem sırasında bir hata oluştu.';
      setFeedback({ type: 'error', text: message });
      setProgress(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setFeedback(null);
    setDeleting(true);

    try {
      const target = deleteTarget;
      const { error: deleteError } = await supabase
        .from('songs')
        .delete()
        .eq('id', target.id);

      if (deleteError) {
        throw new Error(deleteError.message || 'Şarkı silinemedi.');
      }

      const pathsToRemove = [
        extractSongsBucketPath(target.audioUrl),
        extractSongsBucketPath(target.coverUrl),
      ].filter((p): p is string => Boolean(p));

      if (pathsToRemove.length > 0) {
        await supabase.storage.from('songs').remove(pathsToRemove);
      }

      if (editingSong?.id === target.id) {
        resetForm();
      }

      setDeleteTarget(null);
      await refreshSongs();
      setFeedback({
        type: 'success',
        text: `"${target.title}" ve Storage dosyaları silindi.`,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Şarkı silinirken bir hata oluştu.';
      setDeleteTarget(null);
      setFeedback({ type: 'error', text: message });
    } finally {
      setDeleting(false);
    }
  };

  const handleBackfillColors = useCallback(async () => {
    if (backfillingColors) return;
    const targets = songs.filter((s) => Boolean(s.coverUrl) && !s.dominantColor);
    if (targets.length === 0) {
      setFeedback({
        type: 'success',
        text: 'Kapaklı tüm şarkıların baskın rengi zaten hesaplanmış.',
      });
      return;
    }

    setBackfillingColors(true);
    setFeedback(null);
    let updated = 0;

    try {
      for (let i = 0; i < targets.length; i++) {
        const song = targets[i];
        setBackfillLabel(`${i + 1}/${targets.length}`);
        if (!song.coverUrl) continue;

        const signedUrl = await resolveSignedMediaUrl(song.coverUrl);
        if (!signedUrl) continue;

        const hex = await extractDominantColorFromImageUri(signedUrl, song.id);
        if (!hex) continue;

        const { error: updError } = await supabase
          .from('songs')
          .update({ dominant_color: hex })
          .eq('id', song.id);

        if (!updError) {
          updated += 1;
        }
      }

      await refreshSongs();
      setFeedback({
        type: updated > 0 ? 'success' : 'error',
        text:
          updated > 0
            ? `${updated} şarkının kapak rengi hesaplandı ve kaydedildi.`
            : 'Kapak renkleri hesaplanamadı. Lütfen bağlantını kontrol edip tekrar dene.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Renk hesaplama sırasında bir hata oluştu.',
      });
    } finally {
      setBackfillingColors(false);
      setBackfillLabel(null);
    }
  }, [backfillingColors, songs, refreshSongs]);

  if (authLoading) {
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
          <Text style={styles.topTitle}>Müzik Yönetimi</Text>
          <View style={styles.topSpacer} />
        </View>

        <View style={styles.centered}>
          <Ionicons
            name="shield-outline"
            size={44}
            color={theme.colors.textMuted}
          />
          <Text style={styles.deniedTitle}>Yönetici Yetkisi Gerekli</Text>
          <Text style={styles.deniedText}>
            Bu sayfaya yalnızca yetkili yöneticiler erişebilir.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const resolvedExistingCoverUri = useSignedMediaUrl(
    editingSong && !removeExistingCover ? editingSong.coverUrl : null
  );
  const activeCoverPreviewUri = pickedCover
    ? pickedCover.uri
    : resolvedExistingCoverUri;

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
        <Text style={styles.topTitle}>Müzik Yönetimi</Text>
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
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.accent}
            />
          }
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
            <View style={styles.cardHeader}>
              <Text style={styles.sectionTitle}>
                {editingSong ? 'Şarkıyı Düzenle' : 'Yeni Şarkı Ekle'}
              </Text>
              {editingSong ? (
                <Pressable
                  onPress={resetForm}
                  disabled={submitting}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Text style={styles.cancelEditText}>İptal Et</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.pickerRow}>
              <Pressable
                onPress={handlePickAudio}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.pickerBtn,
                  pickedAudio && styles.pickerBtnSelected,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="musical-notes-outline"
                  size={20}
                  color={
                    pickedAudio ? theme.colors.accent : theme.colors.textPrimary
                  }
                />
                <View style={styles.pickerMeta}>
                  <Text numberOfLines={1} style={styles.pickerTitle}>
                    {pickedAudio
                      ? pickedAudio.name
                      : editingSong
                        ? 'Ses dosyasını değiştir (isteğe bağlı)'
                        : 'MP3 / Ses Dosyası Seç *'}
                  </Text>
                  <Text style={styles.pickerSub}>
                    {pickedAudio
                      ? formatFileSize(pickedAudio.size) || 'Seçildi'
                      : editingSong
                        ? 'Mevcut ses dosyası korunur'
                        : 'Cihazdan ses dosyası seç'}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={handlePickCover}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.coverPickerBtn,
                  pressed && styles.pressed,
                ]}
              >
                {activeCoverPreviewUri ? (
                  <Image
                    source={{ uri: activeCoverPreviewUri }}
                    style={styles.coverPreview}
                  />
                ) : (
                  <View style={styles.coverPlaceholder}>
                    <Ionicons
                      name="image-outline"
                      size={22}
                      color={theme.colors.textSecondary}
                    />
                    <Text style={styles.coverPlaceholderText}>Kapak</Text>
                  </View>
                )}
              </Pressable>
            </View>

            {activeCoverPreviewUri ? (
              <Pressable
                onPress={() => {
                  setPickedCover(null);
                  if (editingSong?.coverUrl) setRemoveExistingCover(true);
                }}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.removeCoverBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="close-circle-outline"
                  size={15}
                  color={theme.colors.textSecondary}
                />
                <Text style={styles.removeCoverText}>Kapak görselini kaldır</Text>
              </Pressable>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>Başlık *</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Örn: Gece Yolculuğu"
                placeholderTextColor={theme.colors.textMuted}
                style={styles.input}
                editable={!submitting}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Sanatçı *</Text>
              <TextInput
                value={artist}
                onChangeText={setArtist}
                placeholder="Örn: Sanatçı Adı"
                placeholderTextColor={theme.colors.textMuted}
                style={styles.input}
                editable={!submitting}
              />
            </View>

            <View style={styles.twoCol}>
              <View style={[styles.field, styles.albumCol]}>
                <Text style={styles.label}>Albüm</Text>
                <TextInput
                  value={album}
                  onChangeText={setAlbum}
                  placeholder="İsteğe bağlı"
                  placeholderTextColor={theme.colors.textMuted}
                  style={styles.input}
                  editable={!submitting}
                />
              </View>

              <View style={[styles.field, styles.trackCol]}>
                <Text style={styles.label}>Parça No</Text>
                <TextInput
                  value={trackNumber}
                  onChangeText={setTrackNumber}
                  placeholder="1"
                  placeholderTextColor={theme.colors.textMuted}
                  keyboardType="number-pad"
                  style={styles.input}
                  editable={!submitting}
                />
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Şarkı Sözleri (LRC veya düz metin)</Text>
              <TextInput
                value={lyrics}
                onChangeText={setLyrics}
                placeholder="[00:12.00] İlk satır..."
                placeholderTextColor={theme.colors.textMuted}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                style={[styles.input, styles.lyricsInput]}
                editable={!submitting}
              />
            </View>

            {progress ? (
              <View style={styles.progressWrap}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>{progress.label}</Text>
                  <Text style={styles.progressPercent}>{progress.percent}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${progress.percent}%` },
                    ]}
                  />
                </View>
              </View>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={submitting}
              style={({ pressed }) => [
                styles.submitBtn,
                submitting && styles.disabledBtn,
                pressed && !submitting && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={theme.colors.background} />
              ) : (
                <>
                  <Ionicons
                    name={
                      editingSong ? 'checkmark-outline' : 'cloud-upload-outline'
                    }
                    size={18}
                    color={theme.colors.background}
                  />
                  <Text style={styles.submitBtnText}>
                    {editingSong ? 'Değişiklikleri Kaydet' : 'Şarkıyı Yükle'}
                  </Text>
                </>
              )}
            </Pressable>
          </View>

          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>
              Mevcut Şarkılar ({songs.length})
            </Text>
            <Pressable
              onPress={() => void handleBackfillColors()}
              disabled={backfillingColors || submitting}
              style={({ pressed }) => [
                styles.backfillBtn,
                (backfillingColors || submitting) && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Mevcut kapaklı şarkıların renklerini hesapla"
            >
              {backfillingColors ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <Ionicons
                  name="color-palette-outline"
                  size={15}
                  color={theme.colors.accent}
                />
              )}
              <Text style={styles.backfillBtnText}>
                {backfillLabel ? `Hesaplanıyor (${backfillLabel})` : 'Renkleri hesapla'}
              </Text>
            </Pressable>
          </View>

          {songsLoading && songs.length === 0 ? (
            <View style={styles.listLoading}>
              <ActivityIndicator color={theme.colors.accent} />
            </View>
          ) : songs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>Henüz yüklenmiş şarkı yok.</Text>
            </View>
          ) : (
            <View style={styles.songList}>
              {songs.map((song) => {
                const isSelected = editingSong?.id === song.id;
                return (
                  <View
                    key={song.id}
                    style={[
                      styles.songRow,
                      isSelected && styles.songRowSelected,
                    ]}
                  >
                    <CoverArt
                      backgroundColor={song.coverBg}
                      accentColor={song.coverAccent}
                      coverUrl={song.coverUrl}
                      icon={song.icon}
                      size={46}
                      borderRadius={10}
                    />
                    <View style={styles.songMeta}>
                      <Text numberOfLines={1} style={styles.songTitle}>
                        {song.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.songSub}>
                        {song.artist}
                        {song.album ? ` · ${song.album}` : ''}
                      </Text>
                    </View>

                    <View style={styles.rowActions}>
                      <Pressable
                        onPress={() => startEditing(song)}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${song.title} düzenle`}
                      >
                        <Ionicons
                          name="create-outline"
                          size={18}
                          color={theme.colors.textPrimary}
                        />
                      </Pressable>

                      <Pressable
                        onPress={() => setDeleteTarget(song)}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          styles.deleteIconBtn,
                          pressed && styles.pressed,
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel={`${song.title} sil`}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={theme.colors.danger}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(deleteTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Şarkıyı Sil</Text>
            <Text style={styles.modalMessage}>
              {deleteTarget
                ? `"${deleteTarget.title}" şarkısı veritabanından ve Storage'daki ses/kapak dosyalarından kalıcı olarak silinecek. Devam etmek istiyor musun?`
                : ''}
            </Text>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setDeleteTarget(null)}
                disabled={deleting}
                style={({ pressed }) => [
                  styles.modalCancelBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.modalCancelText}>Vazgeç</Text>
              </Pressable>

              <Pressable
                onPress={handleConfirmDelete}
                disabled={deleting}
                style={({ pressed }) => [
                  styles.modalDeleteBtn,
                  deleting && styles.disabledBtn,
                  pressed && !deleting && styles.pressed,
                ]}
              >
                {deleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalDeleteText}>Kalıcı Olarak Sil</Text>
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
    paddingVertical: theme.spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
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
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  topSpacer: {
    width: 38,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xl,
    gap: 10,
  },
  deniedTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  deniedText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: 'center',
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
    color: '#FCA5A5',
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
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  cancelEditText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    minHeight: 68,
  },
  pickerBtnSelected: {
    borderColor: 'rgba(34, 197, 94, 0.45)',
    backgroundColor: theme.colors.accentSoft,
  },
  pickerMeta: {
    flex: 1,
  },
  pickerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  pickerSub: {
    marginTop: 2,
    fontSize: 11,
    color: theme.colors.textSecondary,
  },
  coverPickerBtn: {
    width: 68,
    height: 68,
    borderRadius: theme.radius.md,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  coverPreview: {
    width: 68,
    height: 68,
  },
  coverPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  coverPlaceholderText: {
    fontSize: 10,
    color: theme.colors.textSecondary,
  },
  removeCoverBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
  },
  removeCoverText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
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
  lyricsInput: {
    minHeight: 96,
    maxHeight: 180,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  albumCol: {
    flex: 1,
  },
  trackCol: {
    width: 96,
  },
  progressWrap: {
    gap: 6,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  progressPercent: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceElevated,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.accent,
    borderRadius: theme.radius.full,
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 46,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  disabledBtn: {
    opacity: 0.6,
  },
  listHeader: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backfillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.accentSoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  backfillBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  listLoading: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyCard: {
    padding: 20,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  songList: {
    gap: 8,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  songRowSelected: {
    borderColor: 'rgba(34, 197, 94, 0.45)',
  },
  songMeta: {
    flex: 1,
  },
  songTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  songSub: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteIconBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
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
  modalDeleteBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.danger,
    minWidth: 118,
    alignItems: 'center',
  },
  modalDeleteText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.72,
  },
});
}
