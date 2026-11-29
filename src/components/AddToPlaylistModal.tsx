import React, { useMemo, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { usePlaylists } from '../context/PlaylistContext';
import { CoverArt } from './CoverArt';

export function AddToPlaylistModal() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const {
    songToAdd,
    closeAddToPlaylist,
    playlists,
    playlistsLoading,
    createPlaylist,
    addSongToPlaylist,
  } = usePlaylists();

  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyPlaylistId, setBusyPlaylistId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setFeedback(null);
    setNewName('');
    setBusyPlaylistId(null);
  }, [songToAdd]);

  if (!songToAdd) return null;

  const handleSelectPlaylist = async (playlistId: string, name: string) => {
    setFeedback(null);
    setBusyPlaylistId(playlistId);
    const { error } = await addSongToPlaylist(playlistId, songToAdd.id);
    setBusyPlaylistId(null);

    if (error) {
      setFeedback({ type: 'error', text: error });
      return;
    }

    setFeedback({
      type: 'success',
      text: `"${songToAdd.title}" → "${name}" listesine eklendi.`,
    });
  };

  const handleQuickCreateAndAdd = async () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: 'Lütfen bir playlist adı gir.' });
      return;
    }

    setFeedback(null);
    setCreating(true);
    const { playlist, error } = await createPlaylist(trimmed);
    if (error || !playlist) {
      setCreating(false);
      setFeedback({
        type: 'error',
        text: error ?? 'Playlist oluşturulamadı.',
      });
      return;
    }

    const addRes = await addSongToPlaylist(playlist.id, songToAdd.id);
    setCreating(false);
    setNewName('');

    if (addRes.error) {
      setFeedback({ type: 'error', text: addRes.error });
      return;
    }

    setFeedback({
      type: 'success',
      text: `"${playlist.name}" oluşturuldu ve şarkı eklendi.`,
    });
  };

  return (
    <Modal
      visible={Boolean(songToAdd)}
      transparent
      animationType="slide"
      onRequestClose={closeAddToPlaylist}
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={closeAddToPlaylist} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>Playlist&apos;e Ekle</Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {songToAdd.title} · {songToAdd.artist}
              </Text>
            </View>
            <Pressable onPress={closeAddToPlaylist} hitSlop={10}>
              <Ionicons
                name="close"
                size={22}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          </View>

          {!user ? (
            <View style={styles.guestBox}>
              <Ionicons
                name="lock-closed-outline"
                size={26}
                color={theme.colors.accent}
              />
              <Text style={styles.guestTitle}>
                Playlist&apos;e eklemek için giriş yap
              </Text>
              <Text style={styles.guestText}>
                Kendi playlistlerini oluşturmak ve şarkı eklemek için hesabına
                giriş yapmalısın.
              </Text>
              <Pressable
                onPress={() => {
                  closeAddToPlaylist();
                  router.push('/(auth)/login');
                }}
                style={({ pressed }) => [
                  styles.loginBtn,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.loginBtnText}>Giriş Yap</Text>
              </Pressable>
            </View>
          ) : (
            <>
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
                    size={16}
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
                        ? styles.errorText
                        : styles.successText,
                    ]}
                  >
                    {feedback.text}
                  </Text>
                </View>
              ) : null}

              <View style={styles.quickCreateRow}>
                <TextInput
                  value={newName}
                  onChangeText={setNewName}
                  placeholder="Yeni playlist adı..."
                  placeholderTextColor={theme.colors.textMuted}
                  style={styles.quickInput}
                  returnKeyType="done"
                  onSubmitEditing={() => void handleQuickCreateAndAdd()}
                />
                <Pressable
                  onPress={() => void handleQuickCreateAndAdd()}
                  disabled={creating}
                  style={({ pressed }) => [
                    styles.quickBtn,
                    (pressed || creating) && styles.pressed,
                  ]}
                >
                  {creating ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.background}
                    />
                  ) : (
                    <Text style={styles.quickBtnText}>Oluştur</Text>
                  )}
                </Pressable>
              </View>

              <ScrollView
                style={styles.list}
                showsVerticalScrollIndicator={false}
              >
                {playlistsLoading ? (
                  <View style={styles.centered}>
                    <ActivityIndicator color={theme.colors.accent} />
                  </View>
                ) : playlists.length === 0 ? (
                  <View style={styles.centered}>
                    <Text style={styles.emptyText}>
                      Henüz playlistin yok. Yukarıdan hemen oluşturabilirsin.
                    </Text>
                  </View>
                ) : (
                  playlists.map((pl) => {
                    const isBusy = busyPlaylistId === pl.id;
                    return (
                      <Pressable
                        key={pl.id}
                        disabled={Boolean(busyPlaylistId)}
                        onPress={() => void handleSelectPlaylist(pl.id, pl.name)}
                        style={({ pressed }) => [
                          styles.playlistItem,
                          pressed && styles.playlistItemPressed,
                        ]}
                      >
                        <CoverArt
                          backgroundColor={pl.coverBg}
                          accentColor={pl.coverAccent}
                          icon="musical-notes"
                          size={40}
                          borderRadius={8}
                        />
                        <View style={styles.playlistMeta}>
                          <Text numberOfLines={1} style={styles.playlistName}>
                            {pl.name}
                          </Text>
                          <Text style={styles.playlistCount}>
                            {pl.songCount} şarkı
                          </Text>
                        </View>
                        {isBusy ? (
                          <ActivityIndicator
                            size="small"
                            color={theme.colors.accent}
                          />
                        ) : (
                          <Ionicons
                            name="add-circle-outline"
                            size={22}
                            color={theme.colors.accent}
                          />
                        )}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  sheet: {
    backgroundColor: theme.colors.surfaceElevated,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: 28,
    maxHeight: '72%',
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  subtitle: {
    marginTop: 2,
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  guestBox: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 10,
  },
  guestTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  guestText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  loginBtn: {
    marginTop: 6,
    backgroundColor: theme.colors.accent,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: theme.radius.md,
  },
  loginBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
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
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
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
  errorText: {
    color: '#FCA5A5',
  },
  successText: {
    color: '#86EFAC',
  },
  quickCreateRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickInput: {
    flex: 1,
    height: 42,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: theme.colors.textPrimary,
  },
  quickBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 82,
  },
  quickBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.background,
  },
  list: {
    maxHeight: 280,
  },
  centered: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  playlistItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    marginBottom: 8,
  },
  playlistItemPressed: {
    backgroundColor: theme.colors.surfacePressed,
  },
  playlistMeta: {
    flex: 1,
    marginLeft: 12,
    marginRight: 8,
  },
  playlistName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  playlistCount: {
    marginTop: 2,
    fontSize: theme.typography.micro,
    color: theme.colors.textSecondary,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
