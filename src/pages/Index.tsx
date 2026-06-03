import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Avatar } from "@/components/Layout";
import { Skeleton } from "@/components/ui/skeleton";
import heroVideo from "@/assets/glav.mp4";


type Player = {
  id: string;
  handle: string;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  status: string | null;
  avatar_url: string | null;
};

const Index = () => {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.title = "ПИНГ ТАБЛЕТ — рейтинг";
    const load = async () => {
      const { data } = await supabase
        .from("players")
        .select("id, handle, name, rating, wins, losses, status, avatar_url")
        .order("rating", { ascending: false })
        .limit(50);
      setPlayers((data as Player[]) ?? []);
      setLoading(false);
    };
    load();
    const channel = supabase
      .channel("home-leaderboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const top3 = players.slice(0, 3);
  const rest = players.slice(3);

  return (
    <div className="aqua-scene aqua-grain min-h-[calc(100vh-120px)] pb-16 -mx-4 px-4 sm:-mx-6 sm:px-6 md:-mx-8 md:px-8">
      {/* HERO */}
      <section className="container relative z-10 pt-4 md:pt-8 pb-8">


        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="float-bob-slow relative rounded-[26px] overflow-hidden border-2 border-[#1a1714] shadow-[6px_6px_0_0_#1a1714] bg-[#f7f1e2]"
        >
          <video
            src={heroVideo}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-label="Дружеский турнир по настольному теннису на крыше"
            className="w-full max-h-[560px] object-cover block bg-[#f7f1e2]"
          />

          <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
            <span className="aqua-pill text-[11px] uppercase tracking-[0.18em] pulse-soft">
              <span className="h-2 w-2 rounded-full bg-[#e93b2c]" />
              Live
            </span>
            <span className="aqua-chip">{players.length} игроков</span>
          </div>
        </motion.div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link to="/leaderboard" className="aqua-btn tap">
            Открыть рейтинг
            <ChevronRight className="h-4 w-4" />
          </Link>
          <Link to="/events" className="aqua-btn ghost tap">
            Турниры
          </Link>
        </div>
      </section>

      {/* PODIUM */}
      <section className="container relative z-10 pb-8">
        <div className="flex items-end justify-between mb-3 px-1">
          <h2 className="aqua-display text-3xl md:text-4xl uppercase">Топ‑3</h2>
          <span className="text-[11px] uppercase tracking-[0.2em] text-[#1a1714]/65">король стола</span>
        </div>

        {loading ? (
          <div className="aqua-card p-5">
            <Skeleton className="h-32 w-full" />
          </div>
        ) : top3.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="grid grid-cols-3 gap-3 md:gap-5 items-end"
          >
            {[top3[1], top3[0], top3[2]].map((p, i) => {
              if (!p) return <div key={i} />;
              const rank = p === top3[0] ? 1 : p === top3[1] ? 2 : 3;
              const cardClass = rank === 1 ? "aqua-card-red" : rank === 2 ? "aqua-card" : "aqua-card-green";
              const heights = {
                1: "min-h-[210px] md:min-h-[260px]",
                2: "min-h-[180px] md:min-h-[210px]",
                3: "min-h-[160px] md:min-h-[190px]",
              } as const;
              const isLight = rank === 2;
              return (
                <div key={p.id} className="relative pt-5">
                  <Link
                    to={`/p/${p.handle}`}
                    className={`tap ${cardClass} ${heights[rank as 1 | 2 | 3]} flex flex-col items-center p-3 md:p-4 pt-7`}
                  >
                    <div className="rounded-full border-2 border-[#1a1714] overflow-hidden">
                      <Avatar player={p} size={rank === 1 ? 64 : 52} />
                    </div>
                    <div
                      className={`mt-2 font-semibold text-[13px] md:text-sm text-center leading-tight truncate max-w-full ${isLight ? "text-[#1a1714]" : "text-white"}`}
                    >
                      {p.name.split(" ")[0]}
                    </div>
                    <div
                      className={`font-display tracking-wider text-3xl md:text-5xl tabular-nums mt-auto ${isLight ? "text-[#1a1714]" : "text-white"}`}
                    >
                      {p.rating}
                    </div>
                    <div
                      className={`text-[10px] uppercase tracking-[0.18em] ${isLight ? "text-[#1a1714]/70" : "text-white/85"}`}
                    >
                      рейтинг
                    </div>
                  </Link>
                  <div className={`aqua-medal aqua-medal-${rank} absolute left-1/2 -translate-x-1/2 -top-1 z-30 pointer-events-none`}>{rank}</div>
                </div>
              );
            })}
          </motion.div>
        ) : null}
      </section>

      {/* LEADERBOARD LIST */}
      <section className="container relative z-10">
        <div className="flex items-end justify-between mb-3 px-1">
          <h2 className="aqua-display text-3xl md:text-4xl uppercase">Рейтинг</h2>
          <span className="text-[11px] uppercase tracking-[0.2em] text-[#1a1714]/65">места 4–{players.length}</span>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="aqua-row flex items-center gap-3 p-3">
                <Skeleton className="h-4 w-6" />
                <Skeleton className="h-10 w-10 rounded-full" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        ) : rest.length === 0 ? null : (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            {rest.map((p, i) => {
              const rank = i + 4;
              const total = p.wins + p.losses;
              const wr = total ? Math.round((p.wins / total) * 100) : 0;
              const alt = i % 2 === 1;
              return (
                <Link
                  to={`/p/${p.handle}`}
                  key={p.id}
                  className={`tap aqua-row ${alt ? "alt" : ""} flex items-center gap-3 px-3 py-3`}
                >
                  <span className="font-display text-2xl tabular-nums w-8 text-center shrink-0 text-[#1a1714]">
                    {rank}
                  </span>
                  <div className="rounded-full border-2 border-[#1a1714] overflow-hidden shrink-0">
                    <Avatar player={p} size={38} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold leading-tight text-[#1a1714]">{p.name}</div>
                    <div className="text-[11px] truncate mt-0.5 text-[#1a1714]/65">
                      @{p.handle}
                      {total > 0 && (
                        <>
                          {" "}
                          · {wr}% WR · {p.wins}–{p.losses}
                        </>
                      )}
                    </div>
                  </div>
                  <span className="font-display text-2xl tabular-nums shrink-0 text-[#1a1714]">{p.rating}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#1a1714]/60" />
                </Link>
              );
            })}
          </motion.div>
        )}
      </section>

      <div className="container relative z-10 mt-12 text-center">
        <span className="aqua-display text-2xl md:text-3xl uppercase text-[#1a1714]/75">
          играй • выигрывай • повторяй
        </span>
      </div>
    </div>
  );
};

export default Index;
