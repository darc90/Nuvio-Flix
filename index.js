const { addonBuilder, serveHTTP } = require('stremio-addon-sdk');
// Node 18+ global fetch; Render runs Node 20+

const builder = new addonBuilder({
    id: 'org.nuvioflix',
    version: '1.0.0',
    name: 'Nuvio Flix',
    description: 'Custom Stremio addon for extended content and quality streams',
    resources: ['catalog', 'stream'],
    types: ['movie', 'series'],
    idPrefixes: ['tt', 'tmdb']
});

// ----------------------------------------------------
// Catalog handler – list movies from onlyflix.to WP API
// ----------------------------------------------------
builder.defineCatalogHandler(async ({ type, id, extra }) => {
    // Stremio passes a catalog id; only treat it as a query when it isn't a built-in id.
    const isQuery = !['top', 'movie', 'series', 'video'].includes(id || '');
    const query = isQuery ? `search=${encodeURIComponent(id)}` : '';
    const url = `https://onlyflix.to/wp-json/wp/v2/posts?${query}&per_page=20&_embed=true`;
    const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const posts = await resp.json();

    const metas = posts.map(p => ({
        id: p.slug,
        title: p.title.rendered,
        year: p.meta?.['release-year'] || p.date?.slice(0, 4),
        quality: p.quality || null,
        // poster omitted for brevity – can be fetched from og:image per title if needed
    }));

    return { metas };
});

// ----------------------------------------------------
// Stream handler – build 4 streams per title
// ----------------------------------------------------
builder.defineStreamHandler(async ({ type, id }) => {
    const slug = id;                     // e.g. "dune-part-three"
    if (!slug) return { streams: [] };

    // Fetch the detail page (static HTML) to get the IMDb ID
    const page = await fetch(`https://onlyflix.to/${slug}/`, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' }
    }).then(r => r.text());

    // Extract the IMDb tt ID from the page
    const ttIdMatch = page.match(/tt\d{7,8}/);
    const ttId = ttIdMatch ? ttIdMatch[0] : null;

    // Build the four server streams using stable URL patterns
    const servers = [
        {
            name: 'Server 1',
            title: 'Direct HLS',
            url: ttId ? `https://v.vpn84.xyz/${ttId}/index.m3u8` : null,
            behaviorHints: { notWebReady: false }
        },
        {
            name: 'Server 2',
            title: 'CDN M',
            url: ttId ? `https://share.cdnm.ink/embed/imdb/${ttId}` : null,
            behaviorHints: { notWebReady: true }
        },
        {
            name: 'Server 3',
            title: 'Non‑Tongo',
            url: ttId ? `https://sv2.nontongo.stream/soap/movie/${ttId}` : null,
            behaviorHints: { notWebReady: true }
        },
        {
            name: 'Server 4',
            title: 'VidFast',
            url: ttId ? `https://vidfast.vc/movie/${ttId}` : null,
            behaviorHints: { notWebReady: true }
        }
    ].filter(s => s.url);   // remove any null entries (title not found)

    return { streams: servers };
});

// ----------------------------------------------------
// Start the HTTP server (Render passes PORT env var)
// ----------------------------------------------------
serveHTTP(builder.getInterface(), { port: process.env.PORT || 7000 });