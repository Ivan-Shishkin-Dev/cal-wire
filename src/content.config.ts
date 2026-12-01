import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

// Each file name is the post's address: my-post.md becomes /my-post/.
const blog = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/blog" }),
  schema: ({ image }) => z.object({
    title: z.string(),
    seoTitle: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date(),
    image: image().optional(),
    imageAlt: z.string().optional(),
  }),
});

export const collections = { blog };
