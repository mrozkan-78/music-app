import React, { useMemo } from 'react';
import { Image, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useSignedMediaUrl } from '../utils/signedMedia';

const INITIAL_BG_PALETTE = [
  '#1F3A3D',
  '#2F2442',
  '#1F3528',
  '#3D2A1F',
  '#1F2D42',
  '#3A2233',
];

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name?.trim() || email?.trim() || 'M').toUpperCase();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`;
  }
  return source.slice(0, 2);
}

function getDeterministicBg(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return INITIAL_BG_PALETTE[Math.abs(hash) % INITIAL_BG_PALETTE.length];
}

interface AvatarProps {
  /** Relative path inside the private `avatars` bucket (e.g. `<uid>/<ts>.jpg`). */
  avatarPath?: string | null;
  /** Local file URI (used on signed-out saved account cards). Takes precedence if provided. */
  localUri?: string | null;
  name?: string | null;
  email?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
  showEditBadge?: boolean;
}

export function Avatar({
  avatarPath,
  localUri,
  name,
  email,
  size = 44,
  style,
  showEditBadge = false,
}: AvatarProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const signedUri = useSignedMediaUrl(localUri ? null : avatarPath, 'avatars');
  const imageUri = localUri || signedUri;
  const initials = getInitials(name, email);
  const bgColor = getDeterministicBg(name || email || 'M');
  const fontSize = Math.max(11, Math.round(size * 0.37));
  const badgeSize = Math.max(20, Math.round(size * 0.34));

  return (
    <View
      style={[
        styles.root,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bgColor,
        },
        style,
      ]}
    >
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          resizeMode="cover"
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
          }}
        />
      ) : (
        <Text style={[styles.initials, { fontSize }]}>{initials}</Text>
      )}

      {showEditBadge ? (
        <View
          style={[
            styles.editBadge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: badgeSize / 2,
            },
          ]}
        >
          <Ionicons
            name="camera"
            size={Math.max(11, Math.round(badgeSize * 0.54))}
            color={theme.colors.background}
          />
        </View>
      ) : null}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  root: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  initials: {
    fontWeight: '700',
    color: theme.colors.accent,
  },
  editBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    backgroundColor: theme.colors.accent,
    borderWidth: 2,
    borderColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
}
