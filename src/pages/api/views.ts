import type { APIRoute } from 'astro';
import { Redis } from '@upstash/redis';

export const prerender = false;

const VISITOR_COUNT_KEY = 'kyorodev_visitor_count';

function readEnv(key: string): string {
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const procVal = procEnv?.[key];
  if (procVal && procVal.trim()) return procVal.trim();
  const viteEnv = import.meta.env as Record<string, string | boolean | undefined>;
  const viteVal = viteEnv[key];
  return typeof viteVal === 'string' ? viteVal.trim() : '';
}

function getRedisClient(): Redis | null {
  const url = readEnv('UPSTASH_REDIS_REST_URL') || readEnv('KV_REST_API_URL');
  const token = readEnv('UPSTASH_REDIS_REST_TOKEN') || readEnv('KV_REST_API_TOKEN');
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export const GET: APIRoute = async () => {
  const redis = getRedisClient();
  if (!redis) {
    return jsonResponse({ configured: false, views: null });
  }

  try {
    const raw = await redis.get<number | string>(VISITOR_COUNT_KEY);
    const parsed = Number(raw ?? 0);
    const views = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    return jsonResponse({ configured: true, views });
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
