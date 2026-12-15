import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseSpotifyLink, searchSpotify } from './spotify.js';

const exec = promisify(execFile);

export const SOURCES = ['youtube', 'soundcloud', 'mixcloud', 'spotify'];

const SOURCE_HOSTS = [
  { source: 'youtube', pattern: /^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)$/ },
  { source: 'soundcloud', pattern: /^(www\.|m\.)?soundcloud\.com$/ },
  { source: 'mixcloud', pattern: /^(www\.|m\.)?mixcloud\.com$/ }
];

// Returns { url, source } for a playable link, or null for anything else
// (including plain search text, which is the common case).
export function parseSourceUrl(value) {
  const trimmed = String(value || '').trim();
  const spotify = parseSpotifyLink(trimmed);
  if (spotify) {
    return { url: new URL(spotify.url), source: 'spotify', track: spotify };
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  for (const entry of SOURCE_HOSTS) {
    if (entry.pattern.test(host)) {
      return { url: parsed, source: entry.source };
    }
  }

  return null;
}

function isPlaylistUrl(url, source) {
  if (source === 'youtube') {
    if (url.searchParams.has('list')) return true;
    return url.pathname.startsWith('/playlist');
  }
  if (source === 'soundcloud') {
    return url.pathname.includes('/sets/');
  }
  if (source === 'mixcloud') {
    return url.pathname.includes('/playlists/');
  }
  return false;
}

// A YouTube watch URL carrying a dead or private `list` can still play the
// single video it points at, so keep that fallback available.
function hasSingleTrackFallback(url, source) {
  if (source !== 'youtube') return false;
  if (url.searchParams.has('v')) return true;
  return url.hostname.toLowerCase().endsWith('youtu.be') && url.pathname.length > 1;
}

export async function resolveUrl(value, { limit = 100 } = {}) {
  const link = parseSourceUrl(value);
  if (!link) {
    throw new Error('unsupported link — sonic plays youtube, soundcloud, mixcloud, and spotify urls');
  }

  const { url, source } = link;
  if (source === 'spotify') {
    return { tracks: [link.track], source, kind: link.track.kind, note: null };
  }
  const target = url.toString();

  if (isPlaylistUrl(url, source)) {
    try {
      const tracks = await dumpUrl(target, { source, playlist: true, limit });
      if (tracks.length > 1) {
        return { tracks, source, kind: 'playlist', note: null };
      }
      if (tracks.length === 1) {
        // yt-dlp silently degrades a dead or private list to the linked video.
        return { tracks, source, kind: 'track', note: null };
      }
    } catch (err) {
      if (!hasSingleTrackFallback(url, source)) throw err;
    }

    if (!hasSingleTrackFallback(url, source)) {
      throw new Error('that link resolved to no playable tracks');
    }

    const tracks = await dumpUrl(target, { source, playlist: false, limit: 1 });
    return {
      tracks,
      source,
      kind: 'track',
      note: 'playlist unavailable — playing the linked track only'
    };
  }

  const tracks = await dumpUrl(target, { source, playlist: false, limit: 1 });
  if (tracks.length === 0) {
    throw new Error('that link resolved to no playable tracks');
  }

  return { tracks, source, kind: 'track', note: null };
}

async function dumpUrl(target, { source, playlist, limit }) {
  const args = [];

  if (playlist) {
    args.push('--yes-playlist', '--playlist-end', String(limit));
  } else {
    args.push('--no-playlist');
  }

  return queryTracks(target, { source, args, timeout: 60000 });
}

async function queryTracks(target, { source, args = [], timeout = 30000 }) {
  const options = ['--flat-playlist', '--dump-json', '--no-warnings', '--socket-timeout', '10',
    '--extractor-retries', '1', ...args, '--', target];
  let stdout;
  try {
    ({ stdout } = await exec('yt-dlp', options, {
      timeout,
      maxBuffer: 32 * 1024 * 1024
    }));
  } catch (err) {
    throw new Error(cleanYtDlpError(err));
  }

  return stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(line => toTrack(JSON.parse(line), source))
    .filter(Boolean);
}

// yt-dlp writes multi-line diagnostics; keep the one line worth showing.
function cleanYtDlpError(err) {
  const stderr = String(err?.stderr || '').trim();
  if (err.killed || /timed? out/i.test(stderr)) return 'request timed out. check your connection and retry.';
  if (/resolve|name resolution|network is unreachable|nodename nor servname|connection refused|failed to establish/i.test(stderr)) {
    return 'cannot reach the service. check your connection and retry.';
  }
  const firstError = stderr
    .split('\n')
    .map(line => line.trim())
    .find(line => line.startsWith('ERROR:'));

  if (firstError) {
    return firstError.replace(/^ERROR:\s*/, '').replace(/^\[[^\]]+\]\s*/, '');
  }

  return 'could not load audio. update yt-dlp and retry.';
}

function toTrack(data, source) {
  const url = data.webpage_url || data.url
    || (source === 'youtube' && data.id ? `https://youtube.com/watch?v=${data.id}` : null);

  if (!url) return null;

  // Flat YouTube search results omit live_status; a missing duration means live.
  const live = data.live_status === 'is_live'
    || data.is_live === true
    || (source === 'youtube' && data.duration == null && !data.live_status);
  return {
    title: data.title || 'Untitled',
    url,
    duration: live ? null : data.duration,
    channel: data.channel || data.uploader || '',
    id: data.id,
    live,
    source
  };
}

// preset: long-session picks. On Spotify those map to playlists, not tracks.
export async function search(query, { source = 'youtube', limit = 5, preset = false } = {}) {
  if (source === 'spotify') {
    return preset || isDescription(query)
      ? searchSpotify(preset ? shortPresetQuery(query) : query, { limit, kind: 'playlist' })
      : searchSpotify(query, { limit, kind: 'track' });
  }
  if (source === 'mixcloud') {
    return searchMixcloud(preset ? shortPresetQuery(query) : query, limit);
  }
  if (!preset && isDescription(query)) {
    return searchVibe(query, { source, limit });
  }
  return searchYtDlp(query, { source, limit });
}

// "james bond intro music, working vibe" describes a session, not a song.
function isDescription(query) {
  return query.trim().split(/\s+/).length >= 3;
}

const SESSION_SECONDS = 20 * 60;

// Search the words as typed and as a long mix at once, then put sets you can
// work to (20+ minutes, or live) ahead of single songs.
async function searchVibe(query, { source, limit }) {
  const mixQuery = /\b(mix|playlist|hours?|set)\b/i.test(query) ? `${query} long` : `${query} mix`;
  const [asTyped, asMix] = await Promise.allSettled([
    searchYtDlp(query, { source, limit }),
    searchYtDlp(mixQuery, { source, limit: limit + 3 })
  ]);
  if (asTyped.status === 'rejected' && asMix.status === 'rejected') throw asTyped.reason;

  const seen = new Set();
  const merged = [...(asMix.value || []), ...(asTyped.value || [])].filter((track) => {
    const key = track.id || track.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const isSession = (track) => track.live || (track.duration || 0) >= SESSION_SECONDS;
  return [...merged.filter(isSession), ...merged.filter((t) => !isSession(t))].slice(0, limit + 3);
}

async function searchYtDlp(query, { source, limit }) {
  const prefix = source === 'soundcloud' ? 'scsearch' : 'ytsearch';

  return queryTracks(`${prefix}${limit}:${query}`, { source });
}

// Preset queries are tuned for long YouTube mixes; Spotify and Mixcloud
// search want the genre words only.
function shortPresetQuery(query) {
  return query
    .replace(/\b(\d+\s*hours?|mix|playlist|instrumental|filthy drops)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function searchMixcloud(query, limit) {
  const url = new URL('https://api.mixcloud.com/search/');
  url.searchParams.set('q', query);
  url.searchParams.set('type', 'cloudcast');
  url.searchParams.set('limit', String(limit));

  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  } catch {
    throw new Error('cannot reach mixcloud. check your connection and retry.');
  }

  if (!res.ok) {
    throw new Error(`mixcloud search failed (${res.status})`);
  }

  const json = await res.json();
  return (json.data || []).map(item => ({
    title: item.name || 'Untitled',
    url: item.url,
    duration: item.audio_length || null,
    channel: item.user?.name || '',
    id: item.key || null,
    source: 'mixcloud'
  })).filter(item => item.url);
}

export function formatDuration(seconds) {
  if (!seconds) return '--:--';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
