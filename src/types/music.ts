export type CoverIconName =
  | 'musical-notes'
  | 'disc'
  | 'headset'
  | 'radio'
  | 'sparkles'
  | 'planet';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string | null;
  trackNumber: number | null;
  audioUrl: string;
  coverUrl: string | null;
  dominantColor?: string | null;
  lyrics?: string | null;
  createdAt?: string;
  coverBg: string;
  coverAccent: string;
  icon: CoverIconName;
}

export interface ArtistProfile {
  id?: string;
  name: string;
  imageUrl: string | null;
  bio: string | null;
  dominantColor?: string | null;
}

export interface PlaylistCoverItem {
  coverUrl: string | null;
  coverBg: string;
  coverAccent: string;
  icon: CoverIconName;
}

export interface PlaylistCollaborator {
  userId: string;
  displayName: string;
  avatarPath?: string | null;
  joinedAt: string;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  isPublic: boolean;
  inviteCode: string | null;
  isOwner: boolean;
  isCollaborative: boolean;
  collaboratorCount: number;
  createdAt: string;
  pinnedAt: string | null;
  lastPlayedAt: string | null;
  songCount: number;
  previewCovers: PlaylistCoverItem[];
  coverBg: string;
  coverAccent: string;
}
