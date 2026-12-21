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

  return {
    streams: [
      { name: 'Server 1', title: 'Direct HLS', url: `https://v.vpn84.xyz/${tt}/index.m3u8`, behaviorHints: { notWebReady: false } },
      { name: 'Server 2', title: 'CDN M', url: `https://share.cdnm.ink/embed/imdb/${tt}`, behaviorHints: { notWebReady: true } },
      { name: 'Server 3', title: 'Non‑Tongo', url: `https://sv2.nontongo.stream/soap/movie/${tt}`, behaviorHints: { notWebReady: true } },
      { name: 'Server 4', title: 'VidFast', url: `https://vidfast.vc/movie/${tt}`, behaviorHints: { notWebReady: true } }
    ]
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