-- Music App full schema migration (extracted from Bt_Lab catalogs).
-- Excludes legacy todos & pomodoro_stats tables.
-- Contains NO personal data, emails, passwords, or keys.
-- Note: public.admin_rename_or_merge_artist (contains DELETE inside function body)
-- is in supabase/migrations/0002_manual.sql for execution in Supabase SQL Editor.

-- ============================================================================
-- 1. Private schema & trigger functions
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data->>'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION private.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$function$;

GRANT EXECUTE ON FUNCTION private.set_updated_at() TO authenticated;

-- ============================================================================
-- 2. Tables (in foreign-key dependency order)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  full_name text,
  username text,
  bio text,
  daily_goal_minutes integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  favorites_pinned_at timestamptz,
  favorites_last_played_at timestamptz,
  avatar_path text,
  CONSTRAINT profiles_pkey PRIMARY KEY (id),
  CONSTRAINT profiles_username_key UNIQUE (username),
  CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT profiles_bio_max_length_chk CHECK (bio IS NULL OR char_length(bio) <= 80),
  CONSTRAINT profiles_daily_goal_minutes_check CHECK (daily_goal_minutes > 0 AND daily_goal_minutes <= 1440),
  CONSTRAINT username_length CHECK (username IS NULL OR char_length(btrim(username)) >= 3)
);

CREATE TABLE IF NOT EXISTS public.admins (
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT admins_pkey PRIMARY KEY (user_id),
  CONSTRAINT admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.artists (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  image_url text,
  bio text,
  created_at timestamptz NOT NULL DEFAULT now(),
  dominant_color text,
  CONSTRAINT artists_pkey PRIMARY KEY (id),
  CONSTRAINT artists_name_key UNIQUE (name),
  CONSTRAINT artists_name_check CHECK (char_length(btrim(name)) > 0),
  CONSTRAINT artists_bio_max_length_chk CHECK (bio IS NULL OR char_length(bio) <= 300),
  CONSTRAINT artists_dominant_color_hex_chk CHECK (dominant_color IS NULL OR dominant_color ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE IF NOT EXISTS public.songs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL,
  artist text NOT NULL,
  audio_url text NOT NULL,
  cover_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  album text,
  track_number integer,
  lyrics text,
  dominant_color text,
  CONSTRAINT songs_pkey PRIMARY KEY (id),
  CONSTRAINT songs_title_check CHECK (char_length(btrim(title)) > 0),
  CONSTRAINT songs_artist_check CHECK (char_length(btrim(artist)) > 0),
  CONSTRAINT songs_audio_url_check CHECK (char_length(btrim(audio_url)) > 0),
  CONSTRAINT songs_track_number_check CHECK (track_number IS NULL OR track_number > 0),
  CONSTRAINT songs_dominant_color_hex_chk CHECK (dominant_color IS NULL OR dominant_color ~ '^#[0-9A-Fa-f]{6}$')
);

CREATE TABLE IF NOT EXISTS public.favorites (
  user_id uuid NOT NULL,
  song_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT favorites_pkey PRIMARY KEY (user_id, song_id),
  CONSTRAINT favorites_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT favorites_song_id_fkey FOREIGN KEY (song_id) REFERENCES public.songs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.playlists (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  description text,
  pinned_at timestamptz,
  last_played_at timestamptz,
  is_public boolean NOT NULL DEFAULT false,
  invite_code text,
  CONSTRAINT playlists_pkey PRIMARY KEY (id),
  CONSTRAINT playlists_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT playlists_name_check CHECK (char_length(btrim(name)) > 0),
  CONSTRAINT playlists_description_check CHECK (description IS NULL OR char_length(description) <= 200)
);

CREATE TABLE IF NOT EXISTS public.playlist_collaborators (
  playlist_id uuid NOT NULL,
  user_id uuid NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT playlist_collaborators_pkey PRIMARY KEY (playlist_id, user_id),
  CONSTRAINT playlist_collaborators_playlist_id_fkey FOREIGN KEY (playlist_id) REFERENCES public.playlists(id) ON DELETE CASCADE,
  CONSTRAINT playlist_collaborators_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.playlist_songs (
  playlist_id uuid NOT NULL,
  song_id uuid NOT NULL,
  "position" integer NOT NULL DEFAULT 0,
  added_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT playlist_songs_pkey PRIMARY KEY (playlist_id, song_id),
  CONSTRAINT playlist_songs_playlist_id_fkey FOREIGN KEY (playlist_id) REFERENCES public.playlists(id) ON DELETE CASCADE,
  CONSTRAINT playlist_songs_song_id_fkey FOREIGN KEY (song_id) REFERENCES public.songs(id) ON DELETE CASCADE,
  CONSTRAINT playlist_songs_position_check CHECK ("position" >= 0)
);

CREATE TABLE IF NOT EXISTS public.listening_history (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  song_id uuid NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now(),
  listened_seconds integer NOT NULL DEFAULT 0,
  CONSTRAINT listening_history_pkey PRIMARY KEY (id),
  CONSTRAINT listening_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT listening_history_song_id_fkey FOREIGN KEY (song_id) REFERENCES public.songs(id) ON DELETE CASCADE,
  CONSTRAINT listening_history_listened_seconds_check CHECK (listened_seconds >= 0)
);

-- ============================================================================
-- 3. Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS favorites_song_id_idx ON public.favorites USING btree (song_id);
CREATE INDEX IF NOT EXISTS listening_history_song_id_idx ON public.listening_history USING btree (song_id);
CREATE INDEX IF NOT EXISTS listening_history_user_played_at_idx ON public.listening_history USING btree (user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_playlist_collaborators_user_id ON public.playlist_collaborators USING btree (user_id);
CREATE INDEX IF NOT EXISTS playlist_songs_order_idx ON public.playlist_songs USING btree (playlist_id, "position", added_at);
CREATE INDEX IF NOT EXISTS playlist_songs_song_id_idx ON public.playlist_songs USING btree (song_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_playlists_invite_code_unique ON public.playlists USING btree (invite_code) WHERE (invite_code IS NOT NULL);
CREATE INDEX IF NOT EXISTS playlists_user_id_created_at_idx ON public.playlists USING btree (user_id, created_at DESC);

-- ============================================================================
-- 4. Public functions (all SET search_path = '')
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.admins
    where user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_playlist_owner(p_playlist_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.playlists p
    where p.id = p_playlist_id
      and p.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_view_playlist(p_playlist_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.playlists p
    where p.id = p_playlist_id
      and (
        p.is_public = true
        or p.user_id = auth.uid()
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = auth.uid()
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_edit_playlist(p_playlist_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.playlists p
    where p.id = p_playlist_id
      and (
        p.user_id = auth.uid()
        or exists (
          select 1
          from public.playlist_collaborators pc
          where pc.playlist_id = p.id
            and pc.user_id = auth.uid()
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_playlist_collaborators(p_playlist_id uuid)
RETURNS TABLE(user_id uuid, display_name text, joined_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select
    pc.user_id,
    coalesce(nullif(trim(pr.full_name), ''), nullif(trim(pr.username), ''), 'Müzik Sever') as display_name,
    pc.joined_at
  from public.playlist_collaborators pc
  left join public.profiles pr on pr.id = pc.user_id
  where pc.playlist_id = p_playlist_id
    and public.can_view_playlist(p_playlist_id)
  order by pc.joined_at asc;
$function$;

CREATE OR REPLACE FUNCTION public.get_playlist_collaborators_v2(p_playlist_id uuid)
RETURNS TABLE(user_id uuid, display_name text, avatar_path text, joined_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    pc.user_id,
    COALESCE(NULLIF(TRIM(pr.full_name), ''), NULLIF(TRIM(pr.username), ''), 'Müzik Sever') AS display_name,
    pr.avatar_path,
    pc.joined_at
  FROM public.playlist_collaborators pc
  LEFT JOIN public.profiles pr ON pr.id = pc.user_id
  WHERE pc.playlist_id = p_playlist_id
    AND public.can_view_playlist(p_playlist_id)
  ORDER BY pc.joined_at ASC;
$function$;

CREATE OR REPLACE FUNCTION public.join_playlist(p_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_clean text := trim(coalesce(p_code, ''));
  v_playlist_id uuid;
  v_owner_id uuid;
begin
  if v_uid is null then
    raise exception 'Katılmak için giriş yapmalısın.' using errcode = '42501';
  end if;

  if v_clean = '' then
    raise exception 'Geçersiz davet kodu.' using errcode = '22023';
  end if;

  select p.id, p.user_id
    into v_playlist_id, v_owner_id
  from public.playlists p
  where p.invite_code = v_clean;

  if v_playlist_id is null then
    raise exception 'Geçersiz veya süresi dolmuş davet kodu.' using errcode = 'P0002';
  end if;

  if v_owner_id <> v_uid then
    insert into public.playlist_collaborators (playlist_id, user_id)
    values (v_playlist_id, v_uid)
    on conflict (playlist_id, user_id) do nothing;
  end if;

  return v_playlist_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reset_playlist_invite_code(p_playlist_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_code text;
begin
  if not public.is_playlist_owner(p_playlist_id) then
    raise exception 'Sadece playlist sahibi davet kodunu değiştirebilir.' using errcode = '42501';
  end if;

  v_code := upper(substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 10));

  update public.playlists
     set invite_code = v_code
   where id = p_playlist_id;

  return v_code;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_listening_stats(
  p_period text DEFAULT 'all'::text,
  p_tz_offset_minutes integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_since timestamptz;
  v_tz_offset integer := greatest(-720, least(840, coalesce(p_tz_offset_minutes, 0)));
  v_result jsonb;
begin
  if v_user_id is null then
    return jsonb_build_object(
      'total_plays', 0,
      'total_seconds', 0,
      'unique_songs', 0,
      'peak_hour', null,
      'peak_hour_plays', 0,
      'top_songs', '[]'::jsonb,
      'top_artists', '[]'::jsonb,
      'weekday_counts', '[]'::jsonb
    );
  end if;

  v_since := case p_period
    when 'week' then now() - interval '7 days'
    when 'month' then now() - interval '30 days'
    when 'year' then now() - interval '365 days'
    else null
  end;

  with filtered as (
    select
      lh.song_id,
      lh.listened_seconds,
      (lh.played_at + make_interval(mins => v_tz_offset)) as local_played_at,
      s.title,
      s.artist,
      s.cover_url
    from public.listening_history lh
    join public.songs s on s.id = lh.song_id
    where lh.user_id = v_user_id
      and (v_since is null or lh.played_at >= v_since)
  ),
  summary as (
    select
      count(*)::int as total_plays,
      coalesce(sum(listened_seconds), 0)::int as total_seconds,
      count(distinct song_id)::int as unique_songs
    from filtered
  ),
  peak as (
    select
      extract(hour from local_played_at)::int as peak_hour,
      count(*)::int as peak_hour_plays
    from filtered
    group by 1
    order by peak_hour_plays desc, peak_hour asc
    limit 1
  ),
  top_songs_cte as (
    select
      song_id,
      title,
      artist,
      cover_url,
      count(*)::int as play_count,
      coalesce(sum(listened_seconds), 0)::int as total_seconds
    from filtered
    group by song_id, title, artist, cover_url
    order by play_count desc, total_seconds desc, title asc
    limit 5
  ),
  top_artists_cte as (
    select
      artist,
      count(*)::int as play_count,
      coalesce(sum(listened_seconds), 0)::int as total_seconds
    from filtered
    group by artist
    order by play_count desc, total_seconds desc, artist asc
    limit 5
  ),
  days_series as (
    select generate_series(1, 7) as day_index
  ),
  weekday_cte as (
    select
      d.day_index,
      coalesce(count(f.song_id), 0)::int as play_count,
      coalesce(sum(f.listened_seconds), 0)::int as total_seconds
    from days_series d
    left join filtered f
      on extract(isodow from f.local_played_at)::int = d.day_index
    group by d.day_index
    order by d.day_index asc
  )
  select jsonb_build_object(
    'total_plays', (select total_plays from summary),
    'total_seconds', (select total_seconds from summary),
    'unique_songs', (select unique_songs from summary),
    'peak_hour', (select peak_hour from peak),
    'peak_hour_plays', coalesce((select peak_hour_plays from peak), 0),
    'top_songs', coalesce((select jsonb_agg(to_jsonb(top_songs_cte)) from top_songs_cte), '[]'::jsonb),
    'top_artists', coalesce((select jsonb_agg(to_jsonb(top_artists_cte)) from top_artists_cte), '[]'::jsonb),
    'weekday_counts', coalesce((select jsonb_agg(to_jsonb(weekday_cte)) from weekday_cte), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

-- ============================================================================
-- 5. Triggers
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_auth_user_created'
      AND tgrelid = 'auth.users'::regclass
  ) THEN
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION private.handle_new_user();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'profiles_set_updated_at'
      AND tgrelid = 'public.profiles'::regclass
  ) THEN
    CREATE TRIGGER profiles_set_updated_at
      BEFORE UPDATE ON public.profiles
      FOR EACH ROW
      EXECUTE FUNCTION private.set_updated_at();
  END IF;
END $$;

-- ============================================================================
-- 6. Row Level Security & Policies (public schema)
-- ============================================================================
ALTER TABLE public.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.artists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listening_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlist_collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlist_songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;

-- admins
CREATE POLICY "Users can read own admin status"
  ON public.admins FOR SELECT TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));

-- artists
CREATE POLICY "Artists are readable by everyone"
  ON public.artists FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins can insert artists"
  ON public.artists FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can update artists"
  ON public.artists FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin() AS is_admin))
  WITH CHECK ((SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can delete artists"
  ON public.artists FOR DELETE TO authenticated
  USING ((SELECT public.is_admin() AS is_admin));

-- favorites
CREATE POLICY "Users can view their own favorites"
  ON public.favorites FOR SELECT TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can add their own favorites"
  ON public.favorites FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can remove their own favorites"
  ON public.favorites FOR DELETE TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));

-- listening_history
CREATE POLICY "Users can view their own listening history"
  ON public.listening_history FOR SELECT TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can insert their own listening history"
  ON public.listening_history FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can delete their own listening history"
  ON public.listening_history FOR DELETE TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));

-- playlist_collaborators
CREATE POLICY "Users can view collaborators of accessible playlists"
  ON public.playlist_collaborators FOR SELECT TO authenticated
  USING ((SELECT public.can_view_playlist(playlist_collaborators.playlist_id) AS can_view_playlist));
CREATE POLICY "Owner or self can remove collaborator"
  ON public.playlist_collaborators FOR DELETE TO authenticated
  USING ((((SELECT auth.uid() AS uid) = user_id) OR (SELECT public.is_playlist_owner(playlist_collaborators.playlist_id) AS is_playlist_owner)));

-- playlist_songs
CREATE POLICY "Users can view songs in their own playlists"
  ON public.playlist_songs FOR SELECT TO authenticated
  USING ((EXISTS (SELECT 1 FROM public.playlists p WHERE ((p.id = playlist_songs.playlist_id) AND (p.user_id = (SELECT auth.uid() AS uid))))));
CREATE POLICY "Users can view songs in accessible playlists"
  ON public.playlist_songs FOR SELECT TO authenticated
  USING ((SELECT public.can_view_playlist(playlist_songs.playlist_id) AS can_view_playlist));
CREATE POLICY "Users can add songs to their own playlists"
  ON public.playlist_songs FOR INSERT TO authenticated
  WITH CHECK ((EXISTS (SELECT 1 FROM public.playlists p WHERE ((p.id = playlist_songs.playlist_id) AND (p.user_id = (SELECT auth.uid() AS uid))))));
CREATE POLICY "Collaborators can add songs to editable playlists"
  ON public.playlist_songs FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.can_edit_playlist(playlist_songs.playlist_id) AS can_edit_playlist));
CREATE POLICY "Users can update songs in their own playlists"
  ON public.playlist_songs FOR UPDATE TO authenticated
  USING ((EXISTS (SELECT 1 FROM public.playlists p WHERE ((p.id = playlist_songs.playlist_id) AND (p.user_id = (SELECT auth.uid() AS uid))))))
  WITH CHECK ((EXISTS (SELECT 1 FROM public.playlists p WHERE ((p.id = playlist_songs.playlist_id) AND (p.user_id = (SELECT auth.uid() AS uid))))));
CREATE POLICY "Collaborators can update songs in editable playlists"
  ON public.playlist_songs FOR UPDATE TO authenticated
  USING ((SELECT public.can_edit_playlist(playlist_songs.playlist_id) AS can_edit_playlist))
  WITH CHECK ((SELECT public.can_edit_playlist(playlist_songs.playlist_id) AS can_edit_playlist));
CREATE POLICY "Users can remove songs from their own playlists"
  ON public.playlist_songs FOR DELETE TO authenticated
  USING ((EXISTS (SELECT 1 FROM public.playlists p WHERE ((p.id = playlist_songs.playlist_id) AND (p.user_id = (SELECT auth.uid() AS uid))))));
CREATE POLICY "Collaborators can remove songs from editable playlists"
  ON public.playlist_songs FOR DELETE TO authenticated
  USING ((SELECT public.can_edit_playlist(playlist_songs.playlist_id) AS can_edit_playlist));

-- playlists
CREATE POLICY "Users can view their own playlists"
  ON public.playlists FOR SELECT TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can view accessible playlists"
  ON public.playlists FOR SELECT TO authenticated
  USING ((SELECT public.can_view_playlist(playlists.id) AS can_view_playlist));
CREATE POLICY "Users can create their own playlists"
  ON public.playlists FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can update their own playlists"
  ON public.playlists FOR UPDATE TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id))
  WITH CHECK (((SELECT auth.uid() AS uid) = user_id));
CREATE POLICY "Users can delete their own playlists"
  ON public.playlists FOR DELETE TO authenticated
  USING (((SELECT auth.uid() AS uid) = user_id));

-- profiles
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT TO authenticated
  USING (((SELECT auth.uid() AS uid) = id));
CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid() AS uid) = id));
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (((SELECT auth.uid() AS uid) = id))
  WITH CHECK (((SELECT auth.uid() AS uid) = id));

-- songs
CREATE POLICY "Songs are readable by everyone"
  ON public.songs FOR SELECT TO anon, authenticated
  USING (true);
CREATE POLICY "Admins can insert songs"
  ON public.songs FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can update songs"
  ON public.songs FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin() AS is_admin))
  WITH CHECK ((SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can delete songs"
  ON public.songs FOR DELETE TO authenticated
  USING ((SELECT public.is_admin() AS is_admin));

-- ============================================================================
-- 7. Least-privilege GRANT / REVOKE & ALTER DEFAULT PRIVILEGES
-- ============================================================================
REVOKE ALL ON TABLE
  public.admins,
  public.artists,
  public.favorites,
  public.listening_history,
  public.playlist_collaborators,
  public.playlist_songs,
  public.playlists,
  public.profiles,
  public.songs
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.admins TO authenticated;
GRANT SELECT ON TABLE public.artists TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.artists TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.favorites TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.listening_history TO authenticated;
GRANT SELECT, DELETE ON TABLE public.playlist_collaborators TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.playlist_songs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.playlists TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.songs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.songs TO authenticated;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.is_playlist_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_playlist_owner(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.can_view_playlist(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_playlist(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.can_edit_playlist(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_playlist(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_playlist_collaborators(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_playlist_collaborators(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_playlist_collaborators_v2(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_playlist_collaborators_v2(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.join_playlist(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_playlist(text) TO authenticated;

REVOKE ALL ON FUNCTION public.reset_playlist_invite_code(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reset_playlist_invite_code(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.get_listening_stats(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_listening_stats(text, integer) TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 8. Realtime publication
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'playlist_songs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.playlist_songs;
  END IF;
END $$;

-- ============================================================================
-- 9. Storage buckets & storage.objects policies
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'songs',
  'songs',
  false,
  52428800,
  ARRAY[
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/ogg',
    'audio/mp4',
    'audio/aac',
    'audio/flac',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- songs bucket policies
CREATE POLICY "Authenticated read access for songs bucket"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'songs'::text);
CREATE POLICY "Block anon read on songs bucket"
  ON storage.objects AS RESTRICTIVE FOR SELECT TO anon
  USING (bucket_id <> 'songs'::text);
CREATE POLICY "Admins can insert into songs bucket"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'songs'::text) AND (SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can update songs bucket objects"
  ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'songs'::text) AND (SELECT public.is_admin() AS is_admin))
  WITH CHECK ((bucket_id = 'songs'::text) AND (SELECT public.is_admin() AS is_admin));
CREATE POLICY "Admins can delete songs bucket objects"
  ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'songs'::text) AND (SELECT public.is_admin() AS is_admin));

-- avatars bucket policies
CREATE POLICY "Avatars bucket is readable by authenticated users"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars'::text);
CREATE POLICY "Deny anon read on avatars bucket"
  ON storage.objects AS RESTRICTIVE FOR SELECT TO anon
  USING (bucket_id <> 'avatars'::text);
CREATE POLICY "Users can upload their own avatar"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = ((SELECT auth.uid() AS uid))::text));
CREATE POLICY "Users can update their own avatar"
  ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = ((SELECT auth.uid() AS uid))::text))
  WITH CHECK ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = ((SELECT auth.uid() AS uid))::text));
CREATE POLICY "Users can delete their own avatar"
  ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = ((SELECT auth.uid() AS uid))::text));
