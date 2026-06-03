
-- Fix: restore column-level SELECT grants needed for auth/session sync.
-- The previous lock-down removed user_id and other auth-flow columns,
-- which broke client lookups like .eq("user_id", auth.uid()) -> 403.

-- Authenticated users may read full set including their own auth-mapping columns.
GRANT SELECT (
  id, handle, name, rating, wins, losses, status,
  avatar_url, photo_url, bio, handicap, is_guest,
  user_id, telegram_id, telegram_username,
  has_password, migration_completed, password_reset_required,
  password_changed_at, last_login_at,
  created_at, updated_at
) ON public.players TO authenticated;

-- Anon stays restricted to non-sensitive public fields.
GRANT SELECT (
  id, handle, name, rating, wins, losses, status,
  avatar_url, photo_url, bio, handicap, is_guest,
  created_at, updated_at
) ON public.players TO anon;
