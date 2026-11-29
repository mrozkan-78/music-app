import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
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
import { router, useFocusEffect } from 'expo-router';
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
import {
  DbArtistRow,
  buildAdminArtistList,
  filterArtistSuggestions,
  normalizeArtistKey,
} from '../../utils/artists';
import { extractDominantColorFromImageUri } from '../../utils/extractCoverColor';
import {
  findDuplicateSong,
  isAllowedAudioFile,
  parseFilenameFallback,
} from '../../utils/id3';
import {
  materializeEmbeddedCover,
  readId3FromFileUri,
} from '../../utils/readAudioMetadata';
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

type TagFieldKey =
  | 'title'
  | 'artist'
  | 'album'
  | 'trackNumber'
  | 'lyrics'
  | 'cover';

type AdminTab = 'songs' | 'artists';

type UploadMode = 'single' | 'bulk';

type BulkItemStatus = 'idle' | 'uploading' | 'done' | 'error' | 'cancelled';

interface BulkUploadItem {
  id: string;
  audio: PickedAudio;
  title: string;
  artist: string;
  album: string;
  trackNumber: string;
  lyrics: string;
  hasSyncedLyrics: boolean;
  cover: PickedImage | null;
  status: BulkItemStatus;
  progress: number;
  errorMessage: string | null;
}

const MAX_BULK_CONCURRENCY = 2;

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

function makeBulkId(): string {
  return `bulk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getArtistInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'S').toUpperCase();
}

async function ensureArtistRowExists(artistName: string): Promise<void> {
  const clean = artistName.trim();
  if (!clean) return;
  try {
    await supabase
      .from('artists')
      .upsert({ name: clean }, { onConflict: 'name', ignoreDuplicates: true });
  } catch {
    // Non-blocking: song upload already succeeded
  }
}

function AdminArtistThumb({
  imageUrl,
  name,
  theme,
}: {
  imageUrl: string | null;
  name: string;
  theme: AppTheme;
}) {
  const signedUri = useSignedMediaUrl(imageUrl);
  if (signedUri) {
    return (
      <Image
        source={{ uri: signedUri }}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: theme.colors.borderSubtle,
        }}
      />
    );
  }
  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: theme.colors.accentSoft,
        borderWidth: 1,
        borderColor: 'rgba(34, 197, 94, 0.3)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          fontSize: 15,
          fontWeight: '700',
          color: theme.colors.accent,
        }}
      >
        {getArtistInitials(name)}
      </Text>
    </View>
  );
}

export default function AdminMusicScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, isAdmin, isLoading: authLoading } = useAuth();
  const { songs, songsLoading, refreshSongs } = usePlayer();

  const [adminTab, setAdminTab] = useState<AdminTab>('songs');
  const [uploadMode, setUploadMode] = useState<UploadMode>('single');

  // Artists management state
  const [dbArtists, setDbArtists] = useState<DbArtistRow[]>([]);
  const [artistsLoading, setArtistsLoading] = useState(false);
  const [artistSearch, setArtistSearch] = useState('');
  const [onlyMissingArtists, setOnlyMissingArtists] = useState(false);

  // Single upload / edit state
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [trackNumber, setTrackNumber] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [pickedAudio, setPickedAudio] = useState<PickedAudio | null>(null);
  const [pickedCover, setPickedCover] = useState<PickedImage | null>(null);
  const [removeExistingCover, setRemoveExistingCover] = useState(false);
  const [tagFields, setTagFields] = useState<
    Partial<Record<TagFieldKey, boolean>>
  >({});
  const [readingSingleTags, setReadingSingleTags] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Bulk upload state
  const [bulkItems, setBulkItems] = useState<BulkUploadItem[]>([]);
  const [readingBulkTags, setReadingBulkTags] = useState(false);
  const [bulkRunning, setBulkRunning] = useState(false);
  const bulkCancelRef = useRef(false);
  const bulkItemsRef = useRef<BulkUploadItem[]>([]);
  bulkItemsRef.current = bulkItems;

  // Catalog management state
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [backfillingColors, setBackfillingColors] = useState(false);
  const [backfillLabel, setBackfillLabel] = useState<string | null>(null);

  // Always call hooks unconditionally before any early returns
  const resolvedExistingCoverUri = useSignedMediaUrl(
    editingSong && !removeExistingCover ? editingSong.coverUrl : null
  );

  const isAnyUploadActive = submitting || bulkRunning;

  const singleDuplicate = useMemo(
    () => findDuplicateSong(title, artist, songs, editingSong?.id ?? null),
    [title, artist, songs, editingSong?.id]
  );

  const handleBackPress = useCallback(() => {
    if (!isAnyUploadActive) {
      router.back();
      return;
    }

    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined'
          ? window.confirm(
              'Yükleme devam ediyor. Şimdi çıkarsan devam eden yüklemeler iptal edilecek. Çıkmak istiyor musun?'
            )
          : true;
      if (confirmed) {
        bulkCancelRef.current = true;
        router.back();
      }
      return;
    }

    Alert.alert(
      'Yükleme Devam Ediyor',
      'Yükleme bitmeden çıkarsan devam eden dosyalar yarıda kalabilir. Çıkmak istiyor musun?',
      [
        { text: 'Kal', style: 'cancel' },
        {
          text: 'Çık',
          style: 'destructive',
          onPress: () => {
            bulkCancelRef.current = true;
            router.back();
          },
        },
      ]
    );
  }, [isAnyUploadActive]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isAnyUploadActive) {
        handleBackPress();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [isAnyUploadActive, handleBackPress]);

  const clearTagBadge = useCallback((field: TagFieldKey) => {
    setTagFields((prev) => (prev[field] ? { ...prev, [field]: false } : prev));
  }, []);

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
    setTagFields({});
    setProgress(null);
  }, []);

  const startEditing = useCallback((song: Song) => {
    setFeedback(null);
    setUploadMode('single');
    setEditingSong(song);
    setTitle(song.title);
    setArtist(song.artist);
    setAlbum(song.album ?? '');
    setTrackNumber(song.trackNumber !== null ? String(song.trackNumber) : '');
    setLyrics(song.lyrics ?? '');
    setPickedAudio(null);
    setPickedCover(null);
    setRemoveExistingCover(false);
    setTagFields({});
    setProgress(null);
  }, []);

  const loadDbArtists = useCallback(async () => {
    setArtistsLoading(true);
    try {
      const { data } = await supabase
        .from('artists')
        .select('id, name, image_url, bio, dominant_color, created_at')
        .order('name', { ascending: true });
      if (data) {
        setDbArtists(data as DbArtistRow[]);
      }
    } finally {
      setArtistsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isAdmin) {
        void loadDbArtists();
      }
    }, [isAdmin, loadDbArtists])
  );

  const adminArtists = useMemo(
    () => buildAdminArtistList(songs, dbArtists),
    [songs, dbArtists]
  );

  const allArtistNames = useMemo(
    () => adminArtists.map((a) => a.name),
    [adminArtists]
  );

  const missingArtistsCount = useMemo(
    () => adminArtists.filter((a) => a.isMissingInfo).length,
    [adminArtists]
  );

  const filteredAdminArtists = useMemo(() => {
    const q = normalizeArtistKey(artistSearch);
    return adminArtists.filter((a) => {
      if (onlyMissingArtists && !a.isMissingInfo) return false;
      if (q && !a.normalizedKey.includes(q)) return false;
      return true;
    });
  }, [adminArtists, artistSearch, onlyMissingArtists]);

  const singleArtistSuggestions = useMemo(
    () => filterArtistSuggestions(artist, allArtistNames, 5),
    [artist, allArtistNames]
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshSongs(), loadDbArtists()]);
    setRefreshing(false);
  }, [refreshSongs, loadDbArtists]);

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
      const fileName = asset.name || 'parca.mp3';
      const validation = isAllowedAudioFile(
        fileName,
        asset.mimeType,
        asset.size
      );
      if (!validation.ok) {
        setFeedback({ type: 'error', text: validation.reason });
        return;
      }

      setPickedAudio({
        uri: asset.uri,
        name: fileName,
        mimeType: asset.mimeType || 'audio/mpeg',
        size: asset.size,
      });

      setReadingSingleTags(true);
      try {
        const tag = await readId3FromFileUri(asset.uri);
        const fallback = parseFilenameFallback(fileName);
        const nextBadges: Partial<Record<TagFieldKey, boolean>> = {};

        const resolvedTitle = tag.title || fallback.title;
        if (resolvedTitle) {
          setTitle(resolvedTitle);
          if (tag.title) nextBadges.title = true;
        }

        const resolvedArtist = tag.artist || fallback.artist;
        if (resolvedArtist) {
          setArtist(resolvedArtist);
          if (tag.artist) nextBadges.artist = true;
        }

        if (tag.album) {
          setAlbum(tag.album);
          nextBadges.album = true;
        }

        const resolvedTrack = tag.trackNumber ?? fallback.trackNumber;
        if (resolvedTrack !== null) {
          setTrackNumber(String(resolvedTrack));
          if (tag.trackNumber !== null) nextBadges.trackNumber = true;
        }

        if (tag.lyrics) {
          setLyrics(tag.lyrics);
          nextBadges.lyrics = true;
        }

        if (tag.cover) {
          const materialized = await materializeEmbeddedCover(tag.cover);
          if (materialized) {
            setPickedCover(materialized);
            setRemoveExistingCover(false);
            nextBadges.cover = true;
          }
        }

        setTagFields(nextBadges);
      } finally {
        setReadingSingleTags(false);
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
      clearTagBadge('cover');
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

    if (pickedAudio) {
      const validation = isAllowedAudioFile(
        pickedAudio.name,
        pickedAudio.mimeType,
        pickedAudio.size
      );
      if (!validation.ok) {
        setFeedback({ type: 'error', text: validation.reason });
        return;
      }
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

        await ensureArtistRowExists(cleanArtist);
        setProgress({ percent: 100, label: 'Güncellendi!' });
        await Promise.all([refreshSongs(), loadDbArtists()]);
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

        await ensureArtistRowExists(cleanArtist);
        setProgress({ percent: 100, label: 'Yükleme tamamlandı!' });
        await Promise.all([refreshSongs(), loadDbArtists()]);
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

  // --- Bulk upload handlers ---

  const updateBulkItem = useCallback(
    (id: string, patch: Partial<BulkUploadItem>) => {
      setBulkItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );
    },
    []
  );

  const removeBulkItem = useCallback((id: string) => {
    setBulkItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handlePickBulkAudio = async () => {
    setFeedback(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/mpeg', 'audio/*'],
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.canceled || !result.assets?.length) return;

      setReadingBulkTags(true);
      const skipped: string[] = [];
      const added: BulkUploadItem[] = [];

      try {
        for (const asset of result.assets) {
          const fileName = asset.name || 'parca.mp3';
          const validation = isAllowedAudioFile(
            fileName,
            asset.mimeType,
            asset.size
          );
          if (!validation.ok) {
            skipped.push(`${fileName}: ${validation.reason}`);
            continue;
          }

          const tag = await readId3FromFileUri(asset.uri);
          const fallback = parseFilenameFallback(fileName);
          const cover = tag.cover
            ? await materializeEmbeddedCover(tag.cover)
            : null;
          const trackNo = tag.trackNumber ?? fallback.trackNumber;

          added.push({
            id: makeBulkId(),
            audio: {
              uri: asset.uri,
              name: fileName,
              mimeType: asset.mimeType || 'audio/mpeg',
              size: asset.size,
            },
            title: tag.title || fallback.title || '',
            artist: tag.artist || fallback.artist || '',
            album: tag.album || '',
            trackNumber: trackNo !== null ? String(trackNo) : '',
            lyrics: tag.lyrics || '',
            hasSyncedLyrics: Boolean(tag.syncedLyrics),
            cover,
            status: 'idle',
            progress: 0,
            errorMessage: null,
          });
        }

        if (added.length > 0) {
          setBulkItems((prev) => [...prev, ...added]);
        }

        if (skipped.length > 0) {
          setFeedback({
            type: 'error',
            text: `${skipped.length} dosya atlandı: ${skipped.slice(0, 2).join(' · ')}`,
          });
        }
      } finally {
        setReadingBulkTags(false);
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Dosyalar seçilemedi. Lütfen tekrar dene.',
      });
    }
  };

  const uploadSingleBulkItem = useCallback(
    async (itemId: string): Promise<'done' | 'error' | 'cancelled'> => {
      const item = bulkItemsRef.current.find((i) => i.id === itemId);
      if (!item) return 'cancelled';

      if (bulkCancelRef.current) {
        updateBulkItem(itemId, { status: 'cancelled', progress: 0 });
        return 'cancelled';
      }

      const cleanTitle = item.title.trim();
      const cleanArtist = item.artist.trim();
      const cleanAlbum = item.album.trim() || null;
      const cleanLyrics = item.lyrics.trim() || null;

      if (!cleanTitle || !cleanArtist) {
        updateBulkItem(itemId, {
          status: 'error',
          progress: 0,
          errorMessage: 'Başlık ve sanatçı zorunludur.',
        });
        return 'error';
      }

      let parsedTrackNumber: number | null = null;
      if (item.trackNumber.trim()) {
        const n = Number.parseInt(item.trackNumber.trim(), 10);
        if (Number.isFinite(n) && n > 0) {
          parsedTrackNumber = n;
        }
      }

      const validation = isAllowedAudioFile(
        item.audio.name,
        item.audio.mimeType,
        item.audio.size
      );
      if (!validation.ok) {
        updateBulkItem(itemId, {
          status: 'error',
          progress: 0,
          errorMessage: validation.reason,
        });
        return 'error';
      }

      const uploadedPaths: string[] = [];
      updateBulkItem(itemId, {
        status: 'uploading',
        progress: 10,
        errorMessage: null,
      });

      try {
        const audioBuffer = await readUriAsArrayBuffer(item.audio.uri);
        if (bulkCancelRef.current) throw new Error('CANCELLED');

        const audioPath = buildUniqueStoragePath(
          'audio',
          item.audio.name,
          'mp3'
        );
        updateBulkItem(itemId, { progress: 35 });

        const { error: audioUploadError } = await supabase.storage
          .from('songs')
          .upload(audioPath, audioBuffer, {
            contentType: item.audio.mimeType || 'audio/mpeg',
            upsert: false,
          });

        if (audioUploadError) {
          throw new Error(
            audioUploadError.message || 'Ses dosyası yüklenemedi.'
          );
        }
        uploadedPaths.push(audioPath);

        if (bulkCancelRef.current) throw new Error('CANCELLED');

        let coverPath: string | null = null;
        let dominantColor: string | null = null;

        if (item.cover) {
          updateBulkItem(itemId, { progress: 62 });
          const coverBuffer = await readUriAsArrayBuffer(item.cover.uri);
          const fallbackExt = item.cover.mimeType.includes('png')
            ? 'png'
            : item.cover.mimeType.includes('webp')
              ? 'webp'
              : 'jpg';
          const candidateCoverPath = buildUniqueStoragePath(
            'covers',
            item.cover.name,
            fallbackExt
          );

          const { error: coverUploadError } = await supabase.storage
            .from('songs')
            .upload(candidateCoverPath, coverBuffer, {
              contentType: item.cover.mimeType || 'image/jpeg',
              upsert: false,
            });

          if (coverUploadError) {
            throw new Error(
              coverUploadError.message || 'Kapak görseli yüklenemedi.'
            );
          }

          uploadedPaths.push(candidateCoverPath);
          coverPath = candidateCoverPath;

          updateBulkItem(itemId, { progress: 76 });
          dominantColor = await extractDominantColorFromImageUri(
            item.cover.uri
          );
        }

        if (bulkCancelRef.current) throw new Error('CANCELLED');

        updateBulkItem(itemId, { progress: 88 });
        const { error: insertError } = await supabase.from('songs').insert({
          title: cleanTitle,
          artist: cleanArtist,
          album: cleanAlbum,
          track_number: parsedTrackNumber,
          lyrics: cleanLyrics,
          audio_url: audioPath,
          cover_url: coverPath,
          dominant_color: dominantColor,
        });

        if (insertError) {
          throw new Error(insertError.message || 'Veritabanına kaydedilemedi.');
        }

        await ensureArtistRowExists(cleanArtist);
        updateBulkItem(itemId, {
          status: 'done',
          progress: 100,
          errorMessage: null,
        });
        return 'done';
      } catch (err) {
        // Always clean up Storage files if DB insert failed or upload was cancelled
        if (uploadedPaths.length > 0) {
          await supabase.storage.from('songs').remove(uploadedPaths);
        }
        if (err instanceof Error && err.message === 'CANCELLED') {
          updateBulkItem(itemId, {
            status: 'cancelled',
            progress: 0,
            errorMessage: null,
          });
          return 'cancelled';
        }
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Yükleme başarısız.';
        updateBulkItem(itemId, {
          status: 'error',
          progress: 0,
          errorMessage: message,
        });
        return 'error';
      }
    },
    [updateBulkItem]
  );

  const handleStartBulkUpload = useCallback(async () => {
    if (bulkRunning) return;
    const pendingIds = bulkItemsRef.current
      .filter(
        (i) =>
          i.status === 'idle' ||
          i.status === 'error' ||
          i.status === 'cancelled'
      )
      .map((i) => i.id);

    if (pendingIds.length === 0) return;

    setFeedback(null);
    bulkCancelRef.current = false;
    setBulkRunning(true);

    let cursor = 0;
    let doneCount = 0;
    let errorCount = 0;
    let cancelledCount = 0;

    const worker = async () => {
      while (cursor < pendingIds.length) {
        const nextId = pendingIds[cursor++];
        if (bulkCancelRef.current) {
          updateBulkItem(nextId, { status: 'cancelled', progress: 0 });
          cancelledCount += 1;
          continue;
        }
        const outcome = await uploadSingleBulkItem(nextId);
        if (outcome === 'done') doneCount += 1;
        else if (outcome === 'error') errorCount += 1;
        else cancelledCount += 1;
      }
    };

    try {
      const workerCount = Math.min(MAX_BULK_CONCURRENCY, pendingIds.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));

      if (doneCount > 0) {
        await Promise.all([refreshSongs(), loadDbArtists()]);
      }

      if (bulkCancelRef.current) {
        setFeedback({
          type: 'error',
          text: `Toplu yükleme iptal edildi. ${doneCount} yüklendi, ${cancelledCount} iptal edildi.`,
        });
      } else if (errorCount > 0) {
        setFeedback({
          type: 'error',
          text: `${doneCount} şarkı yüklendi, ${errorCount} şarkı başarısız oldu. Hatalı satırları tekrar deneyebilirsin.`,
        });
      } else if (doneCount > 0) {
        setFeedback({
          type: 'success',
          text: `${doneCount} şarkı başarıyla yüklendi.`,
        });
      }
    } finally {
      setBulkRunning(false);
    }
  }, [bulkRunning, refreshSongs, updateBulkItem, uploadSingleBulkItem]);

  const handleRetryBulkItem = useCallback(
    async (itemId: string) => {
      if (bulkRunning) return;
      setFeedback(null);
      bulkCancelRef.current = false;
      setBulkRunning(true);
      try {
        const outcome = await uploadSingleBulkItem(itemId);
        if (outcome === 'done') {
          await refreshSongs();
          setFeedback({ type: 'success', text: 'Şarkı başarıyla yüklendi.' });
        }
      } finally {
        setBulkRunning(false);
      }
    },
    [bulkRunning, refreshSongs, uploadSingleBulkItem]
  );

  const handleCancelBulk = useCallback(() => {
    bulkCancelRef.current = true;
  }, []);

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

  const activeCoverPreviewUri = pickedCover
    ? pickedCover.uri
    : resolvedExistingCoverUri;

  const bulkTotal = bulkItems.length;
  const bulkDone = bulkItems.filter((i) => i.status === 'done').length;
  const bulkPendingCount = bulkItems.filter(
    (i) =>
      i.status === 'idle' || i.status === 'error' || i.status === 'cancelled'
  ).length;
  const bulkOverallPercent =
    bulkTotal > 0
      ? Math.round(
          bulkItems.reduce(
            (sum, i) => sum + (i.status === 'done' ? 100 : i.progress),
            0
          ) / bulkTotal
        )
      : 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={handleBackPress}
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

          <View style={styles.mainTabs}>
            <Pressable
              onPress={() => setAdminTab('songs')}
              disabled={isAnyUploadActive}
              style={[
                styles.mainTab,
                adminTab === 'songs' && styles.mainTabActive,
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: adminTab === 'songs' }}
            >
              <Ionicons
                name="musical-notes-outline"
                size={16}
                color={
                  adminTab === 'songs'
                    ? theme.colors.accent
                    : theme.colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.mainTabText,
                  adminTab === 'songs' && styles.mainTabTextActive,
                ]}
              >
                Şarkılar ({songs.length})
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setAdminTab('artists');
                void loadDbArtists();
              }}
              disabled={isAnyUploadActive}
              style={[
                styles.mainTab,
                adminTab === 'artists' && styles.mainTabActive,
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected: adminTab === 'artists' }}
            >
              <Ionicons
                name="people-outline"
                size={16}
                color={
                  adminTab === 'artists'
                    ? theme.colors.accent
                    : theme.colors.textSecondary
                }
              />
              <Text
                style={[
                  styles.mainTabText,
                  adminTab === 'artists' && styles.mainTabTextActive,
                ]}
              >
                Sanatçılar ({adminArtists.length})
              </Text>
            </Pressable>
          </View>

          {adminTab === 'artists' ? (
            <View style={styles.card}>
              <View style={styles.artistFilterRow}>
                <View style={styles.artistSearchBox}>
                  <Ionicons
                    name="search-outline"
                    size={16}
                    color={theme.colors.textMuted}
                  />
                  <TextInput
                    value={artistSearch}
                    onChangeText={setArtistSearch}
                    placeholder="Sanatçı ara..."
                    placeholderTextColor={theme.colors.textMuted}
                    style={styles.artistSearchInput}
                  />
                  {artistSearch ? (
                    <Pressable
                      onPress={() => setArtistSearch('')}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Aramayı temizle"
                    >
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color={theme.colors.textMuted}
                      />
                    </Pressable>
                  ) : null}
                </View>

                <Pressable
                  onPress={() => setOnlyMissingArtists((prev) => !prev)}
                  style={({ pressed }) => [
                    styles.filterChip,
                    onlyMissingArtists && styles.filterChipActive,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: onlyMissingArtists }}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      onlyMissingArtists && styles.filterChipTextActive,
                    ]}
                  >
                    Eksik olanlar ({missingArtistsCount})
                  </Text>
                </Pressable>
              </View>

              {artistsLoading && adminArtists.length === 0 ? (
                <View style={styles.listLoading}>
                  <ActivityIndicator color={theme.colors.accent} />
                </View>
              ) : filteredAdminArtists.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyText}>
                    {onlyMissingArtists
                      ? 'Eksik bilgili sanatçı bulunmuyor.'
                      : 'Eşleşen sanatçı bulunamadı.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.songList}>
                  {filteredAdminArtists.map((item) => (
                    <Pressable
                      key={item.name}
                      onPress={() =>
                        router.push({
                          pathname: '/admin/artist',
                          params: { name: item.name },
                        })
                      }
                      style={({ pressed }) => [
                        styles.artistRow,
                        pressed && styles.pressed,
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${item.name} sanatçısını düzenle`}
                    >
                      <AdminArtistThumb
                        imageUrl={item.imageUrl}
                        name={item.name}
                        theme={theme}
                      />
                      <View style={styles.songMeta}>
                        <Text numberOfLines={1} style={styles.songTitle}>
                          {item.name}
                        </Text>
                        <Text style={styles.songSub}>
                          {item.songCount} şarkı
                        </Text>
                        {item.isMissingInfo || item.isPossibleDuplicate ? (
                          <View style={styles.artistBadgesRow}>
                            {item.isMissingInfo ? (
                              <View style={styles.miniBadgeMuted}>
                                <Text style={styles.miniBadgeMutedText}>
                                  Eksik bilgi
                                </Text>
                              </View>
                            ) : null}
                            {item.isPossibleDuplicate ? (
                              <View style={styles.miniBadgeWarn}>
                                <Text style={styles.miniBadgeWarnText}>
                                  Olası kopya
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={theme.colors.textMuted}
                      />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ) : (
            <>
          {!editingSong ? (
            <View style={styles.modeTabs}>
              <Pressable
                onPress={() => setUploadMode('single')}
                disabled={isAnyUploadActive}
                style={[
                  styles.modeTab,
                  uploadMode === 'single' && styles.modeTabActive,
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: uploadMode === 'single' }}
              >
                <Ionicons
                  name="musical-note-outline"
                  size={15}
                  color={
                    uploadMode === 'single'
                      ? theme.colors.background
                      : theme.colors.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.modeTabText,
                    uploadMode === 'single' && styles.modeTabTextActive,
                  ]}
                >
                  Tekli Yükle
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setUploadMode('bulk')}
                disabled={isAnyUploadActive}
                style={[
                  styles.modeTab,
                  uploadMode === 'bulk' && styles.modeTabActive,
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: uploadMode === 'bulk' }}
              >
                <Ionicons
                  name="albums-outline"
                  size={15}
                  color={
                    uploadMode === 'bulk'
                      ? theme.colors.background
                      : theme.colors.textSecondary
                  }
                />
                <Text
                  style={[
                    styles.modeTabText,
                    uploadMode === 'bulk' && styles.modeTabTextActive,
                  ]}
                >
                  Toplu Yükle{bulkTotal > 0 ? ` (${bulkTotal})` : ''}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {uploadMode === 'single' || editingSong ? (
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
                  disabled={submitting || readingSingleTags}
                  style={({ pressed }) => [
                    styles.pickerBtn,
                    pickedAudio && styles.pickerBtnSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  {readingSingleTags ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.accent}
                    />
                  ) : (
                    <Ionicons
                      name="musical-notes-outline"
                      size={20}
                      color={
                        pickedAudio
                          ? theme.colors.accent
                          : theme.colors.textPrimary
                      }
                    />
                  )}
                  <View style={styles.pickerMeta}>
                    <Text numberOfLines={1} style={styles.pickerTitle}>
                      {readingSingleTags
                        ? 'ID3 etiketleri okunuyor...'
                        : pickedAudio
                          ? pickedAudio.name
                          : editingSong
                            ? 'Ses dosyasını değiştir (isteğe bağlı)'
                            : 'MP3 / Ses Dosyası Seç *'}
                    </Text>
                    <Text style={styles.pickerSub}>
                      {pickedAudio
                        ? `${formatFileSize(pickedAudio.size) || 'Seçildi'} · En fazla 50 MB`
                        : editingSong
                          ? 'Mevcut ses dosyası korunur'
                          : 'Etiketler otomatik okunur (en fazla 50 MB)'}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={handlePickCover}
                  disabled={submitting || readingSingleTags}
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
                <View style={styles.coverMetaRow}>
                  <Pressable
                    onPress={() => {
                      setPickedCover(null);
                      clearTagBadge('cover');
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
                    <Text style={styles.removeCoverText}>
                      Kapak görselini kaldır
                    </Text>
                  </Pressable>
                  {tagFields.cover ? (
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagBadgeText}>Etiketten</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {singleDuplicate ? (
                <View style={styles.duplicateBanner}>
                  <Ionicons
                    name="warning-outline"
                    size={16}
                    color={theme.isDark ? '#FBBF24' : '#B45309'}
                  />
                  <Text style={styles.duplicateText}>
                    Aynı başlık ve sanatçı katalogda zaten var:{' '}
                    {singleDuplicate.artist} – {singleDuplicate.title}
                  </Text>
                </View>
              ) : null}

              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Başlık *</Text>
                  {tagFields.title ? (
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagBadgeText}>Etiketten</Text>
                    </View>
                  ) : null}
                </View>
                <TextInput
                  value={title}
                  onChangeText={(val) => {
                    setTitle(val);
                    clearTagBadge('title');
                  }}
                  placeholder="Örn: Gece Yolculuğu"
                  placeholderTextColor={theme.colors.textMuted}
                  style={styles.input}
                  editable={!submitting}
                />
              </View>

              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Sanatçı *</Text>
                  {tagFields.artist ? (
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagBadgeText}>Etiketten</Text>
                    </View>
                  ) : null}
                </View>
                <TextInput
                  value={artist}
                  onChangeText={(val) => {
                    setArtist(val);
                    clearTagBadge('artist');
                  }}
                  placeholder="Örn: Sanatçı Adı"
                  placeholderTextColor={theme.colors.textMuted}
                  style={styles.input}
                  editable={!submitting}
                />
                {!submitting && singleArtistSuggestions.length > 0 ? (
                  <View style={styles.suggestionsWrap}>
                    {singleArtistSuggestions.map((suggested) => (
                      <Pressable
                        key={suggested}
                        onPress={() => {
                          setArtist(suggested);
                          clearTagBadge('artist');
                        }}
                        style={({ pressed }) => [
                          styles.suggestionChip,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={styles.suggestionChipText}>
                          {suggested}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={styles.twoCol}>
                <View style={[styles.field, styles.albumCol]}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Albüm</Text>
                    {tagFields.album ? (
                      <View style={styles.tagBadge}>
                        <Text style={styles.tagBadgeText}>Etiketten</Text>
                      </View>
                    ) : null}
                  </View>
                  <TextInput
                    value={album}
                    onChangeText={(val) => {
                      setAlbum(val);
                      clearTagBadge('album');
                    }}
                    placeholder="İsteğe bağlı"
                    placeholderTextColor={theme.colors.textMuted}
                    style={styles.input}
                    editable={!submitting}
                  />
                </View>

                <View style={[styles.field, styles.trackCol]}>
                  <View style={styles.labelRow}>
                    <Text style={styles.label}>Parça No</Text>
                    {tagFields.trackNumber ? (
                      <View style={styles.tagBadge}>
                        <Text style={styles.tagBadgeText}>ID3</Text>
                      </View>
                    ) : null}
                  </View>
                  <TextInput
                    value={trackNumber}
                    onChangeText={(val) => {
                      setTrackNumber(val);
                      clearTagBadge('trackNumber');
                    }}
                    placeholder="1"
                    placeholderTextColor={theme.colors.textMuted}
                    keyboardType="number-pad"
                    style={styles.input}
                    editable={!submitting}
                  />
                </View>
              </View>

              <View style={styles.field}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>
                    Şarkı Sözleri (LRC veya düz metin)
                  </Text>
                  {tagFields.lyrics ? (
                    <View style={styles.tagBadge}>
                      <Text style={styles.tagBadgeText}>Etiketten</Text>
                    </View>
                  ) : null}
                </View>
                <TextInput
                  value={lyrics}
                  onChangeText={(val) => {
                    setLyrics(val);
                    clearTagBadge('lyrics');
                  }}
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
                    <Text style={styles.progressPercent}>
                      {progress.percent}%
                    </Text>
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
                disabled={submitting || readingSingleTags}
                style={({ pressed }) => [
                  styles.submitBtn,
                  (submitting || readingSingleTags) && styles.disabledBtn,
                  pressed && !submitting && styles.pressed,
                ]}
              >
                {submitting ? (
                  <ActivityIndicator
                    size="small"
                    color={theme.colors.background}
                  />
                ) : (
                  <>
                    <Ionicons
                      name={
                        editingSong
                          ? 'checkmark-outline'
                          : 'cloud-upload-outline'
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
          ) : (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.sectionTitle}>Toplu Müzik Yükleme</Text>
                {bulkDone > 0 && !bulkRunning ? (
                  <Pressable
                    onPress={() =>
                      setBulkItems((prev) =>
                        prev.filter((i) => i.status !== 'done')
                      )
                    }
                    style={({ pressed }) => pressed && styles.pressed}
                  >
                    <Text style={styles.cancelEditText}>
                      Tamamlananları temizle
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={handlePickBulkAudio}
                disabled={bulkRunning || readingBulkTags}
                style={({ pressed }) => [
                  styles.pickerBtn,
                  (bulkRunning || readingBulkTags) && styles.disabledBtn,
                  pressed && styles.pressed,
                ]}
              >
                {readingBulkTags ? (
                  <ActivityIndicator size="small" color={theme.colors.accent} />
                ) : (
                  <Ionicons
                    name="folder-open-outline"
                    size={20}
                    color={theme.colors.accent}
                  />
                )}
                <View style={styles.pickerMeta}>
                  <Text style={styles.pickerTitle}>
                    {readingBulkTags
                      ? 'Etiketler ve kapaklar okunuyor...'
                      : 'Birden Fazla Ses Dosyası Seç'}
                  </Text>
                  <Text style={styles.pickerSub}>
                    ID3 etiketleri otomatik okunur · Aynı anda en fazla 2 yükleme · Maks. 50 MB/dosya
                  </Text>
                </View>
              </Pressable>

              {bulkTotal > 0 ? (
                <View style={styles.progressWrap}>
                  <View style={styles.progressHeader}>
                    <Text style={styles.progressLabel}>
                      Genel İlerleme: {bulkDone} / {bulkTotal} tamamlandı
                    </Text>
                    <Text style={styles.progressPercent}>
                      {bulkOverallPercent}%
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${bulkOverallPercent}%` },
                      ]}
                    />
                  </View>
                </View>
              ) : null}

              {bulkItems.length > 0 ? (
                <View style={styles.bulkList}>
                  {bulkItems.map((item) => {
                    const isLocked =
                      item.status === 'uploading' || item.status === 'done';
                    const isDup = Boolean(
                      findDuplicateSong(item.title, item.artist, songs)
                    );
                    return (
                      <View key={item.id} style={styles.bulkRowCard}>
                        <View style={styles.bulkRowTop}>
                          {item.cover ? (
                            <Image
                              source={{ uri: item.cover.uri }}
                              style={styles.bulkThumb}
                            />
                          ) : (
                            <View style={styles.bulkThumbPlaceholder}>
                              <Ionicons
                                name="musical-note"
                                size={20}
                                color={theme.colors.textMuted}
                              />
                            </View>
                          )}

                          <View style={styles.bulkMetaCol}>
                            <Text
                              numberOfLines={1}
                              style={styles.bulkFileName}
                            >
                              {item.audio.name}
                              {item.audio.size
                                ? ` · ${formatFileSize(item.audio.size)}`
                                : ''}
                            </Text>
                            <View style={styles.bulkBadgesRow}>
                              <View
                                style={[
                                  styles.miniBadge,
                                  item.lyrics
                                    ? styles.miniBadgeAccent
                                    : styles.miniBadgeMuted,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.miniBadgeText,
                                    item.lyrics
                                      ? styles.miniBadgeAccentText
                                      : styles.miniBadgeMutedText,
                                  ]}
                                >
                                  {item.hasSyncedLyrics
                                    ? 'LRC söz'
                                    : item.lyrics
                                      ? 'Söz var'
                                      : 'Söz yok'}
                                </Text>
                              </View>
                              {isDup ? (
                                <View style={styles.miniBadgeWarn}>
                                  <Text style={styles.miniBadgeWarnText}>
                                    Kopya
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          </View>

                          {item.status !== 'uploading' ? (
                            <Pressable
                              onPress={() => removeBulkItem(item.id)}
                              hitSlop={8}
                              style={({ pressed }) => [
                                styles.bulkRemoveBtn,
                                pressed && styles.pressed,
                              ]}
                              accessibilityRole="button"
                              accessibilityLabel={`${item.audio.name} listeden çıkar`}
                            >
                              <Ionicons
                                name="close"
                                size={16}
                                color={theme.colors.textSecondary}
                              />
                            </Pressable>
                          ) : null}
                        </View>

                        <View style={styles.bulkInputs}>
                          <TextInput
                            value={item.title}
                            onChangeText={(val) =>
                              updateBulkItem(item.id, { title: val })
                            }
                            placeholder="Başlık *"
                            placeholderTextColor={theme.colors.textMuted}
                            style={styles.bulkInput}
                            editable={!isLocked}
                          />
                          <View style={styles.twoCol}>
                            <TextInput
                              value={item.artist}
                              onChangeText={(val) =>
                                updateBulkItem(item.id, { artist: val })
                              }
                              placeholder="Sanatçı *"
                              placeholderTextColor={theme.colors.textMuted}
                              style={[styles.bulkInput, styles.flex]}
                              editable={!isLocked}
                            />
                            <TextInput
                              value={item.album}
                              onChangeText={(val) =>
                                updateBulkItem(item.id, { album: val })
                              }
                              placeholder="Albüm"
                              placeholderTextColor={theme.colors.textMuted}
                              style={[styles.bulkInput, styles.flex]}
                              editable={!isLocked}
                            />
                          </View>
                          {!isLocked
                            ? (() => {
                                const bulkSuggestions = filterArtistSuggestions(
                                  item.artist,
                                  allArtistNames,
                                  4
                                );
                                if (bulkSuggestions.length === 0) return null;
                                return (
                                  <View style={styles.suggestionsWrap}>
                                    {bulkSuggestions.map((suggested) => (
                                      <Pressable
                                        key={suggested}
                                        onPress={() =>
                                          updateBulkItem(item.id, {
                                            artist: suggested,
                                          })
                                        }
                                        style={({ pressed }) => [
                                          styles.suggestionChip,
                                          pressed && styles.pressed,
                                        ]}
                                      >
                                        <Text style={styles.suggestionChipText}>
                                          {suggested}
                                        </Text>
                                      </Pressable>
                                    ))}
                                  </View>
                                );
                              })()
                            : null}
                        </View>

                        <View style={styles.bulkStatusRow}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.bulkStatusText,
                              item.status === 'done' && styles.bulkStatusDone,
                              item.status === 'error' && styles.bulkStatusError,
                            ]}
                          >
                            {item.status === 'idle'
                              ? 'Bekliyor'
                              : item.status === 'uploading'
                                ? `Yükleniyor %${item.progress}`
                                : item.status === 'done'
                                  ? 'Tamamlandı'
                                  : item.status === 'cancelled'
                                    ? 'İptal edildi'
                                    : `Hata: ${item.errorMessage || 'Başarısız'}`}
                          </Text>

                          {(item.status === 'error' ||
                            item.status === 'cancelled') &&
                          !bulkRunning ? (
                            <Pressable
                              onPress={() => void handleRetryBulkItem(item.id)}
                              style={({ pressed }) => [
                                styles.retryBtn,
                                pressed && styles.pressed,
                              ]}
                            >
                              <Ionicons
                                name="refresh"
                                size={13}
                                color={theme.colors.accent}
                              />
                              <Text style={styles.retryBtnText}>
                                Tekrar dene
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>

                        {item.status === 'uploading' ||
                        item.status === 'done' ? (
                          <View style={styles.progressTrack}>
                            <View
                              style={[
                                styles.progressFill,
                                { width: `${item.progress}%` },
                              ]}
                            />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.bulkEmptyHint}>
                  Henüz dosya eklenmedi. Seçtiğin MP3 dosyalarının kapak, söz ve etiket bilgileri burada düzenlenebilir olarak listelenir.
                </Text>
              )}

              {bulkItems.length > 0 ? (
                <View style={styles.bulkActionsRow}>
                  {bulkRunning ? (
                    <Pressable
                      onPress={handleCancelBulk}
                      style={({ pressed }) => [
                        styles.bulkCancelBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Ionicons
                        name="stop-circle-outline"
                        size={18}
                        color={theme.colors.danger}
                      />
                      <Text style={styles.bulkCancelBtnText}>İptal Et</Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    onPress={() => void handleStartBulkUpload()}
                    disabled={bulkRunning || bulkPendingCount === 0}
                    style={({ pressed }) => [
                      styles.submitBtn,
                      styles.flex,
                      (bulkRunning || bulkPendingCount === 0) &&
                        styles.disabledBtn,
                      pressed && !bulkRunning && styles.pressed,
                    ]}
                  >
                    {bulkRunning ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.colors.background}
                      />
                    ) : (
                      <>
                        <Ionicons
                          name="cloud-upload-outline"
                          size={18}
                          color={theme.colors.background}
                        />
                        <Text style={styles.submitBtnText}>
                          Hepsini Yükle ({bulkPendingCount})
                        </Text>
                      </>
                    )}
                  </Pressable>
                </View>
              ) : null}
            </View>
          )}

          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>
              Mevcut Şarkılar ({songs.length})
            </Text>
            <Pressable
              onPress={() => void handleBackfillColors()}
              disabled={backfillingColors || isAnyUploadActive}
              style={({ pressed }) => [
                styles.backfillBtn,
                (backfillingColors || isAnyUploadActive) && styles.disabledBtn,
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
                {backfillLabel
                  ? `Hesaplanıyor (${backfillLabel})`
                  : 'Renkleri hesapla'}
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
                        disabled={isAnyUploadActive}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          isAnyUploadActive && styles.disabledBtn,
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
                        disabled={isAnyUploadActive}
                        hitSlop={8}
                        style={({ pressed }) => [
                          styles.iconBtn,
                          styles.deleteIconBtn,
                          isAnyUploadActive && styles.disabledBtn,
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
            </>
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
      color: theme.colors.danger,
    },
    feedbackSuccessText: {
      color: theme.colors.accent,
    },
    mainTabs: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.borderSubtle,
      gap: 6,
    },
    mainTab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
    },
    mainTabActive: {
      borderBottomColor: theme.colors.accent,
    },
    mainTabText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    mainTabTextActive: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    artistFilterRow: {
      gap: 10,
    },
    artistSearchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      height: 42,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
    },
    artistSearchInput: {
      flex: 1,
      fontSize: 14,
      color: theme.colors.textPrimary,
    },
    filterChip: {
      alignSelf: 'flex-start',
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
    },
    filterChipActive: {
      backgroundColor: theme.colors.accentSoft,
      borderColor: 'rgba(34, 197, 94, 0.45)',
    },
    filterChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    filterChipTextActive: {
      color: theme.colors.accent,
      fontWeight: '700',
    },
    artistRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      padding: 10,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
    },
    artistBadgesRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 4,
    },
    suggestionsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      marginTop: 4,
    },
    suggestionChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: 'rgba(34, 197, 94, 0.3)',
    },
    suggestionChipText: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.accent,
    },
    modeTabs: {
      flexDirection: 'row',
      padding: 4,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      gap: 4,
    },
    modeTab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: theme.radius.sm,
    },
    modeTabActive: {
      backgroundColor: theme.colors.accent,
    },
    modeTabText: {
      fontSize: 13,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    modeTabTextActive: {
      color: theme.colors.background,
      fontWeight: '700',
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
    coverMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    removeCoverBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    removeCoverText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    duplicateBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      padding: 10,
      borderRadius: theme.radius.md,
      backgroundColor: 'rgba(245, 158, 11, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(245, 158, 11, 0.35)',
    },
    duplicateText: {
      flex: 1,
      fontSize: 12,
      lineHeight: 17,
      color: theme.isDark ? '#FBBF24' : '#B45309',
      fontWeight: '500',
    },
    field: {
      gap: 6,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    label: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    tagBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.accentSoft,
      borderWidth: 1,
      borderColor: 'rgba(34, 197, 94, 0.3)',
    },
    tagBadgeText: {
      fontSize: 10,
      fontWeight: '700',
      color: theme.colors.accent,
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
      opacity: 0.55,
    },
    bulkList: {
      gap: 10,
    },
    bulkRowCard: {
      padding: 10,
      borderRadius: theme.radius.md,
      backgroundColor: theme.colors.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      gap: 8,
    },
    bulkRowTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    bulkThumb: {
      width: 48,
      height: 48,
      borderRadius: theme.radius.sm,
    },
    bulkThumbPlaceholder: {
      width: 48,
      height: 48,
      borderRadius: theme.radius.sm,
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bulkMetaCol: {
      flex: 1,
      gap: 4,
    },
    bulkFileName: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    bulkBadgesRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    miniBadge: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: theme.radius.full,
    },
    miniBadgeAccent: {
      backgroundColor: theme.colors.accentSoft,
    },
    miniBadgeMuted: {
      backgroundColor: theme.colors.surface,
    },
    miniBadgeText: {
      fontSize: 10,
      fontWeight: '600',
    },
    miniBadgeAccentText: {
      color: theme.colors.accent,
    },
    miniBadgeMutedText: {
      color: theme.colors.textMuted,
    },
    miniBadgeWarn: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: theme.radius.full,
      backgroundColor: 'rgba(245, 158, 11, 0.16)',
    },
    miniBadgeWarnText: {
      fontSize: 10,
      fontWeight: '700',
      color: theme.isDark ? '#FBBF24' : '#B45309',
    },
    bulkRemoveBtn: {
      width: 28,
      height: 28,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bulkInputs: {
      gap: 6,
    },
    bulkInput: {
      backgroundColor: theme.colors.surface,
      borderWidth: 1,
      borderColor: theme.colors.borderSubtle,
      borderRadius: theme.radius.sm,
      paddingHorizontal: 10,
      paddingVertical: 7,
      fontSize: 13,
      color: theme.colors.textPrimary,
    },
    bulkStatusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    bulkStatusText: {
      flex: 1,
      fontSize: 11,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    bulkStatusDone: {
      color: theme.colors.accent,
    },
    bulkStatusError: {
      color: theme.colors.danger,
    },
    retryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: theme.radius.full,
      backgroundColor: theme.colors.accentSoft,
    },
    retryBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: theme.colors.accent,
    },
    bulkEmptyHint: {
      fontSize: 12,
      lineHeight: 18,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      paddingVertical: 8,
    },
    bulkActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    bulkCancelBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 46,
      paddingHorizontal: 14,
      borderRadius: theme.radius.md,
      backgroundColor: 'rgba(239, 68, 68, 0.14)',
      borderWidth: 1,
      borderColor: 'rgba(239, 68, 68, 0.35)',
    },
    bulkCancelBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: theme.colors.danger,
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
