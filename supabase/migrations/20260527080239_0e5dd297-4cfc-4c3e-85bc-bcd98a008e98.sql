REVOKE ALL PRIVILEGES ON TABLE public.players FROM anon, authenticated;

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

GRANT UPDATE (name, bio, avatar_url, photo_url) ON public.players TO authenticated;
GRANT ALL ON TABLE public.players TO service_role;

GRANT EXECUTE ON FUNCTION public.ensure_my_player(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_auth_completed() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_password_login_seen() TO authenticated;