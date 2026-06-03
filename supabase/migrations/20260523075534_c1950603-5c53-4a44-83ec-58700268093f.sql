
CREATE TABLE public.match_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL,
  voter_player_id uuid NOT NULL,
  voted_for_player_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, voter_player_id)
);

CREATE INDEX idx_match_votes_match ON public.match_votes(match_id);

ALTER TABLE public.match_votes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "match_votes_select_all" ON public.match_votes FOR SELECT USING (true);

CREATE POLICY "match_votes_insert_self" ON public.match_votes FOR INSERT
  WITH CHECK (
    voter_player_id = public._my_player_id()
    AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id
        AND m.winner_id IS NULL
        AND m.is_bye = false
        AND voted_for_player_id IN (m.player1_id, m.player2_id)
    )
  );

CREATE POLICY "match_votes_update_self" ON public.match_votes FOR UPDATE
  USING (voter_player_id = public._my_player_id())
  WITH CHECK (
    voter_player_id = public._my_player_id()
    AND EXISTS (
      SELECT 1 FROM public.matches m
      WHERE m.id = match_id
        AND m.winner_id IS NULL
        AND m.is_bye = false
        AND voted_for_player_id IN (m.player1_id, m.player2_id)
    )
  );

CREATE POLICY "match_votes_delete_self" ON public.match_votes FOR DELETE
  USING (voter_player_id = public._my_player_id());

CREATE TRIGGER match_votes_touch BEFORE UPDATE ON public.match_votes
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER PUBLICATION supabase_realtime ADD TABLE public.match_votes;
