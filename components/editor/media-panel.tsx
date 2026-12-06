"use client";

// The project's gallery (lib/gallery.ts), in the sidebar where the screen
// templates were: upload images (the button, or drop files on the panel), and
// each one stays here as a tile. Click a tile to put it on the canvas as a card,
// or drag it to where it should go; on a touch screen a sideways swipe drags.
import { ImagePlus, Search, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { GalleryItem } from "@/lib/gallery";
import { IMAGE_ACCEPT } from "./own-image";

type Props = {
  items: GalleryItem[];
  /** Files are being read and added. */
  busy: boolean;
  onUpload: (files: File[]) => void;
  onAdd: (item: GalleryItem) => void;
  onRemove: (item: GalleryItem) => void;
  /** A touch drag ended at this screen point (the canvas decides if it is on it). */
  onTouchDrop: (item: GalleryItem, point: { x: number; y: number }) => void;
};

/** The drag data a tile carries: the gallery item's id. */
export const DRAG_MEDIA = "application/wireflow-media";

// How far a finger moves before the gesture is a drag (sideways) or a scroll.
const SLOP = 8;

// The panel's width (#63): 256px by default. Drag its right edge, or use the
// arrow keys on it, to resize it: from 216px up to 480px, as long as the canvas
// keeps 320px.
export const SIDEBAR_WIDTH = { default: 256, min: 216, max: 480 };
const WIDTH_KEY = "wireflow-sidebar-width";
const KEY_STEP = 16;

const subscribeResize = (onChange: () => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};
const windowWidth = () => window.innerWidth;
const maxWidthFor = (windowWidth: number) =>
  Math.max(SIDEBAR_WIDTH.default, Math.min(SIDEBAR_WIDTH.max, windowWidth - 320));
const clamp = (w: number, max: number) => Math.round(Math.min(max, Math.max(SIDEBAR_WIDTH.min, w)));

function readWidth(): number {
  try {
    const w = Number(window.localStorage.getItem(WIDTH_KEY) ?? SIDEBAR_WIDTH.default);
    return Number.isFinite(w) && w > 0 ? w : SIDEBAR_WIDTH.default;
  } catch {
    return SIDEBAR_WIDTH.default;
  }
}
function storeWidth(w: number) {
  try {
    if (w === SIDEBAR_WIDTH.default) window.localStorage.removeItem(WIDTH_KEY);
    else window.localStorage.setItem(WIDTH_KEY, String(w));
  } catch {
    // Storage blocked: the width lasts until the page is reloaded.
  }
}

const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");

export default function MediaPanel({ items, busy, onUpload, onAdd, onRemove, onTouchDrop }: Props) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items), [items, q]);
  const input = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  // Touch drag: a ghost image follows the finger, outside React state.
  const touch = useRef<{ item: GalleryItem; id: number; x: number; y: number; ghost?: HTMLElement } | null>(null);
  const droppedAt = useRef(-Infinity);
  const endTouch = () => {
    touch.current?.ghost?.remove();
    touch.current = null;
  };
  useEffect(() => endTouch, []);

  // Resizing: the chosen width, kept within what this window allows.
  const [wanted, setWanted] = useState(readWidth);
  const maxWidth = maxWidthFor(useSyncExternalStore(subscribeResize, windowWidth, () => 1440));
  const width = clamp(wanted, maxWidth);
  const resize = (w: number) => {
    const next = clamp(w, maxWidth);
    setWanted(next);
    storeWidth(next);
  };
  const dragging = useRef<{ id: number; x: number; width: number } | null>(null);

  return (
    <aside
      aria-label="Project files"
      style={{ width }}
      className={`relative flex h-full shrink-0 flex-col border-r border-wire-border bg-white ${dropping ? "ring-2 ring-inset ring-wire-blue" : ""}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        onUpload([...e.dataTransfer.files]);
      }}
    >
      {/* The resize handle on the right edge: a window splitter (an ARIA separator). */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the project files panel"
        aria-controls="media-panel-list"
        aria-valuemin={SIDEBAR_WIDTH.min}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels wide`}
        tabIndex={0}
        title="Drag to resize the panel (double-click to reset)"
        onKeyDown={(e) => {
          const step = e.shiftKey ? KEY_STEP * 4 : KEY_STEP;
          const to =
            e.key === "ArrowRight" ? width + step
            : e.key === "ArrowLeft" ? width - step
            : e.key === "Home" ? SIDEBAR_WIDTH.min
            : e.key === "End" ? maxWidth
            : null;
          if (to === null) return;
          e.preventDefault();
          resize(to);
        }}
        onDoubleClick={() => resize(SIDEBAR_WIDTH.default)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = { id: e.pointerId, x: e.clientX, width };
        }}
        onPointerMove={(e) => {
          const d = dragging.current;
          if (d?.id === e.pointerId) setWanted(clamp(d.width + e.clientX - d.x, maxWidth));
        }}
        onPointerUp={(e) => {
          const d = dragging.current;
          if (d?.id !== e.pointerId) return;
          dragging.current = null;
          resize(d.width + e.clientX - d.x);
        }}
        onPointerCancel={() => (dragging.current = null)}
        className="group/resize absolute -right-1.5 top-0 z-10 flex h-full w-3 cursor-col-resize touch-none justify-center outline-none"
      >
        <span className="h-full w-0.5 transition-colors group-hover/resize:bg-wire-blue/50 group-focus-visible/resize:bg-wire-blue" />
      </div>

      <div className="space-y-3 border-b border-wire-border p-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-ink">Project files</h2>
          <span className="text-[11px] text-ink-soft">
            {items.length} {items.length === 1 ? "file" : "files"}
          </span>
        </div>
        <button
          onClick={() => input.current?.click()}
          disabled={busy}
          title="Upload images to the project gallery (PNG, JPEG, WebP or GIF)"
          className="flex w-full items-center justify-center gap-2 rounded-md bg-wire-blue px-3 py-2 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-wire-blue-dark disabled:opacity-60"
        >
          <Upload size={14} aria-hidden />
          {busy ? "Uploading…" : "Upload files"}
        </button>
        <input
          ref={input}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          aria-label="Images to upload to the gallery"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (files.length) onUpload(files);
          }}
        />
        {items.length > 0 && (
          <div className="relative">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search files"
              aria-label="Search the gallery by file name"
              className="w-full rounded-md border border-wire-border bg-wire-canvas/60 px-3 py-2 pl-8 text-sm outline-none placeholder:text-ink-soft focus:border-wire-blue focus:bg-white"
            />
          </div>
        )}
      </div>

      <p className="sr-only" role="status">
        {q ? `${shown.length} ${shown.length === 1 ? "file matches" : "files match"}` : ""}
      </p>
      <div
        id="media-panel-list"
        className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(90px,1fr))] content-start gap-2 overflow-y-auto p-3"
      >
        {items.length === 0 && (
          <button
            onClick={() => input.current?.click()}
            className="col-span-full flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-wire-border px-4 py-10 text-center text-xs text-ink-soft transition hover:border-wire-blue/60 hover:text-wire-blue"
          >
            <ImagePlus size={28} aria-hidden />
            <span className="font-semibold">Upload images or drop them here</span>
            <span>Every file joins the project gallery. Click or drag one onto the canvas to use it.</span>
          </button>
        )}
        {shown.map((item) => (
          <div key={item.id} className="group/tile relative">
            <button
              {...tile(item)}
              title={`${item.name} - drag onto canvas or click to add`}
              className="flex w-full touch-pan-y cursor-grab flex-col gap-1.5 rounded-md border border-wire-border bg-white p-1.5 text-left transition hover:border-wire-blue/50 hover:shadow-md active:cursor-grabbing"
            >
              <span className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-sm bg-wire-canvas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.src} alt={item.name} className="max-h-full max-w-full object-contain" draggable={false} />
              </span>
              <span className="truncate px-0.5 text-[11px] font-medium text-ink">{item.name}</span>
            </button>
            <button
              onClick={() => onRemove(item)}
              aria-label={`Remove ${item.name} from the gallery`}
              title="Remove from the gallery (cards on the canvas stay)"
              className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-ink-soft opacity-0 shadow ring-1 ring-wire-border transition hover:text-rose-600 focus-visible:opacity-100 group-hover/tile:opacity-100"
            >
              <X size={12} aria-hidden />
            </button>
          </div>
        ))}
        {items.length > 0 && shown.length === 0 && (
          <p className="col-span-full py-8 text-center text-sm text-ink-soft">No files match &ldquo;{query}&rdquo;</p>
        )}
      </div>
    </aside>
  );

  // A tile's drag, click and touch handling.
  function tile(item: GalleryItem) {
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.setData(DRAG_MEDIA, item.id);
        e.dataTransfer.effectAllowed = "copy";
      },
      onClick: (e: React.MouseEvent) => {
        // A touch drag that just ended is not also a tap.
        if (e.timeStamp - droppedAt.current > 500) onAdd(item);
      },
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType !== "touch") return;
        touch.current = { item, id: e.pointerId, x: e.clientX, y: e.clientY };
      },
      onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
        const t = touch.current;
        if (!t || t.id !== e.pointerId) return;
        if (!t.ghost) {
          const dx = Math.abs(e.clientX - t.x);
          const dy = Math.abs(e.clientY - t.y);
          if (dx < SLOP && dy < SLOP) return;
          // Mostly vertical: the browser scrolls the list (touch-action: pan-y).
          if (dy >= dx) return endTouch();
          const ghost = e.currentTarget.querySelector("img")!.cloneNode(true) as HTMLElement;
          ghost.classList.add("touch-drag-ghost");
          ghost.removeAttribute("alt");
          document.body.append(ghost);
          t.ghost = ghost;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        t.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
      },
      onPointerUp: (e: React.PointerEvent) => {
        const t = touch.current;
        if (t?.ghost && t.id === e.pointerId) {
          droppedAt.current = e.timeStamp;
          onTouchDrop(t.item, { x: e.clientX, y: e.clientY });
        }
        endTouch();
      },
      onPointerCancel: endTouch,
    };
  }
}
