
-- 1) PLAYERS: hide sensitive columns from public/anon/authenticated SELECT
-- Revoke broad SELECT and re-grant only safe public columns.
REVOKE SELECT ON public.players FROM anon, authenticated;
GRANT SELECT (
  id, handle, name, rating, wins, losses, status,
  avatar_url, photo_url, bio, handicap, is_guest,
  created_at, updated_at
) ON public.players TO anon, authenticated;

-- 2) STORAGE: remove over-permissive duplicate avatars policies + broad listing
DROP POLICY IF EXISTS "avatars_public_read" ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_insert" ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_update" ON storage.objects;
DROP POLICY IF EXISTS "avatars_public_delete" ON storage.objects;
-- Replace broad "SELECT all in bucket" with a restricted SELECT.
-- Public CDN access at /storage/v1/object/public/avatars/* continues to work
-- because the bucket is marked public; the policy only governs API list/get
-- against storage.objects, which we now scope to the user's own folder.
DROP POLICY IF EXISTS "Avatars public read" ON storage.objects;
CREATE POLICY "Avatars owner can list own folder"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- 3) SECURITY DEFINER functions: lock down EXECUTE
-- Default: nobody can execute. Re-grant only what clients actually need.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT n.nspname, p.proname,
           pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef = true
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated;',
      r.nspname, r.proname, r.args
    );
  END LOOP;
END $$;

-- Re-grant only end-user-callable RPCs to authenticated
GRANT EXECUTE ON FUNCTION public.ensure_my_player(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_auth_completed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_login_seen() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_player_avatar(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_player_handicap(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_player_achievements(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_buy_pack() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_place(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_dust_duplicate(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_trade_create(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_trade_respond(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_trade_cancel(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_mark_seen(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.sticker_ensure_card(uuid) TO authenticated;

-- 3b) set_player_avatar / set_player_handicap had no caller authorization.
-- Force the caller to act only on their own player row.
CREATE OR REPLACE FUNCTION public.set_player_avatar(_player_id uuid, _avatar_url text)
 RETURNS public.players
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  player_row public.players;
  v_my uuid := public._my_player_id();
BEGIN
  IF v_my IS NULL OR v_my <> _player_id THEN
    RAISE EXCEPTION 'Нет прав на изменение этого профиля';
  END IF;
  UPDATE public.players
    SET avatar_url = NULLIF(_avatar_url, ''),
        updated_at = now()
    WHERE id = _player_id
    RETURNING * INTO player_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Игрок не найден';
  END IF;
  RETURN player_row;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_player_handicap(_player_id uuid, _handicap integer)
 RETURNS public.players
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  player_row public.players;
  v_my uuid := public._my_player_id();
BEGIN
  IF _handicap IS NULL OR _handicap < -50 OR _handicap > 50 THEN
    RAISE EXCEPTION 'Фора должна быть от -50 до 50';
  END IF;
  IF v_my IS NULL OR v_my <> _player_id THEN
    RAISE EXCEPTION 'Нет прав на изменение этой форы';
  END IF;
  UPDATE public.players
    SET handicap = _handicap,
        updated_at = now()
    WHERE id = _player_id
    RETURNING * INTO player_row;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Игрок не найден';
  END IF;
  RETURN player_row;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.set_player_avatar(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_player_handicap(uuid, integer) TO authenticated;
