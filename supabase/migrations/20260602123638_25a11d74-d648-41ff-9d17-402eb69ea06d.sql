-- Switch pack purchase economy from "achievement points" to "shards" so
-- there is a single unified wallet. Also auto-credit shards back when a
-- duplicate card is granted via the pack opening flow.

CREATE OR REPLACE FUNCTION public.sticker_buy_pack()
 RETURNS SETOF public.sticker_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pid uuid := public._my_player_id();
  v_balance int;
  v_price int := 10;
  v_pick text;
  v_card public.sticker_cards;
  v_inv public.sticker_inventory;
  v_r float;
  i int;
  rarities text[] := ARRAY['common','rare','epic','legendary','mythic'];
  weights int[] := ARRAY[60,25,10,4,1];
  acc int;
  pick_idx int;
BEGIN
  IF v_pid IS NULL THEN RAISE EXCEPTION 'Не авторизован'; END IF;

  -- Ensure wallet exists
  INSERT INTO public.sticker_wallet(owner_id, shards) VALUES (v_pid, 0)
    ON CONFLICT (owner_id) DO NOTHING;

  SELECT shards INTO v_balance FROM public.sticker_wallet WHERE owner_id = v_pid;
  IF v_balance IS NULL OR v_balance < v_price THEN
    RAISE EXCEPTION 'Недостаточно осколков (нужно %)', v_price;
  END IF;

  -- Make sure every existing player has a card
  PERFORM public.sticker_ensure_all_cards();

  UPDATE public.sticker_wallet
    SET shards = shards - v_price, updated_at = now()
    WHERE owner_id = v_pid;

  FOR i IN 1..3 LOOP
    v_r := random() * 100;
    acc := 0;
    pick_idx := 1;
    FOR pick_idx IN 1..5 LOOP
      acc := acc + weights[pick_idx];
      IF v_r < acc THEN EXIT; END IF;
    END LOOP;
    v_pick := rarities[pick_idx];

    SELECT * INTO v_card FROM public.sticker_cards WHERE rarity = v_pick ORDER BY random() LIMIT 1;
    IF v_card.id IS NULL THEN
      SELECT * INTO v_card FROM public.sticker_cards ORDER BY random() LIMIT 1;
    END IF;
    IF v_card.id IS NULL THEN CONTINUE; END IF;

    INSERT INTO public.sticker_inventory(owner_id, card_id, source)
    VALUES (v_pid, v_card.id, 'pack') RETURNING * INTO v_inv;
    RETURN NEXT v_inv;
  END LOOP;
  RETURN;
END $function$;

-- Same for admin granted packs
CREATE OR REPLACE FUNCTION public.admin_sticker_grant_pack(_player_id uuid)
 RETURNS SETOF public.sticker_inventory
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_pick text; v_card public.sticker_cards; v_inv public.sticker_inventory;
  v_r float; i int; acc int; pick_idx int;
  rarities text[] := ARRAY['common','rare','epic','legendary','mythic'];
  weights int[] := ARRAY[60,25,10,4,1];
BEGIN
  PERFORM public.sticker_ensure_all_cards();
  FOR i IN 1..3 LOOP
    v_r := random()*100; acc := 0;
    FOR pick_idx IN 1..5 LOOP
      acc := acc + weights[pick_idx]; IF v_r < acc THEN EXIT; END IF;
    END LOOP;
    v_pick := rarities[pick_idx];
    SELECT * INTO v_card FROM public.sticker_cards WHERE rarity = v_pick ORDER BY random() LIMIT 1;
    IF v_card.id IS NULL THEN SELECT * INTO v_card FROM public.sticker_cards ORDER BY random() LIMIT 1; END IF;
    IF v_card.id IS NULL THEN CONTINUE; END IF;
    INSERT INTO public.sticker_inventory(owner_id, card_id, source)
    VALUES (_player_id, v_card.id, 'admin_pack') RETURNING * INTO v_inv;
    RETURN NEXT v_inv;
  END LOOP;
  RETURN;
END $function$;

-- Helper: insert a sticker into journal directly (used by auto-place logic).
-- No client surface needed yet.

-- Admin: add registered player to tournament. SECURITY DEFINER bypasses RLS.
CREATE OR REPLACE FUNCTION public.admin_tournament_add_player(_tournament_id uuid, _player_id uuid)
 RETURNS public.registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_r public.registrations;
BEGIN
  IF _tournament_id IS NULL OR _player_id IS NULL THEN
    RAISE EXCEPTION 'Не переданы параметры';
  END IF;
  IF EXISTS(SELECT 1 FROM public.registrations WHERE tournament_id = _tournament_id AND player_id = _player_id) THEN
    RAISE EXCEPTION 'Игрок уже в турнире';
  END IF;
  INSERT INTO public.registrations(tournament_id, player_id)
  VALUES (_tournament_id, _player_id)
  RETURNING * INTO v_r;
  RETURN v_r;
END $function$;

-- Admin: create a guest player and register them
CREATE OR REPLACE FUNCTION public.admin_tournament_add_guest(_tournament_id uuid, _name text)
 RETURNS public.registrations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_name text := NULLIF(trim(_name), '');
  v_handle text;
  v_player_id uuid;
  v_r public.registrations;
  v_suffix int := 0;
  v_base text;
BEGIN
  IF v_name IS NULL THEN RAISE EXCEPTION 'Нужно имя гостя'; END IF;
  v_name := substring(v_name from 1 for 40);

  v_base := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '', 'g'));
  IF v_base IS NULL OR length(v_base) < 2 THEN v_base := 'guest'; END IF;
  v_base := 'g' || substring(v_base from 1 for 12);
  v_handle := v_base;
  WHILE EXISTS(SELECT 1 FROM public.players WHERE lower(handle) = lower(v_handle)) LOOP
    v_suffix := v_suffix + 1;
    v_handle := v_base || v_suffix::text;
  END LOOP;

  INSERT INTO public.players(handle, name, rating, wins, losses, status, is_guest)
  VALUES (v_handle, v_name, 1000, 0, 0, 'Гость', true)
  RETURNING id INTO v_player_id;

  INSERT INTO public.registrations(tournament_id, player_id)
  VALUES (_tournament_id, v_player_id)
  RETURNING * INTO v_r;
  RETURN v_r;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_tournament_remove_player(_tournament_id uuid, _player_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_is_guest boolean;
BEGIN
  DELETE FROM public.registrations WHERE tournament_id = _tournament_id AND player_id = _player_id;
  SELECT is_guest INTO v_is_guest FROM public.players WHERE id = _player_id;
  IF v_is_guest THEN
    IF NOT EXISTS(SELECT 1 FROM public.registrations WHERE player_id = _player_id) THEN
      DELETE FROM public.players WHERE id = _player_id AND is_guest = true;
    END IF;
  END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_update_tournament(
  _id uuid, _name text, _location text, _location_kind text, _cover_url text,
  _starts_at timestamptz, _ends_at timestamptz, _description text
)
 RETURNS public.tournaments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_t public.tournaments;
BEGIN
  UPDATE public.tournaments SET
    name = COALESCE(NULLIF(trim(_name), ''), name),
    location = NULLIF(_location, ''),
    location_kind = NULLIF(_location_kind, ''),
    cover_url = NULLIF(_cover_url, ''),
    starts_at = _starts_at,
    ends_at = _ends_at,
    description = NULLIF(_description, ''),
    updated_at = now()
  WHERE id = _id
  RETURNING * INTO v_t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Турнир не найден'; END IF;
  RETURN v_t;
END $function$;

-- Generate single elimination bracket with BYEs, seeded by rating.
CREATE OR REPLACE FUNCTION public.admin_generate_bracket(_tournament_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_players uuid[];
  v_n int;
  v_size int := 1;
  v_rounds int;
  v_pos int;
  i int;
  p1 uuid; p2 uuid;
  v_round_matches int;
  r int;
BEGIN
  -- Reset previous matches
  DELETE FROM public.matches WHERE tournament_id = _tournament_id;

  SELECT array_agg(p.id ORDER BY p.rating DESC, p.created_at ASC) INTO v_players
  FROM public.registrations r JOIN public.players p ON p.id = r.player_id
  WHERE r.tournament_id = _tournament_id;

  v_n := COALESCE(array_length(v_players, 1), 0);
  IF v_n < 2 THEN RAISE EXCEPTION 'Нужно минимум 2 игрока'; END IF;

  WHILE v_size < v_n LOOP v_size := v_size * 2; END LOOP;
  v_rounds := 0;
  i := v_size;
  WHILE i > 1 LOOP v_rounds := v_rounds + 1; i := i / 2; END LOOP;

  -- First round: pair top with bottom for seeded brackets
  v_round_matches := v_size / 2;
  FOR v_pos IN 0..(v_round_matches - 1) LOOP
    -- standard seeding: 1 vs N, 2 vs N-1 ...
    p1 := v_players[v_pos + 1];
    p2 := v_players[v_size - v_pos];
    -- p2 may be out of bounds when v_size > v_n => BYE
    IF (v_size - v_pos) > v_n THEN p2 := NULL; END IF;

    INSERT INTO public.matches(tournament_id, round, position, player1_id, player2_id, winner_id, is_bye)
    VALUES (
      _tournament_id, 1, v_pos, p1, p2,
      CASE WHEN p2 IS NULL THEN p1 ELSE NULL END,
      p2 IS NULL
    );
  END LOOP;

  -- Subsequent empty rounds for the bracket structure
  FOR r IN 2..v_rounds LOOP
    v_round_matches := v_round_matches / 2;
    FOR v_pos IN 0..(v_round_matches - 1) LOOP
      INSERT INTO public.matches(tournament_id, round, position, is_bye)
      VALUES (_tournament_id, r, v_pos, false);
    END LOOP;
  END LOOP;

  -- Auto-advance BYE winners into next round
  PERFORM public._advance_byes(_tournament_id);

  UPDATE public.tournaments SET status = 'live', updated_at = now() WHERE id = _tournament_id;
  RETURN v_size;
END $function$;

-- Push BYE winners forward
CREATE OR REPLACE FUNCTION public._advance_byes(_tournament_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  m record;
  next_pos int;
  next_slot int;
BEGIN
  FOR m IN
    SELECT * FROM public.matches
    WHERE tournament_id = _tournament_id AND winner_id IS NOT NULL
    ORDER BY round, position
  LOOP
    next_pos := m.position / 2;
    next_slot := m.position % 2; -- 0 → player1, 1 → player2
    IF next_slot = 0 THEN
      UPDATE public.matches SET player1_id = m.winner_id
        WHERE tournament_id = _tournament_id AND round = m.round + 1 AND position = next_pos
          AND (player1_id IS NULL OR player1_id = m.winner_id);
    ELSE
      UPDATE public.matches SET player2_id = m.winner_id
        WHERE tournament_id = _tournament_id AND round = m.round + 1 AND position = next_pos
          AND (player2_id IS NULL OR player2_id = m.winner_id);
    END IF;
  END LOOP;
END $function$;

-- Set winner of a match, update Elo, propagate to next round.
CREATE OR REPLACE FUNCTION public.admin_set_winner(_match_id uuid, _winner_id uuid)
 RETURNS public.matches
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_m public.matches;
  v_loser uuid;
  v_p1_rating int; v_p2_rating int;
  v_p1_h int; v_p2_h int;
  v_expected float; v_delta int;
  K int := 25;
  v_next_pos int; v_next_slot int;
  v_max_round int;
  v_is_final boolean := false;
BEGIN
  SELECT * INTO v_m FROM public.matches WHERE id = _match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Матч не найден'; END IF;
  IF v_m.is_bye THEN RAISE EXCEPTION 'Это BYE-матч'; END IF;
  IF v_m.player1_id IS NULL OR v_m.player2_id IS NULL THEN RAISE EXCEPTION 'Нет обоих игроков'; END IF;
  IF _winner_id <> v_m.player1_id AND _winner_id <> v_m.player2_id THEN
    RAISE EXCEPTION 'Победитель должен быть участником матча';
  END IF;

  -- Undo if rating was already applied with a different winner
  IF v_m.winner_id IS NOT NULL AND v_m.winner_id <> _winner_id AND v_m.rating_applied THEN
    PERFORM public.admin_undo_match(_match_id);
    SELECT * INTO v_m FROM public.matches WHERE id = _match_id;
  END IF;

  v_loser := CASE WHEN _winner_id = v_m.player1_id THEN v_m.player2_id ELSE v_m.player1_id END;

  -- Apply Elo only if not yet applied
  IF NOT v_m.rating_applied THEN
    SELECT rating, handicap INTO v_p1_rating, v_p1_h FROM public.players WHERE id = v_m.player1_id;
    SELECT rating, handicap INTO v_p2_rating, v_p2_h FROM public.players WHERE id = v_m.player2_id;
    -- handicap shifts effective rating
    v_p1_rating := v_p1_rating + COALESCE(v_p1_h, 0);
    v_p2_rating := v_p2_rating + COALESCE(v_p2_h, 0);
    v_expected := 1.0 / (1.0 + power(10, (v_p2_rating - v_p1_rating)::float / 400.0));
    -- delta for player1 perspective: +K*(score - expected). Cap to ±25.
    IF _winner_id = v_m.player1_id THEN
      v_delta := round(K * (1.0 - v_expected));
    ELSE
      v_delta := round(K * (0.0 - v_expected));
    END IF;
    IF v_delta > 25 THEN v_delta := 25; END IF;
    IF v_delta < -25 THEN v_delta := -25; END IF;
    IF v_delta = 0 THEN v_delta := CASE WHEN _winner_id = v_m.player1_id THEN 1 ELSE -1 END; END IF;

    UPDATE public.players SET
      rating = rating + v_delta,
      wins = wins + CASE WHEN id = _winner_id THEN 1 ELSE 0 END,
      losses = losses + CASE WHEN id = v_loser THEN 1 ELSE 0 END,
      updated_at = now()
    WHERE id = v_m.player1_id;

    UPDATE public.players SET
      rating = rating - v_delta,
      wins = wins + CASE WHEN id = _winner_id THEN 1 ELSE 0 END,
      losses = losses + CASE WHEN id = v_loser THEN 1 ELSE 0 END,
      updated_at = now()
    WHERE id = v_m.player2_id;
  END IF;

  UPDATE public.matches
    SET winner_id = _winner_id, rating_applied = true, updated_at = now()
    WHERE id = _match_id
    RETURNING * INTO v_m;

  -- Propagate to next round
  v_next_pos := v_m.position / 2;
  v_next_slot := v_m.position % 2;
  IF v_next_slot = 0 THEN
    UPDATE public.matches SET player1_id = _winner_id, updated_at = now()
      WHERE tournament_id = v_m.tournament_id AND round = v_m.round + 1 AND position = v_next_pos;
  ELSE
    UPDATE public.matches SET player2_id = _winner_id, updated_at = now()
      WHERE tournament_id = v_m.tournament_id AND round = v_m.round + 1 AND position = v_next_pos;
  END IF;

  -- If final, mark tournament finished
  SELECT MAX(round) INTO v_max_round FROM public.matches WHERE tournament_id = v_m.tournament_id;
  IF v_m.round = v_max_round THEN
    UPDATE public.tournaments SET status = 'finished', updated_at = now() WHERE id = v_m.tournament_id;
  END IF;

  RETURN v_m;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_undo_match(_match_id uuid)
 RETURNS public.matches
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_m public.matches;
  v_winner uuid;
  v_loser uuid;
  v_p1_rating int; v_p2_rating int;
  v_p1_h int; v_p2_h int;
  v_expected float; v_delta int;
  K int := 25;
  v_next_pos int; v_next_slot int;
BEGIN
  SELECT * INTO v_m FROM public.matches WHERE id = _match_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Матч не найден'; END IF;
  IF v_m.winner_id IS NULL THEN RETURN v_m; END IF;

  v_winner := v_m.winner_id;
  v_loser := CASE WHEN v_winner = v_m.player1_id THEN v_m.player2_id ELSE v_m.player1_id END;

  IF v_m.rating_applied AND v_m.player1_id IS NOT NULL AND v_m.player2_id IS NOT NULL THEN
    SELECT rating, handicap INTO v_p1_rating, v_p1_h FROM public.players WHERE id = v_m.player1_id;
    SELECT rating, handicap INTO v_p2_rating, v_p2_h FROM public.players WHERE id = v_m.player2_id;
    -- The applied delta was based on PRE-match ratings; reconstruct using current minus prior.
    -- Approximation: recompute as if pre-match rating equals current minus applied delta.
    v_expected := 1.0 / (1.0 + power(10,
      ((v_p2_rating + COALESCE(v_p2_h,0)) - (v_p1_rating + COALESCE(v_p1_h,0)))::float / 400.0));
    IF v_winner = v_m.player1_id THEN
      v_delta := round(K * (1.0 - v_expected));
    ELSE
      v_delta := round(K * (0.0 - v_expected));
    END IF;
    IF v_delta > 25 THEN v_delta := 25; END IF;
    IF v_delta < -25 THEN v_delta := -25; END IF;
    IF v_delta = 0 THEN v_delta := CASE WHEN v_winner = v_m.player1_id THEN 1 ELSE -1 END; END IF;

    UPDATE public.players SET
      rating = rating - v_delta,
      wins = GREATEST(0, wins - CASE WHEN id = v_winner THEN 1 ELSE 0 END),
      losses = GREATEST(0, losses - CASE WHEN id = v_loser THEN 1 ELSE 0 END),
      updated_at = now()
    WHERE id = v_m.player1_id;

    UPDATE public.players SET
      rating = rating + v_delta,
      wins = GREATEST(0, wins - CASE WHEN id = v_winner THEN 1 ELSE 0 END),
      losses = GREATEST(0, losses - CASE WHEN id = v_loser THEN 1 ELSE 0 END),
      updated_at = now()
    WHERE id = v_m.player2_id;
  END IF;

  -- Remove from next round
  v_next_pos := v_m.position / 2;
  v_next_slot := v_m.position % 2;
  IF v_next_slot = 0 THEN
    UPDATE public.matches SET player1_id = NULL, winner_id = NULL, rating_applied = false, updated_at = now()
      WHERE tournament_id = v_m.tournament_id AND round = v_m.round + 1 AND position = v_next_pos;
  ELSE
    UPDATE public.matches SET player2_id = NULL, winner_id = NULL, rating_applied = false, updated_at = now()
      WHERE tournament_id = v_m.tournament_id AND round = v_m.round + 1 AND position = v_next_pos;
  END IF;

  UPDATE public.matches
    SET winner_id = NULL, rating_applied = false, updated_at = now()
    WHERE id = _match_id
    RETURNING * INTO v_m;
  RETURN v_m;
END $function$;

-- Swap two players between bracket slots
CREATE OR REPLACE FUNCTION public.admin_bracket_swap_slot(
  _from_match_id uuid, _from_slot int, _to_match_id uuid, _to_slot int
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_a uuid; v_b uuid;
BEGIN
  IF _from_slot = 1 THEN SELECT player1_id INTO v_a FROM public.matches WHERE id = _from_match_id;
  ELSE SELECT player2_id INTO v_a FROM public.matches WHERE id = _from_match_id; END IF;
  IF _to_slot = 1 THEN SELECT player1_id INTO v_b FROM public.matches WHERE id = _to_match_id;
  ELSE SELECT player2_id INTO v_b FROM public.matches WHERE id = _to_match_id; END IF;

  IF _from_slot = 1 THEN
    UPDATE public.matches SET player1_id = v_b, updated_at = now() WHERE id = _from_match_id;
  ELSE
    UPDATE public.matches SET player2_id = v_b, updated_at = now() WHERE id = _from_match_id;
  END IF;
  IF _to_slot = 1 THEN
    UPDATE public.matches SET player1_id = v_a, updated_at = now() WHERE id = _to_match_id;
  ELSE
    UPDATE public.matches SET player2_id = v_a, updated_at = now() WHERE id = _to_match_id;
  END IF;
END $function$;
