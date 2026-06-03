DROP FUNCTION IF EXISTS public.super_admin_grant_shards(uuid, integer);

CREATE OR REPLACE FUNCTION public.super_admin_grant_shards(_player_id uuid, _amount integer)
RETURNS public.sticker_wallet
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v_row public.sticker_wallet;
BEGIN
  IF NOT public._is_super_admin() THEN
    RAISE EXCEPTION 'Доступ запрещён';
  END IF;
  IF _amount = 0 THEN
    RAISE EXCEPTION 'Сумма должна быть ненулевой';
  END IF;

  INSERT INTO public.sticker_wallet(owner_id, shards)
  VALUES (_player_id, GREATEST(0, _amount))
  ON CONFLICT (owner_id) DO UPDATE
    SET shards = GREATEST(0, public.sticker_wallet.shards + _amount),
        updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END
$function$;