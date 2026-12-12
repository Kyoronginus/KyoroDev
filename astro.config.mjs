import { defineConfig } from 'astro/config';
import { localAdminPlugin } from './src/lib/adminMiddleware.mjs';

export default defineConfig({
  site: 'https://dev.kyoronginus.com',
  output: 'static',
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
