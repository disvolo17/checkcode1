CREATE OR REPLACE FUNCTION public.sticker_dust_all_duplicates()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pid uuid := public._my_player_id();
  v_total int := 0;
  v_amt int;
  v_mult int;
  rec record;
BEGIN
  IF v_pid IS NULL THEN RAISE EXCEPTION 'Не авторизован'; END IF;

  FOR rec IN
    SELECT i.id AS inv_id, c.rarity, c.variant
    FROM public.sticker_inventory i
    JOIN public.sticker_cards c ON c.id = i.card_id
    WHERE i.owner_id = v_pid
      AND EXISTS (
        SELECT 1 FROM public.sticker_journal j
        WHERE j.owner_id = v_pid AND j.card_id = i.card_id
      )
  LOOP
    v_amt := CASE rec.rarity
      WHEN 'common' THEN 2 WHEN 'rare' THEN 5 WHEN 'epic' THEN 12
      WHEN 'legendary' THEN 30 WHEN 'mythic' THEN 80 ELSE 1 END;
    v_mult := CASE rec.variant
      WHEN 'holo' THEN 2 WHEN 'gold' THEN 5 WHEN 'signed' THEN 10 ELSE 1 END;
    v_total := v_total + (v_amt * v_mult);
    DELETE FROM public.sticker_inventory WHERE id = rec.inv_id;
  END LOOP;

  IF v_total > 0 THEN
    INSERT INTO public.sticker_wallet(owner_id, shards)
    VALUES (v_pid, v_total)
    ON CONFLICT (owner_id) DO UPDATE
      SET shards = sticker_wallet.shards + EXCLUDED.shards,
          updated_at = now();
  END IF;

  RETURN v_total;
END $$;

REVOKE EXECUTE ON FUNCTION public.sticker_dust_all_duplicates() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sticker_dust_all_duplicates() TO authenticated;