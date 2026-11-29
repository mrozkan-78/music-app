import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import { Song } from '../types/music';
import { triggerHaptic } from '../utils/haptics';

export type SongActionHost = 'root' | 'player' | 'queue';

export interface SongActionSheetOptions {
  host?: SongActionHost;
  hidePlayNext?: boolean;
  hideAddToPlaylist?: boolean;
  onRemoveFromPlaylist?: () => void;
  onNavigateAway?: () => void;
}

interface SongActionState {
  song: Song | null;
  options: SongActionSheetOptions;
}

interface SongActionsContextValue {
  activeSong: Song | null;
  activeOptions: SongActionSheetOptions;
  activeHost: SongActionHost;
  openSongActions: (song: Song, options?: SongActionSheetOptions) => void;
  closeSongActions: () => void;
}

const SongActionsContext = createContext<SongActionsContextValue | undefined>(
  undefined
);

export function SongActionsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<SongActionState>({
    song: null,
    options: {},
  });

  const openSongActions = useCallback(
    (song: Song, options: SongActionSheetOptions = {}) => {
      triggerHaptic('light');
      setState({ song, options });
    },
    []
  );

  const closeSongActions = useCallback(() => {
    setState({ song: null, options: {} });
  }, []);

  const value = useMemo<SongActionsContextValue>(
    () => ({
      activeSong: state.song,
      activeOptions: state.options,
      activeHost: state.options.host ?? 'root',
      openSongActions,
      closeSongActions,
    }),
    [state, openSongActions, closeSongActions]
  );

  return (
    <SongActionsContext.Provider value={value}>
      {children}
    </SongActionsContext.Provider>
  );
}

export function useSongActions() {
  const ctx = useContext(SongActionsContext);
  if (!ctx) {
    throw new Error('useSongActions must be used within a SongActionsProvider');
  }
  return ctx;
}
