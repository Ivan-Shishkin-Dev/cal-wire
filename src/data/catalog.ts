import type { ImageMetadata } from "astro";
import productData from "./products.json";

export interface MeshSpec {
  shape: "square" | "diamond";
  /** Clear opening in inches: [width, height] */
  opening: [number, number];
  /** Wire diameter in inches */
  wire: number;
  woven: boolean;
  caption: string;
}

export interface Product {
  slug: string;
  name: string;
  title: string;
  category: string;
  photo: string | null;
  alt: string | null;
  caption?: string;
  /** Shown beside the product details */
  secondPhoto?: { file: string; alt: string; caption: string };
  doc: string | null;
  text: string;
  specs: string[][];
  planning: string;
  mesh?: MeshSpec;
}

export const products = productData as Product[];

export const steel: Product = {
  slug: "structural-steel",
  title: "Structural steel fabrication",
  name: "Custom fabrication",
  category: "other",
  photo: null,
  alt: null,
  doc: null,
  text: "Custom steel window and door frames for architectural openings. Share your plans so Cal Wire can review frame dimensions, connections, and the surrounding construction.",
  specs: [
    ["Window frames", "Identify opening sizes, glazing details, and finish requirements."],
    ["Door frames", "Provide clear openings, door handing, and adjacent wall details."],
    ["Connections", "Include drawings of connections and site conditions for review."],
  ],
  planning: "Send the schedule of openings, frame quantities, and available elevations or sections.",
};

export interface Sheet {
  slug: string;
  name: string;
  size: string;
  shape: "Square" | "Diamond" | "Rectangular";
  opening: [number, number];
  woven: boolean;
}

// Drawings follow the pattern photos on cawire.com. The 1 × 2 in. photo shows wide
// openings and straight wires, although its name says woven.
export const sheets: Sheet[] = [
  { slug: "basket-square", name: "Basket square weave", size: "1 × 1 in.", shape: "Square", opening: [1, 1], woven: true },
  { slug: "diamond", name: "Diamond weave", size: "1½ × 1½ in.", shape: "Diamond", opening: [1.5, 1.5], woven: true },
  { slug: "open-square-1", name: "Open weave", size: "1 × 1 in.", shape: "Square", opening: [1, 1], woven: true },
  { slug: "open-square-2", name: "Open weave", size: "2 × 2 in.", shape: "Square", opening: [2, 2], woven: true },
  { slug: "open-welded", name: "Open welded mesh", size: "2 × 2 in.", shape: "Square", opening: [2, 2], woven: false },
  { slug: "open-rectangular", name: "Open woven mesh", size: "1 × 2 in.", shape: "Rectangular", opening: [2, 1], woven: false },
];

export const sheetLabel = (sheet: Sheet) => `${sheet.name} (${sheet.size})`;
export const productPath = (slug: string) => (slug === steel.slug ? `/${slug}/` : `/products/${slug}/`);
export const quotePath = (slug?: string) => (slug ? `/?product=${encodeURIComponent(slug)}#quote` : "/#quote");

const photos = import.meta.glob<{ default: ImageMetadata }>("../assets/img/*.{jpg,webp}", { eager: true });

export function photo(file: string): ImageMetadata {
  const match = photos[`../assets/img/${file}`];
  if (!match) throw new Error(`Missing photo: src/assets/img/${file}`);
  return match.default;
}
