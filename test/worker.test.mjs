import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

let cached;
async function loadWorker() {
  if (!cached) {
    const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
    const mod = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
    cached = mod.default;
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

// Mirrors VIDEASY's mvm1 stream cipher so fixtures stay deterministic offline.
const VIDY_L = [1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580];
const vidyMix = (e) => { e >>>= 0; e ^= e >>> 16; e = Math.imul(e, 2246822507) >>> 0; e ^= e >>> 13; e = Math.imul(e, 3266489909) >>> 0; return (e ^= e >>> 16) >>> 0; };
const vidyRotl = (e, n) => { e >>>= 0; n &= 31; return n === 0 ? e >>> 0 : ((e << n) | (e >>> (32 - n))) >>> 0; };
function encryptVidy(seed, mediaId, data) {
  let state = vidyMix(((() => { let h = 2166136261; for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0; return vidyMix(h); })()) ^ vidyMix((mediaId >>> 0) ^ 2654435769)) >>> 0;
  const table = new Array(61);
  for (let i = 0; i < 8; i++) {
    const slot = state % 61;
    state = vidyRotl((state + 2654435769) >>> 0, 7 + (7 & i));
    table[slot] = (state ^ vidyMix(state)) >>> 0;
    state = vidyMix((state + slot) >>> 0);
  }
  let acc = vidyMix(2779096485 ^ state) >>> 0;
  const plain = new TextEncoder().encode('mvm1' + JSON.stringify(data));
  const ks = new Uint8Array(plain.length);
  let counter = 0;
  for (let i = 0; i < plain.length;) {
    const d = acc % 61;
    const x = table[d] >>> 0;
    const v = (x ^ Math.imul(2654435769, (counter++) + 1) >>> 0) >>> 0;
    const mask = 0 - Number(d in table);
    const mixed = (((acc ^ v) >>> 0) | ((acc & v & mask) >>> 0)) >>> 0;
    const next = vidyMix(((vidyRotl((mixed + acc) >>> 0, 31 & d) ^ vidyRotl(acc, 31 & Math.imul(d, 7))) >>> 0) + 2654435769 >>> 0);
    table[d] = next >>> 0;
    acc = next;
    const val = next >>> 0;
    ks[i++] = 255 & val;
    if (i < plain.length) ks[i++] = (val >>> 8) & 255;
    if (i < plain.length) ks[i++] = (val >>> 16) & 255;
    if (i < plain.length) ks[i++] = (val >>> 24) & 255;
  }
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) out[i] = plain[i] ^ ks[i];
  return Buffer.from(out).toString('base64url');
}
const VIDY_SEED = '12345678.abcdefghijklmnopqrst';
const vidySources = (m3u8) => ({ sources: [{ quality: '1080p', url: m3u8 }, { quality: '720p', url: m3u8.replace('1080p', '720p') }], subtitles: [], playlist: m3u8.replace(/index-s\d+p-v1-a1\.m3u8/, 'master.m3u8') });
function mockVidy(urls, seed, mediaId, payload) {
  if (urls.includes('api.wecollege.net/seed?')) {
    return new Response(JSON.stringify({ seed, ttlMs: 30000 }), { headers: { 'content-type': 'application/json' } });
  }
  if (urls.includes('api.wecollege.net/miami/sources?')) {
    return new Response(payload, { headers: { 'content-type': 'text/plain' } });
  }
  return null;
}

test('manifest endpoint returns Stremio manifest with CORS', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/manifest.json'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const manifest = await res.json();
  assert.equal(manifest.description, 'Streams from OnlyFlix, NetPrime, and HDHub using the catalogs built into Nuvio');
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
  for (const s of body.streams.filter((x) => x.name === 'OnlyFlix')) assert.equal(s.title.endsWith('. HD'), true);
});

test('stream builds four labeled servers from IMDb id', async () => {
  const w = await loadWorker();
  const urls = mockStreamFetch();
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'));
  assert.equal(res.status, 200);
  assert.equal(urls[0], 'https://onlyflix.to/dune-part-three/');
  const body = await res.json();
  const labels = body.streams.map((s) => s.name);
  assert.deepEqual(labels, ['OnlyFlix', 'OnlyFlix', 'OnlyFlix', 'OnlyFlix']);
  for (const stream of body.streams) assert.equal(stream.title.includes('OnlyFlix'), false);
  assert.deepEqual(body.streams.map((s) => s.title), [
    'VPN84 . 1080p . HD',
    'CDNM.INK . 1080p . HD',
    'NONTONGO . 1080p . HD',
    'VIDFAST . 1080p . HD'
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

test('stream detects HLS resolution from playlist for vpn84 only', async () => {
  const w = await loadWorker();
  mockStreamFetch({ playlist: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=20000000,RESOLUTION=3840x2160\n4k.m3u8\n' });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.equal(body.streams[0].title, 'VPN84 . 2160p . HD');
  assert.equal(body.streams[1].title, 'CDNM.INK . 1080p . HD');
});

test('stream reads resolution and quality badge from the OnlyFlix page', async () => {
  const w = await loadWorker();
  const page = '<html><head><meta name="description" content="Watch online in HD 720p." /></head><body>tt1234567<span class="of-quality-badge of-quality-badge--hd" aria-label="Video quality: HD">HD</span></body></html>';
  mockStreamFetch({ page });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.equal(body.streams[2].title, 'NONTONGO . 720p . HD');
});

test('stream falls back to 1080p HD when the playlist probe fails', async () => {
  const w = await loadWorker();
  mockStreamFetch({ playlistFails: true });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'))).json();
  assert.equal(body.streams.length, 4);
  assert.equal(body.streams[0].title, 'VPN84 . 1080p . HD');
});

test('stream probes the HLS playlist and fetches HDHub', async () => {
  const w = await loadWorker();
  const urls = mockStreamFetch();
  await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/dune-part-three.json'));
  assert.equal(urls.length, 3);
  assert.equal(urls[1], 'https://v.vpn84.xyz/tt1234567/index.m3u8');
  assert.equal(urls[2], 'https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjEwODBwLDcyMHAiLCJtYXhWaWRlb1NpemUiOjMwMDAwMDAwMDAsInNvcnQiOiJkZXNjIn0=/stream/movie/tt1234567.json');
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
  assert.equal(manifest.version, '1.0.20');
  assert.equal(manifest.logo, 'https://nuvio-flix.workers.dev/logo.png?v=1.0.20');
});

test('manifest logo follows the deployment origin', async () => {
  const w = await loadWorker();
  const res = await w.fetch(new Request('https://preview-nuvio.workers.dev/manifest.json'));
  const manifest = await res.json();
  assert.equal(manifest.logo, 'https://preview-nuvio.workers.dev/logo.png?v=1.0.20');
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
  assert.equal(urls.includes('https://hdhub.thevolecitor.qzz.io/eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjEwODBwLDcyMHAiLCJtYXhWaWRlb1NpemUiOjMwMDAwMDAwMDAsInNvcnQiOiJkZXNjIn0=/stream/series/from-qzknu.json'), true);
  assert.deepEqual(body.streams.map((s) => s.name), ['OnlyFlix']);
  assert.deepEqual(body.streams.map((s) => s.title), ['VPN84 . 1080p . HD']);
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
    name: 'OnlyFlix',
    title: 'VPN84 . 1080p . HD',
    description: 'VPN84 . 1080p . HD',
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
  assert.deepEqual(body.streams.map((s) => s.title), ['VPN84 . 1080p . HD']);
});

const HDHUB_CONFIG = 'eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjEwODBwLDcyMHAiLCJtYXhWaWRlb1NpemUiOjMwMDAwMDAwMDAsInNvcnQiOiJkZXNjIn0=';
const HDHUB_MOVIE_URL = `https://hdhub.thevolecitor.qzz.io/${HDHUB_CONFIG}/stream/movie/tt1234567.json`;
const HDHUB_MOVIE = { streams: [
  { name: '🌟 Donation needed.', url: 'https://hdhub.thevolecitor.qzz.io/donation.html' },
  { name: '💬 Join the Discord server', url: 'https://discord.gg/wYdkgKuNGV' },
  { name: '❌ No streams found', url: 'https://discord.gg/wYdkgKuNGV' },
  { name: '4KHDHub 4K', url: 'https://r2.example/Dune.2160p.mkv', behaviorHints: { notWebReady: true, videoSize: 64890000000 } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/693134/1080p-big.m3u8', behaviorHints: { notWebReady: false, videoSize: 6667936727 } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/693134/1080p-small.m3u8', behaviorHints: { notWebReady: false, videoSize: 105098772 } },
  { name: 'HdHub 720p', url: 'https://cdn.example/Dune.720p.mp4', behaviorHints: { notWebReady: true, videoSize: 1309965025 } },
  { name: 'Pixeldrain HD', url: 'https://pixeldrain.dev/api/file/3TmnUQou?download', behaviorHints: { notWebReady: true } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/693134/1080p-small.m3u8', behaviorHints: { notWebReady: false, videoSize: 105098772 } },
  { name: 'No streams found', url: 'https://cdn.example/promo.mp4' },
  { name: 'Donation needed', url: 'https://cdn.example/donation.mp4' },
  { name: 'Join the Discord server', url: 'https://cdn.example/discord.mp4' },
  { name: 'HdHub 720p', url: 'https://drive.google.com/file/d/abc' },
] };
function hdHubJson(body) {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}
function mockMovieWithHdHub(hdHubHandler) {
  return mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_MOVIE);
    if (url.includes('/wp-json/wp/v2/posts?')) return hdHubJson([POST]);
    if (url.includes('index.m3u8')) return new Response(PLAYLIST, { headers: { 'content-type': 'application/x-mpegURL' } });
    if (url === HDHUB_MOVIE_URL) return hdHubHandler(url);
    return new Response(STREAM_PAGE, { headers: { 'content-type': 'text/html' } });
  });
}

test('stream appends filtered HDHub movie streams with HDHub label', async () => {
  const w = await loadWorker();
  const urls = mockMovieWithHdHub(() => hdHubJson(HDHUB_MOVIE));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'));
  assert.equal(res.status, 200);
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  const body = await res.json();
  assert.equal(body.streams.length, 6);
  assert.deepEqual(body.streams.map((s) => s.name), ['OnlyFlix', 'OnlyFlix', 'OnlyFlix', 'OnlyFlix', 'HDHub', 'HDHub']);
  assert.deepEqual(body.streams.slice(0, 4).map((s) => s.title), [
    'VPN84 . 1080p . HD', 'CDNM.INK . 1080p . HD', 'NONTONGO . 1080p . HD', 'VIDFAST . 1080p . HD'
  ]);
  assert.deepEqual(body.streams.slice(4).map((s) => s.title), [
    'HdHub . 1080p . HD', 'HdHub . 720p . HD'
  ]);
  for (const stream of body.streams.slice(4)) assert.equal(stream.description, stream.title);
  assert.deepEqual(body.streams[4].behaviorHints, { notWebReady: false, videoSize: 105098772 });
  assert.deepEqual(body.streams[5].behaviorHints, { notWebReady: true, videoSize: 1309965025 });
});

test('stream keeps OnlyFlix streams when HDHub fetch fails', async () => {
  const w = await loadWorker();
  const urls = mockMovieWithHdHub(() => { throw new Error('hdhub offline'); });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  assert.equal(body.streams.length, 4);
  assert.deepEqual(body.streams.map((s) => s.name), ['OnlyFlix', 'OnlyFlix', 'OnlyFlix', 'OnlyFlix']);
});

test('stream keeps OnlyFlix streams when HDHub returns malformed JSON', async () => {
  const w = await loadWorker();
  const urls = mockMovieWithHdHub(() => new Response('<html>down</html>', { headers: { 'content-type': 'text/html' } }));
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  assert.equal(body.streams.length, 4);
});
const HDHUB_SERIES = { streams: [
  { name: '🌟 Donation needed.', url: 'https://hdhub.thevolecitor.qzz.io/donation.html' },
  { name: '4KHDHub 4K', url: 'https://r2.example/FROM.S01E01.2160p.mkv', behaviorHints: { notWebReady: true, videoSize: 7850000000 } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/124364:1:1/1080p.m3u8', behaviorHints: { notWebReady: false, videoSize: 636779233 } },
  { name: 'HdHub 720p', url: 'https://cdn.example/FROM.S01E01.720p.mp4', behaviorHints: { notWebReady: true, videoSize: 417689764 } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/124364:1:1/1080p-big.m3u8', behaviorHints: { notWebReady: false, videoSize: 3478923510 } }
] };
const hdHubSeriesUrl = (id) => `https://hdhub.thevolecitor.qzz.io/${HDHUB_CONFIG}/stream/series/${id}.json`;
function mockSeriesWithHdHub(hdHubId, hdHubHandler) {
  const target = hdHubSeriesUrl(hdHubId);
  return mockFetch((url, init) => {
    const resolved = seriesResolveResponse(url, init);
    if (resolved) return resolved;
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_SERIES);
    if (url.includes('/wp-json/wp/v2/tvshows?')) return hdHubJson([SERIES_POST]);
    if (url.includes('ofx-players')) return hdHubJson(SERIES_PLAYERS);
    if (url === target) return hdHubHandler(url);
    return new Response(SERIES_PAGE, { headers: { 'content-type': 'text/html' } });
  });
}

test('series stream appends episode-specific HDHub streams', async () => {
  const w = await loadWorker();
  const urls = mockSeriesWithHdHub('tt9813792:1:1', () => hdHubJson(HDHUB_SERIES));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt9813792:1:1.json'));
  assert.equal(res.status, 200);
  assert.equal(urls[0], 'https://v3-cinemeta.strem.io/meta/series/tt9813792.json');
  assert.equal(urls[1].includes('search=From'), true);
  assert.equal(urls[2], 'https://onlyflix.to/series/from-qzknu/');
  assert.equal(urls.includes(hdHubSeriesUrl('tt9813792:1:1')), true);
  const body = await res.json();
  assert.equal(body.streams.length, 3);
  assert.deepEqual(body.streams.slice(0, 1).map((s) => s.name), ['OnlyFlix']);
  assert.deepEqual(body.streams.slice(1).map((s) => s.name), ['HDHub', 'HDHub']);
  assert.deepEqual(body.streams.slice(1).map((s) => s.title), ['HdHub . 1080p . HD', 'HdHub . 720p . HD']);
});

test('series stream without episode uses season-pack HDHub endpoint', async () => {
  const w = await loadWorker();
  const urls = mockSeriesWithHdHub('tt9813792', () => hdHubJson(HDHUB_SERIES));
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt9813792.json'))).json();
  assert.equal(urls.includes(hdHubSeriesUrl('tt9813792')), true);
  assert.equal(body.streams.length, 3);
  assert.deepEqual(body.streams.slice(1).map((s) => s.name), ['HDHub', 'HDHub']);
});

test('series route accepts IMDb id with season and episode', async () => {
  const w = await loadWorker();
  mockFetch(() => hdHubJson({ meta: {} }));
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt9813792:1:1.json'));
  assert.equal(res.status, 200);
  assert.notDeepEqual(await res.json(), { error: 'Not found' });
});
test('stream still returns HDHub streams when OnlyFlix has no match', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_MOVIE);
    if (url.includes('/wp-json/wp/v2/posts?')) return hdHubJson([]);
    if (url === HDHUB_MOVIE_URL) return hdHubJson(HDHUB_MOVIE);
    return new Response(STREAM_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  assert.deepEqual(body.streams.map((s) => s.name), ['HDHub', 'HDHub']);
});

test('series stream still returns HDHub streams when OnlyFlix has no match', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_SERIES);
    if (url.includes('/wp-json/wp/v2/tvshows?')) return hdHubJson([]);
    if (url === hdHubSeriesUrl('tt9813792')) return hdHubJson(HDHUB_SERIES);
    return new Response(SERIES_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt9813792.json'))).json();
  assert.equal(urls.includes(hdHubSeriesUrl('tt9813792')), true);
  assert.deepEqual(body.streams.map((s) => s.name), ['HDHub', 'HDHub']);
});
test('stream still returns HDHub streams when OnlyFlix detail page has no IMDb id', async () => {
  const w = await loadWorker();
  const urls = mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_MOVIE);
    if (url.includes('/wp-json/wp/v2/posts?')) return hdHubJson([POST]);
    if (url === HDHUB_MOVIE_URL) return hdHubJson(HDHUB_MOVIE);
    return new Response('<html>no id here</html>', { headers: { 'content-type': 'text/html' } });
  });
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  assert.deepEqual(body.streams.map((s) => s.name), ['HDHub', 'HDHub']);
});
test('stream HDHub fetch uses an abort timeout', async () => {
  const w = await loadWorker();
  let hdhubInit;
  mockFetch((url, init) => {
    if (url.includes('v3-cinemeta.strem.io')) return hdHubJson(CINEMETA_MOVIE);
    if (url.includes('/wp-json/wp/v2/posts?')) return hdHubJson([POST]);
    if (url === HDHUB_MOVIE_URL) {
      hdhubInit = init;
      return new Response('{"streams":[]}', { headers: { 'content-type': 'application/json' } });
    }
    return new Response(STREAM_PAGE, { headers: { 'content-type': 'text/html' } });
  });
  await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'));
  assert.equal(hdhubInit?.signal instanceof AbortSignal, true);
});

test('stream enforces the 3GB HDHub cap and the 1080p/720p allowlist', async () => {
  const w = await loadWorker();
  const max = 3000000000;
  const urls = mockMovieWithHdHub(() => hdHubJson({ streams: [
    { name: 'HdHub 1080p', url: 'https://cdn.example/big1080.mkv', behaviorHints: { videoSize: 2974264852 } },
    { name: 'HdHub 1080p', url: 'https://cdn.example/exact.mkv', behaviorHints: { videoSize: max } },
    { name: 'HdHub 1080p', url: 'https://cdn.example/over.mkv', behaviorHints: { videoSize: max + 1 } },
    { name: 'HdHub 2160p', url: 'https://cdn.example/uhd.mkv', behaviorHints: { videoSize: 1000000000 } },
    { name: 'HdHub 1080p', url: 'https://cdn.example/nosize.mkv', behaviorHints: { notWebReady: true } },
    { name: 'HdHub 720p', url: 'https://cdn.example/720.mkv', behaviorHints: { videoSize: max } }
  ] }));
  const body = await (await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'))).json();
  assert.equal(urls.includes(HDHUB_MOVIE_URL), true);
  assert.equal(body.streams.length, 7);
  assert.deepEqual(body.streams.slice(4).map((s) => s.title), ['HdHub . 1080p . HD', 'HdHub . 1080p . HD', 'HdHub . 720p . HD']);
  assert.equal(body.streams[4].behaviorHints.videoSize, 2974264852);
  assert.equal(body.streams[5].behaviorHints.videoSize, max);
  assert.equal(body.streams[6].behaviorHints.videoSize, max);
});

test('movie tt stream includes inline VIDEASY and NetPrime embeds after OnlyFlix miss', async () => {
  const w = await loadWorker();
  const m3u8 = 'https://moon.goldenkite.top/vd/test/index-s1080p-v1-a1.m3u8?s=abc';
  const encrypted = encryptVidy(VIDY_SEED, '969681', vidySources(m3u8));
  const urls = mockFetch((url) => {
    const vidy = mockVidy(url, VIDY_SEED, '969681', encrypted);
    if (vidy) return vidy;
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt9696810.json')) {
      return new Response(JSON.stringify({ meta: { moviedb_id: 969681, name: 'Test Movie', releaseInfo: '2024' } }), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) {
      return new Response(JSON.stringify([]), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('hdhub.thevolecitor.qzz.io/')) {
      return new Response(JSON.stringify({ streams: [] }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt9696810.json'));
  const body = await res.json();
  assert.deepEqual(body.streams.slice(0, 2).map((s) => s.name), ['NetPrime', 'NetPrime']);
  assert.deepEqual(body.streams.slice(0, 2).map((s) => s.title), ['VIDEASY . 1080p . HD', 'VIDEASY . 720p . HD']);
  assert.equal(body.streams[0].url, 'https://nuvio-flix.workers.dev/vidy/m3u8?u=' + encodeURIComponent(m3u8));
  assert.equal(body.streams[0].externalUrl, undefined);
  assert.deepEqual(body.streams.slice(2).map((s) => s.externalUrl), [
    'https://vidcore.io/movie/969681?autoplay=1',
    'https://embedmaster.link/movie/969681',
    'https://cinemaos.in/player/969681',
    'https://ythd.org/embed/movie/969681',
    'https://play.xpass.top/e/movie/969681'
  ]);
  assert.equal(urls.some((u) => u.includes('api.wecollege.net/miami/sources?') && u.includes('mediaType=movie') && u.includes('tmdbId=969681')), true);
});

test('series tt stream includes inline VIDEASY and NetPrime embeds with season/episode', async () => {
  const w = await loadWorker();
  const m3u8 = 'https://moon.goldenkite.top/vd/series/index-s1080p-v1-a1.m3u8?s=abc';
  const encrypted = encryptVidy(VIDY_SEED, '1396', vidySources(m3u8));
  const urls = mockFetch((url) => {
    const vidy = mockVidy(url, VIDY_SEED, '1396', encrypted);
    if (vidy) return vidy;
    if (url.includes('v3-cinemeta.strem.io/meta/series/tt0903747.json')) {
      return new Response(JSON.stringify({ meta: { moviedb_id: 1396, name: 'Breaking Bad', releaseInfo: '2008' } }), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/tvshows?search=')) {
      return new Response(JSON.stringify([]), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('hdhub.thevolecitor.qzz.io/')) {
      return new Response(JSON.stringify({ streams: [] }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/series/tt0903747:1:1.json'));
  const body = await res.json();
  assert.equal(body.streams[0].name, 'NetPrime');
  assert.equal(body.streams[0].url, 'https://nuvio-flix.workers.dev/vidy/m3u8?u=' + encodeURIComponent(m3u8));
  assert.deepEqual(body.streams.slice(2).map((s) => s.externalUrl), [
    'https://vidcore.io/tv/1396/1/1?autoplay=1',
    'https://embedmaster.link/tv/1396/1/1',
    'https://cinemaos.in/player/1396/1/1',
    'https://ythd.org/embed/tv/1396/1/1',
    'https://play.xpass.top/e/tv/1396/1/1'
  ]);
  assert.equal(urls.some((u) => u.includes('api.wecollege.net/miami/sources?') && u.includes('mediaType=tv') && u.includes('seasonId=1') && u.includes('episodeId=1')), true);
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

test('stream order is OnlyFlix then NetPrime then HDHub', async () => {
  const w = await loadWorker();
  mockFetch((url) => {
    if (url.includes('v3-cinemeta.strem.io/meta/movie/tt1234567.json')) {
      return new Response(JSON.stringify({ meta: { moviedb_id: 969681, name: 'Dune: Part Three', releaseInfo: '2026' } }), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('onlyflix.to/wp-json/wp/v2/posts?search=')) {
      return new Response(JSON.stringify([{ slug: 'dune-part-three', title: { rendered: 'Dune: Part Three' }, date: '2026-01-02T00:00:00' }]), { headers: { 'content-type': 'application/json' } });
    }
    if (url.includes('onlyflix.to/dune-part-three/')) {
      return new Response('<html><head><meta name="description" content="Watch online on OnlyFlix in HD 1080p." /></head><body>tt1234567</body></html>', { headers: { 'content-type': 'text/html' } });
    }
    if (url.includes('v.vpn84.xyz/tt1234567/index.m3u8')) {
      return new Response('#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:9,\nseg.m4s\n', { headers: { 'content-type': 'application/x-mpegURL' } });
    }
    if (url.includes('hdhub.thevolecitor.qzz.io/')) {
      return new Response(JSON.stringify({ streams: [{ name: 'Hub . 1080p', url: 'https://pixeldrain.dev/api/file/ABC?download', behaviorHints: { videoSize: 1000 } }] }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { headers: { 'content-type': 'application/json' } });
  });
  const res = await w.fetch(new Request('https://nuvio-flix.workers.dev/stream/movie/tt1234567.json'));
  const body = await res.json();
  const names = body.streams.map((s) => s.name);
  assert.deepEqual(names.slice(0,4), ['OnlyFlix','OnlyFlix','OnlyFlix','OnlyFlix']);
  assert.deepEqual(names.slice(4,9), ['NetPrime','NetPrime','NetPrime','NetPrime','NetPrime']);
  assert.deepEqual(names.slice(9), ['HDHub']);
});
