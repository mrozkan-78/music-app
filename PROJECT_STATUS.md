# Music app: project status

Last updated: 2026-11-28

A minimal music app built with React Native (Expo, Expo Router) and Supabase. Work is done in small steps: `/plan` first, then `/goal` to implement.

## Done (all working, tested by the developer)

1. Navigation and screens: bottom tabs (Home, Search, Library, Profile) with a persistent mini player; auth screens (login, register).
2. Audio playback with `expo-audio` (play/pause, next/previous, progress bar), shared state in `PlayerContext`.
3. Supabase auth with persistent session (AsyncStorage), profile screen, `profiles` table.
4. Database and storage: `songs`, `favorites` tables, public `songs` storage bucket, Row Level Security enabled.
5. Real data instead of mock data; search connected to `songs`; Library shows favorites from `favorites`.
6. Playlists (`playlists`, `playlist_songs`), full-screen "Now Playing" player (seek by dragging, swipe-down to dismiss, shuffle, repeat), and a polish pass (loading, error and empty states, validation messages, icon and splash).
7. Lock-screen and notification controls via `expo-audio` (`setActiveForLockScreen`, `updateLockScreenMetadata`, `clearLockScreenControls`, `interruptionMode: 'doNotMix'`, Android notification permission): live title/artist/artwork metadata, play/pause, ±10s seek forward/backward, and automatic cleanup on sign-out while keeping the single `AudioPlayer` architecture.
8. Library organization: pinning playlists and Liked Songs to the top (max 6 items, stored in `playlists.pinned_at` and `profiles.favorites_pinned_at`), sorting (recent, alphabetical, last played with recent fallback via `last_played_at`), filter chips (All / Playlists / Liked), playlist rename & short description editing (`playlists.description`), and automatic 2x2 collage cover art from the first 4 songs.
9. Sleep timer in `PlayerContext`: timestamp-based countdown (5, 15, 30, 45, 60 min and "End of track"), smooth 10-second volume fade-out before pausing with volume restoration, immediate pause on `AppState` foreground return if expired, and compact remaining-time / cancel indicators in both full-screen and mini players.
10. Enhanced search: per-user AsyncStorage recent searches & recently opened songs (up to 10 items, single or clear-all deletion), filter chips (All / Songs / Artists / Playlists), 300 ms debounce with Turkish diacritic/case-insensitive matching (`ı/i`, `ş/s`, etc.), and a large "Best Result" card in the All view.
11. Listening history & Home sections: `public.listening_history` table (RLS enabled, `(user_id, played_at desc)` & `(song_id)` indexes), single-entry logging at ≥30s or 50% duration (also updating `playlists.last_played_at`), horizontal Home sections (Recently Played, Most Played in last 30 days, Newly Added — hidden when empty), and confirmed history clearing in Profile.
12. Listening statistics ("Dinleme Özetin"): `public.get_listening_stats(p_period, p_tz_offset_minutes)` SQL RPC (`SECURITY INVOKER`, fixed `search_path = ''`, `auth.uid()` scoped), period selector (week / month / year / all), total listening duration, unique song count, peak listening hour, pure-`View` weekday bar chart, and top 5 songs & artists accessible from Profile.
13. Artist & Album pages: `songs.album` & `songs.track_number` nullable columns, public read-only `public.artists` table (RLS enabled, no client write policy), `/artist/[name]` (image or initials placeholder, bio, Play All & Shuffle, popular tracks by `listening_history`, albums) and `/album/[name]` (cover, clickable artist, `track_number` order, Play All), wired from SongRow, FullScreenPlayer, and Search artist results.
14. Synchronized lyrics: nullable `songs.lyrics` (`text`) column (no client write policy), dependency-free LRC & plain-text parser (`src/utils/lyrics.ts` with `node:test` unit tests in `src/utils/lyrics.test.mjs` covering multi-timestamp lines, empty lines, metadata tags & binary search), live single-line preview below cover art in `FullScreenPlayer`, and full-screen `LyricsModal` with memoized rows, auto-scroll to center (4s pause on manual scroll), tap-to-seek, plain text view, and empty state.
15. Admin-only music upload & management: `public.admins` table (`user_id` PK referencing `auth.users`, RLS read-own-row only, no client write policies), `SECURITY DEFINER` `public.is_admin()` with fixed `search_path = ''`, admin-only `INSERT/UPDATE/DELETE` RLS policies on `public.songs`, `public.artists`, and `storage.objects` (`songs` bucket) preserving public `SELECT`, `expo-document-picker` & `expo-image-picker` integration, safe filename sanitization (`src/utils/storage.ts`), `AuthContext.isAdmin`, Profile **"Müzik Yönetimi"** entry (admin-only), and `/admin/music` screen with MP3/cover upload progress, edit form, and confirmed delete (removing both DB row and Storage objects).
16. Offline downloads: `@react-native-community/netinfo` connectivity detection + global `OfflineBanner` ("Çevrimdışısın"), `expo-file-system` SDK 58 API (`Paths.document`, `Directory`, `File`, `DownloadTask`) saving audio, cover art, and lyrics permanently per user with progress % and cancel support in `SongRow`, `FullScreenPlayer`, and playlist detail ("Playlisti indir"); per-user `AsyncStorage` download index + sign-out cleanup; local-first playback in `PlayerContext` with `AsyncStorage` offline caches for songs, favorites, and playlists (dimming/disabling non-downloaded rows offline); and Library **"İndirilenler"** filter showing total storage used with single and clear-all deletion.
17. Sharing & collaborative playlists: React Native `Share` API + Expo Router deep links (`music://song/<id>`, `music://playlist/<id>`, `music://join/<kod>`), `playlists.is_public` & unique `playlists.invite_code`, `public.playlist_collaborators` (RLS enabled, no direct client `INSERT`), zero-recursion `SECURITY DEFINER` helpers (`can_view_playlist`, `can_edit_playlist`, `is_playlist_owner`) & RPCs (`join_playlist`, `reset_playlist_invite_code`, `get_playlist_collaborators`), collaborator avatars/modal & invite reset in playlist detail, **"Ortak"** badge in Library, and `playlist_songs` Supabase Realtime live updates.
18. iPhone / Expo Go bug fixes: granted missing PostgreSQL table privileges on `Bt_Lab` (`SELECT` on `public.admins`, `SELECT/DELETE` on `public.playlist_collaborators`, `INSERT/UPDATE/DELETE` on `public.songs` & `public.artists` — with RLS still enforcing admin/owner/collaborator rules) plus `console.warn` error logging in `PlaylistContext` & `AuthContext`; normalized iOS `BigInt` progress/size values from SDK 58 `expo-file-system` via `Number()` in `DownloadContext`; extracted shared `useSwipeToDismiss` hook (`src/hooks/useSwipeToDismiss.ts`) used by both `FullScreenPlayer` and `LyricsModal` (triggering from header/handle or when the lyrics list is at the top without breaking scroll).

## Backend

- Active Supabase project: **Music_App** (dedicated Postgres 17 project in `eu-west-1`). All music app schema, data, and Storage files (`songs`, `avatars`) were migrated here from `Bt_Lab`.
- Legacy project **Bt_Lab** still holds an old backup copy of the music data (do not use; scheduled for future cleanup) alongside the unrelated `todos` and `pomodoro_stats` tables, which remain in `Bt_Lab` only.
- Songs, covers, artist photos, and user avatars live in private (`public = false`) Storage buckets (`songs` and `avatars`). Only authenticated users can obtain short-lived signed URLs; catalog/artist writes are restricted strictly to `public.admins` via RLS (`public.is_admin()`).
- Schema migrations live in `supabase/migrations/`: `0001_music_app_schema.sql` (full music schema, `private` trigger functions, 9 tables, indexes, RLS policies, least-privilege grants, realtime, private buckets) and `0002_manual.sql` (atomic `admin_rename_or_merge_artist` RPC with `DELETE`, applied via SQL Editor). Storage object migration is handled by `scripts/migrate-storage.mjs` (reads temporary git-ignored `.env.migration`, supports `--dry-run`, skips same-size existing objects).
- Environment variables are in `.env.local` (git-ignored): `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (pointing to `Music_App`). See `.env.example`.

## Rules for this project

- Never use or expose a `service_role` key in the app. Never commit `.env.local`.
- Every table in `public` must have Row Level Security enabled with owner-based policies.
- Use `npx expo install <package>` for packages. Ask before adding a new dependency.
- Before finishing a task run `npx tsc --noEmit` and `npx expo-doctor`.
- Do small steps. Test on a real device or Expo Go after each one.

## Development build phase (do NOT start in Expo Go)

The developer only has an iPhone and tests in Expo Go. These need native code, so they wait until there is a development build (paid Apple Developer account or an Android device). Keep this list; the developer will handle it later as one phase.

1. **iOS background and lock-screen playback**: in Expo Go on iPhone, audio stops when the screen locks, even though lock-screen metadata appears. Verify and fix in a development build.
2. **Audio output indicator and picker**: show the current output device name (for example Bluetooth headphones) with a headphones icon, and open the system AirPlay/Bluetooth route picker (iOS `AVRoutePickerView`). Placement: in the mini player to the left of previous / play-pause / next; in the full-screen player at the bottom left. `expo-audio` (SDK 58) has no API for output routes, route changes or a route picker.
3. **Equalizer**: presets and band controls. `expo-audio` has no audio effects or EQ; needs a native audio library.

Postponed (not development-build related): crossfade / AutoMix transitions.

## Known gaps and ideas for next steps

- Not yet done: forgot-password flow; Leaked Password Protection is off in Supabase (check plan availability); lock-screen next/previous track buttons are not supported on a single `expo-audio` `AudioPlayer` (would require migrating to `useAudioPlaylist`); drag-seek, background playback, and lock-screen controls should be verified on a real device / development build.
- Ideas: English README with screenshots, an admin-style upload flow, migrating to `useAudioPlaylist` if native lock-screen next/previous buttons are needed, replacing test tracks with royalty-free ones before the repo goes public.
- The developer was about to push this version to GitHub (private first). Do not change the project while that is going on unless asked.
