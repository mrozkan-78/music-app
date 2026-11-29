# Security Audit Report (`Bt_Lab`)

**Audit Date:** 2026-11-29  
**Scope:** Supabase project `Bt_Lab` (`public` schema tables, RLS policies, table/default grants, SQL functions, Storage buckets/policies, Realtime publication) and the Expo/React Native client codebase (`src/`).  
**Note:** No secrets, keys, tokens, user IDs, or email addresses are included in this report.

---

## 1. Executive Summary

All 11 tables in the `public` schema have Row Level Security (RLS) enabled, all 8 custom SQL functions use a fixed empty `search_path = ""` and deny `PUBLIC`/`anon` execution, the `songs` Storage bucket is private (`public = false`) and restricted to authenticated signed URLs, and no secret keys or session tokens are exposed or logged in client code.

During this audit, overly broad table-level `TRUNCATE`, `TRIGGER`, and `REFERENCES` grants (caused by `postgres` default privileges in `public`), unnecessary `anon` grants on 9 private tables, and an unused `DELETE` grant on `public.profiles` were identified and revoked via migration `harden_least_privilege_grants_and_default_acl`.

---

## 2. `public` Schema Tables, RLS Policies, and Least-Privilege Grants

All 11 tables (including legacy `todos` and `pomodoro_stats` from an earlier app sharing `Bt_Lab`) have `rls_enabled = true`.

| Table | RLS | `anon` Grants (Final) | `authenticated` Grants (Final) | RLS Policy Summary |
| :--- | :---: | :--- | :--- | :--- |
| `admins` | Enabled | *(none)* | `SELECT` | `SELECT`: own row only (`auth.uid() = user_id`). No client write policies. |
| `artists` | Enabled | `SELECT` | `SELECT, INSERT, UPDATE, DELETE` | `SELECT`: public (`true`). `INSERT/UPDATE/DELETE`: `is_admin()` only. |
| `favorites` | Enabled | *(none)* | `SELECT, INSERT, DELETE` | `SELECT/INSERT/DELETE`: owner only (`auth.uid() = user_id`). |
| `listening_history` | Enabled | *(none)* | `SELECT, INSERT, DELETE` | `SELECT/INSERT/DELETE`: owner only (`auth.uid() = user_id`). |
| `playlist_collaborators` | Enabled | *(none)* | `SELECT, DELETE` | `SELECT`: `can_view_playlist(playlist_id)`. `DELETE`: self (`auth.uid() = user_id`) or `is_playlist_owner(playlist_id)`. No client `INSERT`/`UPDATE` (only via `join_playlist` RPC). |
| `playlist_songs` | Enabled | *(none)* | `SELECT, INSERT, UPDATE, DELETE` | `SELECT`: owner or `can_view_playlist(playlist_id)`. `INSERT/UPDATE/DELETE`: owner or `can_edit_playlist(playlist_id)`. |
| `playlists` | Enabled | *(none)* | `SELECT, INSERT, UPDATE, DELETE` | `SELECT`: owner or `can_view_playlist(id)` (public or collaborator). `INSERT/UPDATE/DELETE`: owner only (`auth.uid() = user_id`). |
| `profiles` | Enabled | *(none)* | `SELECT, INSERT, UPDATE` | `SELECT/INSERT/UPDATE`: own profile only (`auth.uid() = id`). |
| `songs` | Enabled | `SELECT` | `SELECT, INSERT, UPDATE, DELETE` | `SELECT`: public metadata (`true`). `INSERT/UPDATE/DELETE`: `is_admin()` only. |
| `todos` *(legacy)* | Enabled | *(none)* | `SELECT, INSERT, UPDATE, DELETE` | `SELECT/INSERT/UPDATE/DELETE`: owner only (`auth.uid() = user_id`). Legacy functionality preserved. |
| `pomodoro_stats` *(legacy)* | Enabled | *(none)* | `SELECT, INSERT, UPDATE, DELETE` | `SELECT/INSERT/UPDATE/DELETE`: owner only (`auth.uid() = user_id`). Legacy functionality preserved. |

### Least-Privilege Remediations Applied (`harden_least_privilege_grants_and_default_acl`)
1. Revoked `TRUNCATE`, `TRIGGER`, and `REFERENCES` on all `public` tables from both `anon` and `authenticated`.
2. Revoked all privileges from `anon` on all 9 non-catalog tables (`admins`, `favorites`, `listening_history`, `playlist_collaborators`, `playlist_songs`, `playlists`, `profiles`, `todos`, `pomodoro_stats`), leaving `anon` with `SELECT` only on `songs` and `artists` for signed-out catalog browsing.
3. Revoked unused `DELETE` privilege on `public.profiles` from `authenticated`.

### Default Privileges (`pg_default_acl`) Analysis & Recommendation
- **Finding:** `pg_default_acl` for `role = postgres` in `schema = public` previously granted `TRUNCATE, REFERENCES, TRIGGER` (`Dxtm`) to both `anon` and `authenticated` on newly created tables while granting no DML privileges (`SELECT`/`INSERT`/`UPDATE`/`DELETE`). This caused both unnecessary DDL privileges and missing `SELECT` errors on new tables.
- **Remediation:** Executed `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE TRUNCATE, TRIGGER, REFERENCES ON TABLES FROM anon, authenticated;`.
- **Convention for Future Migrations:** Whenever creating a new table in `public`, always enable RLS immediately and explicitly `GRANT` only the exact DML commands required for `authenticated` (and `anon`, if applicable). Never rely on implicit default table grants.

---

## 3. SQL Functions Audit

| Function | Mode | `search_path` | `PUBLIC` Exec | `anon` Exec | `authenticated` Exec | Notes |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| `is_admin()` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Checks `public.admins` for `auth.uid()` without exposing other rows. |
| `is_playlist_owner(uuid)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Zero-recursion RLS helper. |
| `can_view_playlist(uuid)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Zero-recursion RLS helper (public, owner, or collaborator). |
| `can_edit_playlist(uuid)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Zero-recursion RLS helper (owner or collaborator). |
| `join_playlist(text)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Validates invite code and inserts caller into `playlist_collaborators`. |
| `reset_playlist_invite_code(uuid)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Verifies `is_playlist_owner` before rotating random invite code. |
| `get_playlist_collaborators(uuid)` | `SECURITY DEFINER` | `""` (fixed) | No | No | Yes | Verifies `can_view_playlist`; returns display names only (no emails). |
| `get_listening_stats(text, int)` | `SECURITY INVOKER` | `""` (fixed) | No | No | Yes | Scoped to `auth.uid()`, runs with caller's RLS. |

All 8 functions already followed least privilege (`PUBLIC` and `anon` execute revoked, fixed `search_path = ""`).

---

## 4. Storage & Realtime Audit

### Storage (`storage.buckets` & `storage.objects`)
- **Buckets:** Single bucket `songs` with **`public = false`**.
- **Policies on `storage.objects`:**
  - `Block anon read on songs bucket` (`RESTRICTIVE`, `SELECT`, `anon`): `bucket_id <> 'songs'` — blocks `anon` from reading any object in `songs`.
  - `Authenticated read access for songs bucket` (`PERMISSIVE`, `SELECT`, `authenticated`): `bucket_id = 'songs'` — enables authenticated clients to request 1-hour signed URLs (`createSignedUrl` / `createSignedUrls`).
  - `Admins can insert into songs bucket` (`INSERT`, `authenticated`): `bucket_id = 'songs' AND is_admin()`.
  - `Admins can update songs bucket objects` (`UPDATE`, `authenticated`): `bucket_id = 'songs' AND is_admin()`.
  - `Admins can delete songs bucket objects` (`DELETE`, `authenticated`): `bucket_id = 'songs' AND is_admin()`.
- **HTTP Verification:** Legacy public URL `/storage/v1/object/public/songs/...` returns **HTTP 400**.

### Realtime (`supabase_realtime`)
- **Published Tables:** `public.playlist_songs` only.
- **RLS Compatibility:** `playlist_songs` has RLS enabled (`can_view_playlist(playlist_id)`), ensuring Realtime broadcasts only reach authenticated users who have access to that playlist.

---

## 5. SQL Role Scenario Verification Matrix

Tested via PostgreSQL `SET LOCAL ROLE` and JWT claims simulation (no temporary database users created):
- **`anon`**: Unauthenticated role.
- **`User A`**: Authenticated account (playlist owner + admin).
- **`User B`**: Simulated authenticated non-admin, non-owner account (claims-only).

| Target | Operation | Role | Expected | Actual |
| :--- | :--- | :--- | :--- | :--- |
| `public.songs` | `SELECT` | `anon` | Allowed | Allowed |
| `public.artists` | `SELECT` | `anon` | Allowed | Allowed |
| `public.songs` | `INSERT` | `anon` | Denied (`42501`) | Denied (`42501`) |
| `admins`, `favorites`, `listening_history`, `playlists`, `playlist_songs`, `playlist_collaborators`, `profiles`, `todos`, `pomodoro_stats` | `SELECT` | `anon` | Denied (`42501`) | Denied (`42501`) |
| `storage.objects` (`songs`) | `SELECT` | `anon` | `0` rows | `0` rows |
| `public.admins` | `SELECT` (own row) | `User A` | `1` row | `1` row |
| `public.admins` | `INSERT` | `User A` | Denied (`42501`) | Denied (`42501`) |
| `public.playlists`, `favorites`, `listening_history`, `profiles`, `todos`, `pomodoro_stats` | `SELECT` (own) | `User A` | Allowed | Allowed |
| `storage.objects` (`songs`) | `SELECT` | `User A` | Allowed (`> 0` rows) | Allowed (`> 0` rows) |
| `public.admins` | `SELECT` | `User B` | `0` rows | `0` rows |
| `favorites`, `listening_history`, `profiles`, `todos`, `pomodoro_stats` (User A's rows) | `SELECT` | `User B` | `0` rows | `0` rows |
| `playlists`, `playlist_songs`, `playlist_collaborators` (User A's private playlist) | `SELECT` | `User B` | `0` rows | `0` rows |
| `public.songs` | `INSERT` | `User B` | Denied (`42501`) | Denied (`42501`) |
| `public.artists` | `INSERT` | `User B` | Denied (`42501`) | Denied (`42501`) |
| `public.favorites` (for User A) | `INSERT` | `User B` | Denied (`42501`) | Denied (`42501`) |
| `storage.objects` (`songs`) | `SELECT` | `User B` | Allowed (`> 0` rows) | Allowed (`> 0` rows) |

---

## 6. Client Codebase Security Scan (`src/`)

- **Secret Keys:** Zero references to `service_role` or `sb_secret` in `src/`. Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are used.
- **Credential & Token Storage:** Passwords are never stored on device. Refresh tokens for one-tap login are stored exclusively in `expo-secure-store` (Keychain / Keystore); `AsyncStorage` stores only non-sensitive display metadata and offline caches.
- **Logging:** Zero `console.log` statements printing access tokens, refresh tokens, sessions, or signed URLs. Existing `console.warn` calls log only error messages and bucket object paths.
- **Sharing:** `src/utils/share.ts` shares only `music://` deep links (`music://song/<id>`, `music://playlist/<id>`, `music://join/<code>`) and never shares signed URLs.

---

## 7. Remaining Risks & Dashboard Action Items

1. **Leaked Password Protection (Supabase Auth Dashboard):** Currently disabled (`WARN` in Supabase Security Advisor). Enable **Leaked Password Protection** under *Authentication → Providers / Password Settings* if available on the project's plan.
2. **Custom SMTP & Localized Templates (Supabase Auth Dashboard):** On the free tier without custom SMTP, password reset uses link-based recovery (`{{ .ConfirmationURL }}`) and Supabase's hourly email rate limit applies. Configure custom SMTP to enable 6-digit OTP templates (`{{ .Token }}`), higher send limits, and localized Turkish emails.
3. **Superseded Permissive Storage Policy (Optional Cleanup):** `Public read access for songs bucket` on `storage.objects` is already neutralized for `anon` by the `RESTRICTIVE` policy `Block anon read on songs bucket` (verified `0` rows for `anon` and HTTP 400 on public URLs). Because `storage.objects` is owned by `supabase_storage_admin`, it can optionally be deleted in *Storage → Policies* in the Supabase Dashboard for visual cleanliness.
4. **`SECURITY DEFINER` Advisor Warnings:** Supabase Advisor flags the `SECURITY DEFINER` helper/RPC functions in `public` as executable by `authenticated`. This is intentional and required for zero-recursion RLS policies and secure invite-code joining; all pin `search_path = ""` and validate `auth.uid()` internally.

---

## Addendum: Private `avatars` Bucket & Profile Avatar Path

- **Bucket configuration:** Created private `avatars` bucket (`public = false`, `file_size_limit = 5242880` [5 MB], `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`).
- **Storage RLS policies (`storage.objects`):**
  - `SELECT` (`authenticated`): allowed for `bucket_id = 'avatars'` (enables collaborator avatars in shared playlists via 1-hour signed URLs).
  - `SELECT` (`anon`): explicitly blocked via `RESTRICTIVE` policy (`bucket_id <> 'avatars'`).
  - `INSERT` / `UPDATE` / `DELETE` (`authenticated`): strictly scoped to own folder `(storage.foldername(name))[1] = (select auth.uid())::text`.
- **Database schema & RPC:**
  - Added nullable `public.profiles.avatar_path` (inherits existing least-privilege `profiles` grants: `authenticated` `SELECT, INSERT, UPDATE`; `anon` zero grants).
  - Added `public.get_playlist_collaborators_v2(p_playlist_id uuid)` returning `avatar_path` alongside `display_name`, gated by `public.can_view_playlist(p_playlist_id)` with `SET search_path = ''`, `REVOKE ALL FROM PUBLIC, anon`, `GRANT EXECUTE TO authenticated`.
- **Client privacy:** Uploads are resized to `512x512` JPEG via `expo-image-manipulator` (stripping EXIF/GPS metadata). Signed-out "Continue with this account" cards use a compact local `128x128` JPEG copy in app documents, deleted automatically on "Remove from device" and full device sign-out.
- **SQL Role Verification:** Simulated `authenticated` User A, `authenticated` User B, and `anon` via `set_config('request.jwt.claims', ...)`:
  - User A `INSERT` to `<userA>/test.jpg`: **ALLOWED**
  - User B `INSERT` to `<userA>/hack.jpg`: **BLOCKED (RLS violation)**
  - `anon` `SELECT` on `bucket_id = 'avatars'`: **0 rows returned**

### Admin Artist Management & Rename/Merge RPC (2026-11-29)
- Added nullable `public.artists.dominant_color` (`^#[0-9A-Fa-f]{6}$` CHECK) and `public.artists.bio` (`char_length(bio) <= 300` CHECK). No new table or storage permissions were opened; artist photos live in the existing private `songs` bucket under `artists/` (admin write RLS, authenticated signed-URL reads).
- Added `public.admin_rename_or_merge_artist(p_old_name text, p_new_name text, p_merge boolean)` as `SECURITY DEFINER` with fixed `SET search_path = ''` (matching all other 8 `SECURITY DEFINER` functions, with every table/function reference fully schema-qualified: `public.*`, `pg_catalog.*`), `REVOKE ALL` from `PUBLIC, anon`, `GRANT EXECUTE` to `authenticated`, and an explicit `IF NOT public.is_admin() THEN RAISE EXCEPTION ... USING ERRCODE = '42501'` guard.
- **Note on atomic source-row deletion:** Supabase MCP's interactive confirmation for `DELETE` is auto-cancelled in non-interactive clients, so the full single-transaction version including `DELETE FROM public.artists WHERE id = v_source.id;` is provided in `supabase/migrations/admin_rename_or_merge_artist_atomic.sql` for one-time execution in Supabase Dashboard SQL Editor.
- Verified in `supabase/tests/rls_checks.sql` (transaction-rolled-back on `Bt_Lab`):
  - `anon` `PERFORM public.admin_rename_or_merge_artist(...)`: **BLOCKED (`insufficient_privilege`)**
  - Non-admin `authenticated` `PERFORM public.admin_rename_or_merge_artist(...)`: **BLOCKED (`42501` / Forbidden)**
  - Non-admin `authenticated` `INSERT INTO public.artists`: **BLOCKED (RLS violation)**
  - Admin `PERFORM public.admin_rename_or_merge_artist(...)`: **ALLOWED** (moves songs to target and fills missing target bio/image, rolled back)
