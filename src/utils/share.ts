import { Share } from 'react-native';
import { Song } from '../types/music';

export async function shareSong(song: Pick<Song, 'id' | 'title' | 'artist'>) {
  const url = `music://song/${song.id}`;
  try {
    await Share.share({
      title: song.title,
      message: `${song.title} – ${song.artist}\n${url}`,
    });
  } catch {
    // User dismissed or share unavailable
  }
}

export async function sharePlaylist(playlist: { id: string; name: string }) {
  const url = `music://playlist/${playlist.id}`;
  try {
    await Share.share({
      title: playlist.name,
      message: `${playlist.name} playlistini dinle:\n${url}`,
    });
  } catch {
    // User dismissed or share unavailable
  }
}

export async function sharePlaylistInvite(
  playlistName: string,
  inviteCode: string
) {
  const url = `music://join/${inviteCode}`;
  try {
    await Share.share({
      title: `${playlistName} — Ortak Daveti`,
      message: `"${playlistName}" ortak playlistine katıl:\n${url}`,
    });
  } catch {
    // User dismissed or share unavailable
  }
}
