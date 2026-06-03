import { motion } from "framer-motion";
import {
  DndContext,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { GripVertical, ArrowUpRight } from "lucide-react";

type Player = { id: string; name: string; handicap?: number | null; is_guest?: boolean | null };
export type BracketMatch = {
  id: string;
  round: number;
  position: number;
  player1_id: string | null;
  player2_id: string | null;
  winner_id: string | null;
  is_bye: boolean;
};

export type SwapPayload = {
  from_match_id: string;
  from_slot: 1 | 2;
  to_match_id: string;
  to_slot: 1 | 2;
};

export default function Bracket({
  matches,
  players,
  onPickWinner,
  onUndo,
  onSwapSlots,
  isAdmin = false,
}: {
  matches: BracketMatch[];
  players: Record<string, Player>;
  onPickWinner?: (matchId: string, winnerId: string) => void;
  onUndo?: (matchId: string) => void;
  onSwapSlots?: (payload: SwapPayload) => void;
  isAdmin?: boolean;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );

  if (matches.length === 0) {
    return <p className="text-muted-foreground">Сетка ещё не сгенерирована.</p>;
  }
  const rounds: Record<number, BracketMatch[]> = {};
  for (const m of matches) {
    rounds[m.round] = rounds[m.round] ?? [];
    rounds[m.round].push(m);
  }
  const roundNumbers = Object.keys(rounds).map(Number).sort((a, b) => a - b);
  const totalRounds = roundNumbers.length;

  const roundLabel = (r: number) => {
    const fromEnd = totalRounds - r;
    if (fromEnd === 0) return "Финал";
    if (fromEnd === 1) return "Полуфинал";
    if (fromEnd === 2) return "1/4 финала";
    return `Раунд ${r}`;
  };

  const dndEnabled = isAdmin && !!onSwapSlots;

  // Slots draggable only in round 1, only when match has no winner and player exists.
  const matchById = new Map(matches.map((m) => [m.id, m]));

  const parseId = (raw: string): { matchId: string; slot: 1 | 2 } | null => {
    const [, matchId, slotStr] = raw.split("|");
    if (!matchId || (slotStr !== "1" && slotStr !== "2")) return null;
    return { matchId, slot: slotStr === "1" ? 1 : 2 };
  };

  const handleDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!e.over || !e.active) return;
    if (e.active.id === e.over.id) return;
    const from = parseId(String(e.active.id));
    const to = parseId(String(e.over.id));
    if (!from || !to) return;
    onSwapSlots?.({
      from_match_id: from.matchId,
      from_slot: from.slot,
      to_match_id: to.matchId,
      to_slot: to.slot,
    });
  };
  const handleDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));

  const activeParsed = activeId ? parseId(activeId) : null;
  const activeMatch = activeParsed ? matchById.get(activeParsed.matchId) : null;
  const activePlayerId = activeMatch
    ? activeParsed!.slot === 1
      ? activeMatch.player1_id
      : activeMatch.player2_id
    : null;
  const activePlayer = activePlayerId ? players[activePlayerId] : null;

  const content = (
    <div className="overflow-x-auto -mx-4 px-4 pb-4">
      <div className="inline-flex gap-6 min-w-full">
        {roundNumbers.map((r) => {
          const ms = rounds[r].sort((a, b) => a.position - b.position);
          const gap = 16 * Math.pow(2, r - 1);
          return (
            <div key={r} className="flex flex-col" style={{ gap }}>
              <div className="text-xs uppercase tracking-widest text-subtle mb-2">{roundLabel(r)}</div>
              {ms.map((m) => (
                <MatchCard
                  key={m.id}
                  match={m}
                  players={players}
                  isAdmin={isAdmin}
                  dndEnabled={dndEnabled && r === 1}
                  onPickWinner={onPickWinner}
                  onUndo={onUndo}
                />
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );

  if (!dndEnabled) return content;

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={() => setActiveId(null)}>
      {content}
      <DragOverlay dropAnimation={{ duration: 180 }}>
        {activePlayer ? (
          <div className="w-56 rounded-xl border border-hairline bg-card shadow-soft px-3 py-2 text-sm flex items-center gap-2 cursor-grabbing">
            <GripVertical className="h-3.5 w-3.5 text-subtle shrink-0" />
            <span className="truncate">{activePlayer.name}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

function MatchCard({
  match,
  players,
  isAdmin,
  dndEnabled,
  onPickWinner,
  onUndo,
}: {
  match: BracketMatch;
  players: Record<string, Player>;
  isAdmin: boolean;
  dndEnabled: boolean;
  onPickWinner?: (matchId: string, winnerId: string) => void;
  onUndo?: (matchId: string) => void;
}) {
  const slotDraggable = (slot: 1 | 2) =>
    dndEnabled && !match.winner_id && !!(slot === 1 ? match.player1_id : match.player2_id);
  // empty slots are also droppable, so admin can place into BYE positions
  const slotDroppable = dndEnabled && !match.winner_id;

  const renderSlot = (slot: 1 | 2) => {
    const id = slot === 1 ? match.player1_id : match.player2_id;
    const name = id ? players[id]?.name ?? "—" : match.is_bye ? (slot === 1 ? "—" : "Пропуск") : "Ожидает";
    const handicap = id ? players[id]?.handicap ?? 0 : 0;
    const isGuest = id ? !!players[id]?.is_guest : false;
    return (
      <Slot
        key={slot}
        matchId={match.id}
        slot={slot}
        id={id}
        name={name}
        handicap={handicap}
        isGuest={isGuest}
        winnerId={match.winner_id}
        clickableForPick={isAdmin && !!id && !!match.player1_id && !!match.player2_id}
        onPick={() => id && onPickWinner?.(match.id, id)}
        draggable={slotDraggable(slot)}
        droppable={slotDroppable}
      />
    );
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      className="w-56 rounded-xl border border-hairline bg-card overflow-hidden shadow-soft"
    >
      {renderSlot(1)}
      <div className="border-t border-hairline" />
      {renderSlot(2)}
      {!match.is_bye && (match.player1_id || match.player2_id) && (
        <div className="border-t border-hairline px-3 py-1.5 text-[11px] flex items-center justify-between">
          {isAdmin && match.winner_id ? (
            <button onClick={() => onUndo?.(match.id)} className="text-subtle hover:text-ink underline-offset-2 hover:underline">
              отменить
            </button>
          ) : <span className="text-subtle">{match.winner_id ? "финал" : "матч"}</span>}
          <Link
            to={`/m/${match.id}`}
            className="inline-flex items-center gap-1 text-subtle hover:text-ink transition-colors"
          >
            карточка
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      )}
    </motion.div>
  );
}

function Slot({
  matchId,
  slot,
  id,
  name,
  handicap,
  isGuest,
  winnerId,
  clickableForPick,
  onPick,
  draggable,
  droppable,
}: {
  matchId: string;
  slot: 1 | 2;
  id: string | null;
  name: string;
  handicap: number;
  isGuest: boolean;
  winnerId: string | null;
  clickableForPick: boolean;
  onPick: () => void;
  draggable: boolean;
  droppable: boolean;
}) {
  const dragId = `slot|${matchId}|${slot}`;
  const isWinner = winnerId && id === winnerId;
  const isLoser = winnerId && id && id !== winnerId;

  const { setNodeRef: dragRef, attributes, listeners, isDragging } = useDraggable({
    id: dragId,
    disabled: !draggable,
  });
  const { setNodeRef: dropRef, isOver } = useDroppable({
    id: dragId,
    disabled: !droppable,
  });

  const setRefs = (node: HTMLElement | null) => {
    dragRef(node);
    dropRef(node);
  };

  const interactive = draggable || clickableForPick;
  const handleClick = () => {
    if (clickableForPick) onPick();
  };

  return (
    <div
      ref={setRefs}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={handleClick}
      role={interactive ? "button" : undefined}
      tabIndex={interactive ? 0 : -1}
      className={`flex w-full items-center justify-between px-3 py-2 text-sm transition-all select-none ${
        isWinner ? "bg-ink text-paper" : isLoser ? "text-subtle line-through" : "text-foreground"
      } ${draggable ? "cursor-grab active:cursor-grabbing" : clickableForPick ? "cursor-pointer hover:bg-secondary" : ""} ${
        isDragging ? "opacity-30" : ""
      } ${isOver && droppable ? "ring-2 ring-primary/60 ring-inset bg-primary/5" : ""}`}
    >
      <span className="truncate pr-2 flex items-center gap-1.5 min-w-0">
        {draggable && <GripVertical className="h-3 w-3 text-subtle shrink-0" />}
        <span className="truncate">{name}</span>
        {id && isGuest && (
          <span
            className={`shrink-0 font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
              isWinner ? "bg-paper/15 text-paper" : "hairline bg-secondary text-subtle"
            }`}
            title="Гость — добавлен админом"
          >
            guest
          </span>
        )}
        {id && handicap !== 0 && (
          <span
            className={`shrink-0 font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-md ${
              isWinner ? "bg-paper/15 text-paper" : "hairline bg-card text-subtle"
            }`}
            title="Фора"
          >
            {handicap > 0 ? `+${handicap}` : handicap}
          </span>
        )}
      </span>
      {isWinner && <span className="text-xs">✓</span>}
    </div>
  );
}
