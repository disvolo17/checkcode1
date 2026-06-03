import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { Avatar } from "@/components/Layout";
import { Skeleton } from "@/components/ui/skeleton";

type Player = { id: string; handle: string; name: string; rating: number; wins: number; losses: number; status: string; avatar_url: string | null };

export default function Leaderboard() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "Рейтинг — ПИНГ ТАБЛЕТ";
    const load = async () => {
      const { data } = await supabase
        .from("players")
        .select("id, handle, name, rating, wins, losses, status, avatar_url")
        .order("rating", { ascending: false })
        .limit(100);
      setPlayers((data as Player[]) ?? []);
      setLoading(false);
    };
    load();

    const channel = supabase
      .channel("leaderboard-players")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  return (
    <div className="container max-w-3xl pt-page">
      <div className="flex items-center gap-3 mb-2">
        <Trophy className="h-5 w-5 text-subtle" />
        <span className="pt-eyebrow">Глобально</span>
      </div>
      <h1 className="pt-display text-4xl md:text-6xl mb-8 md:mb-10">Рейтинг</h1>

      {loading ? (
        <div className="pt-card divide-y divide-hairline overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between pt-row">
              <div className="flex items-center gap-3 md:gap-4 min-w-0 flex-1">
                <Skeleton className="h-4 w-6" />
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
              <Skeleton className="h-6 w-12" />
            </div>
          ))}
        </div>
      ) : players.length === 0 ? (
        <p className="text-muted-foreground">Пока никого. Будь первым.</p>
      ) : (
        <>
          {/* Podium top-3 */}
          {players.length >= 1 && (
            <div className="mb-8 md:mb-10">
              <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end">
                {[1, 0, 2].map((idx) => {
                  const p = players[idx];
                  if (!p) return <div key={idx} />;
                  const place = idx + 1;
                  const heights = ["h-28 sm:h-36", "h-36 sm:h-48", "h-20 sm:h-28"];
                  const sizes = [56, 72, 48];
                  const colors = ["bg-cream-2", "bg-orange/15", "bg-cream-2"];
                  const labels = ["2", "1", "3"];
                  const order = [1, 0, 2].indexOf(idx);
                  return (
                    <Link
                      key={p.id}
                      to={`/p/${p.handle}`}
                      className="flex flex-col items-center group"
                    >
                      <div className="mb-2 flex flex-col items-center">
                        {place === 1 && <Trophy className="h-5 w-5 text-orange mb-1" />}
                        <Avatar player={p} size={sizes[order]} />
                        <div className="mt-2 text-xs sm:text-sm font-medium truncate max-w-[90px] sm:max-w-[120px] text-center">{p.name}</div>
                        <div className="text-[10px] text-subtle truncate max-w-[90px] sm:max-w-[120px] text-center">@{p.handle}</div>
                      </div>
                      <div className={`w-full ${heights[order]} ${colors[order]} hairline rounded-t-2xl flex flex-col items-center justify-start pt-2 group-hover:bg-card transition-colors`}>
                        <div className="font-display text-3xl sm:text-4xl font-bold tabular-nums">{labels[order]}</div>
                        <div className="mt-auto pb-2 font-mono text-xs sm:text-sm tabular-nums text-subtle">{p.rating}</div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-card divide-y divide-hairline overflow-hidden">
            {players.map((p, i) => (
              <Link
                to={`/p/${p.handle}`}
                key={p.id}
                className="flex items-center justify-between pt-row hover:bg-secondary/50 transition-colors"
              >
                <div className="flex items-center gap-3 md:gap-4 min-w-0">
                  <span className={`font-mono text-sm w-7 ${i < 3 ? "text-ink font-bold" : "text-subtle"}`}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <Avatar player={p} size={36} />
                  <div className="min-w-0">
                    <div className="truncate text-base md:text-lg font-medium">{p.name}</div>
                    <div className="text-[11px] text-subtle truncate">@{p.handle} · {p.status || "Игрок"}</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 md:gap-6 text-sm shrink-0">
                  <span className="text-subtle hidden sm:inline">{p.wins}В · {p.losses}П</span>
                  <span className="font-display text-xl md:text-2xl font-bold tabular-nums">{p.rating}</span>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
