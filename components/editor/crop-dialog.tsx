"use client";

// Crop a card's picture: drag the frame's corners or edges to resize it, or
// inside it to move it. Apply draws the kept part into a new JPEG data URL of at
// most MAX_IMAGE_CHARS (model.ts), the same limit as an uploaded image, and the
// card takes it as one undo step (store.cropImage). On the native <dialog>, like
// ConfirmDialog: Escape and the backdrop come from the browser.
import { useEffect, useRef, useState } from "react";
import { MAX_IMAGE_CHARS } from "@/lib/diagram/model";
import type { CropRect } from "@/lib/diagram/ops";

type Props = {
  src: string;
  label: string;
  onApply: (crop: { src: string; ratio: number; rect: CropRect }) => void;
  onClose: () => void;
};

type Grip = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const GRIPS: Exclude<Grip, "move">[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
// The smallest crop, as a share of the picture's width or height.
const MIN = 0.04;
const FULL: CropRect = { x: 0, y: 0, w: 1, h: 1 };

const GRIP_PLACE: Record<Exclude<Grip, "move">, string> = {
  nw: "left-0 top-0 cursor-nwse-resize",
  n: "left-1/2 top-0 cursor-ns-resize",
  ne: "left-full top-0 cursor-nesw-resize",
  e: "left-full top-1/2 cursor-ew-resize",
  se: "left-full top-full cursor-nwse-resize",
  s: "left-1/2 top-full cursor-ns-resize",
  sw: "left-0 top-full cursor-nesw-resize",
  w: "left-0 top-1/2 cursor-ew-resize",
};

/** The rect after dragging `grip` by dx, dy (shares of the picture), kept inside it. */
export function dragRect(start: CropRect, grip: Grip, dx: number, dy: number): CropRect {
  if (grip === "move") {
    return {
      ...start,
      x: Math.min(1 - start.w, Math.max(0, start.x + dx)),
      y: Math.min(1 - start.h, Math.max(0, start.y + dy)),
    };
  }
  let left = start.x;
  let top = start.y;
  let right = start.x + start.w;
  let bottom = start.y + start.h;
  if (grip.includes("w")) left = Math.min(right - MIN, Math.max(0, left + dx));
  if (grip.includes("e")) right = Math.max(left + MIN, Math.min(1, right + dx));
  if (grip.includes("n")) top = Math.min(bottom - MIN, Math.max(0, top + dy));
  if (grip.includes("s")) bottom = Math.max(top + MIN, Math.min(1, bottom + dy));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

async function cropToDataUrl(src: string, rect: CropRect): Promise<{ src: string; ratio: number }> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const sx = Math.round(rect.x * img.naturalWidth);
  const sy = Math.round(rect.y * img.naturalHeight);
  const width = Math.max(1, Math.round(rect.w * img.naturalWidth));
  const height = Math.max(1, Math.round(rect.h * img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, sx, sy, width, height, 0, 0, width, height);
  for (const quality of [0.92, 0.85, 0.7, 0.55]) {
    const out = canvas.toDataURL("image/jpeg", quality);
    if (out.length <= MAX_IMAGE_CHARS) return { src: out, ratio: height / width };
  }
  throw new Error("too large");
}

export default function CropDialog({ src, label, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<CropRect>(FULL);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ id: number; grip: Grip; x: number; y: number; start: CropRect } | null>(null);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  // The frame and each grip say which they are (data-grip).
  const begin = (e: React.PointerEvent<HTMLElement>) => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>("[data-grip]")?.dataset.grip as Grip | undefined;
    if (e.button !== 0 || !grip) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, grip, x: e.clientX, y: e.clientY, start: rect };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const r = area.current?.getBoundingClientRect();
    if (!d || d.id !== e.pointerId || !r) return;
    setRect(dragRect(d.start, d.grip, (e.clientX - d.x) / r.width, (e.clientY - d.y) / r.height));
  };
  const end = (e: React.PointerEvent) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };

  const unchanged = rect.x === 0 && rect.y === 0 && rect.w === 1 && rect.h === 1;
  const apply = async () => {
    if (unchanged) return onClose();
    setBusy(true);
    setError(null);
    try {
      onApply({ ...(await cropToDataUrl(src, rect)), rect });
    } catch {
      setError("Couldn't crop this picture. Try a smaller area.");
      setBusy(false);
    }
  };
  const pct = (v: number) => `${v * 100}%`;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="crop-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(56rem,calc(100%-2rem))] rounded-xl bg-white p-5 text-ink shadow-2xl ring-1 ring-wire-border backdrop:bg-ink/40"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="crop-title" className="text-sm font-bold">
          Crop {label}
        </h2>
        <span className="text-[11px] text-ink-soft">Drag the corners or edges; drag inside to move</span>
      </div>
      <div className="mt-4 flex justify-center rounded-lg bg-wire-canvas p-4">
        <div
          ref={area}
          className="relative inline-block touch-none select-none"
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" draggable={false} className="block max-h-[62vh] max-w-full" />
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute shadow-[0_0_0_9999px_rgba(29,28,40,0.55)]"
              style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}
            />
          </div>
          <div
            role="group"
            aria-label="Crop area"
            data-grip="move"
            onPointerDown={begin}
            className="absolute cursor-move outline outline-2 outline-white"
            style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}
          >
            {/* Thirds, to line things up. */}
            <span className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/50" />
            <span className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/50" />
            <span className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/50" />
            <span className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/50" />
            {GRIPS.map((g) => (
              <span
                key={g}
                data-grip={g}
                className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border-2 border-wire-blue bg-white ${GRIP_PLACE[g]}`}
              />
            ))}
          </div>
        </div>
      </div>
      {error && <p className="mt-3 text-xs font-semibold text-rose-600">{error}</p>}
      <div className="mt-5 flex items-center justify-between gap-2">
        <button
          onClick={() => setRect(FULL)}
          disabled={unchanged}
          className="rounded-md px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft transition hover:bg-wire-canvas disabled:opacity-40"
        >
          Reset
        </button>
        <div className="flex gap-2">
          <button
            autoFocus
            onClick={onClose}
            className="rounded-md px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-ink-soft transition hover:bg-wire-canvas"
          >
            Cancel
          </button>
          <button
            onClick={() => void apply()}
            disabled={busy}
            className="rounded-md bg-wire-blue px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-wire-blue-dark disabled:opacity-60"
          >
            {busy ? "Cropping…" : "Apply crop"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
