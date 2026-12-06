import { describe, expect, it } from "vitest";
import { parseFile, serializeFile } from "@/lib/diagram/file";
import { readGallery, toGalleryItem, type GalleryItem } from "@/lib/gallery";

const SRC = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const item = (over: Partial<GalleryItem> = {}): GalleryItem => ({
  id: "media-a",
  name: "Home screen",
  src: SRC,
  ratio: 2,
  addedAt: 1,
  ...over,
});

describe("gallery items", () => {
  it("keeps a valid item and clamps its ratio", () => {
    expect(toGalleryItem(item())).toEqual(item());
    expect(toGalleryItem(item({ ratio: 99 }))?.ratio).toBe(5);
  });

  it("refuses images Wireflow can't show", () => {
    expect(toGalleryItem(item({ src: "https://example.com/a.png" }))).toBeNull();
    expect(toGalleryItem(item({ src: "data:image/svg+xml;base64,PHN2Zz4=" }))).toBeNull();
    expect(toGalleryItem({ ...item(), ratio: "2" })).toBeNull();
    expect(toGalleryItem("nope")).toBeNull();
  });

  it("drops duplicates and gives clashing ids new ones", () => {
    const other = "data:image/png;base64,iVBORw0KGgo=";
    const { items, skipped } = readGallery([item(), item(), item({ src: other }), { src: 1 }]);
    expect(items.map((i) => i.src)).toEqual([SRC, other]);
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
    expect(skipped).toBe(2);
  });
});

describe("project files", () => {
  const diagram = { nodes: [], edges: [] };

  it("saves the gallery with the diagram and opens it again", () => {
    const opened = parseFile(serializeFile(diagram, [item()]));
    expect(opened.gallery).toEqual({ items: [item()], skipped: 0 });
  });

  it("has no gallery in Export JSON files", () => {
    const text = serializeFile(diagram);
    expect(JSON.parse(text)).not.toHaveProperty("gallery");
    expect(parseFile(text).gallery).toBeUndefined();
  });

  it("refuses a gallery that isn't a list", () => {
    const file = { ...JSON.parse(serializeFile(diagram)), gallery: {} };
    expect(() => parseFile(JSON.stringify(file))).toThrow(/gallery isn't a list/);
  });
});
