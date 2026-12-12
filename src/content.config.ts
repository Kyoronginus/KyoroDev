import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    date: z.string(), // YYYY-MM-DD
    summary: z.string(),
    cover: z.string().optional(),
    tags: z.array(z.string()).default([]),
    readTime: z.string().default('4 min'),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog };
