-- Reusable Row Level Security (RLS) verification suite for Bt_Lab.
-- Runs inside a transaction and rolls back all temporary test mutations.
-- Contains NO real user data, emails, or tokens (uses synthetic UUIDs only).

BEGIN;

DO $$
DECLARE
  user_a uuid := '11111111-1111-1111-1111-111111111111';
  user_b uuid := '22222222-2222-2222-2222-222222222222';
  anon_songs_storage_count int := -1;
  anon_avatars_storage_count int := -1;
  anon_profiles_blocked boolean := false;
  anon_favorites_blocked boolean := false;
  anon_playlists_blocked boolean := false;
  anon_history_blocked boolean := false;
  user_a_avatar_insert_ok boolean := false;
  user_b_avatar_insert_blocked boolean := false;
  non_admin_song_insert_blocked boolean := false;
BEGIN
  -- 1. ANON checks: private buckets & private tables must not be readable
  PERFORM set_config('role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);

  SELECT count(*) INTO anon_songs_storage_count
  FROM storage.objects WHERE bucket_id = 'songs';

  SELECT count(*) INTO anon_avatars_storage_count
  FROM storage.objects WHERE bucket_id = 'avatars';

  BEGIN
    PERFORM 1 FROM public.profiles LIMIT 1;
    anon_profiles_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    anon_profiles_blocked := true;
  END;

  BEGIN
    PERFORM 1 FROM public.favorites LIMIT 1;
    anon_favorites_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    anon_favorites_blocked := true;
  END;

  BEGIN
    PERFORM 1 FROM public.playlists LIMIT 1;
    anon_playlists_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    anon_playlists_blocked := true;
  END;

  BEGIN
    PERFORM 1 FROM public.listening_history LIMIT 1;
    anon_history_blocked := false;
  EXCEPTION WHEN insufficient_privilege THEN
    anon_history_blocked := true;
  END;

  -- 2. AUTHENTICATED User A: allowed to upload into own avatars/<user_a>/ folder
  PERFORM set_config('role', 'authenticated', true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', user_a::text, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('avatars', user_a::text || '/rls_check.jpg', user_a);
    user_a_avatar_insert_ok := true;
  EXCEPTION WHEN OTHERS THEN
    user_a_avatar_insert_ok := false;
  END;

  -- Non-admin User A cannot insert into public.songs
  BEGIN
    INSERT INTO public.songs (title, artist, audio_url)
    VALUES ('RLS Test', 'RLS Artist', 'audio/rls_test.mp3');
    non_admin_song_insert_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    non_admin_song_insert_blocked := true;
  END;

  -- 3. AUTHENTICATED User B: MUST be blocked from uploading into User A's avatars folder
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', user_b::text, 'role', 'authenticated')::text,
    true
  );

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner)
    VALUES ('avatars', user_a::text || '/cross_user_attack.jpg', user_b);
    user_b_avatar_insert_blocked := false;
  EXCEPTION WHEN OTHERS THEN
    user_b_avatar_insert_blocked := true;
  END;

  RESET role;

  -- Assert all security invariants
  IF anon_songs_storage_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: anon saw % rows in songs bucket', anon_songs_storage_count;
  END IF;
  IF anon_avatars_storage_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAIL: anon saw % rows in avatars bucket', anon_avatars_storage_count;
  END IF;
  IF NOT anon_profiles_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: anon could query public.profiles';
  END IF;
  IF NOT anon_favorites_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: anon could query public.favorites';
  END IF;
  IF NOT anon_playlists_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: anon could query public.playlists';
  END IF;
  IF NOT anon_history_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: anon could query public.listening_history';
  END IF;
  IF NOT user_a_avatar_insert_ok THEN
    RAISE EXCEPTION 'RLS FAIL: User A could not upload to own avatars folder';
  END IF;
  IF NOT user_b_avatar_insert_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: User B was NOT blocked from uploading to User A avatars folder';
  END IF;
  IF NOT non_admin_song_insert_blocked THEN
    RAISE EXCEPTION 'RLS FAIL: non-admin User A was NOT blocked from inserting into public.songs';
  END IF;
END $$;

ROLLBACK;

SELECT 'ALL_RLS_CHECKS_PASSED' AS status;
