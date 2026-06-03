import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Camera, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { setCurrentPlayer, getCurrentPlayer } from "@/lib/currentPlayer";

/**
 * Avatar upload with in-place pixel-art processing.
 *
 * - Renders a transparent overlay sized to fill its positioned parent
 *   (the avatar frame in Profile). Clicking opens the file picker.
 * - On file pick: shows a pixel loader scanning across the frame, then
 *   pixelates the image client-side using a chunky 32x32 grid (square,
 *   cover-fit) and uploads the result as a PNG. The pixelated image
 *   becomes the player's new avatar.
 */
export default function AvatarUpload({
  playerId,
  onChanged,
}: {
  playerId: string;
  handle?: string;
  onChanged: (url: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0); // 0..100
  const [preview, setPreview] = useState<string | null>(null);

  // Animate the pixel scanline while busy
  useEffect(() => {
    if (!busy) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const dt = (t - start) / 1500; // ~1.5s loop
      setProgress(Math.min(99, Math.floor((dt % 1) * 100)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [busy]);

  const onPick = () => fileRef.current?.click();

  const processOriginal = (img: HTMLImageElement): Promise<Blob> =>
    new Promise((resolve, reject) => {
      // High-quality square crop, no pixelation.
      const OUT = Math.min(1024, Math.min(img.naturalWidth, img.naturalHeight));
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const sx = (img.naturalWidth - side) / 2;
      const sy = (img.naturalHeight - side) / 2;
      const out = document.createElement("canvas");
      out.width = OUT;
      out.height = OUT;
      const octx = out.getContext("2d");
      if (!octx) return reject(new Error("Canvas unavailable"));
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = "high";
      octx.drawImage(img, sx, sy, side, side, 0, 0, OUT, OUT);
      out.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Не удалось обработать изображение"))),
        "image/jpeg",
        0.92,
      );
    });

  const loadImage = (file: File): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Не удалось прочитать файл"));
      };
      img.src = url;
    });

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) {
      toast.error("Файл больше 8 МБ");
      return;
    }

    setBusy(true);
    setProgress(0);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) throw new Error("Нужно войти, чтобы загрузить фото");

      const img = await loadImage(f);
      const blob = await processOriginal(img);

      // Local preview while uploading
      const localUrl = URL.createObjectURL(blob);
      setPreview(localUrl);

      const path = `${uid}/${Date.now()}.png`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, blob, {
        cacheControl: "3600",
        upsert: false,
        contentType: "image/png",
      });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const url = data.publicUrl;

      const { error } = await (supabase as any).rpc("set_player_avatar", {
        _player_id: playerId,
        _avatar_url: url,
      });
      if (error) throw error;

      onChanged(url);
      const me = getCurrentPlayer();
      if (me?.id === playerId) setCurrentPlayer({ ...me, avatar_url: url });
      toast.success("Пиксель-аватар обновлён");
      setProgress(100);
      setTimeout(() => {
        setPreview(null);
      }, 350);
    } catch (err) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "Не удалось загрузить");
      setPreview(null);
    } finally {
      setTimeout(() => setBusy(false), 200);
    }
  };

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="hidden" />

      {/* Click target overlays the entire avatar frame */}
      <button
        type="button"
        onClick={onPick}
        disabled={busy}
        aria-label="Сменить фото — будет пиксель-арт"
        className="group absolute inset-0 z-10 flex items-end justify-center"
      >
        {/* Local pixelated preview while uploading */}
        {preview && (
          <img
            src={preview}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            style={{ imageRendering: "pixelated" }}
          />
        )}

        {/* Pixel-grid loader */}
        {busy && (
          <span className="absolute inset-0 overflow-hidden">
            <span
              className="absolute inset-x-0 h-[12%] bg-[#e93b2c]/80 mix-blend-multiply"
              style={{
                top: `${progress}%`,
                boxShadow: "0 0 24px rgba(233,59,44,0.55)",
                imageRendering: "pixelated",
              }}
            />
            <span
              aria-hidden
              className="absolute inset-0"
              style={{
                backgroundImage:
                  "linear-gradient(to right, rgba(26,23,20,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(26,23,20,0.18) 1px, transparent 1px)",
                backgroundSize: "12.5% 12.5%",
              }}
            />
            <span className="absolute bottom-1 inset-x-0 text-center text-[10px] font-bold uppercase tracking-widest text-white drop-shadow">
              <Loader2 className="inline h-3 w-3 animate-spin mr-1" />
              pixel {progress}%
            </span>
          </span>
        )}

        {/* Hover hint when idle */}
        {!busy && (
          <span className="pointer-events-none mb-1.5 inline-flex items-center gap-1 rounded-full bg-[#1a1714] text-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide opacity-0 group-hover:opacity-100 transition-opacity">
            <Camera className="h-3 w-3" /> Фото
          </span>
        )}
      </button>
    </>
  );
}
