import { getCollection } from 'astro:content';
import { siteConfig } from '../config/site';

export type PostSource = 'local' | 'zenn' | 'github' | 'note' | 'qiita';

export interface UnifiedPost {
  id: string;
  slug?: string;
  title: string;
  date: string; // YYYY-MM-DD
  summary?: string;
  tags?: string[];
  readTime?: string;
  source: PostSource;
  sourceLabel: string;
  shortTag: string;
  url: string;
  thumbnail: string | null;
  isExternal: boolean;
}

const SOURCE_META: Record<PostSource, { label: string; shortTag: string }> = {
  local: { label: 'LOCAL', shortTag: 'DEV' },
  zenn: { label: 'ZENN', shortTag: 'ZN' },
  github: { label: 'GITHUB', shortTag: 'GH' },
  note: { label: 'NOTE', shortTag: 'NT' },
  qiita: { label: 'QIITA', shortTag: 'QT' },
};

/**
 * Sample external entries displayed until live feedUrl entries are configured in src/config/site.ts.
 * Contains only Kyoronginus-safe items with zero IRL/face links.
 */
const EXAMPLE_EXTERNAL_POSTS: UnifiedPost[] = [
  {
    id: 'ext-github-oekakusa',
    title: 'Oekakusa v2 — Tauri .clip watcher, GIF export, and composition analysis',
    date: '2026-03-14',
    source: 'github',
    sourceLabel: 'GITHUB',
    shortTag: 'GH',
    url: 'https://github.com/Kyoronginus/oekakusa',
    thumbnail: '/assets/projects/oekakusa-dashboard.png',
    isExternal: true,
  },
  {
    id: 'ext-zenn-fibonacci',
    title: 'Fitting golden spirals onto anime lineart with Rust Axum & Monte Carlo',
    date: '2026-01-22',
    source: 'zenn',
    sourceLabel: 'ZENN',
    shortTag: 'ZN',
    url: 'https://fibonacci-spiral-detecti-bf743.web.app/',
    thumbnail: '/assets/projects/fibonacci-detection.png',
    isExternal: true,
  },
  {
    id: 'ext-note-kyororoom',
    title: 'Building Kyororoom: physics hero carousel and Astro static optimization',
    date: '2025-11-08',
    source: 'note',
    sourceLabel: 'NOTE',
    shortTag: 'NT',
    url: 'https://github.com/Kyoronginus/Kyororoom',
    thumbnail: '/assets/projects/kyororoom.png',
    isExternal: true,
  },
];

function stripCdata(value: string): string {
  return value
    .replace(/^<!\[CDATA\[/, '')
    .replace(/\]\]>$/, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .trim();
}

function formatIsoDate(raw: string): string {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '2026-01-01';
  return parsed.toISOString().slice(0, 10);
}

/**
 * Minimal dependency-free RSS 2.0 & Atom parser (Zenn, Note, Qiita, GitHub Releases).
 */
function parseFeedXml(xml: string, source: PostSource): UnifiedPost[] {
  const posts: UnifiedPost[] = [];
  const itemMatches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];

  for (const [index, block] of itemMatches.slice(0, 6).entries()) {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkHrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i);
    const linkTextMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const dateMatch =
      block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ??
      block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) ??
      block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i);
    const enclosureMatch =
      block.match(/<enclosure[^>]+url=["']([^"']+)["']/i) ??
      block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i);

    const title = titleMatch ? stripCdata(titleMatch[1]) : '';
    const url = (linkHrefMatch?.[1] ?? (linkTextMatch ? stripCdata(linkTextMatch[1]) : '')).trim();
    if (!title || !url) continue;

    posts.push({
      id: `${source}-${index}-${url}`,
      title,
      date: dateMatch ? formatIsoDate(stripCdata(dateMatch[1])) : '2026-01-01',
      source,
      sourceLabel: SOURCE_META[source].label,
      shortTag: SOURCE_META[source].shortTag,
      url,
      thumbnail: enclosureMatch?.[1] ?? null,
      isExternal: true,
    });
  }

  return posts;
}

async function fetchExternalFeed(source: PostSource, feedUrl: string): Promise<UnifiedPost[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(feedUrl, {
      signal: controller.signal,
      headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
    });
    if (!res.ok) return [];
    const xml = await res.text();
    return parseFeedXml(xml, source);
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export async function getUnifiedPosts(): Promise<UnifiedPost[]> {
  const localEntries = await getCollection('blog', ({ data }) => !data.draft);

  const localPosts: UnifiedPost[] = localEntries.map((entry) => ({
    id: `local-${entry.id}`,
    slug: entry.id,
    title: entry.data.title,
    date: entry.data.date,
    summary: entry.data.summary,
    tags: entry.data.tags,
    readTime: entry.data.readTime,
    source: 'local',
    sourceLabel: SOURCE_META.local.label,
    shortTag: SOURCE_META.local.shortTag,
    url: `/blog/${entry.id}`,
    thumbnail: entry.data.cover || null,
    isExternal: false,
  }));

  const configuredFeeds = siteConfig.externalFeeds.filter(
    (feed): feed is typeof feed & { feedUrl: string } => Boolean(feed.feedUrl)
  );

  let externalPosts: UnifiedPost[] = [];
  if (configuredFeeds.length > 0) {
    const settled = await Promise.all(
      configuredFeeds.map((feed) => fetchExternalFeed(feed.id, feed.feedUrl))
    );
    externalPosts = settled.flat();
  } else {
    externalPosts = EXAMPLE_EXTERNAL_POSTS;
  }

  return [...localPosts, ...externalPosts].sort((a, b) => b.date.localeCompare(a.date));
}
