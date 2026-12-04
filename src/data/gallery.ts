import type { ImageMetadata } from "astro";
import photoData from "./gallery.json";

export interface GalleryPhoto {
  file: string;
  alt: string;
  group: "cages" | "infill" | "gates" | "lockers" | "specialized" | "guarding";
  caption: string;
}

const images = import.meta.glob<{ default: ImageMetadata }>("../assets/gallery/*.jpg", { eager: true });

// The homepage shows the first six photos, so keep the best ones first.
export const gallery = (photoData as GalleryPhoto[]).map(item => {
  const match = images[`../assets/gallery/${item.file}`];
  if (!match) throw new Error(`Missing photo: src/assets/gallery/${item.file}`);
  return { ...item, image: match.default };
});

export const galleryGroups = [
  ["all", "All photos"],
  ["cages", "Cages"],
  ["infill", "Infill"],
  ["gates", "Swing gates and doors"],
  ["lockers", "Lockers"],
  ["specialized", "Specialized products"],
  ["guarding", "Machine guarding"],
] as const;

const productGalleryGroups: Record<string, GalleryPhoto["group"]> = {
  partitions: "cages",
  infill: "infill",
  gates: "gates",
  lockers: "lockers",
  other: "guarding",
};

export function productGalleryPath(category: string) {
  const group = productGalleryGroups[category];
  return group ? `/gallery/?group=${group}` : "/gallery/";
}
