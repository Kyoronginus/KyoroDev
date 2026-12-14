import { Redis } from '@upstash/redis';

export function readEnv(key: string): string {
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const procVal = procEnv?.[key];
  if (procVal && procVal.trim()) return procVal.trim();
  const viteEnv = import.meta.env as Record<string, string | boolean | undefined>;
  const viteVal = viteEnv[key];
  return typeof viteVal === 'string' ? viteVal.trim() : '';
}

export function getRedisClient(): Redis | null {
  const url = readEnv('UPSTASH_REDIS_REST_URL') || readEnv('KV_REST_API_URL');
  const token = readEnv('UPSTASH_REDIS_REST_TOKEN') || readEnv('KV_REST_API_TOKEN');
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}
