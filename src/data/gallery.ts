import type { ImageMetadata } from "astro";
import photoData from "./gallery.json";

export interface GalleryPhoto {
  file: string;
  alt: string;
  group: "partitions" | "lockers" | "railing" | "custom";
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
  ["partitions", "Partitions & cages"],
  ["lockers", "Lockers"],
  ["railing", "Railing & infill"],
  ["custom", "Custom work"],
];
