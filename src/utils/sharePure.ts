import type { Song } from '../types/music';

export interface SharePayload {
  title: string;
  url: string;
  message: string;
}

export function buildSongSharePayload(
  song: Pick<Song, 'id' | 'title' | 'artist'>
): SharePayload {
  const url = `music://song/${song.id}`;
  return {
    title: song.title,
    url,
    message: `${song.title} – ${song.artist}\n${url}`,
  };
}

export function buildPlaylistSharePayload(playlist: {
  id: string;
  name: string;
}): SharePayload {
  const url = `music://playlist/${playlist.id}`;
  return {
    title: playlist.name,
    url,
    message: `${playlist.name} playlistini dinle:\n${url}`,
  };
}

export function buildPlaylistInviteSharePayload(
  playlistName: string,
  inviteCode: string
): SharePayload {
  const url = `music://join/${inviteCode}`;
  return {
    title: `${playlistName} — Ortak Daveti`,
    url,
    message: `"${playlistName}" ortak playlistine katıl:\n${url}`,
  };
}
