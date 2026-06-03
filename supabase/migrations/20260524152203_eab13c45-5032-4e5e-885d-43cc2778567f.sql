
DROP TRIGGER IF EXISTS trg_players_block_protected ON public.players;
DROP FUNCTION IF EXISTS public._players_block_protected_columns();

-- Revoke all column UPDATE privileges from client roles, then re-grant only safe ones.
REVOKE UPDATE ON public.players FROM anon, authenticated;
GRANT UPDATE (name, bio, avatar_url, photo_url) ON public.players TO authenticated;
-- anon should not be able to update anything (RLS already blocks but be explicit).
