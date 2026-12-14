import type { APIRoute } from 'astro';
import type { Redis } from '@upstash/redis';
import { getRedisClient, jsonResponse, readEnv } from '../../lib/redis';

export const prerender = false;

const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const NOW_PLAYING_ENDPOINT = 'https://api.spotify.com/v1/me/player/currently-playing';
const RECENTLY_PLAYED_ENDPOINT = 'https://api.spotify.com/v1/me/player/recently-played?limit=1';
const UPSTREAM_TIMEOUT_MS = 8000;

const TOKEN_CACHE_KEY = 'kyorodev:spotify:access_token';
const TRACK_CACHE_KEY = 'kyorodev:spotify:last_track';
const RATE_LIMIT_KEY = 'kyorodev:spotify:rate_limit_until';
const TRACK_FRESH_MS = 35_000;
const TRACK_CACHE_TTL_SEC = 60 * 60 * 24 * 7;

interface SpotifyTrackPayload {
  configured: boolean;
  isPlaying: boolean;
  title: string;
  artist: string;
  album: string;
  albumImageUrl: string;
  songUrl: string;
  timestamp?: number;
}

interface CachedSpotifyTrack extends SpotifyTrackPayload {
  fetchedAt: number;
}

interface SpotifyImage {
  url?: string;
}

interface SpotifyArtist {
  name?: string;
}

interface SpotifyTrackItem {
  name?: string;
  artists?: SpotifyArtist[];
  album?: {
    name?: string;
    images?: SpotifyImage[];
  };
  external_urls?: {
    spotify?: string;
  };
}

class SpotifyRateLimitError extends Error {
  readonly cooldownSec: number;
  constructor(endpoint: string, cooldownSec: number) {
    super(`Spotify ${endpoint} rate-limited (429), cooling down for ${cooldownSec}s`);
    this.cooldownSec = cooldownSec;
  }
}

function parseRetryAfterSec(res: Response): number {
  const raw = Number(res.headers.get('retry-after'));
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(1800, Math.max(45, Math.ceil(raw)));
  }
  return 60;
}

function formatTrackPayload(
  item: SpotifyTrackItem,
  isPlaying: boolean,
  timestamp?: number
): SpotifyTrackPayload {
  const artists = Array.isArray(item.artists)
    ? item.artists.map((a) => a.name).filter(Boolean).join(', ')
    : '';
  return {
    configured: true,
    isPlaying,
    title: item.name || '',
    artist: artists || 'Spotify',
    album: item.album?.name || '',
    albumImageUrl: item.album?.images?.[0]?.url || '',
    songUrl: item.external_urls?.spotify || 'https://open.spotify.com/',
    ...(timestamp ? { timestamp } : {}),
  };
}

function toPublicPayload(cached: CachedSpotifyTrack, forcePaused = false): Record<string, unknown> {
  const { fetchedAt: _fetchedAt, ...payload } = cached;
  return forcePaused ? { ...payload, isPlaying: false } : payload;
}

async function cacheTrack(redis: Redis | null, payload: SpotifyTrackPayload): Promise<void> {
  if (!redis || !payload.title) return;
  const record: CachedSpotifyTrack = { ...payload, fetchedAt: Date.now() };
  try {
    await redis.set(TRACK_CACHE_KEY, record, { ex: TRACK_CACHE_TTL_SEC });
  } catch {
    // Non-fatal cache write error
  }
}

async function recordRateLimit(redis: Redis | null, cooldownSec: number): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(RATE_LIMIT_KEY, Date.now() + cooldownSec * 1000, { ex: cooldownSec });
  } catch {
    // Non-fatal cache write error
  }
}

async function getAccessToken(
  redis: Redis | null,
  clientId: string,
  clientSecret: string,
  refreshToken: string,
  bypassCache = false
): Promise<string> {
  if (redis && !bypassCache) {
    try {
      const cachedToken = await redis.get<string>(TOKEN_CACHE_KEY);
      if (typeof cachedToken === 'string' && cachedToken.trim()) {
        return cachedToken.trim();
      }
    } catch {
      // Fall through cleanly
    }
  }

  const basic = btoa(`${clientId}:${clientSecret}`);
  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (response.status === 429) {
    throw new SpotifyRateLimitError('token', parseRetryAfterSec(response));
  }

  if (!response.ok) {
    throw new Error(`Spotify token refresh failed (${response.status})`);
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Spotify token response missing access_token');
  }

  if (redis) {
    const ttlSec = Math.max(60, Math.min(3000, Number(data.expires_in || 3600) - 300));
    try {
      await redis.set(TOKEN_CACHE_KEY, data.access_token, { ex: ttlSec });
    } catch {
      // Non-fatal cache write error
    }
  }

  return data.access_token;
}

async function fetchSpotifyEndpoint(
  url: string,
  label: string,
  redis: Redis | null,
  clientId: string,
  clientSecret: string,
  refreshToken: string,
  tokenRef: { value: string }
): Promise<Response> {
  let res = await fetch(url, {
    headers: { Authorization: `Bearer ${tokenRef.value}` },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (res.status === 401) {
    if (redis) {
      try {
        await redis.del(TOKEN_CACHE_KEY);
      } catch {
        // Ignore
      }
    }
    tokenRef.value = await getAccessToken(redis, clientId, clientSecret, refreshToken, true);
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${tokenRef.value}` },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  }

  if (res.status === 429) {
    throw new SpotifyRateLimitError(label, parseRetryAfterSec(res));
  }

  return res;
}

export const GET: APIRoute = async () => {
  const clientId = readEnv('SPOTIFY_CLIENT_ID');
  const clientSecret = readEnv('SPOTIFY_CLIENT_SECRET');
  const refreshToken = readEnv('SPOTIFY_REFRESH_TOKEN');

  if (!clientId || !clientSecret || !refreshToken) {
    return jsonResponse({
      configured: false,
      isPlaying: false,
      title: '',
      artist: '',
    });
  }

  const redis = getRedisClient();
  let cachedTrack: CachedSpotifyTrack | null = null;
  let rateLimitUntil = 0;

  if (redis) {
    try {
      const [trackVal, rlVal] = await Promise.all([
        redis.get<CachedSpotifyTrack>(TRACK_CACHE_KEY),
        redis.get<number>(RATE_LIMIT_KEY),
      ]);
      if (trackVal && typeof trackVal === 'object' && trackVal.title) {
        cachedTrack = trackVal;
      }
      if (typeof rlVal === 'number' && Number.isFinite(rlVal)) {
        rateLimitUntil = rlVal;
      }
    } catch {
      // Proceed cleanly without cache
    }
  }

  const nowMs = Date.now();
  if (rateLimitUntil > nowMs) {
    if (cachedTrack) {
      return jsonResponse(
        toPublicPayload(cachedTrack, true),
        200,
        'public, s-maxage=30, stale-while-revalidate=30'
      );
    }
    return jsonResponse({
      configured: true,
      isPlaying: false,
      rateLimited: true,
      title: '',
      artist: '',
    });
  }

  if (cachedTrack && nowMs - cachedTrack.fetchedAt < TRACK_FRESH_MS) {
    return jsonResponse(
      toPublicPayload(cachedTrack, false),
      200,
      'public, s-maxage=25, stale-while-revalidate=15'
    );
  }

  try {
    const tokenRef = {
      value: await getAccessToken(redis, clientId, clientSecret, refreshToken),
    };

    const nowRes = await fetchSpotifyEndpoint(
      NOW_PLAYING_ENDPOINT,
      'currently-playing',
      redis,
      clientId,
      clientSecret,
      refreshToken,
      tokenRef
    );

    let pausedItem: SpotifyTrackItem | null = null;

    if (nowRes.status === 200) {
      const nowData = (await nowRes.json()) as {
        is_playing?: boolean;
        item?: SpotifyTrackItem;
      };

      if (nowData?.item?.name && nowData.is_playing) {
        const livePayload = formatTrackPayload(nowData.item, true, Math.floor(Date.now() / 1000));
        await cacheTrack(redis, livePayload);
        return jsonResponse(
          { ...livePayload },
          200,
          'public, s-maxage=25, stale-while-revalidate=15'
        );
      }

      if (nowData?.item?.name) {
        pausedItem = nowData.item;
      }
    } else if (nowRes.status !== 204) {
      console.error(`Spotify currently-playing failed with status ${nowRes.status}`);
    }

    const recentRes = await fetchSpotifyEndpoint(
      RECENTLY_PLAYED_ENDPOINT,
      'recently-played',
      redis,
      clientId,
      clientSecret,
      refreshToken,
      tokenRef
    );

    if (recentRes.ok) {
      const recentData = (await recentRes.json()) as {
        items?: Array<{ played_at?: string; track?: SpotifyTrackItem }>;
      };
      const latest = recentData.items?.[0];
      if (latest?.track?.name) {
        const playedAt = latest.played_at
          ? Math.floor(new Date(latest.played_at).getTime() / 1000)
          : undefined;
        const recentPayload = formatTrackPayload(latest.track, false, playedAt);
        await cacheTrack(redis, recentPayload);
        return jsonResponse(
          { ...recentPayload },
          200,
          'public, s-maxage=30, stale-while-revalidate=20'
        );
      }
    } else {
      console.error(`Spotify recently-played failed with status ${recentRes.status}`);
    }

    if (pausedItem) {
      const pausedPayload = formatTrackPayload(pausedItem, false);
      await cacheTrack(redis, pausedPayload);
      return jsonResponse(
        { ...pausedPayload },
        200,
        'public, s-maxage=30, stale-while-revalidate=20'
      );
    }

    if (cachedTrack) {
      return jsonResponse(
        toPublicPayload(cachedTrack, true),
        200,
        'public, s-maxage=30, stale-while-revalidate=20'
      );
    }

    return jsonResponse({ configured: true, isPlaying: false, title: '', artist: '' });
  } catch (err) {
    if (err instanceof SpotifyRateLimitError) {
      console.error(err.message);
      await recordRateLimit(redis, err.cooldownSec);
      if (cachedTrack) {
        return jsonResponse(
          toPublicPayload(cachedTrack, true),
          200,
          'public, s-maxage=30, stale-while-revalidate=30'
        );
      }
      return jsonResponse({
        configured: true,
        isPlaying: false,
        rateLimited: true,
        title: '',
        artist: '',
      });
    }

    console.error('Spotify API handler error:', err);
    if (cachedTrack) {
      return jsonResponse(
        toPublicPayload(cachedTrack, true),
        200,
        'public, s-maxage=20, stale-while-revalidate=20'
      );
    }
    return jsonResponse({
      configured: true,
      isPlaying: false,
      error: true,
      title: '',
      artist: '',
    });
  }
};
