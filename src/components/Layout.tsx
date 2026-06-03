import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useCurrentPlayer, setCurrentPlayer } from "@/lib/currentPlayer";
import { syncCurrentPlayerFromSession, signOutEverywhere } from "@/lib/authPlayer";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/lib/admin";
import AuthDialog from "@/components/AuthDialog";
import AchievementsProvider from "@/components/achievements/AchievementsProvider";
import MatchVictoryOverlay from "@/components/gamification/MatchVictoryOverlay";
import StickerDropOverlay from "@/components/stickers/StickerDropOverlay";
import ForcePasswordChange from "@/components/ForcePasswordChange";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { LogOut, User, KeyRound, Home, Trophy, QrCode, CalendarDays, Sticker } from "lucide-react";
import logoMark from "@/assets/logo-mark.jpg";

// Маршруты, для которых не требуется авторизация игрока
const PUBLIC_ROUTES = ["/admin", "/admin/", "/auth"];
const isPublicPath = (p: string) => p.startsWith("/admin") || p.startsWith("/auth");

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <span
        aria-hidden
        className="flex h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-[#e93b2c] border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714]"
      >
        <img
          src={logoMark}
          alt=""
          width={18}
          height={18}
          className="h-[18px] w-[18px] object-contain mix-blend-screen opacity-95"
          loading="eager"
          decoding="async"
        />
      </span>
      <span className="font-display tracking-wider text-[18px] uppercase text-[#1a1714]">
        Ping<span className="mx-[2px]">·</span>Tablet
      </span>
    </div>
  );
}


export default function Layout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [me] = useCurrentPlayer();
  const { isAdmin } = useIsAdmin();
  const [authOpen, setAuthOpen] = useState(false);

  // Принудительная авторизация: открываем диалог, если игрок не вошёл
  // и страница не из «публичных» (админка).
  const requiresAuth = !isPublicPath(pathname);
  const mustAuth = requiresAuth && !me;

  useEffect(() => {
    if (mustAuth) setAuthOpen(true);
    else if (me) setAuthOpen(false);
  }, [mustAuth, me, pathname]);

  // Keep CurrentPlayer in sync with the Supabase auth session.
  // Listener registered BEFORE getSession() per Supabase guidance.
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setCurrentPlayer(null);
        return;
      }
      // Defer to avoid deadlocks with the auth client.
      setTimeout(() => { void syncCurrentPlayerFromSession(); }, 0);
    });
    void syncCurrentPlayerFromSession();
    return () => sub.subscription.unsubscribe();
  }, []);

  // Скрытый вход в админку: длинное нажатие на © в футере (1.5с)
  const pressTimer = useRef<number | null>(null);
  const startPress = () => {
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => navigate("/admin"), 1500);
  };
  const cancelPress = () => {
    if (pressTimer.current) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  // Клавиатурный шорткат для админа: Shift + A три раза подряд
  useEffect(() => {
    let buf: number[] = [];
    const onKey = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "A" || e.key === "a")) {
        const now = Date.now();
        buf = [...buf.filter((t) => now - t < 1200), now];
        if (buf.length >= 3) {
          buf = [];
          navigate("/admin");
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  const isHome = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col">
      {!isHome && (
        <header className="sticky top-0 z-40 glass safe-top">
          <div className="container flex h-14 md:h-16 items-center justify-between gap-3">
            <Link to="/" aria-label="ПИНГ ТАБЛЕТ — на главную">
              <Wordmark />
            </Link>
            <nav className="flex items-center gap-1 text-sm">
              <div className="hidden md:flex items-center gap-1">
                <NavItem to="/" active={pathname === "/"}>Главная</NavItem>
                <NavItem to="/events" active={pathname.startsWith("/events")}>События</NavItem>
                <NavItem to="/leaderboard" active={pathname.startsWith("/leaderboard")}>Рейтинг</NavItem>
              </div>
              {me ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="tap ml-1 flex items-center gap-2 rounded-full bg-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714] px-2.5 py-1 text-xs text-[#1a1714]">
                      <Avatar player={me} size={22} />
                      <span className="hidden sm:inline font-semibold max-w-[10ch] truncate">@{me.handle}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <div className="px-2 py-2">
                      <div className="text-sm font-medium truncate">{me.name}</div>
                      <div className="text-xs text-subtle truncate">@{me.handle}</div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => navigate(`/p/${me.handle}`)}>
                      <User className="h-4 w-4 mr-2" /> Мой профиль
                    </DropdownMenuItem>
                    {isAdmin && (
                      <DropdownMenuItem onClick={() => navigate("/admin")}>
                        <KeyRound className="h-4 w-4 mr-2" /> Админ-панель
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => { void signOutEverywhere(); }} className="text-destructive focus:text-destructive">
                      <LogOut className="h-4 w-4 mr-2" /> Выйти
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <button
                  className="tap ml-1 inline-flex items-center gap-1 rounded-full bg-[#e93b2c] text-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714] px-3 py-1 text-xs font-bold uppercase tracking-wide"
                  onClick={() => setAuthOpen(true)}
                >
                  Войти
                </button>
              )}
            </nav>
          </div>
        </header>
      )}


      <motion.main
        key={pathname}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="flex-1 pb-36 md:pb-0"
      >
        {children}
      </motion.main>

      {/* Floating mobile dock — premium ping pong ball indicator */}
      {!isPublicPath(pathname) && (
        <PingPongDock
          pathname={pathname}
          me={me}
          isAdmin={isAdmin}
          onNeedAuth={() => setAuthOpen(true)}
        />
      )}

      <footer className="border-t border-hairline">
        <div className="container py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-subtle">
          <span
            onMouseDown={startPress}
            onMouseUp={cancelPress}
            onMouseLeave={cancelPress}
            onTouchStart={startPress}
            onTouchEnd={cancelPress}
            onTouchCancel={cancelPress}
            className="select-none cursor-default"
            aria-label="© ПИНГ ТАБЛЕТ — удерживай для админки"
            title="Удерживай 1.5с для входа в админку"
          >
            © {new Date().getFullYear()} ПИНГ ТАБЛЕТ
          </span>
          <span className="flex items-center gap-3">
            <span className="hidden md:inline">Турниры по настольному теннису, где угодно.</span>
            <button
              onClick={() => navigate("/admin")}
              className="inline-flex items-center gap-1 text-subtle/70 hover:text-ink transition-colors"
              aria-label="Вход для админа"
              title="Вход для админа"
            >
              <KeyRound className="h-3 w-3" />
              <span>для админа</span>
            </button>
          </span>
        </div>
      </footer>

      <AuthDialog
        open={authOpen}
        onOpenChange={(v) => {
          if (!v && mustAuth) return;
          setAuthOpen(v);
        }}
        forced={mustAuth}
        onAuthed={(p) => setCurrentPlayer(p)}
      />

      <AchievementsProvider />
      <MatchVictoryOverlay />
      <StickerDropOverlay />
      <ForcePasswordChange />
    </div>
  );
}

function NavItem({ to, active, children }: { to: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      to={to}
      className={`tap relative px-3 py-1.5 rounded-full font-bold uppercase tracking-wide text-[12px] ${
        active
          ? "bg-[#e93b2c] text-white border-2 border-[#1a1714] shadow-[2px_2px_0_0_#1a1714]"
          : "text-[#1a1714] hover:bg-[#ede4cf] border-2 border-transparent"
      }`}
    >
      {children}
    </Link>
  );
}

type DockItemDef = {
  to: string;
  label: string;
  icon: React.ComponentType<any>;
  active: boolean;
  onClick?: (e: React.MouseEvent) => void;
};

function PingPongDock({
  pathname,
  me,
  isAdmin,
  onNeedAuth,
}: {
  pathname: string;
  me: { handle: string } | null | undefined;
  isAdmin: boolean;
  onNeedAuth: () => void;
}) {
  const profileItem: DockItemDef = isAdmin
    ? { to: "/admin", label: "Админ", icon: KeyRound, active: pathname.startsWith("/admin") }
    : {
        to: me ? `/p/${me.handle}` : "#",
        label: "Профиль",
        icon: User,
        active: !!me && pathname.startsWith(`/p/${me.handle}`),
        onClick: (e) => { if (!me) { e.preventDefault(); onNeedAuth(); } },
      };

  const items: DockItemDef[] = [
    { to: "/", label: "Главная", icon: Home, active: pathname === "/" },
    { to: "/scan", label: "Скан QR", icon: QrCode, active: pathname.startsWith("/scan") },
    { to: "/leaderboard", label: "Рейтинг", icon: Trophy, active: pathname.startsWith("/leaderboard") },
    profileItem,
  ];

  return (
    <div className="md:hidden fixed left-0 right-0 bottom-0 z-50 w-full pointer-events-none">
      <div
        className="pointer-events-auto relative grid grid-cols-4 items-end w-full px-2 pt-2.5 pb-[max(env(safe-area-inset-bottom),14px)] bg-black/40 backdrop-blur-md border-t border-white/10"
      >
        {items.map((it) => <DockTab key={it.to + it.label} item={it} />)}
      </div>
    </div>
  );
}

function DockTab({ item }: { item: DockItemDef }) {
  const Icon = item.icon;
  const activeColor = "#ff5546";
  const idleColor = "rgba(255,255,255,0.78)";
  return (
    <Link
      to={item.to}
      onClick={item.onClick}
      aria-label={item.label}
      aria-current={item.active ? "page" : undefined}
      className="tap relative flex flex-col items-center justify-center gap-1 py-1"
    >
      <span
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl transition-transform ${
          item.active ? "scale-110" : ""
        }`}
        style={item.active ? { background: "transparent" } : undefined}
      >
        <Icon
          className="h-[24px] w-[24px] transition-colors"
          style={{ color: item.active ? activeColor : idleColor }}
          strokeWidth={item.active ? 2.6 : 2.1}
        />
        {item.active && (
          <span
            aria-hidden
            className="absolute -bottom-1 h-1.5 w-1.5 rounded-full"
            style={{ background: activeColor, boxShadow: "0 0 0 3px rgba(233,59,44,0.18)" }}
          />
        )}
      </span>
      <span
        className="text-[10px] leading-none font-bold uppercase tracking-wide transition-colors text-center"
        style={{ color: item.active ? activeColor : idleColor }}
      >
        {item.label}
      </span>
    </Link>
  );
}

function Avatar({ player, size = 32 }: { player: { name: string; handle: string; avatar_url?: string | null }; size?: number }) {
  const initials = (player.name || player.handle || "?").trim().slice(0, 1).toUpperCase();
  if (player.avatar_url) {
    return (
      <img
        src={player.avatar_url}
        alt={player.name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className="rounded-full object-cover bg-secondary"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-ink text-paper font-display font-bold"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
    >
      {initials}
    </span>
  );
}

// Re-export so other components can use the same avatar styling
export { Avatar };

// keep useEffect import available for tree-shaking checks
useEffect;
