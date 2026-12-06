"use client";

// The selected card's header text and whether it shows: the earlier editor's
// Node panel (its Label field and header shortcuts), where the shortcuts panel
// sits. Double-click and H still work on the card itself. The field follows
// undo and redo; while it is being edited it is only overwritten when the
// stored header itself changes. The optional estimate (#84) works the same way.
import { Crop, MousePointerClick, X } from "lucide-react";
import { useState } from "react";
import { formatCost } from "@/lib/diagram/estimate";
import { DEFAULT_CURRENCY, isOwnImage, MAX_ESTIMATE, type CardNode } from "@/lib/diagram/model";
import CropDialog from "./crop-dialog";
import { PANEL_CLASS } from "./panel";
import { useStore, useStoreState } from "./store-context";

// A text field over a stored value: it takes a new value from the store when
// (and only when) that value changes there.
function useDraft(value: string) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  return [draft, setDraft] as const;
}

export default function CardPanel({ card }: { card: CardNode }) {
  const store = useStore();
  const { settings, edges } = useStoreState(store);
  const header = card.data.headerText ?? card.data.label;
  const shown = card.data.showHeader !== false;
  const [draft, setDraft] = useDraft(header);

  const estimate = card.data.estimate === undefined ? "" : String(card.data.estimate);
  const [hours, setHours] = useDraft(estimate);
  const commitHours = () => {
    const n = Number(hours);
    if (hours.trim() === "") store.setEstimate(card.id, null);
    else if (Number.isFinite(n) && n >= 0 && n <= MAX_ESTIMATE) store.setEstimate(card.id, n);
    else setHours(estimate);
  };
  const rate = settings?.hourlyRate;
  const [cropping, setCropping] = useState(false);
  const points = card.data.points ?? [];
  // How many connections start or end at a point.
  const linked = (pointId: string) =>
    edges.filter(
      (e) => (e.source === card.id && e.sourceHandle === pointId) || (e.target === card.id && e.targetHandle === pointId)
    ).length;
  // Hovering a point in the list marks it on the canvas, so the list and the picture match up.
  const mark = (pointId: string, on: boolean) =>
    document.querySelector(`.react-flow__node[data-id="${CSS.escape(card.id)}"] [data-point="${CSS.escape(pointId)}"]`)?.classList.toggle("is-marked", on);

  return (
    <aside
      aria-label="Card"
      className={PANEL_CLASS}
    >
      <h3 className="text-sm font-bold text-ink">Card</h3>
      <p className="mt-1 text-[11px] text-ink-soft">{card.data.label}</p>
      {isOwnImage(card.data) && (
        <button
          onClick={() => setCropping(true)}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-wire-blue ring-1 ring-wire-blue/40 transition hover:bg-wire-lavender"
        >
          <Crop size={14} aria-hidden />
          Crop image
        </button>
      )}
      {cropping && (
        <CropDialog
          src={card.data.src}
          label={card.data.label}
          onClose={() => setCropping(false)}
          onApply={(crop) => {
            store.cropImage(card.id, crop);
            setCropping(false);
          }}
        />
      )}
      <div className="mt-3 rounded-md bg-wire-canvas px-2.5 py-2 text-[11px] text-ink-soft">
        <p className="flex items-center gap-1.5 font-semibold text-ink">
          <MousePointerClick size={13} aria-hidden />
          Link points: {points.length}
        </p>
        <p className="mt-1">
          Double-click the picture where a connection should start, such as a button, then drag from the point.
          Double-click a point to remove it.
        </p>
        {points.length > 0 && (
          <ul className="mt-2 space-y-1" aria-label="Link points">
            {points.map((p, i) => {
              const n = linked(p.id);
              return (
                <li
                  key={p.id}
                  onMouseEnter={() => mark(p.id, true)}
                  onMouseLeave={() => mark(p.id, false)}
                  className="flex items-center gap-2 rounded bg-white px-2 py-1 ring-1 ring-wire-border"
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 border-wire-blue text-[9px] font-bold text-wire-blue">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">
                    Point {i + 1}
                    <span className="text-ink-soft"> · {n === 0 ? "not connected" : `${n} ${n === 1 ? "connection" : "connections"}`}</span>
                  </span>
                  <button
                    onClick={() => {
                      mark(p.id, false);
                      store.removePoints(card.id, [p.id]);
                    }}
                    aria-label={`Remove point ${i + 1}`}
                    title={n ? "Remove this point (its connections move to the card's sides)" : "Remove this point"}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-ink-soft transition hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X size={12} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {points.length > 1 && (
          <button onClick={() => store.removePoints(card.id)} className="mt-1.5 font-semibold text-rose-600 hover:underline">
            Remove all points
          </button>
        )}
      </div>
      <label className="mt-3 block text-[11px] font-semibold text-ink-soft">
        Header
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft !== header && store.setHeaderText(card.id, draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setDraft(header);
              e.currentTarget.blur();
            }
          }}
          className="mt-1 block w-full rounded-md border border-wire-border px-2 py-1.5 text-xs font-normal text-ink outline-none focus:border-wire-blue"
        />
      </label>
      <label className="mt-3 flex items-center gap-2 text-xs text-ink">
        <input
          type="checkbox"
          checked={shown}
          onChange={(e) => store.setHeaders([card.id], e.target.checked)}
          className="accent-wire-blue"
        />
        Show header
      </label>
      <label className="mt-3 block text-[11px] font-semibold text-ink-soft">
        Estimate (hours)
        <input
          type="number"
          inputMode="decimal"
          min={0}
          max={MAX_ESTIMATE}
          step={0.5}
          value={hours}
          placeholder="Not estimated"
          onChange={(e) => setHours(e.target.value)}
          onBlur={() => hours !== estimate && commitHours()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              setHours(estimate);
              e.currentTarget.blur();
            }
          }}
          className="mt-1 block w-full rounded-md border border-wire-border px-2 py-1.5 text-xs font-normal text-ink outline-none focus:border-wire-blue"
        />
      </label>
      {card.data.estimate !== undefined && rate !== undefined && (
        <p className="mt-1 text-[11px] text-ink-soft">
          {formatCost(card.data.estimate * rate, settings?.currency)} at{" "}
          {formatCost(rate, settings?.currency ?? DEFAULT_CURRENCY)} an hour
        </p>
      )}
      <dl className="mt-4 space-y-1.5 text-[11px]">
        {[
          ["Hide / show header", "H"],
          ["Hide header", "Ctrl + H"],
          ["Show header", "Ctrl + K"],
          ["Delete", "Backspace"],
        ].map(([action, keys]) => (
          <div key={action} className="flex items-center justify-between">
            <dt className="text-ink-soft">{action}</dt>
            <dd className="font-semibold text-rose-500">{keys}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
