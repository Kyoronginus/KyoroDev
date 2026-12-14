import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const BLOG_DIR = path.resolve(process.cwd(), 'src/content/blog');
const BLOG_MEDIA_DIR = path.resolve(process.cwd(), 'public/assets/blog');
const PROJECTS_FILE = path.resolve(process.cwd(), 'src/data/projects.json');
const PUBLICATIONS_FILE = path.resolve(process.cwd(), 'src/data/publications.json');
const SITE_FILE = path.resolve(process.cwd(), 'src/data/site.json');
const PROJECTS_MEDIA_DIR = path.resolve(process.cwd(), 'public/assets/projects');
const BANNERS_MEDIA_DIR = path.resolve(process.cwd(), 'public/assets/banners');

const ADMIN_GIT_PATHS = [
  'src/content/blog',
  'public/assets/blog',
  'src/data/projects.json',
  'src/data/publications.json',
  'src/data/site.json',
  'public/assets/projects',
  'public/assets/banners',
];

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

const MEDIA_EXT_KIND = {
  '.png': 'image',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.avif': 'image',
  '.svg': 'image',
  '.mp4': 'video',
  '.webm': 'video',
  '.mov': 'video',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.m4a': 'audio',
};

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
};

const EXT_TO_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

function isLocalRequest(remoteAddress) {
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1' ||
    !remoteAddress
  );
}

function sendJson(res, statusCode, body) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

function sanitizeMediaFilename(rawName, contentType, slugPrefix, allowedKinds) {
  const base = path.basename(String(rawName || ''));
  const parsed = path.parse(base);
  let ext = parsed.ext.toLowerCase();
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();

  if (!MEDIA_EXT_KIND[ext]) {
    ext = MIME_TO_EXT[mime] || '';
  }
  const kind = MEDIA_EXT_KIND[ext];
  if (!kind || (allowedKinds && !allowedKinds.includes(kind))) {
    return null;
  }

  let stem = parsed.name
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  if (!stem) {
    stem = `media-${Date.now()}`;
  }

  const cleanPrefix = String(slugPrefix || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);

  if (cleanPrefix && !stem.startsWith(`${cleanPrefix}-`)) {
    stem = `${cleanPrefix}-${stem}`;
  }

  return { stem, ext, kind };
}

function readRawBody(req, maxBytes = MAX_MEDIA_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let settled = false;
    req.on('data', (chunk) => {
      if (settled) return;
      raw += chunk;
      if (raw.length > 4 * 1024 * 1024) {
        settled = true;
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function unescapeYamlScalar(raw) {
  const trimmed = String(raw || '').trim();
  const unquoted =
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
      ? trimmed.slice(1, -1)
      : trimmed;
  return unquoted.replace(/\\([\\"])/g, '$1');
}

function parseYamlInlineArray(raw) {
  const inner = String(raw || '').trim().replace(/^\[|\]$/g, '').trim();
  if (!inner) return [];
  const items = [];
  let buf = '';
  let quote = '';
  let escaped = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote) {
      buf += ch;
      escaped = true;
      continue;
    }
    if (quote) {
      buf += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === ',') {
      const cleaned = unescapeYamlScalar(buf);
      if (cleaned) items.push(cleaned);
      buf = '';
      continue;
    }
    buf += ch;
  }

  const tail = unescapeYamlScalar(buf);
  if (tail) items.push(tail);
  return items;
}

function parseFrontmatterFile(raw, slug) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {
    slug,
    title: slug,
    date: new Date().toISOString().slice(0, 10),
    summary: '',
    cover: '',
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

    if (
      key === 'title' ||
      key === 'date' ||
      key === 'summary' ||
      key === 'cover' ||
      key === 'readTime'
    ) {
      meta[key] = unescapeYamlScalar(val);
    } else if (key === 'draft') {
      meta.draft = val === 'true';
    } else if (key === 'tags') {
      meta.tags = parseYamlInlineArray(val);
    }
  }

  return meta;
}

function serializeFrontmatterFile(data) {
  const esc = (s) =>
    String(s || '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
  const tags = Array.isArray(data.tags)
    ? data.tags
        .map((t) => esc(t))
        .filter(Boolean)
        .map((t) => `"${t}"`)
    : [];

  const cover = String(data.cover || '').replace(/[\r\n]+/g, '').trim();
  const lines = [
    '---',
    `title: "${esc(data.title || data.slug)}"`,
    `date: "${esc(data.date || new Date().toISOString().slice(0, 10))}"`,
    `summary: "${esc(data.summary || '')}"`,
    ...(cover ? [`cover: "${esc(cover)}"`] : []),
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

async function listMediaInDirs(dirs) {
  const items = [];
  for (const { dir, urlPrefix, deletable = true, source = '' } of dirs) {
    await fs.mkdir(dir, { recursive: true });
    const entries = await fs.readdir(dir).catch(() => []);
    for (const name of entries) {
      const ext = path.extname(name).toLowerCase();
      const kind = MEDIA_EXT_KIND[ext];
      if (!kind) continue;
      const stat = await fs.stat(path.join(dir, name)).catch(() => null);
      if (!stat || !stat.isFile()) continue;
      items.push({
        name,
        url: `${urlPrefix}${name}`,
        kind,
        size: stat.size,
        mtime: stat.mtimeMs,
        deletable,
        source,
      });
    }
  }
  items.sort((a, b) => b.mtime - a.mtime);
  return items;
}

function registerJsonCollectionEndpoint(server, route, filePath, itemKey, normalizeItem) {
  server.middlewares.use(route, async (req, res, next) => {
    if (!isLocalRequest(req.socket?.remoteAddress)) {
      return sendJson(res, 403, { error: 'Localhost only' });
    }

    try {
      const list = await readJsonFile(filePath, []);

      if (req.method === 'GET') {
        return sendJson(res, 200, { [itemKey]: list });
      }

      if (req.method === 'POST') {
        const payload = await readJsonBody(req);
        const id = String(payload.id || '').trim().toLowerCase();
        if (!SLUG_RE.test(id)) {
          return sendJson(res, 400, {
            error: 'ID must contain only lowercase letters, numbers, and hyphens.',
          });
        }

        const item = normalizeItem({ ...payload, id });
        if (!item.title) {
          return sendJson(res, 400, { error: 'Title is required.' });
        }

        const originalId = String(payload.originalId || '').trim().toLowerCase();
        if ((!originalId || originalId !== id) && list.some((entry) => entry.id === id)) {
          return sendJson(res, 409, {
            error: `An item with ID "${id}" already exists. Choose a different ID.`,
          });
        }

        const existingIdx = list.findIndex((entry) => entry.id === (originalId || id));
        const nextList = [...list];

        if (existingIdx >= 0) {
          nextList[existingIdx] = item;
        } else {
          nextList.unshift(item);
        }

        // Guarantee unique IDs if renamed onto another existing ID
        const deduped = nextList.filter(
          (entry) => entry === item || entry.id !== item.id
        );

        let finalList = deduped;
        if (Array.isArray(payload.order) && payload.order.length > 0) {
          const byId = new Map(deduped.map((entry) => [entry.id, entry]));
          const ordered = [];
          for (const oid of payload.order.map(String)) {
            const hit = byId.get(oid);
            if (hit) {
              ordered.push(hit);
              byId.delete(oid);
            }
          }
          for (const leftover of byId.values()) {
            ordered.push(leftover);
          }
          finalList = ordered;
        }

        await writeJsonFile(filePath, finalList);
        return sendJson(res, 200, { ok: true, id: item.id, [itemKey]: finalList });
      }

      if (req.method === 'PUT') {
        const payload = await readJsonBody(req);
        const order = Array.isArray(payload.order) ? payload.order.map(String) : [];
        if (!order.length) {
          return sendJson(res, 400, { error: 'Order array is required.' });
        }

        const byId = new Map(list.map((entry) => [entry.id, entry]));
        const reordered = [];
        for (const id of order) {
          const hit = byId.get(id);
          if (hit) {
            reordered.push(hit);
            byId.delete(id);
          }
        }
        for (const leftover of byId.values()) {
          reordered.push(leftover);
        }

        await writeJsonFile(filePath, reordered);
        return sendJson(res, 200, { ok: true, [itemKey]: reordered });
      }

      if (req.method === 'DELETE') {
        const url = new URL(req.url || '/', 'http://localhost');
        const id = (url.searchParams.get('id') || '').trim().toLowerCase();
        if (!SLUG_RE.test(id)) {
          return sendJson(res, 400, { error: 'Invalid ID' });
        }

        const nextList = list.filter((entry) => entry.id !== id);
        if (nextList.length === list.length) {
          return sendJson(res, 404, { error: `Item "${id}" not found.` });
        }

        await writeJsonFile(filePath, nextList);
        return sendJson(res, 200, { ok: true, deleted: id, [itemKey]: nextList });
      }

      next();
    } catch (err) {
      return sendJson(res, 500, { error: err?.message || 'Internal collection error' });
    }
  });
}

function stringList(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function paragraphList(val) {
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  if (typeof val === 'string') {
    return val
      .split(/\r?\n\s*\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function cleanOptional(val) {
  const s = String(val || '').trim();
  return s || undefined;
}

function normalizeProject(raw) {
  const category = ['web', 'app', 'game'].includes(raw.category) ? raw.category : 'web';
  const previewMode = ['cover', 'dual', 'contain-light', 'focus-mid'].includes(raw.previewMode)
    ? raw.previewMode
    : 'cover';
  const gallery = Array.isArray(raw.gallery)
    ? raw.gallery
        .map((g) => ({
          src: String(g?.src || '').trim(),
          alt: String(g?.alt || '').trim(),
        }))
        .filter((g) => g.src)
    : [];

  const item = {
    id: raw.id,
    title: String(raw.title || '').trim(),
    ...(cleanOptional(raw.titleJa) ? { titleJa: cleanOptional(raw.titleJa) } : {}),
    year: String(raw.year || new Date().getFullYear()).trim(),
    category,
    categoryLabel: category,
    summary: String(raw.summary || '').trim(),
    ...(stringList(raw.summaryJa).length || String(raw.summaryJa || '').trim()
      ? { summaryJa: String(raw.summaryJa || '').trim() }
      : {}),
    description: paragraphList(raw.description),
    ...(paragraphList(raw.descriptionJa).length
      ? { descriptionJa: paragraphList(raw.descriptionJa) }
      : {}),
    highlights: stringList(raw.highlights),
    ...(stringList(raw.highlightsJa).length
      ? { highlightsJa: stringList(raw.highlightsJa) }
      : {}),
    stack: stringList(raw.stack),
    cover: String(raw.cover || '').trim(),
    coverAlt: String(raw.coverAlt || raw.title || '').trim(),
    ...(raw.coverFit === 'contain' || raw.coverFit === 'cover' ? { coverFit: raw.coverFit } : {}),
    previewMode,
    ...(gallery.length > 0 ? { gallery } : {}),
    accentColor: /^#[0-9a-fA-F]{3,8}$/.test(String(raw.accentColor || '').trim())
      ? String(raw.accentColor).trim()
      : '#37c13e',
    ...(cleanOptional(raw.linkLabel) ? { linkLabel: cleanOptional(raw.linkLabel) } : {}),
    ...(cleanOptional(raw.liveUrl) ? { liveUrl: cleanOptional(raw.liveUrl) } : {}),
    ...(cleanOptional(raw.repoUrl) ? { repoUrl: cleanOptional(raw.repoUrl) } : {}),
  };

  return item;
}

function normalizePublication(raw) {
  return {
    id: raw.id,
    year: String(raw.year || new Date().getFullYear()).trim(),
    publishedDate: String(raw.publishedDate || '').trim(),
    ...(cleanOptional(raw.publishedDateJa)
      ? { publishedDateJa: cleanOptional(raw.publishedDateJa) }
      : {}),
    publisher: String(raw.publisher || 'IEEE').trim(),
    venue: String(raw.venue || '').trim(),
    venueFull: String(raw.venueFull || '').trim(),
    title: String(raw.title || '').trim(),
    role: String(raw.role || '').trim(),
    ...(cleanOptional(raw.roleJa) ? { roleJa: cleanOptional(raw.roleJa) } : {}),
    summary: String(raw.summary || '').trim(),
    ...(cleanOptional(raw.summaryJa) ? { summaryJa: cleanOptional(raw.summaryJa) } : {}),
    abstract: paragraphList(raw.abstract),
    ...(paragraphList(raw.abstractJa).length
      ? { abstractJa: paragraphList(raw.abstractJa) }
      : {}),
    highlights: stringList(raw.highlights),
    ...(stringList(raw.highlightsJa).length
      ? { highlightsJa: stringList(raw.highlightsJa) }
      : {}),
    tags: stringList(raw.tags),
    ...(cleanOptional(raw.doi) ? { doi: cleanOptional(raw.doi) } : {}),
    url: String(raw.url || '').trim(),
    urlLabel: String(raw.urlLabel || 'READ ON IEEE XPLORE').trim(),
    ...(cleanOptional(raw.urlLabelJa) ? { urlLabelJa: cleanOptional(raw.urlLabelJa) } : {}),
  };
}

function normalizeSpotifyConfig(raw, existing = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const prev = existing && typeof existing === 'object' ? existing : {};
  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : prev.enabled !== false,
    lanyardUserId: String(src.lanyardUserId ?? prev.lanyardUserId ?? '').trim(),
    apiUrl: String(src.apiUrl ?? prev.apiUrl ?? '').trim(),
    trackTitle: String(src.trackTitle ?? prev.trackTitle ?? 'Focus / Coding Playlist').trim(),
    artist: String(src.artist ?? prev.artist ?? 'Spotify').trim(),
    album: String(src.album ?? prev.album ?? '').trim(),
    coverUrl: String(src.coverUrl ?? prev.coverUrl ?? '').trim(),
    trackUrl: String(src.trackUrl ?? prev.trackUrl ?? 'https://open.spotify.com/').trim(),
    statusEn: String(src.statusEn ?? prev.statusEn ?? 'ON REPEAT').trim() || 'ON REPEAT',
    statusJa: String(src.statusJa ?? prev.statusJa ?? 'よく聴く曲').trim() || 'よく聴く曲',
  };
}

function normalizeSiteConfig(raw, existing) {
  const feeds = Array.isArray(raw.externalFeeds)
    ? raw.externalFeeds
        .map((f) => ({
          id: ['zenn', 'note', 'github', 'qiita'].includes(f?.id) ? f.id : 'zenn',
          label: String(f?.label || '').trim(),
          shortTag: String(f?.shortTag || '').trim().toUpperCase().slice(0, 4) || 'RSS',
          feedUrl: String(f?.feedUrl || '').trim() || null,
          profileUrl: String(f?.profileUrl || '').trim(),
        }))
        .filter((f) => f.label && f.profileUrl)
    : existing.externalFeeds;

  return {
    ...existing,
    title: String(raw.title ?? existing.title).trim(),
    handle: String(raw.handle ?? existing.handle).trim(),
    jpName: String(raw.jpName ?? existing.jpName).trim(),
    domain: String(raw.domain ?? existing.domain).trim(),
    artistSiteUrl: String(raw.artistSiteUrl ?? existing.artistSiteUrl).trim(),
    description: String(raw.description ?? existing.description).trim(),
    emailUser: String(raw.emailUser ?? existing.emailUser).trim(),
    emailDomain: String(raw.emailDomain ?? existing.emailDomain).trim(),
    githubUsername: String(raw.githubUsername ?? existing.githubUsername).trim(),
    xUrl: String(raw.xUrl ?? existing.xUrl).trim(),
    linkedinUrl: String(raw.linkedinUrl ?? existing.linkedinUrl ?? '').trim(),
    discordUserId: String(raw.discordUserId ?? existing.discordUserId ?? '').trim(),
    statusLabel: String(raw.statusLabel ?? existing.statusLabel).trim(),
    statusActivity: String(raw.statusActivity ?? existing.statusActivity).trim(),
    heroBgWord: String(raw.heroBgWord ?? existing.heroBgWord).trim().toUpperCase(),
    heroWord: String(raw.heroWord ?? existing.heroWord).trim().toUpperCase(),
    heroSubtitle: String(raw.heroSubtitle ?? existing.heroSubtitle).trim(),
    heroNoteEn: stringList(raw.heroNoteEn ?? existing.heroNoteEn),
    heroNoteJa: stringList(raw.heroNoteJa ?? existing.heroNoteJa),
    heroWorksPreview: String(raw.heroWorksPreview ?? existing.heroWorksPreview).trim(),
    heroWorksHoverPreview: String(
      raw.heroWorksHoverPreview ?? existing.heroWorksHoverPreview ?? ''
    ).trim(),
    heroBlogPreview: String(raw.heroBlogPreview ?? existing.heroBlogPreview).trim(),
    heroBlogHoverPreview: String(
      raw.heroBlogHoverPreview ?? existing.heroBlogHoverPreview ?? ''
    ).trim(),
    worksMaxVisible: Math.max(
      1,
      Math.min(24, Number(raw.worksMaxVisible ?? existing.worksMaxVisible ?? 6) || 6)
    ),
    spotify: normalizeSpotifyConfig(raw.spotify, existing.spotify),
    profileMottoEn: stringList(raw.profileMottoEn ?? existing.profileMottoEn),
    profileMottoJa: stringList(raw.profileMottoJa ?? existing.profileMottoJa),
    aboutIntroEn: paragraphList(raw.aboutIntroEn ?? existing.aboutIntroEn),
    aboutIntroJa: paragraphList(raw.aboutIntroJa ?? existing.aboutIntroJa),
    aboutFactsEn: stringList(raw.aboutFactsEn ?? existing.aboutFactsEn),
    aboutFactsJa: stringList(raw.aboutFactsJa ?? existing.aboutFactsJa),
    aboutExperienceIntroEn: paragraphList(
      raw.aboutExperienceIntroEn ?? existing.aboutExperienceIntroEn ?? []
    ),
    aboutExperienceIntroJa: paragraphList(
      raw.aboutExperienceIntroJa ?? existing.aboutExperienceIntroJa ?? []
    ),
    aboutExperienceEn: stringList(raw.aboutExperienceEn ?? existing.aboutExperienceEn ?? []),
    aboutExperienceJa: stringList(raw.aboutExperienceJa ?? existing.aboutExperienceJa ?? []),
    contactIntroEn: paragraphList(raw.contactIntroEn ?? existing.contactIntroEn ?? []),
    contactIntroJa: paragraphList(raw.contactIntroJa ?? existing.contactIntroJa ?? []),
    externalFeeds: feeds,
  };
}

export function localAdminPlugin() {
  return {
    name: 'kyorodev-local-admin',
    configureServer(server) {
      // 0. Immediate dev-server static serving for newly uploaded blog/project media
      // Avoids Vite public-dir watcher delay (200-300ms 404 right after upload in /admin)
      const registerImmediateMediaServe = (urlPrefix, rootDir) => {
        server.middlewares.use(urlPrefix, async (req, res, next) => {
          if ((req.method !== 'GET' && req.method !== 'HEAD') || req.headers.range) {
            return next();
          }
          try {
            const url = new URL(req.url || '/', 'http://localhost');
            const rawName = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
            const name = path.basename(rawName);
            const ext = path.extname(name).toLowerCase();
            const mime = EXT_TO_MIME[ext];
            if (
              !rawName ||
              rawName !== name ||
              rawName.includes('/') ||
              rawName.includes('\\') ||
              rawName.includes('..') ||
              !mime
            ) {
              return next();
            }
            const filePath = path.join(rootDir, name);
            const data = await fs.readFile(filePath).catch(() => null);
            if (!data) return next();
            res.statusCode = 200;
            res.setHeader('Content-Type', mime);
            res.setHeader('Content-Length', String(data.length));
            res.setHeader('Cache-Control', 'no-store');
            if (req.method === 'HEAD') return res.end();
            return res.end(data);
          } catch {
            return next();
          }
        });
      };

      registerImmediateMediaServe('/assets/blog', BLOG_MEDIA_DIR);
      registerImmediateMediaServe('/assets/projects', PROJECTS_MEDIA_DIR);

      // 1. Blog Markdown CRUD
      server.middlewares.use('/__blog-api/posts', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }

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
            return sendJson(res, 200, { posts });
          }

          if (req.method === 'POST') {
            const payload = await readJsonBody(req);
            const slug = String(payload.slug || '').trim().toLowerCase();
            if (!SLUG_RE.test(slug)) {
              return sendJson(res, 400, {
                error: 'Slug must contain only lowercase letters, numbers, and hyphens.',
              });
            }

            const originalSlug = String(payload.originalSlug || '').trim().toLowerCase();
            const targetPath = path.join(BLOG_DIR, `${slug}.md`);

            if ((!originalSlug || originalSlug !== slug) && !payload.overwrite) {
              const exists = await fs.access(targetPath).then(() => true).catch(() => false);
              if (exists) {
                return sendJson(res, 409, {
                  error: `A post with slug "${slug}" already exists. Choose a different slug.`,
                });
              }
            }

            const content = serializeFrontmatterFile({ ...payload, slug });
            await fs.writeFile(targetPath, content, 'utf8');

            if (originalSlug && originalSlug !== slug && SLUG_RE.test(originalSlug)) {
              await fs.unlink(path.join(BLOG_DIR, `${originalSlug}.md`)).catch(() => {});
            }

            return sendJson(res, 200, {
              ok: true,
              slug,
              file: `src/content/blog/${slug}.md`,
            });
          }

          if (req.method === 'DELETE') {
            const url = new URL(req.url || '/', 'http://localhost');
            const slug = (url.searchParams.get('slug') || '').trim().toLowerCase();
            if (!SLUG_RE.test(slug)) {
              return sendJson(res, 400, { error: 'Invalid slug' });
            }
            try {
              await fs.unlink(path.join(BLOG_DIR, `${slug}.md`));
            } catch (err) {
              if (err?.code === 'ENOENT') {
                return sendJson(res, 404, { error: `Post "${slug}" not found.` });
              }
              throw err;
            }
            return sendJson(res, 200, { ok: true, deleted: slug });
          }

          next();
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Internal blog editor error' });
        }
      });

      // 2. Blog media upload library
      server.middlewares.use('/__blog-api/media', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }

        try {
          await fs.mkdir(BLOG_MEDIA_DIR, { recursive: true });

          if (req.method === 'GET') {
            const files = await listMediaInDirs([
              { dir: BLOG_MEDIA_DIR, urlPrefix: '/assets/blog/' },
            ]);
            return sendJson(res, 200, { files });
          }

          if (req.method === 'POST') {
            const url = new URL(req.url || '/', 'http://localhost');
            const parsed = sanitizeMediaFilename(
              url.searchParams.get('filename') || '',
              req.headers['content-type'],
              url.searchParams.get('slug') || ''
            );
            if (!parsed) {
              return sendJson(res, 400, {
                error:
                  'Unsupported media format. Allowed: png, jpg, webp, gif, avif, svg, mp4, webm, mov, mp3, wav, ogg, m4a.',
              });
            }

            const buffer = await readRawBody(req);
            if (!buffer.length) {
              return sendJson(res, 400, { error: 'Empty file upload.' });
            }

            let finalName = `${parsed.stem}${parsed.ext}`;
            let targetPath = path.join(BLOG_MEDIA_DIR, finalName);
            const exists = await fs.access(targetPath).then(() => true).catch(() => false);
            if (exists) {
              finalName = `${parsed.stem}-${Date.now().toString(36)}${parsed.ext}`;
              targetPath = path.join(BLOG_MEDIA_DIR, finalName);
            }

            await fs.writeFile(targetPath, buffer);
            return sendJson(res, 200, {
              ok: true,
              name: finalName,
              url: `/assets/blog/${finalName}`,
              kind: parsed.kind,
              size: buffer.length,
            });
          }

          if (req.method === 'DELETE') {
            const url = new URL(req.url || '/', 'http://localhost');
            const rawName = (url.searchParams.get('name') || '').trim();
            const name = path.basename(rawName);
            const ext = path.extname(name).toLowerCase();
            if (
              !rawName ||
              rawName !== name ||
              rawName.includes('/') ||
              rawName.includes('\\') ||
              rawName.includes('..') ||
              !MEDIA_EXT_KIND[ext]
            ) {
              return sendJson(res, 400, { error: 'Invalid media filename' });
            }
            try {
              await fs.unlink(path.join(BLOG_MEDIA_DIR, name));
            } catch (err) {
              if (err?.code === 'ENOENT') {
                return sendJson(res, 404, { error: `Media file "${name}" not found.` });
              }
              throw err;
            }
            return sendJson(res, 200, { ok: true, deleted: name });
          }

          next();
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Internal media error' });
        }
      });

      // 3. Works (Projects) CRUD + Reorder
      registerJsonCollectionEndpoint(
        server,
        '/__admin-api/works',
        PROJECTS_FILE,
        'works',
        normalizeProject
      );

      // 4. Works & Banners Media Library (upload new project images or pick Kyororoom banners)
      server.middlewares.use('/__admin-api/works-media', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }

        try {
          if (req.method === 'GET') {
            const url = new URL(req.url || '/', 'http://localhost');
            const dirs = [
              { dir: PROJECTS_MEDIA_DIR, urlPrefix: '/assets/projects/', deletable: true, source: 'projects' },
              { dir: BANNERS_MEDIA_DIR, urlPrefix: '/assets/banners/', deletable: false, source: 'banners' },
            ];
            if (url.searchParams.get('include') === 'all') {
              dirs.push(
                { dir: BLOG_MEDIA_DIR, urlPrefix: '/assets/blog/', deletable: false, source: 'blog' },
                { dir: path.resolve(process.cwd(), 'public/assets'), urlPrefix: '/assets/', deletable: false, source: 'site' }
              );
            }
            const files = await listMediaInDirs(dirs);
            return sendJson(res, 200, { files: files.filter((f) => f.kind === 'image') });
          }

          if (req.method === 'POST') {
            const url = new URL(req.url || '/', 'http://localhost');
            const parsed = sanitizeMediaFilename(
              url.searchParams.get('filename') || '',
              req.headers['content-type'],
              url.searchParams.get('slug') || '',
              ['image']
            );
            if (!parsed) {
              return sendJson(res, 400, {
                error: 'Unsupported image format. Allowed: png, jpg, webp, gif, avif, svg.',
              });
            }

            const buffer = await readRawBody(req);
            if (!buffer.length) {
              return sendJson(res, 400, { error: 'Empty image upload.' });
            }

            await fs.mkdir(PROJECTS_MEDIA_DIR, { recursive: true });
            let finalName = `${parsed.stem}${parsed.ext}`;
            let targetPath = path.join(PROJECTS_MEDIA_DIR, finalName);
            const exists = await fs.access(targetPath).then(() => true).catch(() => false);
            if (exists) {
              finalName = `${parsed.stem}-${Date.now().toString(36)}${parsed.ext}`;
              targetPath = path.join(PROJECTS_MEDIA_DIR, finalName);
            }

            await fs.writeFile(targetPath, buffer);
            return sendJson(res, 200, {
              ok: true,
              name: finalName,
              url: `/assets/projects/${finalName}`,
              kind: 'image',
              size: buffer.length,
            });
          }

          if (req.method === 'DELETE') {
            const url = new URL(req.url || '/', 'http://localhost');
            const rawName = (url.searchParams.get('name') || '').trim();
            const name = path.basename(rawName);
            const ext = path.extname(name).toLowerCase();
            if (
              !rawName ||
              rawName !== name ||
              rawName.includes('/') ||
              rawName.includes('\\') ||
              rawName.includes('..') ||
              MEDIA_EXT_KIND[ext] !== 'image'
            ) {
              return sendJson(res, 400, { error: 'Invalid project image filename' });
            }

            const targetPath = path.join(PROJECTS_MEDIA_DIR, name);
            try {
              await fs.unlink(targetPath);
            } catch (err) {
              if (err?.code === 'ENOENT') {
                return sendJson(res, 404, { error: `Project image "${name}" not found.` });
              }
              throw err;
            }
            return sendJson(res, 200, { ok: true, deleted: name });
          }

          next();
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Internal works media error' });
        }
      });

      // 5. Publications CRUD + Reorder
      registerJsonCollectionEndpoint(
        server,
        '/__admin-api/publications',
        PUBLICATIONS_FILE,
        'publications',
        normalizePublication
      );

      // 6. Site / Hero / About / Contact / External Feeds Config
      server.middlewares.use('/__admin-api/site', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }

        try {
          const existing = await readJsonFile(SITE_FILE, {});

          if (req.method === 'GET') {
            return sendJson(res, 200, { site: existing });
          }

          if (req.method === 'POST') {
            const payload = await readJsonBody(req);
            const nextSite = normalizeSiteConfig(payload, existing);
            await writeJsonFile(SITE_FILE, nextSite);
            return sendJson(res, 200, { ok: true, site: nextSite });
          }

          next();
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Internal site config error' });
        }
      });

      // 7. Global Git status + commit/push across all admin-managed files
      const handleGit = async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }

        try {
          if (req.method === 'GET') {
            const [{ stdout: branchOut }, { stdout: statusOut }] = await Promise.all([
              execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: process.cwd() }),
              execFileAsync('git', ['status', '--short', '--', ...ADMIN_GIT_PATHS], {
                cwd: process.cwd(),
              }),
            ]);
            const changes = statusOut
              .split(/\r?\n/)
              .map((line) => line.trimEnd())
              .filter(Boolean);
            return sendJson(res, 200, {
              branch: branchOut.trim(),
              dirty: changes.length > 0,
              changes,
            });
          }

          if (req.method === 'POST') {
            const payload = await readJsonBody(req);
            const shouldPush = payload.push !== false;
            const rawMessage = String(payload.message || '')
              .replace(/[\r\n]+/g, ' ')
              .trim()
              .slice(0, 120);
            const commitMessage = rawMessage || 'content: update site content via admin';

            const logs = [];
            const stamp = () => new Date().toLocaleTimeString();

            await execFileAsync('git', ['add', '--', ...ADMIN_GIT_PATHS], {
              cwd: process.cwd(),
            });
            logs.push(`[${stamp()}] Staged content, data, and media changes`);

            const { stdout: stagedOut } = await execFileAsync(
              'git',
              ['diff', '--cached', '--name-only', '--', ...ADMIN_GIT_PATHS],
              { cwd: process.cwd() }
            );
            const stagedFiles = stagedOut.split(/\r?\n/).filter(Boolean);
            let committed = false;

            if (stagedFiles.length > 0) {
              await execFileAsync('git', ['commit', '-m', commitMessage], { cwd: process.cwd() });
              committed = true;
              logs.push(`[${stamp()}] Committed ${stagedFiles.length} file(s): ${commitMessage}`);
            } else {
              logs.push(`[${stamp()}] No staged changes to commit`);
            }

            let pushed = false;
            if (shouldPush) {
              const { stdout: pushStdout, stderr: pushStderr } = await execFileAsync(
                'git',
                ['push'],
                { cwd: process.cwd() }
              );
              pushed = true;
              const summary = (pushStdout || pushStderr || 'Pushed to remote').trim();
              logs.push(`[${stamp()}] ${summary}`);
            }

            return sendJson(res, 200, {
              ok: true,
              committed,
              pushed,
              logs,
            });
          }

          next();
        } catch (err) {
          const msg = err?.stderr?.trim() || err?.stdout?.trim() || err?.message || 'Git publish error';
          return sendJson(res, 500, { error: msg });
        }
      };

      server.middlewares.use('/__admin-api/git', handleGit);
      server.middlewares.use('/__blog-api/git', handleGit);

      // 8. Live RSS/Atom feed verifier for External Blog Feeds in Admin
      server.middlewares.use('/__admin-api/test-feed', async (req, res, next) => {
        if (!isLocalRequest(req.socket?.remoteAddress)) {
          return sendJson(res, 403, { error: 'Localhost only' });
        }
        if (req.method !== 'GET') return next();
        try {
          const url = new URL(req.url || '/', 'http://localhost');
          const target = (url.searchParams.get('url') || '').trim();
          if (!/^https?:\/\//i.test(target)) {
            return sendJson(res, 400, { error: 'Enter a valid http(s):// RSS or Atom URL.' });
          }
          const resp = await fetch(target, {
            headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
            signal: AbortSignal.timeout(8000),
          });
          if (!resp.ok) {
            return sendJson(res, 400, { error: `Feed returned HTTP ${resp.status}` });
          }
          const xml = await resp.text();
          const items = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
          const firstTitle = items[0]?.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
            ?.replace(/^<!\[CDATA\[|\]\]>$/g, '')
            ?.trim() || '';
          return sendJson(res, 200, {
            ok: true,
            count: items.length,
            latestTitle: firstTitle,
          });
        } catch (err) {
          return sendJson(res, 500, { error: err?.message || 'Failed to fetch feed' });
        }
      });
    },
  };
}
