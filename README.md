# Music App

A minimal music streaming app for iOS and Android, built with **React Native (Expo)** and **Supabase**.

<!-- Screenshots: add images to docs/screenshots/ and uncomment
<p align="center">
  <img src="docs/screenshots/home.png" width="220" />
  <img src="docs/screenshots/player.png" width="220" />
  <img src="docs/screenshots/library.png" width="220" />
</p>
-->

## Features

- **Authentication**: sign up, log in and log out with Supabase Auth. Sessions persist across app restarts.
- **Streaming playback**: songs stream from Supabase Storage using `expo-audio`, with background playback enabled.
- **Mini player**: a persistent player above the tab bar on every screen.
- **Full-screen player**: large cover art, drag-to-seek progress bar, shuffle, and repeat modes (off / all / one).
- **Search**: filter songs by title or artist.
- **Favorites**: like songs and find them in your Library. Favorites are saved per user.
- **Playlists**: create and delete playlists, add and remove songs, and play a whole playlist.
- **Polished UX**: loading skeletons, error states with retry, empty states, pull-to-refresh and form validation.

## Tech stack

| Layer | Technology |
|---|---|
| App | React Native, Expo SDK 58, Expo Router, TypeScript |
| Audio | expo-audio |
| Backend | Supabase (PostgreSQL, Auth, Storage) |
| State | React Context (`AuthContext`, `PlayerContext`, `PlaylistContext`) |

## Security

Every table has **Row Level Security** enabled:

- `songs`: readable by everyone. There are no client write policies, so songs are added only by the project owner.
- `favorites`, `playlists`, `playlist_songs`, `profiles`: each user can read and change only their own rows.

The app uses only the Supabase **publishable** key. No service-role key is shipped in the client.

## Project structure

```
src/
├── app/            # Screens (Expo Router)
│   ├── (auth)/     # Login, register
│   ├── (tabs)/     # Home, Search, Library, Profile
│   └── playlist/   # Playlist detail
├── components/     # MiniPlayer, FullScreenPlayer, SeekBar, SongRow, ...
├── context/        # Auth, player and playlist state
├── lib/            # Supabase client
├── types/
└── utils/          # Formatting and validation helpers
```

## Getting started

### Prerequisites

- Node.js (LTS)
- The [Expo Go](https://expo.dev/go) app on your phone, or an iOS/Android simulator
- A [Supabase](https://supabase.com) project

### Setup

```bash
git clone https://github.com/mrozkan-78/music-app.git
cd music-app
npm install
```

Copy `.env.example` to `.env.local` and fill in your Supabase project values:

```
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

In your Supabase project, create the `songs`, `favorites`, `profiles`, `playlists` and `playlist_songs` tables with RLS enabled. Then create a public `songs` storage bucket and upload your audio files.

### Run

```bash
npx expo start
```

Scan the QR code with Expo Go.

## Roadmap

- Password reset flow
- Lock-screen and notification playback controls
- Upload screen for adding new songs

## License

[MIT](LICENSE)
