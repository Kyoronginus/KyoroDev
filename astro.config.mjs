import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import { localAdminPlugin } from './src/lib/adminMiddleware.mjs';

export default defineConfig({
  site: 'https://dev.kyoronginus.com',
  output: 'static',
  adapter: vercel(),
  markdown: {
    shikiConfig: {
      theme: 'github-dark-default',
      wrap: true,
    },
  },
  vite: {
    plugins: [localAdminPlugin()],
  },
});
