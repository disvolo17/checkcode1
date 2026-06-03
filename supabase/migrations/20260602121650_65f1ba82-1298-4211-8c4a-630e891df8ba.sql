REVOKE SELECT ON public.players FROM anon;
REVOKE SELECT ON public.players FROM authenticated;

GRANT SELECT (
  id, handle, name, rating, wins, losses, status, avatar_url,
  bio, handicap, is_guest, photo_url, created_at, updated_at
) ON public.players TO anon;

GRANT SELECT (
  id, handle, name, rating, wins, losses, status, avatar_url,
  bio, handicap, is_guest, photo_url, created_at, updated_at, user_id
) ON public.players TO authenticated;

REVOKE EXECUTE ON FUNCTION public._is_super_admin() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public._is_super_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public._is_super_admin() TO authenticated;

ALTER PUBLICATION supabase_realtime DROP TABLE public.sticker_inventory;
ALTER PUBLICATION supabase_realtime DROP TABLE public.sticker_wallet;
ALTER PUBLICATION supabase_realtime DROP TABLE public.sticker_trades;