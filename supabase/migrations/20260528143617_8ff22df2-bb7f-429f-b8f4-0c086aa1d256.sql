ALTER PUBLICATION supabase_realtime ADD TABLE public.sticker_wallet;
ALTER PUBLICATION supabase_realtime ADD TABLE public.achievement_points;
ALTER TABLE public.sticker_wallet REPLICA IDENTITY FULL;
ALTER TABLE public.achievement_points REPLICA IDENTITY FULL;
ALTER TABLE public.sticker_inventory REPLICA IDENTITY FULL;
ALTER TABLE public.sticker_journal REPLICA IDENTITY FULL;