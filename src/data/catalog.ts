import type { ImageMetadata } from "astro";
import productData from "./products.json";

export interface MeshPhotoSpec {
  file: string;
  label: string;
  /** Where the measurement starts and ends on the photo, in pixels: the centers of two wires */
  from: [number, number];
  to: [number, number];
}

export interface MeshSpec {
  shape: "square" | "diamond";
  /** Mesh size in inches, center to center of the wires: [width, height] */
  opening: [number, number];
  /** Wire thickness in inches */
  wire: number;
  woven: boolean;
  caption: string;
}

/** A wire customers can choose. The quote form lists each one too. */
export interface Wire {
  id: string;
  name: string;
  text: string;
  photo: string;
  size?: Omit<MeshPhotoSpec, "file">;
}

export interface Product {
  slug: string;
  name: string;
  title: string;
  category: string;
  photo: string | null;
  alt: string | null;
  mediaPlaceholder?: string;
  caption?: string;
  /** Shown on the homepage card's photo, for example when it isn't a real photo */
  photoLabel?: string;
  /** Shown beside the product details */
  secondPhoto?: { file: string; alt: string; caption: string };
  /** A homepage-only lead image shown before the product's main photo. */
  cardLeadPhoto?: { file: string; alt: string };
  doc: string | null;
  text: string;
  specs: string[][];
  planning: string;
  mesh?: MeshSpec;
  wires?: Wire[];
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
  /** Pattern photo from cawire.com. Without one, the pattern is drawn. */
  photo?: string;
}

// cawire.com uses the same photo for 1 × 1 in. basket weave and 2 × 2 in. open weave.
// Its 1 × 2 in. photo is too small to use. It shows wide openings and straight wires,
// although the name says woven, so the drawing follows the photo.
export const sheets: Sheet[] = [
  { slug: "basket-square", name: "Basket square weave", size: "1 × 1 in.", shape: "Square", opening: [1, 1], woven: true, photo: "mesh-basket.jpg" },
  { slug: "diamond", name: "Diamond weave", size: "1½ × 1½ in.", shape: "Diamond", opening: [1.5, 1.5], woven: true, photo: "mesh-diamond.jpg" },
  { slug: "open-square-1", name: "Open weave", size: "1 × 1 in.", shape: "Square", opening: [1, 1], woven: true, photo: "mesh-open-1.jpg" },
  { slug: "open-square-2", name: "Open weave", size: "2 × 2 in.", shape: "Square", opening: [2, 2], woven: true, photo: "mesh-open-2.jpg" },
  { slug: "open-welded", name: "Open welded mesh", size: "2 × 2 in.", shape: "Square", opening: [2, 2], woven: false, photo: "mesh-welded.jpg" },
  { slug: "open-rectangular", name: "Open woven mesh", size: "1 × 2 in.", shape: "Rectangular", opening: [2, 1], woven: false },
];

export const sheetLabel = (sheet: Sheet) => `${sheet.name} (${sheet.size})`;
export const wireSlug = (product: Product, wire: Wire) => `${product.slug}-${wire.id}`;
export const productPath = (slug: string) => (slug === steel.slug ? `/${slug}/` : `/products/${slug}/`);
export const quotePath = (slug?: string) => (slug ? `/?product=${encodeURIComponent(slug)}#quote` : "/#quote");

const photos = import.meta.glob<{ default: ImageMetadata }>(
  ["../assets/img/*.{jpg,webp}", "../assets/gallery/*.jpg"],
  { eager: true },
);

export function photo(file: string): ImageMetadata {
  const match = photos[`../assets/img/${file}`] ?? photos[`../assets/gallery/${file}`];
  if (!match) throw new Error(`Missing product photo: ${file}`);
  return match.default;
}
