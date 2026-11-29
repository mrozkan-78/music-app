import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { MiniPlayer } from '../../components/MiniPlayer';
import { AppTheme } from '../../constants/theme';
import { useAppTheme } from '../../context/SettingsContext';

type TabRouteName = 'index' | 'search' | 'library' | 'profile';

const TAB_META: Record<
  TabRouteName,
  {
    label: string;
    activeIcon: keyof typeof Ionicons.glyphMap;
    inactiveIcon: keyof typeof Ionicons.glyphMap;
  }
> = {
  index: {
    label: 'Ana Sayfa',
    activeIcon: 'home',
    inactiveIcon: 'home-outline',
  },
  search: {
    label: 'Ara',
    activeIcon: 'search',
    inactiveIcon: 'search-outline',
  },
  library: {
    label: 'Kitaplık',
    activeIcon: 'library',
    inactiveIcon: 'library-outline',
  },
  profile: {
    label: 'Profil',
    activeIcon: 'person',
    inactiveIcon: 'person-outline',
  },
};

export default function TabsLayout() {
  const { theme } = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.colors.background },
      }}
      tabBar={({ state, emitter, navigateToTab, insets }) => (
        <View style={styles.bottomDock}>
          <MiniPlayer />
          <View
            style={[
              styles.tabBar,
              { paddingBottom: Math.max(insets.bottom, 10) },
            ]}
          >
            {state.routes.map((route, index) => {
              const isFocused = state.index === index;
              const meta = TAB_META[route.name as TabRouteName] ?? {
                label: route.name,
                activeIcon: 'ellipse' as const,
                inactiveIcon: 'ellipse-outline' as const,
              };

              const onPress = () => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });

                if (!isFocused && !event.defaultPrevented) {
                  navigateToTab(route.key);
                }
              };

              return (
                <Pressable
                  key={route.key}
                  onPress={onPress}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isFocused }}
                  accessibilityLabel={meta.label}
                  style={({ pressed }) => [
                    styles.tabItem,
                    pressed && styles.tabItemPressed,
                  ]}
                >
                  <Ionicons
                    name={isFocused ? meta.activeIcon : meta.inactiveIcon}
                    size={22}
                    color={
                      isFocused
                        ? theme.colors.textPrimary
                        : theme.colors.textMuted
                    }
                  />
                  <Text
                    style={[
                      styles.tabLabel,
                      isFocused && styles.tabLabelActive,
                    ]}
                  >
                    {meta.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    >
      <Tabs.Screen name="index" options={{ title: 'Ana Sayfa' }} />
      <Tabs.Screen name="search" options={{ title: 'Ara' }} />
      <Tabs.Screen name="library" options={{ title: 'Kitaplık' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil' }} />
    </Tabs>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    bottomDock: {
      backgroundColor: theme.colors.background,
    },
    tabBar: {
      flexDirection: 'row',
      backgroundColor: theme.colors.background,
      borderTopWidth: 1,
      borderTopColor: theme.colors.borderSubtle,
      paddingTop: 10,
      paddingHorizontal: theme.spacing.sm,
    },
    tabItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    tabItemPressed: {
      opacity: 0.7,
    },
    tabLabel: {
      fontSize: theme.typography.micro,
      fontWeight: '500',
      color: theme.colors.textMuted,
    },
    tabLabelActive: {
      color: theme.colors.textPrimary,
      fontWeight: '600',
    },
  });
}
