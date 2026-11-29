-- Run this migration once in the Supabase Dashboard SQL Editor for Bt_Lab
-- to move the source artist row DELETE directly inside the single-transaction RPC.
-- (The Supabase MCP server requires an interactive confirmation for DELETE statements,
-- which is auto-cancelled in non-interactive clients.)

CREATE OR REPLACE FUNCTION public.admin_rename_or_merge_artist(
  p_old_name text,
  p_new_name text,
  p_merge boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $fn$
DECLARE
  v_old text := pg_catalog.btrim(COALESCE(p_old_name, ''));
  v_new text := pg_catalog.btrim(COALESCE(p_new_name, ''));
  v_source public.artists%ROWTYPE;
  v_target public.artists%ROWTYPE;
  v_has_source boolean := false;
  v_has_target boolean := false;
  v_affected_songs integer := 0;
  v_obsolete_image text := null;
  v_action text := 'renamed';
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin only' USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.char_length(v_old) = 0 OR pg_catalog.char_length(v_new) = 0 THEN
    RAISE EXCEPTION 'Artist name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF v_old = v_new THEN
    RETURN pg_catalog.jsonb_build_object(
      'action', 'noop',
      'affected_songs', 0,
      'target_name', v_new,
      'obsolete_image_url', null
    );
  END IF;

  SELECT * INTO v_source FROM public.artists WHERE name = v_old LIMIT 1;
  v_has_source := FOUND;

  SELECT * INTO v_target FROM public.artists WHERE name = v_new LIMIT 1;
  v_has_target := FOUND;

  IF v_has_target AND (NOT v_has_source OR v_target.id <> v_source.id) AND NOT p_merge THEN
    RAISE EXCEPTION 'ARTIST_TARGET_EXISTS: %', v_new USING ERRCODE = '23505';
  END IF;

  UPDATE public.songs
  SET artist = v_new
  WHERE pg_catalog.btrim(artist) = v_old;
  GET DIAGNOSTICS v_affected_songs = ROW_COUNT;

  IF v_has_target AND v_has_source AND v_target.id <> v_source.id THEN
    IF v_target.image_url IS NOT NULL AND pg_catalog.btrim(v_target.image_url) <> ''
       AND v_source.image_url IS NOT NULL AND pg_catalog.btrim(v_source.image_url) <> ''
       AND v_source.image_url <> v_target.image_url THEN
      v_obsolete_image := v_source.image_url;
    END IF;

    UPDATE public.artists
    SET
      image_url = COALESCE(NULLIF(pg_catalog.btrim(image_url), ''), v_source.image_url),
      bio = COALESCE(NULLIF(pg_catalog.btrim(bio), ''), v_source.bio),
      dominant_color = COALESCE(dominant_color, v_source.dominant_color)
    WHERE id = v_target.id;

    DELETE FROM public.artists WHERE id = v_source.id;
    v_action := 'merged';
  ELSIF v_has_source AND NOT v_has_target THEN
    UPDATE public.artists
    SET name = v_new
    WHERE id = v_source.id;
    v_action := 'renamed';
  ELSIF NOT v_has_source AND v_has_target THEN
    v_action := 'merged';
  ELSE
    INSERT INTO public.artists (name)
    VALUES (v_new)
    ON CONFLICT (name) DO NOTHING;
    v_action := 'renamed';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'action', v_action,
    'affected_songs', v_affected_songs,
    'target_name', v_new,
    'obsolete_image_url', v_obsolete_image
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.admin_rename_or_merge_artist(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_rename_or_merge_artist(text, text, boolean) TO authenticated;
