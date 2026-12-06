"use client";

import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { useEffect, useRef, useState } from "react";
import { cardSize, cardWidth, nearestSide, SIDES, type CardData, type Side } from "@/lib/diagram/model";
import { useStore } from "./store-context";

export const SIDE_POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left,
};

/** A handle on each side of a card or note; any of them can start or end a connection. */
export function SideHandles() {
  return SIDES.map((side) => <Handle key={side} id={side} type="source" position={SIDE_POSITION[side]} />);
}

// The same fields as before; lib/diagram/model.ts defines them for the whole editor.
export type FlowNodeData = CardData;

// The graphic's drawn size inside the card's 1px border. Known before the image
// loads (width/height set its aspect ratio), so the card and its handles never
// move when it arrives. A portrait (Mobile) template's card is narrower.
const imgWidth = (data: CardData) => cardWidth(data) - 2;
const imgHeight = (data: CardData) =>
  Math.round(cardSize({ graphicId: data.graphicId, ratio: data.ratio, showHeader: false }).height - 2);

function truncateLabel(label: string): string {
  return label.length > 23 ? `${label.slice(0, 20)}...` : label;
}

export default function FlowNode({ id, data, selected }: NodeProps) {
  const d = data as unknown as FlowNodeData;
  const store = useStore();
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const showHeader = d.showHeader !== false;

  // React Flow measures a node's handles when the node changes size. A link
  // point added, removed or moved (by a crop) leaves the size as it is, so ask
  // for a new measurement; until then a drag from a new point connects nothing.
  const updateNodeInternals = useUpdateNodeInternals();
  const pointsKey = d.points?.map((p) => `${p.id}:${p.x}:${p.y}`).join("|") ?? "";
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, pointsKey, updateNodeInternals]);

  // Double-click the picture to put a link point there (a connection can then
  // start or end at it); double-click a point to remove it. A native listener,
  // so the canvas's double-click zoom never sees it.
  const picture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = picture.current;
    if (!el) return;
    const onDouble = (e: MouseEvent) => {
      e.stopPropagation();
      e.preventDefault();
      const point = (e.target as HTMLElement).closest<HTMLElement>("[data-point]");
      if (point) return store.removePoints(id, [point.dataset.point!]);
      const r = el.getBoundingClientRect();
      store.addPoint(id, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
    };
    el.addEventListener("dblclick", onDouble);
    return () => el.removeEventListener("dblclick", onDouble);
  }, [store, id]);
  const headerText = d.headerText ?? d.label;

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  // Enter and Escape end the edit; the blur that follows when the input goes
  // away must not commit again (after Escape it would save what was cancelled).
  const ended = useRef(false);
  const startEditing = () => {
    ended.current = false;
    setEditing(true);
  };
  const end = (value: string | null) => {
    if (ended.current) return;
    ended.current = true;
    // Empty means the template's label (lib/diagram/ops.ts setHeaderText); one undo step.
    if (value !== null) store.setHeaderText(id, value);
    setEditing(false);
  };

  return (
    // `selected` gives the card the blue outline editor.css has always defined for
    // .flow-node.selected (#82: it was never applied, so a selection didn't show).
    <div className={`flow-node group relative ${selected ? "selected" : ""}`} style={{ width: cardWidth(d) }}>
      <SideHandles />

      {showHeader && (
        <div className="flow-node-header">
          {editing ? (
            <input
              ref={inputRef}
              defaultValue={headerText}
              aria-label="Card header"
              onBlur={(e) => end(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") end(e.currentTarget.value);
                if (e.key === "Escape") end(null);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="w-full bg-transparent text-center text-[10px] font-semibold text-[#94a4a5] outline-none"
            />
          ) : (
            <button
              onDoubleClick={startEditing}
              onPointerDown={(e) => e.stopPropagation()}
              title="Double-click to edit header - select card and press H to hide"
              className="w-full truncate text-center text-[10px] font-semibold text-[#94a4a5]"
            >
              {truncateLabel(headerText)}
            </button>
          )}
          <span className="flow-node-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
      )}

      <div ref={picture} className="relative" title="Double-click to add a link point">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={d.src}
          alt={d.label}
          draggable={false}
          className="flow-node-img"
          width={imgWidth(d)}
          height={imgHeight(d)}
        />
        {d.points?.map((p, i) => (
          <Handle
            key={p.id}
            id={p.id}
            type="source"
            position={SIDE_POSITION[nearestSide(p)]}
            data-point={p.id}
            title={`Point ${i + 1} - drag to connect, double-click to remove`}
            className="link-point"
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}
