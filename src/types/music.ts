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
  audioUrl: string;
  coverUrl: string | null;
  createdAt?: string;
  coverBg: string;
  coverAccent: string;
  icon: CoverIconName;
}

export interface Playlist {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  songCount: number;
  coverBg: string;
  coverAccent: string;
}
