import { getCollection } from "astro:content";

export const getPosts = async () =>
  (await getCollection("blog")).sort((a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id));

/** 2025-06-19, for <time> tags and article data */
export const isoDate = (date: Date) => date.toISOString().slice(0, 10);

/** June 19, 2025. Dates have no time, so UTC keeps the day from shifting. */
export const longDate = (date: Date) =>
  date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
