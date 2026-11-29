import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CoverArt } from '../components/CoverArt';
import { MiniPlayer } from '../components/MiniPlayer';
import { StateView } from '../components/StateView';
import { AppTheme } from '../constants/theme';
import { useAppTheme } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { supabase } from '../lib/supabase';
import { getCoverFallback } from '../utils/format';

type StatsPeriod = 'week' | 'month' | 'year' | 'all';

interface TopSongStat {
  song_id: string;
  title: string;
  artist: string;
  cover_url: string | null;
  play_count: number;
  total_seconds: number;
}

interface TopArtistStat {
  artist: string;
  play_count: number;
  total_seconds: number;
}

interface WeekdayStat {
  day_index: number;
  play_count: number;
  total_seconds: number;
}

interface ListeningStatsResponse {
  total_plays: number;
  total_seconds: number;
  unique_songs: number;
  peak_hour: number | null;
  peak_hour_plays: number;
  top_songs: TopSongStat[];
  top_artists: TopArtistStat[];
  weekday_counts: WeekdayStat[];
}

const PERIOD_CHIPS: { key: StatsPeriod; label: string }[] = [
  { key: 'week', label: 'Bu hafta' },
  { key: 'month', label: 'Bu ay' },
  { key: 'year', label: 'Bu yıl' },
  { key: 'all', label: 'Tüm zamanlar' },
];

const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Pzt',
  2: 'Sal',
  3: 'Çar',
  4: 'Per',
  5: 'Cum',
  6: 'Cmt',
  7: 'Paz',
};

function formatListeningDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return '0 dk';
  if (safe < 60) return '< 1 dk';
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} dk`;
  if (minutes === 0) return `${hours} sa`;
  return `${hours} sa ${minutes} dk`;
}

function formatHourRange(hour: number): string {
  const start = `${hour < 10 ? '0' : ''}${hour}:00`;
  const next = (hour + 1) % 24;
  const end = `${next < 10 ? '0' : ''}${next}:00`;
  return `${start} – ${end}`;
}

function getHourIcon(hour: number): keyof typeof Ionicons.glyphMap {
  if (hour >= 6 && hour < 12) return 'sunny-outline';
  if (hour >= 12 && hour < 18) return 'partly-sunny-outline';
  return 'moon-outline';
}

export default function ListeningStatsScreen() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user, isLoading: authLoading } = useAuth();
  const { songs, playSong } = usePlayer();

  const [period, setPeriod] = useState<StatsPeriod>('month');
  const [stats, setStats] = useState<ListeningStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadStats = useCallback(
    async (selectedPeriod: StatsPeriod) => {
      if (!user) {
        setStats(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMessage(null);

      const tzOffsetMinutes = -new Date().getTimezoneOffset();
      const { data, error } = await supabase.rpc('get_listening_stats', {
        p_period: selectedPeriod,
        p_tz_offset_minutes: tzOffsetMinutes,
      });

      if (error) {
        setErrorMessage(
          'Dinleme özeti yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.'
        );
        setLoading(false);
        return;
      }

      setStats((data ?? null) as ListeningStatsResponse | null);
      setLoading(false);
    },
    [user]
  );

  useEffect(() => {
    void loadStats(period);
  }, [period, loadStats]);

  const maxWeekdayPlays = useMemo(() => {
    if (!stats?.weekday_counts?.length) return 0;
    return Math.max(...stats.weekday_counts.map((d) => d.play_count), 0);
  }, [stats]);

  const maxArtistPlays = useMemo(() => {
    if (!stats?.top_artists?.length) return 1;
    return Math.max(...stats.top_artists.map((a) => a.play_count), 1);
  }, [stats]);

  const handlePlayTopSong = (songId: string) => {
    const match = songs.find((s) => s.id === songId);
    if (match) {
      playSong(match);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Geri dön"
        >
          <Ionicons
            name="chevron-back"
            size={22}
            color={theme.colors.textPrimary}
          />
        </Pressable>
        <Text style={styles.topTitle}>Dinleme Özetin</Text>
        <View style={styles.topSpacer} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          user ? (
            <RefreshControl
              refreshing={loading && stats !== null}
              onRefresh={() => void loadStats(period)}
              tintColor={theme.colors.accent}
            />
          ) : undefined
        }
      >
        {authLoading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={theme.colors.accent} />
          </View>
        ) : !user ? (
          <StateView
            icon="stats-chart-outline"
            title="Dinleme özetini görmek için giriş yap"
            subtitle="Dinleme istatistiklerin hesabına özel olarak hesaplanır."
            actionLabel="Giriş Yap"
            onAction={() => router.push('/(auth)/login')}
            tone="accent"
          />
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.periodRow}
            >
              {PERIOD_CHIPS.map((chip) => {
                const active = period === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    onPress={() => setPeriod(chip.key)}
                    style={[
                      styles.periodChip,
                      active && styles.periodChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.periodChipText,
                        active && styles.periodChipTextActive,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {loading && !stats ? (
              <View style={styles.centered}>
                <ActivityIndicator size="large" color={theme.colors.accent} />
                <Text style={styles.loadingText}>Özetin hazırlanıyor...</Text>
              </View>
            ) : errorMessage ? (
              <StateView
                icon="cloud-offline-outline"
                title="Bağlantı Sorunu"
                subtitle={errorMessage}
                actionLabel="Tekrar dene"
                onAction={() => void loadStats(period)}
                tone="error"
              />
            ) : !stats || stats.total_plays === 0 ? (
              <StateView
                icon="stats-chart-outline"
                title="Bu dönemde dinleme verisi yok"
                subtitle="Şarkıları en az 30 saniye dinledikçe kişisel özetin burada oluşur."
              />
            ) : (
              <>
                <View style={styles.kpiRow}>
                  <View style={styles.kpiCardAccent}>
                    <Ionicons
                      name="headset-outline"
                      size={20}
                      color={theme.colors.accent}
                    />
                    <Text style={styles.kpiValue}>
                      {formatListeningDuration(stats.total_seconds)}
                    </Text>
                    <Text style={styles.kpiLabel}>Toplam Dinleme</Text>
                  </View>

                  <View style={styles.kpiCard}>
                    <Ionicons
                      name="disc-outline"
                      size={20}
                      color={theme.colors.textSecondary}
                    />
                    <Text style={styles.kpiValue}>{stats.unique_songs}</Text>
                    <Text style={styles.kpiLabel}>
                      Farklı Şarkı · {stats.total_plays} dinlenme
                    </Text>
                  </View>
                </View>

                {stats.peak_hour !== null ? (
                  <View style={styles.peakCard}>
                    <View style={styles.peakIconWrap}>
                      <Ionicons
                        name={getHourIcon(stats.peak_hour)}
                        size={22}
                        color={theme.colors.accent}
                      />
                    </View>
                    <View style={styles.peakMeta}>
                      <Text style={styles.peakLabel}>
                        En Çok Dinlediğin Saat
                      </Text>
                      <Text style={styles.peakValue}>
                        {formatHourRange(stats.peak_hour)}
                      </Text>
                    </View>
                    <View style={styles.peakBadge}>
                      <Text style={styles.peakBadgeText}>
                        {stats.peak_hour_plays} dinlenme
                      </Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    Haftanın Günlerine Göre
                  </Text>
                  <Text style={styles.cardSub}>Dinlenme dağılımın</Text>

                  <View style={styles.chartArea}>
                    {stats.weekday_counts.map((day) => {
                      const ratio =
                        maxWeekdayPlays > 0
                          ? day.play_count / maxWeekdayPlays
                          : 0;
                      const barHeight = Math.max(
                        6,
                        Math.round(ratio * 108)
                      );
                      const isPeak =
                        maxWeekdayPlays > 0 &&
                        day.play_count === maxWeekdayPlays;

                      return (
                        <View key={day.day_index} style={styles.barColumn}>
                          <Text style={styles.barCount}>
                            {day.play_count > 0 ? day.play_count : ''}
                          </Text>
                          <View style={styles.barTrack}>
                            <View
                              style={[
                                styles.barFill,
                                { height: barHeight },
                                isPeak && styles.barFillPeak,
                                day.play_count === 0 && styles.barFillEmpty,
                              ]}
                            />
                          </View>
                          <Text
                            style={[
                              styles.barLabel,
                              isPeak && styles.barLabelPeak,
                            ]}
                          >
                            {WEEKDAY_LABELS[day.day_index] ?? ''}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                {stats.top_songs.length > 0 ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>En Çok Dinlenen Şarkılar</Text>
                    <Text style={styles.cardSub}>İlk 5 parça</Text>

                    <View style={styles.rankList}>
                      {stats.top_songs.map((item, idx) => {
                        const palette = getCoverFallback(idx);
                        return (
                          <Pressable
                            key={item.song_id}
                            onPress={() => handlePlayTopSong(item.song_id)}
                            style={({ pressed }) => [
                              styles.rankRow,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rankNum,
                                idx === 0 && styles.rankNumTop,
                              ]}
                            >
                              {idx + 1}
                            </Text>
                            <CoverArt
                              backgroundColor={palette.coverBg}
                              accentColor={palette.coverAccent}
                              coverUrl={item.cover_url}
                              icon={palette.icon}
                              size={42}
                              borderRadius={8}
                            />
                            <View style={styles.rankMeta}>
                              <Text numberOfLines={1} style={styles.rankTitle}>
                                {item.title}
                              </Text>
                              <Text numberOfLines={1} style={styles.rankSub}>
                                {item.artist}
                              </Text>
                            </View>
                            <View style={styles.countPill}>
                              <Text style={styles.countPillText}>
                                {item.play_count}x
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ) : null}

                {stats.top_artists.length > 0 ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>
                      En Çok Dinlenen Sanatçılar
                    </Text>
                    <Text style={styles.cardSub}>İlk 5 sanatçı</Text>

                    <View style={styles.rankList}>
                      {stats.top_artists.map((item, idx) => {
                        const widthPct = Math.max(
                          12,
                          Math.round((item.play_count / maxArtistPlays) * 100)
                        );
                        return (
                          <View key={item.artist} style={styles.artistRow}>
                            <View style={styles.artistTopLine}>
                              <View style={styles.artistLeft}>
                                <Text
                                  style={[
                                    styles.rankNum,
                                    idx === 0 && styles.rankNumTop,
                                  ]}
                                >
                                  {idx + 1}
                                </Text>
                                <Text
                                  numberOfLines={1}
                                  style={styles.rankTitle}
                                >
                                  {item.artist}
                                </Text>
                              </View>
                              <Text style={styles.artistStats}>
                                {item.play_count} dinlenme ·{' '}
                                {formatListeningDuration(item.total_seconds)}
                              </Text>
                            </View>
                            <View style={styles.artistBarTrack}>
                              <View
                                style={[
                                  styles.artistBarFill,
                                  { width: `${widthPct}%` },
                                  idx === 0 && styles.barFillPeak,
                                ]}
                              />
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>

      <MiniPlayer />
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
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.sm,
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
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  topSpacer: {
    width: 38,
  },
  content: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.xs,
    paddingBottom: theme.spacing.xl,
  },
  centered: {
    paddingVertical: 56,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  periodRow: {
    gap: 8,
    marginBottom: theme.spacing.lg,
  },
  periodChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  periodChipActive: {
    backgroundColor: theme.colors.textPrimary,
    borderColor: theme.colors.textPrimary,
  },
  periodChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  periodChipTextActive: {
    color: theme.colors.background,
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: theme.spacing.md,
  },
  kpiCardAccent: {
    flex: 1,
    backgroundColor: theme.colors.accentSoft,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.32)',
    padding: theme.spacing.md,
    gap: 6,
  },
  kpiCard: {
    flex: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    gap: 6,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    letterSpacing: -0.4,
  },
  kpiLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  peakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  peakIconWrap: {
    width: 44,
    height: 44,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  peakMeta: {
    flex: 1,
    marginLeft: 12,
  },
  peakLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  peakValue: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  peakBadge: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  peakBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: theme.colors.accent,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.textPrimary,
  },
  cardSub: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.md,
  },
  chartArea: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 152,
    paddingTop: 8,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  barCount: {
    fontSize: 10,
    color: theme.colors.textMuted,
    height: 14,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 108,
    width: 22,
    borderRadius: 6,
    backgroundColor: theme.colors.surfaceElevated,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
    backgroundColor: 'rgba(245, 245, 247, 0.35)',
  },
  barFillPeak: {
    backgroundColor: theme.colors.accent,
  },
  barFillEmpty: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  barLabel: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  barLabelPeak: {
    color: theme.colors.accent,
    fontWeight: '700',
  },
  rankList: {
    gap: 10,
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rankNum: {
    width: 18,
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textMuted,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  rankNumTop: {
    color: theme.colors.accent,
  },
  rankMeta: {
    flex: 1,
  },
  rankTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textPrimary,
  },
  rankSub: {
    marginTop: 2,
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  countPill: {
    backgroundColor: theme.colors.surfaceElevated,
    borderRadius: theme.radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.accent,
    fontVariant: ['tabular-nums'],
  },
  artistRow: {
    gap: 6,
  },
  artistTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  artistLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  artistStats: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  artistBarTrack: {
    height: 6,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surfaceElevated,
    overflow: 'hidden',
    marginLeft: 26,
  },
  artistBarFill: {
    height: '100%',
    borderRadius: theme.radius.full,
    backgroundColor: 'rgba(245, 245, 247, 0.4)',
  },
  pressed: {
    opacity: 0.72,
  },
});
}
