import React, { useMemo, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { usePlaylists } from '../context/PlaylistContext';

interface EditPlaylistModalProps {
  visible: boolean;
  playlistId: string;
  initialName: string;
  initialDescription: string | null;
  onClose: () => void;
}

const MAX_DESC_LENGTH = 200;

export function EditPlaylistModal({
  visible,
  playlistId,
  initialName,
  initialDescription,
  onClose,
}: EditPlaylistModalProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { updatePlaylist } = usePlaylists();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setDescription(initialDescription ?? '');
      setErrorMessage(null);
    }
  }, [visible, initialName, initialDescription]);

  const handleSave = async () => {
    setErrorMessage(null);
    if (!name.trim()) {
      setErrorMessage('Playlist adı boş bırakılamaz.');
      return;
    }

    setSubmitting(true);
    const { error } = await updatePlaylist(playlistId, { name, description });
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Playlisti Düzenle</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons
                name="close"
                size={22}
                color={theme.colors.textSecondary}
              />
            </Pressable>
          </View>

          {errorMessage ? (
            <View style={styles.errorBox}>
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color={theme.colors.danger}
              />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Playlist Adı</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Playlist adı"
              placeholderTextColor={theme.colors.textMuted}
              style={styles.input}
              returnKeyType="next"
            />
          </View>

          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Kısa Açıklama</Text>
              <Text style={styles.counter}>
                {description.length}/{MAX_DESC_LENGTH}
              </Text>
            </View>
            <TextInput
              value={description}
              onChangeText={(text) =>
                setDescription(text.slice(0, MAX_DESC_LENGTH))
              }
              placeholder="Bu playlist hakkında kısa bir not..."
              placeholderTextColor={theme.colors.textMuted}
              multiline
              numberOfLines={3}
              style={[styles.input, styles.descInput]}
            />
          </View>

          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.cancelBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.cancelText}>Vazgeç</Text>
            </Pressable>

            <Pressable
              onPress={() => void handleSave()}
              disabled={submitting}
              style={({ pressed }) => [
                styles.saveBtn,
                (pressed || submitting) && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.background}
                />
              ) : (
                <Text style={styles.saveText}>Kaydet</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  card: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.lg,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: theme.radius.sm,
    padding: 10,
  },
  errorText: {
    flex: 1,
    fontSize: theme.typography.caption,
    color: '#FCA5A5',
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
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  counter: {
    fontSize: theme.typography.micro,
    color: theme.colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  input: {
    minHeight: 46,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: theme.typography.body,
    color: theme.colors.textPrimary,
  },
  descInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    height: 42,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  saveBtn: {
    height: 42,
    paddingHorizontal: 20,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 92,
  },
  saveText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.background,
  },
  pressed: {
    opacity: 0.72,
  },
});
}
