GRANT SELECT ON public.players TO anon, authenticated;
GRANT UPDATE (name, bio, avatar_url, photo_url) ON public.players TO authenticated;
GRANT ALL ON public.players TO service_role;

REVOKE SELECT (user_id, telegram_id, has_password, migration_completed, password_reset_required, password_changed_at, last_login_at, telegram_username, photo_url, is_guest) ON public.players FROM anon;

GRANT SELECT (
  id,
  handle,
  name,
  rating,
  wins,
  losses,
  avatar_url,
  bio,
  status,
  handicap,
  created_at,
  updated_at
) ON public.players TO anon;

GRANT SELECT (
  id,
  user_id,
  handle,
  name,
  rating,
  wins,
  losses,
  avatar_url,
  bio,
  status,
  handicap,
  telegram_id,
  telegram_username,
  photo_url,
  has_password,
  migration_completed,
  password_reset_required,
  password_changed_at,
  last_login_at,
  is_guest,
  created_at,
  updated_at
) ON public.players TO authenticated;

GRANT EXECUTE ON FUNCTION public.ensure_my_player(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_auth_completed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_login_seen() TO authenticated;