import { defineConfig } from 'astro/config';
import fs from 'node:fs/promises';
import path from 'node:path';

const BLOG_DIR = path.resolve(process.cwd(), 'src/content/blog');
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;

function isLocalRequest(remoteAddress) {
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1' ||
    !remoteAddress
  );
}

function parseFrontmatterFile(raw, slug) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {
    slug,
    title: slug,
    date: new Date().toISOString().slice(0, 10),
    summary: '',
    tags: [],
    readTime: '4 min',
    draft: false,
    body: raw.trim(),
  };

  if (!match) return meta;
  const fm = match[1];
  meta.body = match[2].replace(/^\r?\n/, '');

  for (const line of fm.split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();

    if (key === 'title' || key === 'date' || key === 'summary' || key === 'readTime') {
      meta[key] = val.replace(/^["']|["']$/g, '').replace(/\\"/g, '"');
    } else if (key === 'draft') {
      meta.draft = val === 'true';
    } else if (key === 'tags') {
      const inner = val.replace(/^\[|\]$/g, '').trim();
      meta.tags = inner
        ? inner
            .split(',')
            .map((t) => t.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean)
        : [];
    }
  }

  return meta;
}

function serializeFrontmatterFile(data) {
  const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const tags = Array.isArray(data.tags)
    ? data.tags.map((t) => `"${esc(t.trim())}"`).filter((t) => t !== '""')
    : [];

  const lines = [
    '---',
    `title: "${esc(data.title || data.slug)}"`,
    `date: "${esc(data.date || new Date().toISOString().slice(0, 10))}"`,
    `summary: "${esc(data.summary || '')}"`,
    `tags: [${tags.join(', ')}]`,
    `readTime: "${esc(data.readTime || '4 min')}"`,
    ...(data.draft ? ['draft: true'] : []),
    '---',
    '',
    String(data.body || '').trimEnd(),
    '',
  ];
  return lines.join('\n');
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function localBlogEditorPlugin() {
  return {
    name: 'kyorodev-local-blog-editor',
    configureServer(server) {
      server.middlewares.use('/__blog-api/posts', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: 'Localhost only' }));
          return;
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');

        try {
          await fs.mkdir(BLOG_DIR, { recursive: true });

          if (req.method === 'GET') {
            const entries = await fs.readdir(BLOG_DIR);
            const mdFiles = entries.filter((f) => f.endsWith('.md'));
            const posts = await Promise.all(
              mdFiles.map(async (file) => {
                const slug = file.replace(/\.md$/, '');
                const raw = await fs.readFile(path.join(BLOG_DIR, file), 'utf8');
                return parseFrontmatterFile(raw, slug);
              })
            );
            posts.sort((a, b) => String(b.date).localeCompare(String(a.date)));
            res.statusCode = 200;
            res.end(JSON.stringify({ posts }));
            return;
          }

          if (req.method === 'POST') {
            const payload = await readJsonBody(req);
            const slug = String(payload.slug || '').trim().toLowerCase();
            if (!SLUG_RE.test(slug)) {
              res.statusCode = 400;
              res.end(
                JSON.stringify({
                  error: 'Slug must contain only lowercase letters, numbers, and hyphens.',
                })
              );
              return;
            }

            const targetPath = path.join(BLOG_DIR, `${slug}.md`);
            const content = serializeFrontmatterFile({ ...payload, slug });
            await fs.writeFile(targetPath, content, 'utf8');

            const originalSlug = String(payload.originalSlug || '').trim().toLowerCase();
            if (originalSlug && originalSlug !== slug && SLUG_RE.test(originalSlug)) {
              const oldPath = path.join(BLOG_DIR, `${originalSlug}.md`);
              await fs.unlink(oldPath).catch(() => {});
            }

            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, slug, file: `src/content/blog/${slug}.md` }));
            return;
          }

          if (req.method === 'DELETE') {
            const url = new URL(req.url || '/', 'http://localhost');
            const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();
            if (!SLUG_RE.test(slug)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Invalid slug' }));
              return;
            }

            await fs.unlink(path.join(BLOG_DIR, `${slug}.md`));
            res.statusCode = 200;
            res.end(JSON.stringify({ ok: true, deleted: slug }));
            return;
          }

          next();
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err?.message || 'Internal editor error' }));
        }
      });
    },
  };
}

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
    plugins: [localBlogEditorPlugin()],
  },
});
