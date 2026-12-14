import type { APIRoute } from 'astro';
import { getRedisClient, jsonResponse } from '../../lib/redis';

export const prerender = false;

const VISITOR_COUNT_KEY = 'kyorodev_visitor_count';

export const GET: APIRoute = async ({ url }) => {
  const redis = getRedisClient();
  if (!redis) {
    return jsonResponse({ configured: false, views: null });
  }

  const shouldIncrement = url.searchParams.get('inc') === '1';

  try {
    const views = shouldIncrement
      ? await redis.incr(VISITOR_COUNT_KEY)
      : Number((await redis.get<number | string>(VISITOR_COUNT_KEY)) ?? 0);
    const safeViews = Number.isFinite(views) && views >= 0 ? views : 0;
    return jsonResponse({ configured: true, views: safeViews });
  } catch (err) {
    console.error('Visitor counter GET failed:', err);
    return jsonResponse({ configured: true, views: null, error: true }, 500);
  }
};

export const POST: APIRoute = async () => {
  const redis = getRedisClient();
  if (!redis) {
    return jsonResponse({ configured: false, views: null });
  }

  try {
    const views = await redis.incr(VISITOR_COUNT_KEY);
    return jsonResponse({ configured: true, views });
  } catch (err) {
    console.error('Visitor counter POST failed:', err);
    return jsonResponse({ configured: true, views: null, error: true }, 500);
  }
};
