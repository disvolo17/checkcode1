
-- Super-admin RPCs: only player with handle='disvolo' can call.

CREATE OR REPLACE FUNCTION public._is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.players
    WHERE user_id = auth.uid()
      AND lower(handle) = 'disvolo'
  );
$$;

CREATE OR REPLACE FUNCTION public.super_admin_grant_shards(_player_id uuid, _amount int)
RETURNS public.achievement_points
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_row public.achievement_points;
BEGIN
  IF NOT public._is_super_admin() THEN
    RAISE EXCEPTION 'Доступ запрещён';
  END IF;
  IF _amount = 0 THEN RAISE EXCEPTION 'Сумма должна быть ненулевой'; END IF;

  INSERT INTO public.achievement_points(player_id, balance, lifetime_earned)
  VALUES (_player_id, GREATEST(0, _amount), GREATEST(_amount, 0))
  ON CONFLICT (player_id) DO UPDATE
    SET balance = GREATEST(0, public.achievement_points.balance + _amount),
        lifetime_earned = public.achievement_points.lifetime_earned + GREATEST(_amount, 0),
        updated_at = now()
  RETURNING * INTO v_row;
  RETURN v_row;
END $$;

CREATE OR REPLACE FUNCTION public.super_admin_grant_pack(_player_id uuid)
RETURNS SETOF public.sticker_inventory
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_super_admin() THEN
    RAISE EXCEPTION 'Доступ запрещён';
  END IF;
  RETURN QUERY SELECT * FROM public.admin_sticker_grant_pack(_player_id);
END $$;

CREATE OR REPLACE FUNCTION public.super_admin_create_tournament(_name text, _starts_at timestamptz DEFAULT NULL, _location text DEFAULT NULL)
RETURNS public.tournaments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_t public.tournaments;
BEGIN
  IF NOT public._is_super_admin() THEN
    RAISE EXCEPTION 'Доступ запрещён';
  END IF;
  IF _name IS NULL OR length(trim(_name)) < 2 THEN
    RAISE EXCEPTION 'Название турнира обязательно';
  END IF;
  INSERT INTO public.tournaments(name, starts_at, location, status)
  VALUES (trim(_name), _starts_at, NULLIF(_location, ''), 'registration')
  RETURNING * INTO v_t;
  RETURN v_t;
END $$;

GRANT EXECUTE ON FUNCTION public._is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_grant_shards(uuid, int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_grant_pack(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_create_tournament(text, timestamptz, text) TO authenticated;
