import { useEffect, useMemo, useRef, useState } from "react";
import { Gift, Coins, Loader2, Search, User as UserIcon, Trophy, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentPlayer } from "@/lib/currentPlayer";

type PlayerHit = { id: string; handle: string; name: string; avatar_url: string | null };
type Busy = null | "shards" | "pack" | "tournament";

export default function SuperAdminPanel() {
  const me = getCurrentPlayer();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PlayerHit[]>([]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<PlayerHit | null>(null);
  const [shards, setShards] = useState(10);
  const [tName, setTName] = useState("");
  const [tDate, setTDate] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [walletShards, setWalletShards] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Search by handle (this project uses `handle`, not `username`)
  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    if (q.length < 1) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("players")
        .select("id, handle, name, avatar_url")
        .ilike("handle", `%${q}%`)
        .order("rating", { ascending: false })
        .limit(8);
      if (!cancelled) setHits((data as PlayerHit[]) ?? []);
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query]);

  // Close dropdown on outside click
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const load = async () => {
    if (!picked) {
      setWalletShards(null);
      return;
    }
    const { data } = await supabase
      .from("sticker_wallet")
      .select("shards")
      .eq("owner_id", picked.id)
      .maybeSingle();
    setWalletShards(((data as { shards: number } | null)?.shards) ?? 0);
  };


  useEffect(() => {
    void load();
  }, [picked?.id]);

  const pickSelf = () => {
    if (!me) return;
    setPicked({ id: me.id, handle: me.handle, name: me.name, avatar_url: me.avatar_url ?? null });
    setQuery(`@${me.handle}`);
    setOpen(false);
  };

  const requirePicked = () => {
    if (!picked) {
      toast.error("Сначала выбери игрока");
      return false;
    }
    return true;
  };

  const grantShards = async () => {
    if (!requirePicked()) return;
    const delta = Math.round(Number(shards));
    if (!delta || Number.isNaN(delta)) {
      toast.error("Введите количество осколков");
      return;
    }
    setBusy("shards");
    try {
      const { data, error } = await (supabase as any).rpc("super_admin_grant_shards", {
        _player_id: picked!.id,
        _amount: delta,
      });
      if (error) {
        console.error("[grantShards] RPC error:", error);
        throw new Error(error.message || error.hint || "RPC error");
      }
      console.log("[grantShards] ok:", data);
      const newBal = (data as { shards: number } | null)?.shards;
      toast.success(`Выдано ${delta} осколков → @${picked!.handle}` + (typeof newBal === "number" ? ` (баланс: ${newBal})` : ""));
      await load();
    } catch (e) {
      console.error("[grantShards] caught:", e);
      toast.error(e instanceof Error ? e.message : "Ошибка выдачи осколков");
    } finally {
      setBusy(null);
    }
  };

  const grantPack = async () => {
    if (!requirePicked()) return;
    setBusy("pack");
    try {
      const { data, error } = await (supabase as any).rpc("super_admin_grant_pack", {
        _player_id: picked!.id,
      });
      if (error) throw error;
      const n = Array.isArray(data) ? data.length : 0;
      toast.success(`Пак выдан (${n} карточек)`);
      await load();
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Ошибка выдачи пака");
    } finally {
      setBusy(null);
    }
  };

  const createTournament = async () => {
    const name = tName.trim();
    if (name.length < 2) {
      toast.error("Введите название турнира");
      return;
    }
    setBusy("tournament");
    try {
      const { error } = await (supabase as any).rpc("super_admin_create_tournament", {
        _name: name,
        _starts_at: tDate ? new Date(tDate).toISOString() : null,
        _location: null,
      });
      if (error) throw error;
      toast.success(`Турнир «${name}» создан`);
      setTName("");
      setTDate("");
      await load();
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Ошибка создания турнира");
    } finally {
      setBusy(null);
    }
  };

  const canShards = useMemo(() => picked && shards !== 0 && !busy, [picked, shards, busy]);
  const canPack = useMemo(() => picked && !busy, [picked, busy]);
  const canTournament = useMemo(() => tName.trim().length >= 2 && !busy, [tName, busy]);

  return (
    <section className="pt-card pt-pad mb-6 border-2 border-[#1a1714] shadow-[4px_4px_0_0_#1a1714] bg-white">
      <div className="flex items-center gap-2 mb-4">
        <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#e93b2c] text-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714]">
          <Trophy className="h-4 w-4" />
        </span>
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[#1a1714]/60">Super-admin</div>
          <h2 className="pt-display text-2xl uppercase leading-none">Панель управления</h2>
        </div>
      </div>

      {/* Player search */}
      <div className="space-y-2 mb-5">
        <label className="text-[11px] uppercase tracking-widest text-[#1a1714]/65">Игрок</label>
        <div ref={wrapRef} className="relative">
          <div className="flex items-center gap-2 rounded-xl border-2 border-[#1a1714] bg-[#f5efe0] px-3 py-2 shadow-[2px_2px_0_0_#1a1714]">
            <Search className="h-4 w-4 shrink-0 text-[#1a1714]/60" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                if (picked && e.target.value !== `@${picked.handle}`) setPicked(null);
              }}
              onFocus={() => setOpen(true)}
              placeholder="Поиск по никнейму…"
              className="flex-1 bg-transparent outline-none text-sm text-[#1a1714] placeholder:text-[#1a1714]/40"
            />
            <button
              onClick={pickSelf}
              type="button"
              className="tap shrink-0 rounded-lg bg-[#1a1714] text-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide"
            >
              Выбрать себя
            </button>
          </div>

          {open && hits.length > 0 && (
            <div className="absolute z-20 mt-1.5 left-0 right-0 rounded-xl border-2 border-[#1a1714] bg-white shadow-[4px_4px_0_0_#1a1714] overflow-hidden">
              {hits.map((h) => {
                const sel = picked?.id === h.id;
                return (
                  <button
                    key={h.id}
                    onClick={() => {
                      setPicked(h);
                      setQuery(`@${h.handle}`);
                      setOpen(false);
                    }}
                    className="tap w-full flex items-center gap-2.5 px-3 py-2 hover:bg-[#f5efe0] text-left"
                  >
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#1a1714] text-white text-xs font-bold overflow-hidden">
                      {h.avatar_url ? (
                        <img src={h.avatar_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        (h.name || h.handle)[0]?.toUpperCase()
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-[#1a1714] truncate">{h.name}</span>
                      <span className="block text-[11px] text-[#1a1714]/60 truncate">@{h.handle}</span>
                    </span>
                    {sel && <Check className="h-4 w-4 text-[#e93b2c]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {picked && (
          <div className="flex items-center justify-between rounded-lg bg-[#ede4cf] px-3 py-2 text-xs text-[#1a1714]">
            <span className="flex items-center gap-2">
              <UserIcon className="h-3.5 w-3.5" />
              Выбран: <b>@{picked.handle}</b>
            </span>
            <span className="tabular-nums">
              💎 {walletShards ?? 0}
            </span>
          </div>
        )}
      </div>

      {/* Shards + pack */}
      <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_1fr] gap-2 mb-5">
        <input
          type="number"
          value={shards}
          onChange={(e) => setShards(Number(e.target.value))}
          className="rounded-xl border-2 border-[#1a1714] bg-white px-3 py-2 text-sm outline-none shadow-[2px_2px_0_0_#1a1714]"
        />
        <button
          onClick={grantShards}
          disabled={!canShards}
          className="tap flex items-center justify-center gap-2 rounded-xl bg-[#f5c534] text-[#1a1714] border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714] px-4 py-2.5 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
        >
          {busy === "shards" ? <Loader2 className="animate-spin w-4 h-4" /> : <Coins className="w-4 h-4" />}
          Осколки
        </button>
        <button
          onClick={grantPack}
          disabled={!canPack}
          className="tap flex items-center justify-center gap-2 rounded-xl bg-[#e93b2c] text-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714] px-4 py-2.5 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
        >
          {busy === "pack" ? <Loader2 className="animate-spin w-4 h-4" /> : <Gift className="w-4 h-4" />}
          Пак
        </button>
      </div>

      {/* Tournament */}
      <div className="space-y-2">
        <label className="text-[11px] uppercase tracking-widest text-[#1a1714]/65">Новый турнир</label>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px_auto] gap-2">
          <input
            value={tName}
            onChange={(e) => setTName(e.target.value)}
            placeholder="Название"
            className="rounded-xl border-2 border-[#1a1714] bg-white px-3 py-2 text-sm outline-none shadow-[2px_2px_0_0_#1a1714]"
          />
          <input
            type="datetime-local"
            value={tDate}
            onChange={(e) => setTDate(e.target.value)}
            className="rounded-xl border-2 border-[#1a1714] bg-white px-3 py-2 text-sm outline-none shadow-[2px_2px_0_0_#1a1714]"
          />
          <button
            onClick={createTournament}
            disabled={!canTournament}
            className="tap flex items-center justify-center gap-2 rounded-xl bg-[#4a7d4f] text-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714] px-4 py-2.5 text-sm font-bold uppercase tracking-wide disabled:opacity-50"
          >
            {busy === "tournament" ? <Loader2 className="animate-spin w-4 h-4" /> : <Trophy className="w-4 h-4" />}
            Создать
          </button>
        </div>
        <p className="text-[11px] text-[#1a1714]/55">
          Управление текущими турнирами и судейство — на странице турнира (открывается из «События»).
        </p>
      </div>
    </section>
  );
}
