import { describe, expect, it } from "vitest";
import { parseFile, serializeFile } from "@/lib/diagram/file";
import { makeImageCard, nearestSide, type CardNode, type Diagram } from "@/lib/diagram/model";
import { addPoint, cropImage, removePoints } from "@/lib/diagram/ops";
import { enforceRules } from "@/lib/diagram/rules";

const SRC = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const card = (id: string, x = 0): CardNode => ({ ...makeImageCard(SRC, 2, id, { x, y: 0 }), id });
const diagram = (): Diagram => ({ nodes: [card("a"), card("b", 400)], edges: [] });
const points = (d: Diagram, id = "a") => (d.nodes.find((n) => n.id === id) as CardNode).data.points;

describe("side handles", () => {
  it("keeps named handles and leaves the defaults (bottom to top) unstored", () => {
    const d = { ...diagram(), edges: [{ id: "e", source: "a", target: "b", sourceHandle: "right", targetHandle: "top" }] };
    expect(enforceRules(d).diagram.edges[0]).toMatchObject({ sourceHandle: "right" });
    expect(enforceRules(d).diagram.edges[0]).not.toHaveProperty("targetHandle");
  });

  it("drops a handle the card doesn't have", () => {
    const d = { ...diagram(), edges: [{ id: "e", source: "a", target: "b", sourceHandle: "p-gone" }] };
    expect(enforceRules(d).diagram.edges[0]).not.toHaveProperty("sourceHandle");
  });
});

describe("link points", () => {
  it("are added on the picture, kept in files, and joined by connections", () => {
    const d = addPoint(diagram(), "a", { x: 0.8, y: 1.4 }, "p-button");
    expect(points(d)).toEqual([{ id: "p-button", x: 0.8, y: 1 }]);
    const linked = { ...d, edges: [{ id: "e", source: "a", target: "b", sourceHandle: "p-button", targetHandle: "left" }] };
    const opened = parseFile(serializeFile(linked)).diagram;
    expect(points(opened)).toEqual([{ id: "p-button", x: 0.8, y: 1 }]);
    expect(opened.edges[0]).toMatchObject({ sourceHandle: "p-button", targetHandle: "left" });
  });

  it("move a connection to the side handles when removed", () => {
    const d = addPoint(diagram(), "a", { x: 0.5, y: 0.5 }, "p-x");
    const linked = { ...d, edges: [{ id: "e", source: "a", target: "b", sourceHandle: "p-x" }] };
    const removed = enforceRules(removePoints(linked, "a", ["p-x"])).diagram;
    expect(points(removed)).toBeUndefined();
    expect(removed.edges[0]).not.toHaveProperty("sourceHandle");
  });

  it("refuse bad ids and positions from a file", () => {
    const d = diagram();
    (d.nodes[0] as CardNode).data.points = [
      { id: "p-ok", x: 0.2, y: 0.3 },
      { id: "nope", x: 0.2, y: 0.3 },
      { id: "p-far", x: 2, y: 0.3 },
      { id: "p-ok", x: 0.4, y: 0.4 },
    ];
    expect(points(enforceRules(d).diagram)).toEqual([{ id: "p-ok", x: 0.2, y: 0.3 }]);
  });

  it("leave sideways toward the nearer edge, or up or down at the very top or bottom", () => {
    expect(nearestSide({ x: 0.9, y: 0.5 })).toBe("right");
    expect(nearestSide({ x: 0.5, y: 0.2 })).toBe("right");
    expect(nearestSide({ x: 0.1, y: 0.6 })).toBe("left");
    expect(nearestSide({ x: 0.5, y: 0.01 })).toBe("top");
    expect(nearestSide({ x: 0.3, y: 0.99 })).toBe("bottom");
  });
});

describe("crop", () => {
  it("replaces the picture and moves points with it, removing those cut off", () => {
    let d = addPoint(diagram(), "a", { x: 0.5, y: 0.5 }, "p-in");
    d = addPoint(d, "a", { x: 0.1, y: 0.1 }, "p-out");
    const cropped = cropImage(d, "a", { src: SRC, ratio: 1, rect: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } });
    const a = cropped.nodes[0] as CardNode;
    expect(a.data.ratio).toBe(1);
    expect(a.data.points).toEqual([{ id: "p-in", x: 0.5, y: 0.5 }]);
  });
});
