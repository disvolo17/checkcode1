// FIFA-style pack opening overlay FIXED
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import PixelStickerCard from "@/components/stickers/PixelStickerCard";
import {
  rarityColor,
  RARITY_LABEL,
  type StickerCard,
  type StickerInventoryRow,
  type PlayerLite,
  type Rarity,
} from "@/lib/stickers";

type RevealItem = {
  inv: StickerInventoryRow;
  card: StickerCard;
  player: PlayerLite | undefined;
};

type Props = {
  items: RevealItem[];
  onClose: () => void;
  onOpenInventory?: () => void;
};

type Phase = "pack" | "reveal" | "summary";

const RARITY_RANK: Record<Rarity, number> = {
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
  mythic: 4,
};

function playTick(rarity: Rarity) {
  try {
    const AC =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();

    o.connect(g);
    g.connect(ctx.destination);

    const base = 320 + RARITY_RANK[rarity] * 120;

    o.frequency.setValueAtTime(base, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(base * 1.6, ctx.currentTime + 0.18);

    g.gain.setValueAtTime(0.18, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);

    o.start();
    o.stop(ctx.currentTime + 0.36);
  } catch {
    console.log("audio disabled");
  }
}

export default function PackOpeningOverlay({ items, onClose, onOpenInventory }: Props) {
  const [phase, setPhase] = useState<Phase>("pack");
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const ordered = useMemo(() => {
    return [...items].sort((a, b) => RARITY_RANK[a.card.rarity] - RARITY_RANK[b.card.rarity]);
  }, [items]);

  const current = ordered[index];

  const openPack = () => {
    if (phase !== "pack") return;

    console.log("OPEN PACK START", {
      items: ordered,
      index,
      phase,
    });

    if (navigator.vibrate) {
      navigator.vibrate([30, 40, 60]);
    }

    setPhase("reveal");
    setIndex(0);
    setFlipped(false);

    setTimeout(() => {
      setFlipped(true);

      if (ordered[0]) {
        playTick(ordered[0].card.rarity);
      }

      if (navigator.vibrate) {
        navigator.vibrate(50);
      }
    }, 650);
  };

  const next = () => {
    if (phase !== "reveal") return;

    if (!flipped) return;

    setFlipped(false);

    if (index + 1 >= ordered.length) {
      setTimeout(() => {
        setPhase("summary");
      }, 300);

      return;
    }

    const nextIdx = index + 1;

    setTimeout(() => {
      setIndex(nextIdx);

      setFlipped(true);

      if (ordered[nextIdx]) {
        playTick(ordered[nextIdx].card.rarity);
      }

      if (navigator.vibrate) {
        navigator.vibrate(40);
      }
    }, 350);
  };

  useEffect(() => {
    document.body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }

      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();

        if (phase === "pack") {
          openPack();
          return;
        }

        if (phase === "reveal" && flipped) {
          next();
        }
      }
    };

    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [phase, index, flipped]);

  const accent = current ? rarityColor(current.card.rarity, 58) : "hsl(0 0% 60%)";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[95] overflow-hidden select-none"
      onClick={(e) => {
        e.stopPropagation();

        if (phase === "pack") {
          openPack();
          return;
        }

        if (phase === "reveal" && flipped) {
          next();
        }
      }}
      style={{
        background: `radial-gradient(circle at 50% 45%, ${accent}33 0%, hsl(0 0% 4%) 60%, hsl(0 0% 0%) 100%)`,
      }}
    >
      <div className="absolute inset-0 flex items-center justify-center p-4">
        <AnimatePresence mode="wait">
          {phase === "pack" && (
            <motion.div
              key="pack"
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 1.4, opacity: 0 }}
              className="text-center"
            >
              <motion.div
                animate={{
                  rotate: [-2.5, 2.5, -2.5],
                  y: [-4, 4, -4],
                }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                className="relative mx-auto"
                style={{ width: 200, height: 280 }}
              >
                <div
                  className="absolute inset-0 rounded-[10px] overflow-hidden"
                  style={{
                    background:
                      "linear-gradient(135deg, hsl(15 80% 52%) 0%, hsl(0 75% 42%) 50%, hsl(340 60% 28%) 100%)",
                  }}
                />
              </motion.div>

              <motion.p
                className="mt-8 text-white/90 text-sm uppercase tracking-[0.35em]"
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 1.6, repeat: Infinity }}
              >
                Тапни, чтобы открыть
              </motion.p>
            </motion.div>
          )}

          {phase === "reveal" && current && (
            <motion.div
              key={`reveal-${index}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative z-[2] text-center"
              style={{ perspective: 1200 }}
            >
              <motion.div
                animate={flipped ? { rotateY: 0, scale: 1 } : { rotateY: 180, scale: 0.85 }}
                transition={{
                  type: "spring",
                  stiffness: 160,
                  damping: 18,
                }}
                style={{ transformStyle: "preserve-3d" }}
              >
                <PixelStickerCard card={current.card} player={current.player} />
              </motion.div>

              <div className="mt-6 text-white/80 uppercase tracking-[0.3em] text-xs">
                {RARITY_LABEL[current.card.rarity]}
              </div>
            </motion.div>
          )}

          {phase === "summary" && (
            <motion.div
              key="summary"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="text-center text-white"
            >
              <h2 className="text-2xl font-bold mb-6">Пак открыт</h2>

              <div className="flex gap-4 flex-wrap justify-center">
                {ordered.map((item, i) => (
                  <div key={i} className="scale-[0.8]">
                    <PixelStickerCard card={item.card} player={item.player} />
                  </div>
                ))}
              </div>

              <div className="flex gap-3 justify-center mt-8">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  className="px-6 py-3 rounded bg-white text-black font-bold"
                >
                  Закрыть
                </button>

                {onOpenInventory && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenInventory();
                    }}
                    className="px-6 py-3 rounded border border-white/20 text-white"
                  >
                    В инвентарь
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
