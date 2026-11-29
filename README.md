# Music App

A cross-platform, security-hardened music streaming mobile app built with **React Native (Expo)**, **TypeScript**, and **Supabase** — featuring private signed-URL streaming, offline downloads, synchronized lyrics, two-layer queue management, personalized recommendations, dynamic cover-art theming, and full Dark/Light/System mode.

<p align="left">
  <img src="https://img.shields.io/badge/Expo_SDK-58-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/React_Native-0.88-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React Native 0.88" />
  <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 6.0" />
  <img src="https://img.shields.io/badge/Supabase-Postgres_%7C_Auth_%7C_Storage-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Tests-49_passing-22C55E?style=flat-square&logo=node.js&logoColor=white" alt="49 Tests Passing" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
</p>

> [!NOTE]
> **Content & Copyright Notice:** This repository contains application source code only and does not host or distribute any copyrighted audio or artwork. When deploying your own instance, upload only music and cover images that you own or have permission to use.

---

## Screenshots

See [`docs/screenshots/README.md`](docs/screenshots/README.md) for the list of expected capture filenames. Once screenshots are added, uncomment the gallery block below:

<!--
<table>
  <tr>
    <td align="center"><img src="docs/screenshots/home.png" width="210" alt="Home" /><br /><sub><b>Home &amp; For You</b></sub></td>
    <td align="center"><img src="docs/screenshots/player.png" width="210" alt="Full-Screen Player" /><br /><sub><b>Dynamic Player</b></sub></td>
    <td align="center"><img src="docs/screenshots/lyrics.png" width="210" alt="Synced Lyrics" /><br /><sub><b>Synced Lyrics</b></sub></td>
    <td align="center"><img src="docs/screenshots/library.png" width="210" alt="Library" /><br /><sub><b>Library &amp; Offline</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/queue.png" width="210" alt="Queue" /><br /><sub><b>Queue &amp; Smart Shuffle</b></sub></td>
    <td align="center"><img src="docs/screenshots/stats.png" width="210" alt="Listening Stats" /><br /><sub><b>Listening Stats</b></sub></td>
    <td align="center"><img src="docs/screenshots/settings-light.png" width="210" alt="Settings (Light Theme)" /><br /><sub><b>Settings (Light Mode)</b></sub></td>
    <td></td>
  </tr>
</table>
-->

---

## Features

### Playback & Queue
- **Streaming audio** via `expo-audio` with a persistent Mini Player above the tab bar and a swipe-to-dismiss Full-Screen Player (`useSwipeToDismiss`).
- **Two-layer Spotify-style queue** (`src/utils/queue.ts`): priority manual queue (**Up Next**, unaffected by shuffle) + active source queue, shuffle, repeat (`off` / `all` / `one`), playback history, and per-user ID-only `AsyncStorage` persistence (never caches signed URLs).
- **Interactive Queue screen**: drag-to-reorder handles (`PanResponder`), remove individual tracks, clear manual queue, tap to jump, and **Play Next** / **Add to Queue** / **Add All to Queue** with toast notifications.
- **Swipe gestures & haptics**: horizontal directional-lock gestures (`useHorizontalSwipe`) on song rows (swipe right to queue, swipe left to like/unlike or confirm playlist removal), cover art (next/previous track), and Mini Player, paired with centralized `expo-haptics` feedback.
- **Sleep timer**: preset durations (5–60 min) and end-of-track mode with a 10-second volume fade-out.

### Discovery & Personalization
- **User-scoped recommendation engine** (`src/utils/recommend.ts`) powered solely by the signed-in user's own `listening_history`, `favorites`, and catalog metadata (no cross-user `SECURITY DEFINER` queries): 30-day artist/album affinity with unplayed-track discovery boost, favorited-artist affinity, newly added freshness, 30-minute session co-listening, 24-hour fatigue penalty, max 2 consecutive tracks per artist, and cold-start fallback.
- **Daily Mix ("For You")**: deterministic per-user/per-day 24-track mix on Home with one-tap **Refresh** and a dedicated detail screen supporting **Save as Playlist**.
- **Endless Radio**: start Song Radio from any track menu or Artist Radio from artist pages; automatically appends non-repeating similar tracks when `<= 3` upcoming songs remain.
- **Smart Shuffle**: long-press **Shuffle** on any playlist to interleave 1 recommended non-playlist track every 4 songs (badged in the Queue screen) without mutating the playlist.
- **Search, Artist & Album pages**: Turkish diacritic/case-insensitive search (`normalizeTurkish`), best-result ranking, recent search history, dedicated Artist and Album views, and Listening Statistics (weekly chart + top played).

### Library & Playlists
- Create, edit, pin (up to 6 pinned collections), sort (recent / alphabetical / last played), and filter (`All`, `Playlists`, `Favorites`, `Downloads`).
- **Collaborative playlists**: toggle public/private visibility, share invite links (`music://join/<code>`), join via invite code, manage collaborators with avatars, and sync `playlist_songs` in real time via Supabase Realtime.

### Synchronized Lyrics
- Pure LRC parser (`src/utils/lyrics.ts`) supporting multi-timestamp lines, `[offset:]` tags, binary-search active line lookup, and plain-text fallback.
- Single-line live preview in the Full-Screen Player and full-screen auto-scrolling `LyricsModal` with tap-to-seek and manual scroll pause/resume.

### Offline Playback & Downloads
- Download individual songs or entire playlists to device storage (`expo-file-system` `DownloadTask`), including local cover art and offline lyrics.
- Real-time connectivity detection (`@react-native-community/netinfo`) with an offline banner, automatic local playback when offline, Wi-Fi-only cellular confirmation prompt, storage usage tracking, and one-tap **Delete All Downloads**.

### Social & Sharing
- Native share sheets for songs (`music://song/<id>`), playlists (`music://playlist/<id>`), and collaborative invites (`music://join/<code>`).
- Shared links strictly use `music://` deep links and never expose signed storage URLs or tokens.

### Accounts & Authentication
- Email/password sign-up, login, persistent sessions across reloads, and one-tap **Continue with this account** saved account cards (metadata in `AsyncStorage`, refresh tokens strictly in `expo-secure-store`, local 128×128 avatar thumbnail cleaned up on device removal or full sign-out).
- Link-based password recovery (`Linking.createURL('reset-password')`) handling both cold-start and foreground deep links (implicit & PKCE) with 60-second resend cooldown and a dedicated `/reset-password` screen.
- **User profile avatars**: private `avatars` bucket (5 MB, JPEG/PNG/WebP), gallery/camera picker with 1:1 crop, 512×512 JPEG re-encoding via `expo-image-manipulator` (strips EXIF/GPS metadata), upload progress, old-file cleanup, and a shared `<Avatar />` component across Profile, Collaborative Playlists, Library, and Login.

### Admin Music Management
- Role-gated `/admin/music` screen (`public.admins`) for uploading audio + cover art directly to the private `songs` bucket (storing bucket paths, never public URLs), editing track metadata/lyrics, deleting tracks, and computing/backfilling dominant cover colors.

### Theming & Accessibility
- **Dark / Light / System** theme modes (`src/constants/theme.ts`) with WCAG AA (`>= 4.5:1`) verified text contrast across all screens, navigation chrome, and status bar.
- **Dynamic cover-art colors**: zero-dependency pure-JS PNG/DEFLATE decoder (`src/utils/color.ts`) paired with `expo-image-manipulator` extracts a WCAG-normalized dominant color (cached in memory and stored in `songs.dominant_color`), driving smooth cross-fading `LinearGradient` backdrops in the Full-Screen Player, Lyrics modal, Playlist/Album/Artist headers, and subtle Mini Player tinting — with a blurred-cover fallback when no color is stored.

### Settings
- Per-user `SettingsContext` persisted in `AsyncStorage` and applied immediately across 7 sections: **Appearance** (Dark/Light/System), **Playback** (haptics, auto-radio on queue end, default sleep timer), **Downloads** (Wi-Fi-only prompt, storage usage, clear all), **Privacy** (listening history recording toggle respected by DB logging & recommendations, clear search/listening history), **Storage** (clear metadata/media caches without touching downloads or session), **Account** (profile shortcut, re-authenticated password change, sign-out / full device sign-out), and **About** (app version via `expo-constants` & GitHub link).

---

## Architecture

### Directory Structure

```text
src/
├── app/                     # Expo Router screens & layouts
│   ├── (auth)/              # Login, register, forgot-password
│   ├── (tabs)/              # Home, Search, Library, Profile
│   ├── admin/               # Admin-only music upload & management
│   ├── album/[name].tsx     # Album detail
│   ├── artist/[name].tsx    # Artist detail & radio
│   ├── join/[code].tsx      # Collaborative playlist invite handler
│   ├── playlist/[id].tsx    # Playlist detail, collaborators & Smart Shuffle
│   ├── song/[id].tsx        # Deep-link song handler
│   ├── for-you.tsx          # Daily Mix ("For You") detail
│   ├── reset-password.tsx   # Password recovery completion
│   ├── settings.tsx         # 7-section Settings screen
│   └── stats.tsx            # Listening statistics
├── components/              # MiniPlayer, FullScreenPlayer, QueueModal, LyricsModal,
│                            # DynamicBackdrop, SongRow, Avatar, SeekBar, ...
├── constants/               # Dark & Light WCAG-verified theme tokens
├── context/                 # AuthContext, SettingsContext, DownloadContext,
│                            # PlayerContext, PlaylistContext
├── hooks/                   # useSwipeToDismiss, useHorizontalSwipe
├── lib/                     # Supabase client & AppState auto-refresh
├── types/                   # TypeScript domain models
└── utils/                   # Pure business logic & *.test.mjs unit tests
scripts/
└── run-tests.mjs            # Cross-platform Node test runner
supabase/
└── tests/rls_checks.sql     # Reusable transaction-rolled-back RLS test suite
```

### State & Context Layers

| Context | Responsibility |
|---|---|
| `AuthContext` | Supabase session lifecycle, `SecureStore` refresh-token recovery, saved account cards, profile & avatar CRUD, password reset/change, admin check |
| `SettingsContext` | Per-user `AsyncStorage` settings, Dark/Light/System theme resolution (`useAppTheme`), haptics toggle sync, non-destructive cache clearing |
| `DownloadContext` | `NetInfo` connectivity & Wi-Fi-only cellular prompt, `expo-file-system` offline audio/cover/lyrics downloads, storage accounting |
| `PlayerContext` | Single `expo-audio` instance, two-layer queue & persistence, signed URL resolution & 1-time expiry retry, sleep timer, history logging, Daily Mix, Radio & Smart Shuffle |
| `PlaylistContext` | User & collaborative playlists CRUD, batch playlist creation, invite codes, collaborators RPC, Realtime sync |

### System Flow

```mermaid
flowchart LR
  UI["App Screens & Components (Expo Router)"]
  subgraph Contexts["Client State Layer"]
    AUTH["AuthContext"]
    SET["SettingsContext"]
    DL["DownloadContext"]
    PL["PlayerContext"]
    PLS["PlaylistContext"]
  end
  subgraph Local["Device Storage"]
    SS["expo-secure-store (Refresh Tokens)"]
    AS["AsyncStorage (Settings, Queue IDs, Caches)"]
    FS["expo-file-system (Offline Tracks & Local Avatar)"]
  end
  subgraph Backend["Supabase Backend"]
    SAUTH["Supabase Auth (JWT / Recovery Links)"]
    DB["PostgreSQL (RLS + Least-Privilege Grants)"]
    STG["Private Storage (songs & avatars Signed URLs)"]
  end

  UI --> Contexts
  AUTH --> SS
  AUTH --> AS
  AUTH --> FS
  SET --> AS
  DL --> FS
  PL --> AS
  AUTH --> SAUTH
  Contexts --> DB
  PL --> STG
  DL --> STG
  AUTH --> STG
```

---

## Security

Security was audited and hardened under a least-privilege model (see [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) for the full report):

- **Row Level Security (RLS)** is enabled on every table in `public` with strict owner/collaborator policies.
- **Least-privilege table `GRANT`s & `pg_default_acl`**: revoked `TRUNCATE`, `TRIGGER`, and `REFERENCES` from `anon`/`authenticated`; revoked all `anon` grants on private user tables; restricted `songs` and `artists` writes exclusively to `public.admins`.
- **Private Storage buckets + signed URLs**: both `songs` and `avatars` buckets have `public = false` with restrictive `anon` deny policies. Audio, covers, and avatars are served exclusively via 1-hour signed URLs (`createSignedUrl` / batch `createSignedUrls`) cached in memory; `avatars` writes are folder-scoped to `<auth.uid()>/...` with a 5 MB size cap and MIME allowlist (`jpeg`, `png`, `webp`).
- **Hardened `SECURITY DEFINER` helpers**: zero-recursion playlist/admin helpers pin `SET search_path = ''`, validate `auth.uid()` internally, and revoke `EXECUTE` from `PUBLIC` and `anon`.
- **Client credential hygiene**: only the Supabase publishable key is shipped (never `service_role`); refresh tokens for saved accounts are stored exclusively in `expo-secure-store` (never `AsyncStorage`); avatar uploads are re-encoded via `expo-image-manipulator` to strip EXIF/GPS metadata.
- **Automated RLS verification**: [`supabase/tests/rls_checks.sql`](supabase/tests/rls_checks.sql) runs `anon`, User A, and User B scenarios inside a rolled-back transaction to continuously verify cross-user isolation.

---

## Testing

All pure business logic runs with Node's built-in test runner (`node --test`) — zero extra testing dependencies:

```bash
# Run all unit test suites (Windows, macOS, Linux)
npm test

# Run full verification pipeline: unit tests + TypeScript typecheck + expo-doctor
npm run check
```

**Current coverage: 49 passing unit tests across 13 suites** (`src/utils/*.test.mjs`):

| Suite | Covered Logic |
|---|---|
| `lyrics.test.mjs` | LRC timestamp parsing, multi-timestamp expansion, `[offset:]`, plain fallback, binary search |
| `queue.test.mjs` | Two-layer queue, manual priority, reorder/remove/clear, shuffle isolation, repeat, radio append, ID-only persistence |
| `recommend.test.mjs` | Deterministic Daily Mix, 30d artist/album affinity, 30-min session co-listening, 24h fatigue penalty, max 2 consecutive artist, Radio & Smart Shuffle |
| `color.test.mjs` | WCAG 2.1 contrast calculation, dark/light color normalization (`>= 4.5`), gradient/tint builders, pure-JS compressed PNG decoding |
| `settings.test.mjs` | Default merging, legacy key migration, invalid value rejection, theme resolution, WCAG `>= 4.5` verification of `lightColors` & `darkColors` |
| `search.test.mjs` | Turkish character folding, artist grouping, best-result ranking, recent-search deduplication & 10-item cap |
| `recoveryUrl.test.mjs` | Implicit fragment & PKCE code parsing, Turkish error mapping, malformed URL safety |
| `validation.test.mjs` | Email & password validation rules |
| `format.test.mjs` | Duration formatting & DB-to-domain `Song` mapping |
| `share.test.mjs` | `music://` deep-link payloads & guarantee against leaking signed URLs/tokens |
| `signedMedia.test.mjs` | Bucket path vs. legacy URL vs. external URL vs. local URI detection, cache TTL buffer |
| `savedAccounts.test.mjs` | Email masking & guarantee that tokens are never serialized into `AsyncStorage` metadata |
| `storage.test.mjs` | Turkish filename sanitization, `../` & `\` path-traversal blocking, unique path generation |

---

## Getting Started

### Prerequisites

- Node.js 20+ (LTS)
- [Expo Go](https://expo.dev/go) on iOS/Android (or an emulator/simulator)
- A [Supabase](https://supabase.com) project

### 1. Clone & Install

```bash
git clone https://github.com/mrozkan-78/music-app.git
cd music-app
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project credentials:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

### 3. Supabase Schema & Storage Setup

Create the core tables with RLS enabled and the two private storage buckets (`songs` and `avatars`):

```sql
-- Core tables (enable RLS and add owner/admin policies on every table)
-- 1. public.songs (id, title, artist, album, track_number, audio_url, cover_url, dominant_color, lyrics, created_at)
-- 2. public.artists (id, name, image_url, bio, created_at)
-- 3. public.admins (user_id PK -> auth.users)
-- 4. public.profiles (id PK -> auth.users, full_name, username, bio, avatar_path, favorites_pinned_at, favorites_last_played_at)
-- 5. public.favorites (id, user_id, song_id, created_at)
-- 6. public.playlists (id, user_id, name, description, is_public, invite_code, pinned_at, last_played_at, created_at)
-- 7. public.playlist_songs (id, playlist_id, song_id, position, added_at)
-- 8. public.playlist_collaborators (playlist_id, user_id, joined_at)
-- 9. public.listening_history (id, user_id, song_id, listened_seconds, played_at)

-- Private Storage buckets
INSERT INTO storage.buckets (id, name, public)
VALUES ('songs', 'songs', false)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
```

In **Supabase Dashboard → Authentication → URL Configuration → Redirect URLs**, add:

```text
exp://**
music://**
```

You can verify your RLS policies at any time by running [`supabase/tests/rls_checks.sql`](supabase/tests/rls_checks.sql) in the Supabase SQL Editor.

### 4. Run in Expo Go

```bash
npx expo start
```

Scan the QR code with Expo Go on your iOS or Android device.

---

## Known Limitations

- **Expo Go native module constraints**: full iOS lock-screen background playback controls, native audio output route picker (AirPlay / Bluetooth), and a native multi-band equalizer require an EAS Development Build rather than Expo Go.
- **Supabase Auth default email**: without a custom SMTP provider configured in Supabase, password reset uses link-based recovery (`music://reset-password` / `exp://`) and is subject to Supabase's default hourly email rate limit.
- **Leaked Password Protection**: enabling HaveIBeenPwned password checks in Supabase Auth requires a compatible plan/dashboard toggle.

---

## Roadmap

### Near-Term
- Configure custom SMTP for localized email templates and 6-digit OTP password reset
- Enable Supabase Leaked Password Protection
- Capture and publish screenshots in `docs/screenshots/`

### Development Build Phase (EAS Build)
- Transition from Expo Go to an EAS Development Build (`eas build --profile development`)
- Full iOS & Android lock-screen / notification media controls and background audio polish
- Native audio output route picker (AirPlay / Bluetooth / speaker)
- Native multi-band audio equalizer
- End-to-end device verification for offline downloads, background playback, and deep links

---

## License

This project is licensed under the [MIT License](LICENSE).
