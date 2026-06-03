// @ts-nocheck
// Admin action dispatcher. Uses service-role to bypass RLS for trusted
// admin operations gated by ADMIN_SECRET_CODE.

(async () => {
  const isDeno = typeof globalThis !== "undefined" && "Deno" in globalThis;
  if (!isDeno) return;

  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
  const denoObject = (globalThis as any).Deno;

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-admin-code",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  const json = (status: number, data: object) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  denoObject.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    if (req.method !== "POST") return json(405, { error: "Метод не поддерживается" });

    const ADMIN = denoObject.env.get("ADMIN_SECRET_CODE");
    const SUPABASE_URL = denoObject.env.get("SUPABASE_URL");
    const SERVICE_KEY = denoObject.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!ADMIN || !SUPABASE_URL || !SERVICE_KEY) {
      return json(500, { error: "Не настроены переменные окружения" });
    }
    if (req.headers.get("x-admin-code") !== ADMIN) {
      return json(401, { error: "Неверный код администратора" });
    }

    let body: any;
    try { body = await req.json(); } catch { return json(400, { error: "Некорректный JSON" }); }

    const type = body?.type;
    const p = body?.payload ?? {};
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);

    try {
      switch (type) {
        case "verify":
          return json(200, { ok: true });

        case "sticker.grant_shards": {
          if (!p.player_id || !Number.isFinite(Number(p.amount))) return json(400, { error: "player_id и amount обязательны" });
          const { data, error } = await sb.rpc("admin_sticker_grant_shards", { _player_id: p.player_id, _amount: Math.round(Number(p.amount)) });
          if (error) throw error;
          return json(200, { ok: true, wallet: data });
        }
        case "sticker.grant_pack": {
          if (!p.player_id) return json(400, { error: "Нет player_id" });
          const { data, error } = await sb.rpc("admin_sticker_grant_pack", { _player_id: p.player_id });
          if (error) throw error;
          return json(200, { ok: true, cards: data });
        }
        case "sticker.grant_card": {
          if (!p.player_id || !p.card_id) return json(400, { error: "Нет player_id или card_id" });
          const { data, error } = await sb.rpc("admin_sticker_grant_card", { _player_id: p.player_id, _card_id: p.card_id });
          if (error) throw error;
          return json(200, { ok: true, inventory: data });
        }

        case "tournament.add_player": {
          const { data, error } = await sb.rpc("admin_tournament_add_player", { _tournament_id: p.tournament_id, _player_id: p.player_id });
          if (error) throw error;
          return json(200, { ok: true, registration: data });
        }
        case "tournament.add_guest": {
          const { data, error } = await sb.rpc("admin_tournament_add_guest", { _tournament_id: p.tournament_id, _name: p.name });
          if (error) throw error;
          return json(200, { ok: true, registration: data });
        }
        case "tournament.remove_player": {
          const { error } = await sb.rpc("admin_tournament_remove_player", { _tournament_id: p.tournament_id, _player_id: p.player_id });
          if (error) throw error;
          return json(200, { ok: true });
        }
        case "update_tournament": {
          const { data, error } = await sb.rpc("admin_update_tournament", {
            _id: p.id,
            _name: p.name ?? null,
            _location: p.location ?? null,
            _location_kind: p.location_kind ?? null,
            _cover_url: p.cover_url ?? null,
            _starts_at: p.starts_at ?? null,
            _ends_at: p.ends_at ?? null,
            _description: p.description ?? null,
          });
          if (error) throw error;
          return json(200, { ok: true, tournament: data });
        }
        case "generate_bracket": {
          const { data, error } = await sb.rpc("admin_generate_bracket", { _tournament_id: p.tournament_id });
          if (error) throw error;
          return json(200, { ok: true, size: data });
        }
        case "set_winner": {
          const { data, error } = await sb.rpc("admin_set_winner", { _match_id: p.match_id, _winner_id: p.winner_id });
          if (error) throw error;
          return json(200, { ok: true, match: data });
        }
        case "undo_match": {
          const { data, error } = await sb.rpc("admin_undo_match", { _match_id: p.match_id });
          if (error) throw error;
          return json(200, { ok: true, match: data });
        }
        case "bracket.swap_slot": {
          const { error } = await sb.rpc("admin_bracket_swap_slot", {
            _from_match_id: p.from_match_id,
            _from_slot: p.from_slot,
            _to_match_id: p.to_match_id,
            _to_slot: p.to_slot,
          });
          if (error) throw error;
          return json(200, { ok: true });
        }
        default:
          return json(400, { error: `Неизвестное действие: ${type}` });
      }
    } catch (e: any) {
      console.error("admin-action error:", e);
      return json(500, { error: e?.message ?? String(e) });
    }
  });
})();
