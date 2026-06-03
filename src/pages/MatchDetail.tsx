// Flashscore-style match detail page: player cards, stats, H2H, voting.
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Trophy, Vote, Swords } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { useCurrentPlayer } from "@/lib/currentPlayer";
import { toast } from "sonner";
import AuthDialog from "@/components/AuthDialog";

type Player = {
  id: string; handle: string; name: string; rating: number;
  wins: number; losses: number; avatar_url: string | null;
  handicap: number; is_guest: boolean; status: string | null;
};
type Match = {
  id: string; tournament_id: string; round: number; position: number;
  player1_id: string | null; player2_id: string | null;
  winner_id: string | null; is_bye: boolean; created_at: string;
};
type Tournament = { id: string; name: string; status: string };
type Vote = { id: string; match_id: string; voter_player_id: string; voted_for_player_id: string };
type RecentMatch = {
  id: string; winner_id: string | null; player1_id: string | null; player2_id: string | null;
  tournament_id: string; created_at: string; is_bye: boolean;
};

export default function MatchDetail() {
  const { id } = useParams<{ id: string }>();
  const mid = id!;
  const [me] = useCurrentPlayer();
  const [match, setMatch] = useState<Match | null>(null);
  const [tournament, setTournament] = useState<Tournament | null>(null);
  const [p1, setP1] = useState<Player | null>(null);
  const [p2, setP2] = useState<Player | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [h2h, setH2H] = useState<RecentMatch[]>([]);
  const [recent1, setRecent1] = useState<RecentMatch[]>([]);
  const [recent2, setRecent2] = useState<RecentMatch[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [pendingVote, setPendingVote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data: m } = await supabase.from("matches").select("*").eq("id", mid).single();
    if (!m) return;
    setMatch(m as Match);
    const { data: t } = await supabase.from("tournaments").select("id, name, status").eq("id", (m as Match).tournament_id).single();
    setTournament(t as Tournament | null);
    const ids = [(m as Match).player1_id, (m as Match).player2_id].filter(Boolean) as string[];
    if (ids.length) {
      const { data: ps } = await supabase
        .from("players")
        .select("id, handle, name, rating, wins, losses, avatar_url, handicap, is_guest, status")
        .in("id", ids);
      const map = new Map<string, Player>();
      (ps as Player[] ?? []).forEach((p) => map.set(p.id, p));
      setP1(map.get((m as Match).player1_id ?? "") ?? null);
      setP2(map.get((m as Match).player2_id ?? "") ?? null);
    }
    const { data: v } = await supabase.from("match_votes").select("*").eq("match_id", mid);
    setVotes((v as Vote[]) ?? []);

    // head-to-head + recent form
    if (ids.length === 2) {
      const [a, b] = ids;
      const { data: hh } = await supabase
        .from("matches")
        .select("id, winner_id, player1_id, player2_id, tournament_id, created_at, is_bye")
        .neq("id", mid)
        .eq("is_bye", false)
        .not("winner_id", "is", null)
        .or(`and(player1_id.eq.${a},player2_id.eq.${b}),and(player1_id.eq.${b},player2_id.eq.${a})`)
        .order("created_at", { ascending: false })
        .limit(10);
      setH2H((hh as RecentMatch[]) ?? []);

      const fetchRecent = async (pid: string) => {
        const { data } = await supabase
          .from("matches")
          .select("id, winner_id, player1_id, player2_id, tournament_id, created_at, is_bye")
          .neq("id", mid)
          .eq("is_bye", false)
          .not("winner_id", "is", null)
          .or(`player1_id.eq.${pid},player2_id.eq.${pid}`)
          .order("created_at", { ascending: false })
          .limit(5);
        return (data as RecentMatch[]) ?? [];
      };
      setRecent1(await fetchRecent(a));
      setRecent2(await fetchRecent(b));
    }
  };

  useEffect(() => { load(); }, [mid]);

  useEffect(() => {
    if (!mid) return;
    const ch = supabase.channel(`m-${mid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_votes", filter: `match_id=eq.${mid}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${mid}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [mid]);

  useEffect(() => {
    if (tournament?.name) document.title = `Матч · ${tournament.name} — ПИНГ ТАБЛЕТ`;
  }, [tournament?.name]);

  const myVote = useMemo(() => votes.find((v) => v.voter_player_id === me?.id) ?? null, [votes, me?.id]);
  const c1 = votes.filter((v) => v.voted_for_player_id === p1?.id).length;
  const c2 = votes.filter((v) => v.voted_for_player_id === p2?.id).length;
  const total = c1 + c2;
  const pct1 = total ? Math.round((c1 / total) * 100) : 50;
  const pct2 = total ? 100 - pct1 : 50;

  const finished = !!match?.winner_id;
  const ready = !!(p1 && p2 && match && !match.is_bye);

  const castVote = async (target: string) => {
    if (!me) {
      setPendingVote(target);
      setAuthOpen(true);
      return;
    }
    if (!match || finished) return;
    setBusy(true);
    try {
      if (myVote) {
        if (myVote.voted_for_player_id === target) {
          // toggle off
          const { error } = await supabase.from("match_votes").delete().eq("id", myVote.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("match_votes")
            .update({ voted_for_player_id: target })
            .eq("id", myVote.id);
          if (error) throw error;
        }
      } else {
        const { error } = await supabase.from("match_votes").insert({
          match_id: match.id, voter_player_id: me.id, voted_for_player_id: target,
        });
        if (error) throw error;
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Не получилось проголосовать");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (me && pendingVote) {
      const t = pendingVote;
      setPendingVote(null);
      setTimeout(() => castVote(t), 100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, pendingVote]);

  if (!match) return <div className="container py-20 text-muted-foreground">Загрузка…</div>;

  if (match.is_bye || !p1 || !p2) {
    return (
      <div className="container max-w-3xl pt-page">
        <BackLink to={tournament ? `/t/${tournament.id}` : "/"} label={tournament?.name ?? "Назад"} />
        <div className="pt-card pt-pad mt-4 text-center text-muted-foreground">
          {match.is_bye ? "Это автопроход — соперника нет." : "Матч ещё ждёт игроков."}
        </div>
      </div>
    );
  }

  const roundLabelText = roundLabel(match.round);

  return (
    <div className="container max-w-4xl pt-page">
      <BackLink to={`/t/${match.tournament_id}`} label={tournament?.name ?? "К турниру"} />

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        className="mt-3 text-center"
      >
        <div className="text-[11px] uppercase tracking-widest text-subtle mb-2">{roundLabelText}</div>
        {finished ? (
          <div className="inline-flex items-center gap-2 rounded-full hairline bg-card px-3 py-1 text-xs">
            <Trophy className="h-3.5 w-3.5 text-orange" />
            <span>Победитель определён</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-full hairline bg-card px-3 py-1 text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-ink animate-pulse" />
            <span>Матч ещё впереди</span>
          </div>
        )}
      </motion.div>

      {/* Versus header */}
      <div className="pt-card mt-5 overflow-hidden">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-5 sm:p-7">
          <PlayerHero player={p1} side="left" isWinner={match.winner_id === p1.id} isLoser={finished && match.winner_id !== p1.id} />
          <div className="flex flex-col items-center gap-1 px-1">
            <Swords className="h-5 w-5 text-subtle" />
            <span className="font-display text-xs tracking-widest text-subtle">VS</span>
          </div>
          <PlayerHero player={p2} side="right" isWinner={match.winner_id === p2.id} isLoser={finished && match.winner_id !== p2.id} />
        </div>
      </div>

      {/* Voting */}
      {ready && (
        <section className="pt-card mt-5 pt-pad">
          <div className="flex items-center gap-2 mb-3">
            <Vote className="h-4 w-4 text-subtle" />
            <h2 className="text-sm uppercase tracking-widest text-subtle">{finished ? "Голосование закрыто" : "Кто победит?"}</h2>
          </div>

          {/* Bar */}
          <div className="relative flex h-2.5 w-full overflow-hidden rounded-full bg-secondary mb-3">
            <motion.div
              className="bg-orange"
              initial={false}
              animate={{ width: `${pct1}%` }}
              transition={{ type: "spring", stiffness: 140, damping: 22 }}
            />
            <motion.div
              className="bg-green-light"
              initial={false}
              animate={{ width: `${pct2}%` }}
              transition={{ type: "spring", stiffness: 140, damping: 22 }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <VoteButton
              label={p1.name}
              percent={pct1}
              count={c1}
              accent="orange"
              selected={myVote?.voted_for_player_id === p1.id}
              disabled={finished || busy}
              onClick={() => castVote(p1.id)}
            />
            <VoteButton
              label={p2.name}
              percent={pct2}
              count={c2}
              accent="green"
              selected={myVote?.voted_for_player_id === p2.id}
              disabled={finished || busy}
              onClick={() => castVote(p2.id)}
            />
          </div>

          <div className="mt-3 text-[11px] text-subtle text-center">
            {total === 0 ? "Голосов пока нет — будь первым" : `${total} ${plural(total, "голос", "голоса", "голосов")}`}
            {myVote && !finished && <span> · твой выбор учтён, можно сменить</span>}
            {!me && !finished && <span> · войди, чтобы проголосовать</span>}
          </div>
        </section>
      )}

      {/* Stats compare */}
      <section className="pt-card mt-5 pt-pad">
        <h2 className="text-sm uppercase tracking-widest text-subtle mb-4">Статистика</h2>
        <div className="flex flex-col gap-2.5">
          <StatRow label="Рейтинг" v1={p1.rating} v2={p2.rating} />
          <StatRow label="Победы" v1={p1.wins} v2={p2.wins} />
          <StatRow label="Поражения" v1={p1.losses} v2={p2.losses} highBest={false} />
          <StatRow
            label="Винрейт"
            v1={winRate(p1)}
            v2={winRate(p2)}
            suffix="%"
          />
          <StatRow label="Фора" v1={p1.handicap} v2={p2.handicap} signed />
        </div>
      </section>

      {/* Head-to-head */}
      <section className="pt-card mt-5 pt-pad">
        <h2 className="text-sm uppercase tracking-widest text-subtle mb-3">Личные встречи</h2>
        {h2h.length === 0 ? (
          <p className="text-sm text-muted-foreground">Эти игроки ещё не встречались.</p>
        ) : (
          <>
            <H2HSummary playerA={p1} playerB={p2} matches={h2h} />
            <div className="mt-3 flex flex-col gap-1.5">
              {h2h.slice(0, 6).map((m) => (
                <H2HRow key={m.id} m={m} a={p1} b={p2} />
              ))}
            </div>
          </>
        )}
      </section>

      {/* Recent form */}
      <section className="grid sm:grid-cols-2 gap-4 mt-5">
        <FormCard player={p1} matches={recent1} />
        <FormCard player={p2} matches={recent2} />
      </section>

      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} onAuthed={() => { /* effect handles */ }} />
    </div>
  );
}

function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1.5 text-xs text-subtle hover:text-ink transition-colors">
      <ArrowLeft className="h-3.5 w-3.5" />
      <span className="truncate max-w-[60vw]">{label}</span>
    </Link>
  );
}

function PlayerHero({ player, side, isWinner, isLoser }: { player: Player; side: "left" | "right"; isWinner: boolean; isLoser: boolean }) {
  return (
    <Link
      to={`/p/${player.handle}`}
      className={`flex flex-col items-center gap-2 min-w-0 transition-opacity ${isLoser ? "opacity-50" : ""}`}
    >
      <div className={`relative rounded-full p-0.5 ${isWinner ? "bg-orange" : "bg-transparent"}`}>
        <Avatar player={player} size={64} />
        {isWinner && (
          <span className="absolute -top-1 -right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange text-paper">
            <Trophy className="h-3 w-3" />
          </span>
        )}
      </div>
      <div className={`min-w-0 text-center ${side === "left" ? "sm:text-right" : "sm:text-left"}`}>
        <div className="font-display text-base sm:text-lg leading-tight truncate max-w-[36vw] sm:max-w-[18ch]">{player.name}</div>
        <div className="text-[11px] text-subtle truncate">
          @{player.handle}
          {player.is_guest && <span className="ml-1 font-mono uppercase tracking-wider">· guest</span>}
        </div>
        <div className="mt-1 font-mono text-xs tabular-nums text-subtle">
          {player.rating} · {player.wins}-{player.losses}
        </div>
      </div>
    </Link>
  );
}

function VoteButton({
  label, percent, count, accent, selected, disabled, onClick,
}: {
  label: string; percent: number; count: number; accent: "orange" | "green";
  selected: boolean; disabled: boolean; onClick: () => void;
}) {
  const ring = accent === "orange" ? "ring-orange/60" : "ring-green-light/60";
  const dot = accent === "orange" ? "bg-orange" : "bg-green-light";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`group relative overflow-hidden rounded-xl hairline bg-paper px-3 py-3 text-left transition-all ${
        selected ? `ring-2 ${ring}` : "hover:bg-card"
      } ${disabled ? "opacity-70" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          <span className="truncate text-sm font-medium">{label}</span>
        </div>
        <span className="font-display text-base tabular-nums">{percent}%</span>
      </div>
      <div className="mt-1 text-[10px] text-subtle">
        {count} {plural(count, "голос", "голоса", "голосов")}{selected ? " · ты" : ""}
      </div>
    </button>
  );
}

function StatRow({ label, v1, v2, suffix = "", signed = false, highBest = true }: {
  label: string; v1: number; v2: number; suffix?: string; signed?: boolean; highBest?: boolean;
}) {
  const max = Math.max(Math.abs(v1), Math.abs(v2), 1);
  const w1 = Math.round((Math.abs(v1) / max) * 100);
  const w2 = Math.round((Math.abs(v2) / max) * 100);
  const leadA = highBest ? v1 > v2 : v1 < v2;
  const leadB = highBest ? v2 > v1 : v2 < v1;
  const fmt = (n: number) => `${signed && n > 0 ? "+" : ""}${n}${suffix}`;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-sm">
      <div className="flex items-center justify-end gap-2">
        <span className={`font-mono tabular-nums ${leadA ? "text-ink font-semibold" : "text-subtle"}`}>{fmt(v1)}</span>
        <div className="hidden sm:block h-1.5 w-20 rounded-full bg-secondary overflow-hidden">
          <div className={`h-full ${leadA ? "bg-orange" : "bg-subtle/40"}`} style={{ width: `${w1}%`, marginLeft: "auto" }} />
        </div>
      </div>
      <div className="text-[10px] uppercase tracking-widest text-subtle text-center px-1">{label}</div>
      <div className="flex items-center gap-2">
        <div className="hidden sm:block h-1.5 w-20 rounded-full bg-secondary overflow-hidden">
          <div className={`h-full ${leadB ? "bg-orange" : "bg-subtle/40"}`} style={{ width: `${w2}%` }} />
        </div>
        <span className={`font-mono tabular-nums ${leadB ? "text-ink font-semibold" : "text-subtle"}`}>{fmt(v2)}</span>
      </div>
    </div>
  );
}

function H2HSummary({ playerA, playerB, matches }: { playerA: Player; playerB: Player; matches: RecentMatch[] }) {
  const a = matches.filter((m) => m.winner_id === playerA.id).length;
  const b = matches.filter((m) => m.winner_id === playerB.id).length;
  const total = a + b;
  const pa = total ? Math.round((a / total) * 100) : 50;
  return (
    <>
      <div className="flex items-center justify-between text-sm mb-2">
        <span className="font-display text-lg tabular-nums">{a}</span>
        <span className="text-[10px] uppercase tracking-widest text-subtle">{total} {plural(total, "матч", "матча", "матчей")}</span>
        <span className="font-display text-lg tabular-nums">{b}</span>
      </div>
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-secondary">
        <div className="bg-orange" style={{ width: `${pa}%` }} />
        <div className="bg-green-light" style={{ width: `${100 - pa}%` }} />
      </div>
    </>
  );
}

function H2HRow({ m, a, b }: { m: RecentMatch; a: Player; b: Player }) {
  const winA = m.winner_id === a.id;
  return (
    <Link
      to={`/m/${m.id}`}
      className="flex items-center justify-between gap-2 rounded-lg hairline bg-paper px-3 py-2 text-xs hover:bg-card transition-colors"
    >
      <span className={`truncate ${winA ? "text-ink font-medium" : "text-subtle"}`}>{a.name}</span>
      <span className="font-mono text-subtle">
        <span className={winA ? "text-orange" : ""}>{winA ? "W" : "L"}</span>
        <span className="mx-1">·</span>
        <span className={!winA ? "text-orange" : ""}>{!winA ? "W" : "L"}</span>
      </span>
      <span className={`truncate text-right ${!winA ? "text-ink font-medium" : "text-subtle"}`}>{b.name}</span>
    </Link>
  );
}

function FormCard({ player, matches }: { player: Player; matches: RecentMatch[] }) {
  const wins = matches.filter((m) => m.winner_id === player.id).length;
  return (
    <div className="pt-card pt-pad-sm">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Avatar player={player} size={24} />
          <span className="text-sm font-medium truncate">{player.name}</span>
        </div>
        <span className="text-[10px] uppercase tracking-widest text-subtle">Форма</span>
      </div>
      {matches.length === 0 ? (
        <p className="text-xs text-subtle">Нет последних матчей</p>
      ) : (
        <>
          <div className="flex items-center gap-1">
            {matches.map((m) => {
              const won = m.winner_id === player.id;
              return (
                <span
                  key={m.id}
                  className={`flex-1 h-7 rounded-md flex items-center justify-center text-[11px] font-display font-bold ${
                    won ? "bg-orange text-paper" : "bg-secondary text-subtle"
                  }`}
                  title={won ? "Победа" : "Поражение"}
                >
                  {won ? "W" : "L"}
                </span>
              );
            })}
          </div>
          <div className="mt-2 text-[11px] text-subtle text-center">
            {wins} из {matches.length} побед
          </div>
        </>
      )}
    </div>
  );
}

function winRate(p: Player) {
  const t = p.wins + p.losses;
  return t ? Math.round((p.wins / t) * 100) : 0;
}

function plural(n: number, one: string, few: string, many: string) {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function roundLabel(r: number) {
  if (r === 1) return "Первый раунд";
  if (r === 2) return "Второй раунд";
  return `Раунд ${r}`;
}
