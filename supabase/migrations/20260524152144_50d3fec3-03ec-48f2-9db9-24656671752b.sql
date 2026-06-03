
-- 1. Lock down players UPDATE: prevent modifying sensitive columns directly.
CREATE OR REPLACE FUNCTION public._players_block_protected_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow SECURITY DEFINER functions / service role to bypass by checking auth.uid()
  -- auth.uid() is NULL for service role; in that case, allow.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.handle IS DISTINCT FROM OLD.handle
     OR NEW.rating IS DISTINCT FROM OLD.rating
     OR NEW.wins IS DISTINCT FROM OLD.wins
     OR NEW.losses IS DISTINCT FROM OLD.losses
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.handicap IS DISTINCT FROM OLD.handicap
     OR NEW.telegram_id IS DISTINCT FROM OLD.telegram_id
     OR NEW.telegram_username IS DISTINCT FROM OLD.telegram_username
     OR NEW.has_password IS DISTINCT FROM OLD.has_password
     OR NEW.password_reset_required IS DISTINCT FROM OLD.password_reset_required
     OR NEW.password_changed_at IS DISTINCT FROM OLD.password_changed_at
     OR NEW.migration_completed IS DISTINCT FROM OLD.migration_completed
     OR NEW.last_login_at IS DISTINCT FROM OLD.last_login_at
     OR NEW.is_guest IS DISTINCT FROM OLD.is_guest
  THEN
    RAISE EXCEPTION 'Изменение защищённых полей разрешено только через серверные функции';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_players_block_protected ON public.players;
CREATE TRIGGER trg_players_block_protected
BEFORE UPDATE ON public.players
FOR EACH ROW EXECUTE FUNCTION public._players_block_protected_columns();

-- 2. messages: require authentication for insert.
DROP POLICY IF EXISTS messages_insert_anyone ON public.messages;
CREATE POLICY messages_insert_authenticated
ON public.messages
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() IS NOT NULL
  AND char_length(trim(author_name)) BETWEEN 1 AND 40
  AND char_length(trim(content)) BETWEEN 1 AND 500
  AND EXISTS (SELECT 1 FROM public.players p WHERE p.user_id = auth.uid())
);

-- 3. registrations: only the authenticated player can register themselves.
DROP POLICY IF EXISTS registrations_insert_registered_player ON public.registrations;
CREATE POLICY registrations_insert_self
ON public.registrations
FOR INSERT
TO authenticated
WITH CHECK (
  player_id = public._my_player_id()
  AND EXISTS (
    SELECT 1 FROM public.tournaments t
    WHERE t.id = registrations.tournament_id AND t.status = 'registration'
  )
);

-- 4. Restrict sensitive sticker / point tables to owner only.
DROP POLICY IF EXISTS sticker_inventory_select_all ON public.sticker_inventory;
CREATE POLICY sticker_inventory_select_own
ON public.sticker_inventory
FOR SELECT
USING (owner_id = public._my_player_id());

DROP POLICY IF EXISTS sticker_wallet_select_all ON public.sticker_wallet;
CREATE POLICY sticker_wallet_select_own
ON public.sticker_wallet
FOR SELECT
USING (owner_id = public._my_player_id());

DROP POLICY IF EXISTS sticker_trades_select_all ON public.sticker_trades;
CREATE POLICY sticker_trades_select_involved
ON public.sticker_trades
FOR SELECT
USING (
  from_player_id = public._my_player_id()
  OR to_player_id = public._my_player_id()
);

DROP POLICY IF EXISTS pt_select_all ON public.point_transactions;
CREATE POLICY pt_select_own
ON public.point_transactions
FOR SELECT
USING (player_id = public._my_player_id());

-- 5. Avatars bucket: tighten write policies to owner-scoped folders (auth.uid()::text/...).
-- Read remains public (bucket is public for display).
DROP POLICY IF EXISTS "Avatar images are publicly accessible" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload an avatar" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can update an avatar" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can delete an avatar" ON storage.objects;
DROP POLICY IF EXISTS "Public read avatars" ON storage.objects;
DROP POLICY IF EXISTS "Avatars public read" ON storage.objects;
DROP POLICY IF EXISTS "Avatars insert" ON storage.objects;
DROP POLICY IF EXISTS "Avatars update" ON storage.objects;
DROP POLICY IF EXISTS "Avatars delete" ON storage.objects;

CREATE POLICY "Avatars public read"
ON storage.objects FOR SELECT
USING (bucket_id = 'avatars');

CREATE POLICY "Avatars insert own folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Avatars update own folder"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
)
WITH CHECK (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Avatars delete own folder"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'avatars'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
