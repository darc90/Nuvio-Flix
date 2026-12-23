import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

let cached;
async function loadWorker() {
  if (!cached) {
    const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
    const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    cached = mod.default;
    cached.detectQuality = mod.detectQuality;
  }
  return cached;
}

const POST = {
  slug: 'dune-part-three',
  title: { rendered: 'Dune: Part Three' },
  date: '2026-01-02T00:00:00',
  _embedded: { 'wp:featuredmedia': [{ source_url: 'https://onlyflix.to/poster.jpg' }] }
};

function mockFetch(handler) {
  const urls = [];
  globalThis.fetch = async (url, init) => {
    urls.push(String(url));
    return handler(String(url), init);
  };
  return urls;
}

test('manifest endpoint returns Stremio manifest with CORS', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/manifest.json'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const manifest = await res.json();
  assert.equal(manifest.description, 'Streams from Source 1 and Source 2 using the catalogs built into Nuvio');
  assert.equal(manifest.id, 'org.nuvioflix');
  assert.deepEqual(manifest.resources, ['stream']);
  assert.equal(manifest.catalogs, undefined);
  assert.deepEqual(manifest.types, ['movie', 'series']);
  assert.equal(manifest.idPrefixes, undefined);
});

test('catalog uses recent posts for built-in catalog id', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response(JSON.stringify([POST]), { headers: { 'content-type': 'application/json' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(urls[0].includes('search='), false);
  assert.equal(urls[0].includes('per_page=100'), true);
  assert.equal(body.metas.length, 1);
  assert.equal(body.metas[0].id, 'dune-part-three');
  assert.equal(body.metas[0].type, 'movie');
  assert.equal(body.metas[0].poster, 'https://onlyflix.to/poster.jpg');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('catalog encodes search query', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/dune%20part%20two.json'));
  assert.equal(urls[0].includes('search=dune%20part%20two'), true);
});

test('catalog returns empty metas when API sends an error object', async () => {
  const w = await loadWorker();
  mockFetch(() => new Response(JSON.stringify({ error: 'oops' }), { headers: { 'content-type': 'application/json' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  assert.deepEqual(await res.json(), { metas: [] });
});
const STREAM_PAGE = '<html><head><meta name="description" content="Watch online on OnlyFlix in HD 1080p." /></head><body>tt1234567</body></html>';
const PLAYLIST = '#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:9,\nseg.m4s\n';
function mockStreamFetch({ page = STREAM_PAGE, playlist = PLAYLIST, playlistFails = false } = {}) {
  return mockFetch((url) => {
    if (url.includes('index.m3u8')) {
      if (playlistFails) throw new Error('playlist offline');
      return new Response(playlist, { headers: { 'content-type': 'application/x-mpegURL' } });
    }
    return new Response(page, { headers: { 'content-type': 'text/html' } });
  });
}


test('stream maps CAM quality badge to HD', async () => {
  const w = await loadWorker();
  const page = '<html><head><meta name="description" content="Watch online in HD 720p." /></head><body>tt1234567<span class="of-quality-badge of-quality-badge--cam" aria-label="Video quality: CAM">CAM</span></body></html>';
  mockStreamFetch({ page });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  for (const s of body.streams.filter((x) => x.name === 'Source 1')) assert.equal(s.title.includes('HD'), false);
});

test('stream builds four labeled servers from IMDb id', async () => {
  const w = await loadWorker();
  const urls = mockStreamFetch();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'));
  assert.equal(res.status, 200);
  assert.equal(urls[0], 'https://onlyflix.to/dune-part-three/');
  const body = await res.json();
  const labels = body.streams.map((s) => s.name);
  assert.deepEqual(labels, ['Source 1', 'Source 1', 'Source 1', 'Source 1']);
  for (const stream of body.streams) assert.equal(stream.title.includes('OnlyFlix'), false);
  assert.deepEqual(body.streams.map((s) => s.title), [
    'VPN84 • 1080p',
    'CDNM.Ink • 1080p',
    'NontonGo • 1080p',
    'VidFast • 1080p'
  ]);
  for (const stream of body.streams) assert.equal(stream.description, stream.title);
  assert.deepEqual(body.streams.map((s) => s.url), [
    'https://v.vpn84.xyz/tt1234567/index.m3u8',
    'https://share.cdnm.ink/embed/imdb/tt1234567',
    'https://sv2.nontongo.stream/soap/movie/tt1234567',
    'https://vidfast.vc/movie/tt1234567'
  ]);
  assert.equal(body.streams[0].behaviorHints.notWebReady, false);
  assert.equal(body.streams[1].behaviorHints.notWebReady, true);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('stream filters 4K from HLS playlist and keeps 1080p', async () => {
  const w = await loadWorker();
  mockStreamFetch({ playlist: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=20000000,RESOLUTION=3840x2160\n4k.m3u8\n' });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  const titles = body.streams.map((s) => s.title);
  assert.equal(titles.some((x) => /2160p|4K/.test(x)), false);
  assert.equal(titles.includes('CDNM.Ink • 1080p'), true);
});

test('stream reads resolution and quality badge from the OnlyFlix page', async () => {
  const w = await loadWorker();
  const page = '<html><head><meta name="description" content="Watch online in HD 720p." /></head><body>tt1234567<span class="of-quality-badge of-quality-badge--hd" aria-label="Video quality: HD">HD</span></body></html>';
  mockStreamFetch({ page });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.equal(body.streams[2].title, 'NontonGo • 720p');
});

test('stream falls back to 1080p HD when the playlist probe fails', async () => {
  const w = await loadWorker();
  mockStreamFetch({ playlistFails: true });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.equal(body.streams.length, 4);
  assert.equal(body.streams[0].title, 'VPN84 • 1080p');
});

test('stream probes the HLS playlist without calling HDHub', async () => {
  const w = await loadWorker();
  const urls = mockStreamFetch();
  await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'));
  assert.equal(urls.length, 2); // OnlyFlix page, vpn84 playlist
  assert.equal(urls[1], 'https://v.vpn84.xyz/tt1234567/index.m3u8');
  assert.equal(urls.some((u) => u.includes('hdhub')), false);
});

test('stream returns no streams when detail page has no IMDb id', async () => {
  const w = await loadWorker();
  mockFetch(() => new Response('<html><body>no id here</body></html>', { headers: { 'content-type': 'text/html' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/unknown-slug.json'));
  assert.deepEqual(await res.json(), { streams: [] });
});

test('unknown route returns 404 JSON', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/nope'));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Not found' });
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

test('OPTIONS preflight returns 204 with CORS headers', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/manifest.json', { method: 'OPTIONS' }));
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET, OPTIONS');
});

test('catalog meta uses Stremio name and releaseInfo fields', async () => {
  const w = await loadWorker();
  mockFetch(() => new Response(JSON.stringify([POST]), { headers: { 'content-type': 'application/json' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  const meta = (await res.json()).metas[0];
  assert.equal(meta.name, 'Dune: Part Three');
  assert.equal(meta.releaseInfo, '2026');
});

test('catalog handles Stremio search extra segment', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies/search=dune%20part%20two.json'));
  assert.equal(urls[0].includes('search=dune%20part%20two'), true);
});

test('catalog returns empty metas when fetch rejects', async () => {
  const w = await loadWorker();
  mockFetch(() => { throw new Error('offline'); });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  assert.deepEqual(await res.json(), { metas: [] });
});

test('malformed percent escape returns 404 JSON instead of throwing', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/%ZZ.json'));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Not found' });
});

test('stream rejects encoded path traversal slug with 404 and no fetch', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/..%2Fadmin.json'));
  assert.equal(res.status, 404);
  assert.deepEqual(urls, []);
});



test('catalog requests 100 posts per page so Stremio keeps paginating', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  assert.equal(urls[0].includes('per_page=100'), true);
});

test('catalog skip extra maps to API offset', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies/skip=100.json'));
  assert.equal(urls[0].includes('offset=100'), true);
  assert.equal(urls[0].includes('search='), false);
});

test('catalog combines search and skip extras in one segment', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies/search=dune&skip=100.json'));
  assert.equal(urls[0].includes('search=dune'), true);
  assert.equal(urls[0].includes('offset=100'), true);
});

test('catalog id-as-search works together with skip', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/dune%20part%20two/skip=200.json'));
  assert.equal(urls[0].includes('search=dune%20part%20two'), true);
  assert.equal(urls[0].includes('offset=200'), true);
});

test('catalog rejects non-numeric skip with 404 JSON', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies/skip=abc.json'));
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'Not found' });
});
test('catalog requests a small field set instead of a heavy embed payload', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response('[]', { headers: { 'content-type': 'application/json' } }));
  await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/movie/nuvio-movies.json'));
  assert.equal(urls[0].includes('_fields=slug,title,date,featured_media'), true);
  assert.equal(urls[0].includes('_embed=true'), false);
});
test('manifest exposes a versioned logo URL and current version', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/manifest.json'));
  const manifest = await res.json();
  assert.equal(manifest.version, '1.0.35');
  assert.equal(manifest.logo, 'https://nuvio-flix.workers.dev/logo.png?v=1.0.35');
});

test('manifest logo follows the deployment origin', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://preview-nuvio.workers.dev/manifest.json'));
  const manifest = await res.json();
  assert.equal(manifest.logo, 'https://preview-nuvio.workers.dev/logo.png?v=1.0.35');
});

test('logo endpoint serves the exact resized NuvioFlix PNG with CORS', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/logo.png'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const bytes = Buffer.from(await res.arrayBuffer());
  const expected = await readFile(new URL('../assets/NuvioFlix.png', import.meta.url));
  assert.equal(bytes.length, expected.length);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(bytes.equals(expected), true);
});

const SERIES_PAGE = '<html><body data-player-post-id="1546093" data-player-content-type="episode">From</body></html>';
const SERIES_PLAYERS = { success: true, data: { players: [
  { number: 1, url: 'https://player.vpn84.xyz/embed/tt9813792/s04e10', quality: 'HD 1080p', name: 'Сineby' },
  { number: 2, url: 'https://balance.medmedia03.wiki/embed/tv/124364/4/10', quality: 'HD 1080p', name: 'Balance' },
  { number: 3, url: 'https://vidfast.vc/tv/tt9813792/4/10', quality: 'HD 1080p', name: 'vidfast.vc' }
] } };

test('series catalog reads the tvshows REST endpoint', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response(JSON.stringify([{ slug: 'from-qzknu', title: { rendered: 'From' }, date: '2022-01-01T00:00:00' }]), { headers: { 'content-type': 'application/json' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/series/nuvio-series.json'));
  const body = await res.json();
  assert.equal(urls[0].includes('/wp/v2/tvshows?'), true);
  assert.equal(urls[0].includes('per_page=100'), true);
  assert.equal(body.metas[0].id, 'from-qzknu');
  assert.equal(body.metas[0].type, 'series');
});

test('series stream uses OnlyFlix native players', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url, init) => {
    const resolved = seriesResolveResponse(url, init);
    if (resolved) return resolved;
    if (url.includes('ofx-players')) return new Response(JSON.stringify(SERIES_PLAYERS), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/stream/series/from-qzknu.json')) return new Response('{"streams":[]}', { headers: { 'content-type': 'application/json' } });
    return new Response(SERIES_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/from-qzknu.json'));
  const body = await res.json();
  assert.equal(urls[0], 'https://onlyflix.to/series/from-qzknu/');
  assert.equal(urls[1], 'https://onlyflix.to/ofx-players/1546093?type=episode');
  assert.equal(urls.some((u) => u.includes('hdhub')), false);
  assert.deepEqual(body.streams.map((s) => s.name), ['Source 1']);
  assert.deepEqual(body.streams.map((s) => s.title), ['VPN84 • 1080p']);
  assert.deepEqual(body.streams.map((s) => s.url), ['https://v.vpn84.xyz/tt9813792/s04e10/index.m3u8?b=1']);
  assert.equal(body.streams[0].behaviorHints.notWebReady, false);
});


const LUPIN_PAGE = '<html><body data-player-post-id="979003" data-player-content-type="episode"><select class="season-select" id="seasonSelect"><option value="1">Season 1</option><option value="4" selected="selected">Season 4</option></select><script>const allSeasonsData = {"1":{"1":{"id":978953},"2":{"id":978956}},"4":{"1":{"id":979003}}};</script></body></html>';
const LUPIN_S1E1 = { success: true, data: { players: [
  { number: 1, url: 'https://player.vpn84.xyz/embed/tt2531336/s01e01', quality: 'HD 1080p', name: 'Сineby' }
] } };
const LUPIN_S1E2 = { success: true, data: { players: [
  { number: 1, url: 'https://player.vpn84.xyz/embed/tt2531336/s01e02', quality: 'HD 1080p', name: 'Сineby' }
] } };
const LUPIN_S4E1 = { success: true, data: { players: [
  { number: 1, url: 'https://balance.medmedia03.wiki/embed/tv/96677/4/1', quality: 'HD 1080p', name: 'Balance' }
] } };
function seriesResolveResponse(url, init) {
  if (url.includes('/r2/api/resolve')) {
    const id = JSON.parse(init?.body || '{}').id || 'tt9813792/s04e10';
    return new Response(JSON.stringify({ ok: true, format: 'hls', url: `https://v.vpn84.xyz/${id}/index.m3u8?b=1` }), { headers: { 'content-type': 'application/json' } });
  }
  if (url.includes('v.vpn84.xyz/')) return new Response('#EXTM3U\n', { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
  return null;
}

function mockLupinFetch() {
  return mockFetch((url, init) => {
    const resolved = seriesResolveResponse(url, init);
    if (resolved) return resolved;
    if (url.includes('v3-cinemeta.strem.io')) return new Response(JSON.stringify({ meta: { id: 'tt2531336', name: 'Lupin', releaseInfo: '2021\u2013' } }), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/wp-json/wp/v2/tvshows?')) return new Response(JSON.stringify([{ slug: 'lupin', title: { rendered: 'Lupin' }, date: '2021-01-01T00:00:00' }]), { headers: { 'content-type': 'application/json' } });
    if (url.includes('ofx-players/978953')) return new Response(JSON.stringify(LUPIN_S1E1), { headers: { 'content-type': 'application/json' } });
    if (url.includes('ofx-players/978956')) return new Response(JSON.stringify(LUPIN_S1E2), { headers: { 'content-type': 'application/json' } });
    if (url.includes('ofx-players')) return new Response(JSON.stringify(LUPIN_S4E1), { headers: { 'content-type': 'application/json' } });
    if (url.includes('hdhub.thevolecitor.qzz.io')) return new Response('{"streams":[]}', { headers: { 'content-type': 'application/json' } });
    return new Response(LUPIN_PAGE, { headers: { 'content-type': 'text/html' } });
  });
}

test('series stream defaults to season 1 episode 1 when selected season is a placeholder', async () => {
  const w = await loadWorker();
  const urls = mockLupinFetch();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/lupin.json'))).json();
  assert.equal(urls.includes('https://onlyflix.to/ofx-players/978953?type=episode'), true);
  assert.equal(urls.includes('https://onlyflix.to/ofx-players/979003?type=episode'), false);
  assert.equal(body.streams[0].url, 'https://v.vpn84.xyz/tt2531336/s01e01/index.m3u8?b=1');
});

test('series stream uses the requested season and episode from an IMDb id', async () => {
  const w = await loadWorker();
  const urls = mockLupinFetch();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt2531336:1:2.json'))).json();
  assert.equal(urls.includes('https://onlyflix.to/ofx-players/978956?type=episode'), true);
  assert.equal(body.streams[0].url, 'https://v.vpn84.xyz/tt2531336/s01e02/index.m3u8?b=1');
});


test('series stream resolves vpn84 embed to direct HLS and drops dead embeds', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('ofx-players/978953')) return new Response(JSON.stringify({ success: true, data: { players: [
      { number: 1, url: 'https://player.vpn84.xyz/embed/tt2531336/s01e01', quality: 'HD 1080p', name: 'Сineby' },
      { number: 2, url: 'https://balance.medmedia03.wiki/embed/tv/96677/1/1', quality: 'HD 1080p', name: 'Balance' },
      { number: 3, url: 'https://vidfast.vc/tv/tt2531336/1/1', quality: 'HD 1080p', name: 'vidfast.vc' }
    ] } }), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/r2/api/resolve')) return new Response(JSON.stringify({ ok: true, format: 'hls', url: 'https://v.vpn84.xyz/tt2531336/s01e01/index.m3u8?b=1' }), { headers: { 'content-type': 'application/json' } });
    if (url.includes('v.vpn84.xyz')) return new Response('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1920x1080\nseg.m3u8\n', { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
    if (url.includes('balance.medmedia03.wiki')) return new Response('Not Found', { status: 404 });
    if (url.includes('vidfast.vc')) return new Response('<html>player</html>', { headers: { 'content-type': 'text/html' } });
    if (url.includes('hdhub.thevolecitor.qzz.io')) return new Response('{"streams":[]}', { headers: { 'content-type': 'application/json' } });
    return new Response(LUPIN_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/lupin.json'))).json();
  assert.equal(urls.includes('https://onlyflix.to/ofx-players/978953?type=episode'), true);
  assert.deepEqual(body.streams, [{
    name: 'Source 1',
    title: 'VPN84 • 1080p',
    description: 'VPN84 • 1080p',
    url: 'https://v.vpn84.xyz/tt2531336/s01e01/index.m3u8?b=1',
    behaviorHints: { notWebReady: false }
  }]);
});

test('series stream returns no streams when player API fails', async () => {
  const w = await loadWorker();
  mockFetch((url) => url.includes('ofx-players')
    ? new Response('{"success":false}', { headers: { 'content-type': 'application/json' } })
    : new Response(SERIES_PAGE, { headers: { 'content-type': 'text/html' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/from-qzknu.json'));
  assert.deepEqual(await res.json(), { streams: [] });
});

const SEARCH_RESULTS = [
  { slug: 'stranger-things-tales-from-85', title: { rendered: 'Stranger Things: Tales from 85' }, date: '2025-01-01T00:00:00' },
  { slug: 'from-qzknu', title: { rendered: 'From' }, date: '2022-02-20T00:00:00' }
];

test('series search orders by relevance and puts exact title first', async () => {
  const w = await loadWorker();
  const urls = mockFetch(() => new Response(JSON.stringify(SEARCH_RESULTS), { headers: { 'content-type': 'application/json' } }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/catalog/series/nuvio-series/search=from.json'));
  const body = await res.json();
  assert.equal(urls[0].includes('orderby=relevance'), true);
  assert.deepEqual(body.metas.map((m) => m.id), ['from-qzknu', 'stranger-things-tales-from-85']);
});

const CINEMETA_MOVIE = { meta: { id: 'tt1234567', name: 'Dune: Part Three', releaseInfo: '2026' } };
const CINEMETA_SERIES = { meta: { id: 'tt9813792', name: 'From', releaseInfo: '2022\u2013' } };
const SERIES_POST = { slug: 'from-qzknu', title: { rendered: 'From' }, date: '2022-02-20T00:00:00' };

test('stream maps an IMDb movie id from the built-in catalog to an OnlyFlix slug', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io')) return new Response(JSON.stringify(CINEMETA_MOVIE), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/wp-json/wp/v2/posts?')) return new Response(JSON.stringify([POST]), { headers: { 'content-type': 'application/json' } });
    if (url.includes('index.m3u8')) return new Response(PLAYLIST, { headers: { 'content-type': 'application/x-mpegURL' } });
    return new Response(STREAM_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'));
  const body = await res.json();
  assert.equal(urls[0], 'https://v3-cinemeta.strem.io/meta/movie/tt1234567.json');
  assert.equal(urls[1].includes('search=Dune%3A%20Part%20Three'), true);
  assert.equal(urls[2], 'https://onlyflix.to/dune-part-three/');
  assert.equal(body.streams.length, 4);
});

test('stream maps an IMDb series id from the built-in catalog to an OnlyFlix slug', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url, init) => {
    const resolved = seriesResolveResponse(url, init);
    if (resolved) return resolved;
    if (url.includes('v3-cinemeta.strem.io')) return new Response(JSON.stringify(CINEMETA_SERIES), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/wp-json/wp/v2/tvshows?')) return new Response(JSON.stringify([SERIES_POST]), { headers: { 'content-type': 'application/json' } });
    if (url.includes('ofx-players')) return new Response(JSON.stringify(SERIES_PLAYERS), { headers: { 'content-type': 'application/json' } });
    return new Response(SERIES_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt9813792.json'));
  const body = await res.json();
  assert.equal(urls[0], 'https://v3-cinemeta.strem.io/meta/series/tt9813792.json');
  assert.equal(urls[1].includes('search=From'), true);
  assert.equal(urls[2], 'https://onlyflix.to/series/from-qzknu/');
  assert.deepEqual(body.streams.map((s) => s.title), ['VPN84 • 1080p']);
});

function jsonResponse(body) {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

function cinemaosRelay(sources) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = pbkdf2Sync('a1b2c3d4e4f6477658455678901477567890abcdef1234567890abcdef123456', salt, 100000, 32, 'sha256');
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify({ sources }), 'utf8'), cipher.final()]);
  return jsonResponse({ data: {
    salt: salt.toString('hex'),
    cin: iv.toString('hex'),
    encrypted: ct.toString('hex'),
    mao: cipher.getAuthTag().toString('hex')
  } });
}

const CINEMAOS_PLAYER = '<html>scrapeTokenABCDEFGHIJKLMNOPQRSTUVWXYZ012345</html>';
const CINEMAOS_SOURCES = {
  a: { server: 'Cynis - 1080p . HD', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080.m3u8' },
  b: { server: 'Ronin - Auto', quality: 'Auto', type: 'hls', url: 'https://cdn.example/ronin-auto.m3u8' },
  c: { server: 'VIDEASY - 1080p', quality: '1080p', type: 'hls', url: 'https://cdn.example/videasy-1080.m3u8' },
  d: { server: 'Cynis - 720p', quality: '720p', type: 'hls', url: 'https://cdn.example/cynis-720.m3u8' },
  e: { server: 'Kanon - 1080p', quality: '1080p', type: 'hls', url: 'https://cdn.example/kanon-1080.m3u8' },
  f: { server: 'Ronin - 720p', quality: '720p', type: 'hls', url: 'https://cdn.example/ronin-720.m3u8' },
  g: { server: 'Cynis - 1080p . HD', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080-dup.m3u8' },
  h: { server: 'Cynis - 1080p', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080-dup2.m3u8' }
};
function mockCinemaOsStreamFetch(sources = CINEMAOS_SOURCES, extra = {}) {
  return mockFetch((url, init) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt1234567.json')) {
      return jsonResponse({ meta: { moviedb_id: 969681, name: 'Dune: Part Three', releaseInfo: '2026' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) {
      return jsonResponse([{ slug: 'dune-part-three', title: { rendered: 'Dune: Part Three' }, date: '2026-01-02T00:00:00' }]);
    }
    if (url.includes('onlyflix.to/dune-part-three/')) {
      return new Response(STREAM_PAGE, { headers: { 'content-type': 'text/html' } });
    }
    if (url.includes('v.vpn84.xyz/tt1234567/index.m3u8')) {
      return new Response(PLAYLIST, { headers: { 'content-type': 'application/x-mpegURL' } });
    }
    if (url.includes('cinemaos.in/player/')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay(sources);
    if (extra.handler) return extra.handler(url, init);
    return jsonResponse({});
  });
}

test('movie tt stream has no externalUrl, VIDEASY or HDHub after OnlyFlix miss', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt9696810.json')) {
      return jsonResponse({ meta: { moviedb_id: 969681, name: 'Test Movie', releaseInfo: '2024' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) return jsonResponse([]);
    if (url.includes('cinemaos.in/player/')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay(CINEMAOS_SOURCES);
    return jsonResponse({});
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt9696810.json'))).json();
  assert.equal(body.streams.length <= 6, true);
  assert.equal(urls.some((u) => u.includes('api.wecollege.net')), false);
  assert.equal(urls.some((u) => u.includes('hdhub')), false);
  assert.equal(body.streams.every((s) => s.name === 'Source 2'), true);
  assert.equal(body.streams.every((s) => s.externalUrl === undefined && typeof s.url === 'string'), true);
  assert.equal(body.streams.some((s) => /VIDEASY|HDHub/i.test(s.title)), false);
  assert.equal(body.streams.every((s) => !s.title.endsWith(' • HD') && !s.title.endsWith(' • SD')), true);
  assert.equal(body.streams.every((s) => s.title === s.description), true);
});

test('series tt stream has no externalUrl, VIDEASY or HDHub with season/episode', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/series/tt0903747.json')) {
      return jsonResponse({ meta: { moviedb_id: 1396, name: 'Breaking Bad', releaseInfo: '2008' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/tvshows?search=')) return jsonResponse([]);
    if (url.includes('cinemaos.in/player/1396/1/1')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay(CINEMAOS_SOURCES);
    return jsonResponse({});
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt0903747:1:1.json'))).json();
  assert.equal(body.streams.length > 0, true);
  assert.equal(urls.some((u) => u.includes('api.wecollege.net')), false);
  assert.equal(urls.some((u) => u.includes('hdhub')), false);
  assert.equal(body.streams.every((s) => s.name === 'Source 2'), true);
  assert.equal(body.streams.every((s) => s.externalUrl === undefined && typeof s.url === 'string'), true);
  assert.equal(body.streams.some((s) => /VIDEASY|HDHub/i.test(s.title)), false);
});

test('/vidy/m3u8 proxies upstream playlist with referer and rewrites nested playlists', async () => {
  const w = await loadWorker();
  const master = 'https://moon.goldenkite.top/vd/test/master.m3u8?s=abc';
  let seenHeaders;
  mockFetch((url, init) => {
    seenHeaders = init?.headers;
    return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nsd/30/index-s1080p-v1-a1.m3u8?s=abc\n#EXTINF:6,\nhttps://peakpine.top/vd/test/seg-1.m4s\n', { headers: { 'content-type': 'application/vnd.apple.mpegurl' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/vidy/m3u8?u=' + encodeURIComponent(master)));
  const text = await res.text();
  assert.equal(res.status, 200);
  assert.equal(seenHeaders['Referer'], 'https://www.vidy.st/');
  assert.equal(text.includes('https://nuvio-flix.workers.dev/vidy/m3u8?u=' + encodeURIComponent('https://moon.goldenkite.top/vd/test/sd/30/index-s1080p-v1-a1.m3u8?s=abc')), true);
  assert.equal(text.includes('https://peakpine.top/vd/test/seg-1.m4s'), true);
});

test('stream order is OnlyFlix then NetPrime', async () => {
  const w = await loadWorker();
  mockCinemaOsStreamFetch();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  const names = body.streams.map((s) => s.name);
  assert.deepEqual(names.slice(0, 4), ['Source 1', 'Source 1', 'Source 1', 'Source 1']);
  assert.equal(names.slice(4).every((n) => n === 'Source 2'), true);
  assert.equal(names.includes('HDHub'), false);
});

test('curated stream response deduplicates by server, quality and language', async () => {
  const w = await loadWorker();
  const sources = {
    a: { server: 'Ronin - Auto', quality: 'Auto', type: 'hls', url: 'https://cdn.example/ronin-auto-1.m3u8' },
    b: { server: 'Ronin - Auto', quality: 'Auto', type: 'hls', url: 'https://cdn.example/ronin-auto-2.m3u8' },
    c: { server: 'Cynis - 1080p . HD', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080-1.m3u8' },
    d: { server: 'Cynis - 1080p', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080-2.m3u8' },
    e: { server: 'Cynis - 1080p . HD', quality: '1080p', type: 'hls', url: 'https://cdn.example/cynis-1080-3.m3u8' },
    f: { server: 'Kanon - 1080p Hindi', quality: '1080p', type: 'hls', url: 'https://cdn.example/kanon-hindi.m3u8' },
    g: { server: 'Kanon - 1080p English', quality: '1080p', type: 'hls', url: 'https://cdn.example/kanon-english.m3u8' }
  };
  mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt9696810.json')) {
      return jsonResponse({ meta: { moviedb_id: 969681, name: 'Test Movie', releaseInfo: '2024' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) return jsonResponse([]);
    if (url.includes('cinemaos.in/player/')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay(sources);
    return jsonResponse({});
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt9696810.json'))).json();
  const keys = body.streams.map((s) => {
    const [server, quality, extra = ''] = s.title.split(' • ');
    return `${server}|${quality}|${extra}`.toLowerCase();
  });
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(body.streams.map((s) => s.title), [
    'Cynis • 1080p', 'Kanon • 1080p', 'Ronin • Auto'
  ]);
  assert.equal(body.streams[0].url, 'https://cdn.example/cynis-1080-1.m3u8');
  assert.equal(body.streams[2].url, 'https://cdn.example/ronin-auto-1.m3u8');
});

test('ported sources filter CAM/HDTS streams', async () => {
  const w = await loadWorker();
  mockPortedSources({ purstreamSources: [
    { stream_url: 'https://free.finepulfe.xyz/a.m3u8', source_name: 'Alpha | CAM | MULTI' },
    { stream_url: 'https://free.finepulfe.xyz/b.m3u8', source_name: 'Beta | HDTS' },
    { stream_url: 'https://free.finepulfe.xyz/c.m3u8', source_name: 'Gamma | 1080p' },
    { stream_url: 'https://free.finepulfe.xyz/d.m3u8', source_name: 'Delta | HDTC' }
  ]});
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  const titles = body.streams.map((s) => s.title);
  assert.equal(titles.includes('Gamma • 1080p'), true);
  assert.equal(titles.some((x) => / • (CAM|HDTS|HDTC)$/.test(x)), false);
  assert.equal(w.detectQuality('Movie.2024.2160p.WEB-DL.x264-GROUP'), '2160p');
  assert.equal(w.detectQuality('Movie.2024.1080p.BluRay.x264-GROUP'), '1080p');
  assert.equal(w.detectQuality('Movie.2024.CAM.x264-GROUP'), 'CAM');
  assert.equal(w.detectQuality('Movie.2024.HDTS.x264-GROUP'), 'HDTS');
  assert.equal(w.detectQuality('Movie.2024.WEBRip.x264-GROUP'), 'WEBRip');
  assert.equal(w.detectQuality('Movie.2024.UNKNOWN.x264-GROUP'), '');
});

test('curated stream response is empty when both OnlyFlix and CinemaOS fail', async () => {
  const w = await loadWorker();
  mockFetch(() => { throw new Error('offline'); });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.deepEqual(body, { streams: [] });
});

test('curated stream response caps at six rows and preserves OnlyFlix priority', async () => {
  const w = await loadWorker();
  const sources = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [
    's' + i,
    { server: 'Server' + i, quality: '1080p', type: 'hls', url: `https://cdn.example/s${i}.m3u8` }
  ]));
  mockCinemaOsStreamFetch(sources);
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(body.streams.length, 8);
  assert.deepEqual(body.streams.slice(0, 4).map((s) => s.name), ['Source 1', 'Source 1', 'Source 1', 'Source 1']);
  assert.deepEqual(body.streams.slice(4).map((s) => s.name), ['Source 2', 'Source 2', 'Source 2', 'Source 2']);
  assert.deepEqual(body.streams.map((s) => s.title), [
    'VPN84 • 1080p', 'CDNM.Ink • 1080p', 'NontonGo • 1080p', 'VidFast • 1080p',
    'Server0 • 1080p', 'Server1 • 1080p', 'Server2 • 1080p', 'Server3 • 1080p'
  ]);
});

function mockPortedSources(extra = {}) {
  return mockFetch((url, init) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt1234567.json')) {
      return jsonResponse({ meta: { moviedb_id: 27205, name: 'Inception', releaseInfo: '2010' } });
    }
    if (url.includes('v3-cinemeta.strem.io/meta/series/tt0903747.json')) {
      return jsonResponse({ meta: { moviedb_id: 1396, name: 'Breaking Bad', releaseInfo: '2008' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) {
      if (extra.noOnlyFlix) return jsonResponse([]);
      return jsonResponse([{ slug: 'inception', title: { rendered: 'Inception' }, date: '2010-07-16T00:00:00' }]);
    }
    if (url.includes('onlyflix.to/inception/')) {
      return new Response('<html><head><meta name="description" content="Watch online on OnlyFlix in HD 1080p." /></head><body>tt1234567</body></html>', { headers: { 'content-type': 'text/html' } });
    }
    if (url.includes('v.vpn84.xyz/tt1234567/index.m3u8')) return new Response(PLAYLIST, { headers: { 'content-type': 'application/x-mpegURL' } });
    if (url.includes('4movie.in/api/hubcloud')) {
      return jsonResponse({ ok: true, streams: [{
        id: 'a', name: 'Multi-Audio [English] · 720p', languageName: 'English', quality: '720p',
        url: 'https://proxy.example/hls-proxy?url=abc', rawUrl: 'https://img1.hscow.com/hls/720/index.m3u8?sig=1', type: 'hls'
      }] });
    }
    if (url.includes('api.movenerds.space/api/stream')) {
      return jsonResponse({ success: true, primarySources: [
        { name: 'CineJoy Ultra • Nebula (1080p)', quality: '1080p Full HD (5.7 Mbps)', language: 'en', url: 'https://api.movenerds.space/api/proxy/master.m3u8?url=' + encodeURIComponent('https://nebula.example/1080p.m3u8') },
        { name: 'VidRock • Nova (1080p)', quality: '1080p', language: 'en', url: 'https://api.movenerds.space/api/proxy/master.m3u8?url=' + encodeURIComponent('https://planetaryodyssey.xyz/movie/index.m3u8') }
      ], allProviders: {} });
    }
    if (url.includes('api.purstream.ad/api/v1/search-bar/search/')) {
      return jsonResponse({ type: 'success', data: { items: { movies: { items: [
        { id: 2458, type: 'movie', title: 'Inception' },
        { id: 3852, type: 'tv', title: 'Breaking Bad' }
      ] } } } });
    }
    if (url.includes('api.purstream.ad/api/v1/stream/')) {
      const sources = extra.purstreamSources || [
        { stream_url: 'https://free.finepulfe.xyz/movies/master.m3u8', source_name: 'pulse | 1080p | MULTI', format: 'm3u8' }
      ];
      return jsonResponse({ type: 'success', data: { items: { sources } } });
    }
    if (extra.handler) return extra.handler(url, init);
    return baseCinemaOsMock(url);
  });
}

test('4Movies uses rawUrl direct HLS and omits proxy url', async () => {
  const w = await loadWorker();
  const urls = mockPortedSources();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.some((u) => u.includes('4movie.in/api/hubcloud') && u.includes('tmdb=27205') && u.includes('type=movie')), true);
  const s = body.streams.find((x) => x.title.includes('4Movies'));
  assert.equal(s?.name, 'Source 2');
  assert.equal(s?.url, 'https://img1.hscow.com/hls/720/index.m3u8?sig=1');
  assert.equal(s?.title, '4Movies • 720p • Multi-Audio');
  assert.equal(s?.externalUrl, undefined);
  assert.deepEqual(s?.behaviorHints, { notWebReady: false });
});

test('MoveNerds uses proxy url and skips planetaryodyssey provider', async () => {
  const w = await loadWorker();
  const urls = mockPortedSources();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.some((u) => u.includes('api.movenerds.space/api/stream') && u.includes('tmdbId=27205') && u.includes('type=movie')), true);
  const s = body.streams.find((x) => x.title.includes('CineJoy Ultra'));
  assert.equal(s?.name, 'Source 2');
  assert.equal(s?.url, 'https://api.movenerds.space/api/proxy/master.m3u8?url=' + encodeURIComponent('https://nebula.example/1080p.m3u8'));
  assert.equal(s?.title, 'CineJoy Ultra • 1080p • 5.7 Mbps');
  assert.equal(body.streams.some((x) => /planetaryodyssey/i.test(x.title)), false);
});

test('PurStream resolves movie and series stream endpoints from search id', async () => {
  const w = await loadWorker();
  const urls = mockPortedSources({ noOnlyFlix: true });
  const movieBody = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.some((u) => u.includes('api.purstream.ad/api/v1/search-bar/search/Inception')), true);
  assert.equal(urls.some((u) => u.includes('api.purstream.ad/api/v1/stream/2458') && !u.includes('/episode')), true);
  const s = movieBody.streams.find((x) => /pulse/i.test(x.title));
  assert.equal(s?.url, 'https://free.finepulfe.xyz/movies/master.m3u8');
  assert.equal(s?.title, 'Pulse • 1080p');

  const seriesUrls = mockPortedSources({ noOnlyFlix: true });
  await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt0903747:1:1.json'));
  assert.equal(seriesUrls.some((u) => u.includes('api.movenerds.space/api/stream') && u.includes('tmdbId=1396') && u.includes('type=tv') && u.includes('season=1') && u.includes('episode=1')), true);
  assert.equal(seriesUrls.some((u) => u.includes('api.purstream.ad/api/v1/stream/3852/episode') && u.includes('season=1') && u.includes('episode=1')), true);
});

test('ported sources pass through curateStreams with OnlyFlix priority and six-row cap', async () => {
  const w = await loadWorker();
  const urls = mockPortedSources();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(body.streams.length, 7);
  assert.deepEqual(body.streams.slice(0, 4).map((s) => s.name), ['Source 1', 'Source 1', 'Source 1', 'Source 1']);
  assert.equal(body.streams.every((s) => s.name === 'Source 1' || s.name === 'Source 2'), true);
  assert.equal(body.streams.filter((s) => s.name === 'Source 2').length, 3);
  assert.equal(body.streams.every((s) => s.externalUrl === undefined && typeof s.url === 'string'), true);
  assert.equal(body.streams.every((s) => !/ • (HD|SD)$|VIDEASY|HDHub/.test(s.title)), true);
  assert.equal(body.streams.every((s) => s.title === s.description), true);
  assert.equal(body.streams.some((s) => /4Movies|CineJoy|Pulse/.test(s.title)), true);
  assert.equal(urls.some((u) => u.includes('hdhub') || u.includes('api.wecollege.net')), false);
});

test('Source 2 interleaves 4Movies, MoveNerds, PurStream and CinemaOS without dropping any', async () => {
  const w = await loadWorker();
  const cinemaosSources = {
    a: { server: 'SAKURA', quality: '1080p', type: 'hls', url: 'https://cdn.example/sakura.m3u8' }
  };
  const urls = mockPortedSources({ handler: (url) => {
    if (url.includes('cinemaos.in/player/')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay(cinemaosSources);
    return jsonResponse({});
  } });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(body.streams.length, 8);
  assert.deepEqual(body.streams.slice(0, 4).map((s) => s.name), ['Source 1', 'Source 1', 'Source 1', 'Source 1']);
  assert.deepEqual(body.streams.slice(4).map((s) => s.name), ['Source 2', 'Source 2', 'Source 2', 'Source 2']);
  assert.deepEqual(body.streams.map((s) => s.title), [
    'VPN84 • 1080p', 'CDNM.Ink • 1080p', 'NontonGo • 1080p', 'VidFast • 1080p',
    'CineJoy Ultra • 1080p • 5.7 Mbps', 'Pulse • 1080p', 'Sakura • 1080p',
    '4Movies • 720p • Multi-Audio'
  ]);
  assert.equal(urls.some((u) => u.includes('4movie.in/api/hubcloud')), true);
  assert.equal(urls.some((u) => u.includes('api.movenerds.space/api/stream')), true);
  assert.equal(urls.some((u) => u.includes('api.purstream.ad/api/v1/search-bar/search/')), true);
});

test('server labels use standard casing with VPN84 kept uppercase', async () => {
  const w = await loadWorker();
  mockStreamFetch();
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.deepEqual(body.streams.map((s) => s.title), [
    'VPN84 • 1080p', 'CDNM.Ink • 1080p', 'NontonGo • 1080p', 'VidFast • 1080p'
  ]);
});

test('PurStream generic Source 1 label becomes a distinct server name', async () => {
  const w = await loadWorker();
  mockPortedSources({ noOnlyFlix: true, purstreamSources: [
    { stream_url: 'https://free.finepulfe.xyz/movies/969681/hd/master.m3u8', source_name: 'Source 1', format: 'm3u8' }
  ] });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  const pulse = body.streams.find((s) => /Pulse/i.test(s.title));
  assert.equal(pulse?.title, 'Pulse • 1080p');
  assert.equal(body.streams.every((s) => s.title !== 'Source 1' && s.title !== 'Source 2'), true);
});

test('CinemaOS generic SOURCE 1 server name does not collide with group labels', async () => {
  const w = await loadWorker();
  mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt1234567.json')) return jsonResponse({ meta: { moviedb_id: 27205, name: 'Inception', releaseInfo: '2010' } });
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) return jsonResponse([]);
    if (url.includes('cinemaos.in/player/')) return new Response(CINEMAOS_PLAYER, { headers: { 'content-type': 'text/html' } });
    if (url.includes('cinemaos.in/api/relay/scrape?')) return cinemaosRelay({ a: { server: 'SOURCE 1', quality: '1080p', type: 'hls', url: 'https://cdn.example/a.m3u8' } });
    return jsonResponse({});
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.deepEqual(body.streams.map((s) => s.title), ['CinemaOS • 1080p']);
});

test('PurStream generic quality is inferred when API omits it', async () => {
  const w = await loadWorker();
  mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt1234567.json')) return jsonResponse({ meta: { moviedb_id: 27205, name: 'Inception', releaseInfo: '2010' } });
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) return jsonResponse([]);
    if (url.includes('api.purstream.ad/api/v1/search-bar/search/')) return jsonResponse({ type: 'success', data: { items: { movies: { items: [ { id: 2458, type: 'movie', title: 'Inception' } ] } } } });
    if (url.includes('api.purstream.ad/api/v1/stream/')) return jsonResponse({ type: 'success', data: { items: { sources: [
      { stream_url: 'https://free.finepulfe.xyz/movies/969682/hd/master.m3u8', source_name: 'Source 1', format: 'm3u8' }
    ] } } });
    return jsonResponse({});
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(body.streams.length, 1);
  assert.equal(body.streams[0].title, 'Pulse • 1080p');
});
