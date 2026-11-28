# Music app: project status

Last updated: 2026-11-27 (evening)

A minimal music app built with React Native (Expo, Expo Router) and Supabase. Work is done in small steps: `/plan` first, then `/goal` to implement.

## Done (all working, tested by the developer)

1. Navigation and screens: bottom tabs (Home, Search, Library, Profile) with a persistent mini player; auth screens (login, register).
2. Audio playback with `expo-audio` (play/pause, next/previous, progress bar), shared state in `PlayerContext`.
3. Supabase auth with persistent session (AsyncStorage), profile screen, `profiles` table.
4. Database and storage: `songs`, `favorites` tables, public `songs` storage bucket, Row Level Security enabled.
5. Real data instead of mock data; search connected to `songs`; Library shows favorites from `favorites`.
6. Playlists (`playlists`, `playlist_songs`), full-screen "Now Playing" player (seek by dragging, shuffle, repeat), and a polish pass (loading, error and empty states, validation messages, icon and splash).
7. Session persistence & password recovery: decoupled `onAuthStateChange` from DB queries, singleton `AppState` auto-refresh in `src/lib/supabase.ts`, automatic `expo-secure-store` refresh-token session recovery on Expo Go reloads, one-tap saved account cards ("Bu hesapla devam et", metadata in AsyncStorage, refresh token only in SecureStore, local sign-out vs full device sign-out), and link-based forgot-password flow (`Linking.createURL('reset-password')`, 60s resend cooldown, cold-start & foreground deep link handling for implicit/PKCE, and dedicated `/reset-password` screen).

## Backend

- Supabase project name: **Bt_Lab** (the account has another, empty project; do not use it). It is shared with an earlier todo/pomodoro app (`todos`, `pomodoro_stats` tables). Do not touch those.
- Songs live in the public `songs` storage bucket. Current files are test tracks (`deneme1-3.mp3`). Upload is done manually in the Supabase dashboard; the app has no upload feature and no write policy on `songs` or storage on purpose.
- Environment variables are in `.env.local` (git-ignored): `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. See `.env.example`.

## Rules for this project

- Never use or expose a `service_role` key in the app. Never commit `.env.local`.
- Every table in `public` must have Row Level Security enabled with owner-based policies.
- Use `npx expo install <package>` for packages. Ask before adding a new dependency.
- Before finishing a task run `npx tsc --noEmit` and `npx expo-doctor`.
- Do small steps. Test on a real device or Expo Go after each one.

## Known gaps and ideas for next steps

- Not yet done: Leaked Password Protection is off in Supabase (check plan availability); Custom SMTP kurulunca kod yöntemi ve Türkçe şablonlar; drag-seek and background playback were not tested on a real device in every case.
- Ideas: English README with screenshots, an admin-style upload flow, lock-screen controls, replacing test tracks with royalty-free ones before the repo goes public.
- The developer was about to push this version to GitHub (private first). Do not change the project while that is going on unless asked.
