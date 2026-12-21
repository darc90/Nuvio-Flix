const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*'
};

const MANIFEST = {
  id: 'org.nuvioflix',
  version: '1.0.1',
  name: 'Nuvio Flix',
  description: 'Custom Stremio addon for OnlyFlix catalog and streams',
  resources: ['catalog', 'stream'],
  types: ['movie', 'series'],
  catalogs: [
    { type: 'movie', id: 'nuvio-movies', name: 'Nuvio Movies', extra: [{ name: 'search', isRequired: false }, { name: 'skip', isRequired: false }] },
    { type: 'series', id: 'nuvio-series', name: 'Nuvio Series', extra: [{ name: 'search', isRequired: false }, { name: 'skip', isRequired: false }] }
  ]
};

const BUILTIN_CATALOGS = ['nuvio-movies', 'nuvio-series', 'top', 'movie', 'series'];
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS }
  });
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

async function handleCatalog(type, term, skip) {
  const search = term ? `search=${encodeURIComponent(term)}&` : '';
  const offset = skip ? `offset=${skip}&` : '';
  const url = `https://onlyflix.to/wp-json/wp/v2/posts?${search}${offset}per_page=100&_fields=slug,title,date,featured_media`;

  let posts;
  try {
    const response = await fetch(url, { headers: { 'User-Agent': BROWSER_UA } });
    posts = await response.json();
  } catch {
    return { metas: [] };
  }
  if (!Array.isArray(posts)) return { metas: [] };

  const metas = posts.map((post) => ({
    id: post.slug,
    type,
    name: (post.title?.rendered || '').replace(/<[^>]*>/g, ''),
    releaseInfo: post.date?.slice(0, 4),
    poster: post._embedded?.['wp:featuredmedia']?.[0]?.source_url || null
  }));
  return { metas };
}

function normalizeResolution(height) {
  const value = Number(height);
  const standards = [2160, 1080, 720, 480, 360];
  if (!Number.isFinite(value)) return null;
  const closest = standards.reduce((best, candidate) =>
    Math.abs(candidate - value) < Math.abs(best - value) ? candidate : best, standards[0]);
  return `${closest}p`;
}

async function detectPlaylistResolution(tt) {
  try {
    const response = await fetch(`https://v.vpn84.xyz/${tt}/index.m3u8`, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(3000)
    });
    const playlist = await response.text();
    const match = playlist.match(/RESOLUTION=\d+x(\d+)/i);
    return match ? normalizeResolution(match[1]) : null;
  } catch {
    return null;
  }
}

async function handleStream(id) {
  if (!id) return { streams: [] };

  let page;
  try {
    const response = await fetch(`https://onlyflix.to/${id}/`, { headers: { 'User-Agent': BROWSER_UA } });
    page = await response.text();
  } catch {
    return { streams: [] };
  }

  const match = page.match(/tt\d{7,8}/);
  if (!match) return { streams: [] };
  const tt = match[0];

  const pageResolution = normalizeResolution(page.match(/\b(\d{3,4})p\b/i)?.[1]);
  const quality = (page.match(/Video quality:\s*([a-z0-9]+)/i)?.[1]
    || page.match(/of-quality-badge--([a-z0-9]+)/i)?.[1]
    || 'HD').toUpperCase();
  const hlsResolution = await detectPlaylistResolution(tt);
  const servers = [
    { host: 'vpn84', url: `https://v.vpn84.xyz/${tt}/index.m3u8`, notWebReady: false, resolution: hlsResolution || pageResolution || '1080p' },
    { host: 'cdnm.ink', url: `https://share.cdnm.ink/embed/imdb/${tt}`, notWebReady: true, resolution: pageResolution || '1080p' },
    { host: 'nontongo', url: `https://sv2.nontongo.stream/soap/movie/${tt}`, notWebReady: true, resolution: pageResolution || '1080p' },
    { host: 'vidfast', url: `https://vidfast.vc/movie/${tt}`, notWebReady: true, resolution: pageResolution || '1080p' }
  ];

  return {
    streams: servers.map((server) => {
      const label = `OnlyFlix ${server.host} . ${server.resolution} . ${quality}`;
      return {
        name: `OnlyFlix ${server.host}`,
        title: label,
        description: label,
        url: server.url,
        behaviorHints: { notWebReady: server.notWebReady }
      };
    })
  };
}
export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    const rawPath = new URL(request.url).pathname;

    if (rawPath === '/manifest.json') return json(MANIFEST);

    const catalogMatch = rawPath.match(/^\/catalog\/([^/]+)\/([^/]+?)(?:\/([^/]+))?\.json$/);
    if (catalogMatch) {
      const type = safeDecode(catalogMatch[1]);
      const id = safeDecode(catalogMatch[2]);
      const rawExtra = catalogMatch[3] === undefined ? undefined : safeDecode(catalogMatch[3]);
      if (type === null || id === null || rawExtra === null) return json({ error: 'Not found' }, 404);

      const extra = new URLSearchParams(rawExtra ?? '');
      const rawSkip = extra.get('skip');
      if (rawSkip !== null && !/^\d+$/.test(rawSkip)) return json({ error: 'Not found' }, 404);
      const skip = rawSkip === null ? 0 : Number(rawSkip);

      let term = BUILTIN_CATALOGS.includes(id) ? '' : id;
      if (extra.has('search')) term = extra.get('search') || '';
      return json(await handleCatalog(type, term, skip));
    }

    const streamMatch = rawPath.match(/^\/stream\/([^/]+)\/([^/]+)\.json$/);
    if (streamMatch) {
      const id = safeDecode(streamMatch[2]);
      if (id === null || !/^[a-z0-9-]+$/.test(id)) return json({ error: 'Not found' }, 404);
      return json(await handleStream(id));
    }

    return json({ error: 'Not found' }, 404);
  }
};