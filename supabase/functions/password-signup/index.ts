// Secure nickname/password signup bridge.
// Creates a confirmed auth user for the synthetic app email, links it to players,
// and returns a normal session so users can enter the app immediately.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const SYNTH_EMAIL_DOMAIN = "pingtablet.app";
const handleRegex = /^[a-zA-Z0-9_]{3,16}$/;

type PlayerRow = {
  id: string;
  handle: string;
  name: string;
  rating: number | null;
  avatar_url: string | null;
  status: string | null;
};

async function getUserIdByEmail(admin: ReturnType<typeof createClient>, email: string): Promise<string | null> {
  const perPage = 100;
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const found = data.users.find((user) => user.email?.toLowerCase() === email.toLowerCase());
    if (found) return found.id;
    if (data.users.length < perPage) break;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Метод не поддерживается" });

  let createdUserId: string | null = null;

  try {
    const body = await req.json().catch(() => ({}));
    const handle = String(body?.handle ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");

    if (!handleRegex.test(handle)) return json(400, { error: "Никнейм: 3–16 символов, латиница, цифры и _" });
    if (password.length < 6 || password.length > 72) return json(400, { error: "Пароль должен быть от 6 до 72 символов" });

    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const publicAuth = createClient(url, publicKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: existing, error: existingErr } = await admin
      .from("players")
      .select("id, user_id")
      .ilike("handle", handle)
      .maybeSingle();
    if (existingErr) throw existingErr;
    if (existing?.user_id) return json(409, { error: "Никнейм уже занят" });

    const email = `${handle}@${SYNTH_EMAIL_DOMAIN}`;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name: handle,
        has_password: true,
        migration_completed: true,
        password_reset_required: false,
        must_change_password: false,
      },
    });

    let userId = created.user?.id ?? null;
    if (createErr || !userId) {
      const message = createErr?.message ?? "Не удалось создать аккаунт";
      if (!/already|registered|exists/i.test(message)) return json(400, { error: message });

      userId = await getUserIdByEmail(admin, email);
      if (!userId) return json(409, { error: "Никнейм уже занят" });
      await admin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        user_metadata: {
          name: handle,
          has_password: true,
          migration_completed: true,
          password_reset_required: false,
          must_change_password: false,
        },
      });
    }
    createdUserId = created.user?.id ?? null;

    let player: PlayerRow | null = null;
    if (existing?.id) {
      const { data, error } = await admin
        .from("players")
        .update({
          user_id: userId,
          has_password: true,
          migration_completed: true,
          password_reset_required: false,
          password_changed_at: new Date().toISOString(),
          last_login_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select("id, handle, name, rating, avatar_url, status")
        .single();
      if (error) throw error;
      player = data;
    } else {
      const { data, error } = await admin
        .from("players")
        .insert({
          user_id: userId,
          handle,
          name: handle,
          rating: 1000,
          wins: 0,
          losses: 0,
          status: "Игрок",
          has_password: true,
          migration_completed: true,
          password_reset_required: false,
          password_changed_at: new Date().toISOString(),
          last_login_at: new Date().toISOString(),
        })
        .select("id, handle, name, rating, avatar_url, status")
        .single();
      if (error) throw error;
      player = data;
    }

    const { data: signIn, error: signInErr } = await publicAuth.auth.signInWithPassword({ email, password });
    if (signInErr || !signIn.session) throw signInErr ?? new Error("Не удалось войти после регистрации");

    return json(200, {
      session: signIn.session,
      player: {
        id: player.id,
        handle: player.handle,
        name: player.name,
        rating: player.rating ?? 1000,
        avatar_url: player.avatar_url,
        status: player.status,
      },
    });
  } catch (e) {
    console.error("password-signup error", e);
    if (createdUserId) {
      try {
        const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
        await admin.auth.admin.deleteUser(createdUserId);
      } catch (cleanupErr) {
        console.error("password-signup cleanup error", cleanupErr);
      }
    }
    return json(500, { error: "Внутренняя ошибка сервера" });
  }
});
