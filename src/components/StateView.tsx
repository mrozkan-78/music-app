import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';

interface StateViewProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'neutral' | 'error' | 'accent';
  compact?: boolean;
}

export function StateView({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
  tone = 'neutral',
  compact = false,
}: StateViewProps) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const iconColor =
    tone === 'error'
      ? theme.colors.danger
      : tone === 'accent'
        ? theme.colors.accent
        : theme.colors.textMuted;

  return (
    <View style={[styles.card, compact && styles.cardCompact]}>
      <Ionicons name={icon} size={compact ? 26 : 32} color={iconColor} />
      <Text style={[styles.title, compact && styles.titleCompact]}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [
            styles.actionBtn,
            tone === 'accent' && styles.actionBtnAccent,
            pressed && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.actionText,
              tone === 'accent' && styles.actionTextAccent,
            ]}
          >
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    paddingVertical: 32,
    paddingHorizontal: theme.spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  cardCompact: {
    borderRadius: theme.radius.md,
    paddingVertical: 22,
    paddingHorizontal: theme.spacing.md,
  },
  title: {
    marginTop: 4,
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.textPrimary,
    textAlign: 'center',
  },
  titleCompact: {
    fontSize: 15,
  },
  subtitle: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  actionBtn: {
    marginTop: 8,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: theme.radius.full,
  },
  actionBtnAccent: {
    backgroundColor: theme.colors.accent,
    borderColor: theme.colors.accent,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  actionTextAccent: {
    color: theme.colors.background,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.74,
  },
});
}
