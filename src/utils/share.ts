import { Share } from 'react-native';
import { Song } from '../types/music';
import {
  buildPlaylistInviteSharePayload,
  buildPlaylistSharePayload,
  buildSongSharePayload,
} from './sharePure';

export {
  buildPlaylistInviteSharePayload,
  buildPlaylistSharePayload,
  buildSongSharePayload,
  SharePayload,
} from './sharePure';

export async function shareSong(song: Pick<Song, 'id' | 'title' | 'artist'>) {
  const payload = buildSongSharePayload(song);
  try {
    await Share.share({
      title: payload.title,
      message: payload.message,
    });
  } catch {
    // User dismissed or share unavailable
  }
}

export async function sharePlaylist(playlist: { id: string; name: string }) {
  const payload = buildPlaylistSharePayload(playlist);
  try {
    await Share.share({
      title: payload.title,
      message: payload.message,
    });
  } catch {
    // User dismissed or share unavailable
  }
}

export async function sharePlaylistInvite(
  playlistName: string,
  inviteCode: string
) {
  const payload = buildPlaylistInviteSharePayload(playlistName, inviteCode);
  try {
    await Share.share({
      title: payload.title,
      message: payload.message,
    });
  } catch {
    // User dismissed or share unavailable
  }
}
