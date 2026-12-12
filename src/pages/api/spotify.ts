import type { APIRoute } from 'astro';

export const prerender = false;

const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';
const NOW_PLAYING_ENDPOINT = 'https://api.spotify.com/v1/me/player/currently-playing';
const RECENTLY_PLAYED_ENDPOINT = 'https://api.spotify.com/v1/me/player/recently-played?limit=1';
const UPSTREAM_TIMEOUT_MS = 8000;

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

function readEnv(key: string): string {
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  const procVal = procEnv?.[key];
  if (procVal && procVal.trim()) return procVal.trim();
  const viteEnv = import.meta.env as Record<string, string | boolean | undefined>;
  const viteVal = viteEnv[key];
  return typeof viteVal === 'string' ? viteVal.trim() : '';
}

function jsonResponse(body: Record<string, unknown>, cacheControl = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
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

async function fetchAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<string> {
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

  if (!response.ok) {
    throw new Error(`Spotify token refresh failed (${response.status})`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Spotify token response missing access_token');
  }
  return data.access_token;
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

  try {
    const accessToken = await fetchAccessToken(clientId, clientSecret, refreshToken);
    const authHeaders = { Authorization: `Bearer ${accessToken}` };

    const nowRes = await fetch(NOW_PLAYING_ENDPOINT, {
      headers: authHeaders,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    let pausedItem: SpotifyTrackItem | null = null;

    if (nowRes.status === 200) {
      const nowData = (await nowRes.json()) as {
        is_playing?: boolean;
        item?: SpotifyTrackItem;
      };

      if (nowData?.item?.name && nowData.is_playing) {
        return jsonResponse(
          { ...formatTrackPayload(nowData.item, true, Math.floor(Date.now() / 1000)) },
          'public, s-maxage=10, stale-while-revalidate=5'
        );
      }

      if (nowData?.item?.name) {
        pausedItem = nowData.item;
      }
    } else if (nowRes.status !== 204) {
      console.error(`Spotify currently-playing failed with status ${nowRes.status}`);
    }

    const recentRes = await fetch(RECENTLY_PLAYED_ENDPOINT, {
      headers: authHeaders,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (recentRes.ok) {
      const recentData = (await recentRes.json()) as {
        items?: Array<{ played_at?: string; track?: SpotifyTrackItem }>;
      };
      const latest = recentData.items?.[0];
      if (latest?.track?.name) {
        const playedAt = latest.played_at
          ? Math.floor(new Date(latest.played_at).getTime() / 1000)
          : undefined;
        return jsonResponse(
          { ...formatTrackPayload(latest.track, false, playedAt) },
          'public, s-maxage=15, stale-while-revalidate=10'
        );
      }
    } else {
      console.error(`Spotify recently-played failed with status ${recentRes.status}`);
    }

    if (pausedItem) {
      return jsonResponse(
        { ...formatTrackPayload(pausedItem, false) },
        'public, s-maxage=15, stale-while-revalidate=10'
      );
    }

    return jsonResponse(
      { configured: true, isPlaying: false, title: '', artist: '' },
      'public, s-maxage=15, stale-while-revalidate=10'
    );
  } catch (err) {
    console.error('Spotify API handler error:', err);
    return jsonResponse({
      configured: true,
      isPlaying: false,
      error: true,
      title: '',
      artist: '',
    });
  }
};
