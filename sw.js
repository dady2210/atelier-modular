// Service Worker de Atelier Modular (offline-first).
// Precachea el app shell local y almacena en caché los recursos CDN/fuentes visitados.
const CACHE_NAME = 'atelier-modular-v19';

const APP_SHELL = [
    './Grilla.html',
    './manifest.webmanifest',
    './css/styles.css',
    './icons/icon.svg',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './js/lib/text.js',
    './js/lib/richtext.js',
    './js/lib/storage.js',
    './js/lib/svg-export.js',
    './js/lib/svg-library.js',
    './js/lib/fonts.js',
    './js/lib/imagematch.js',
    './js/lib/photosearch.js',
    './js/lib/project.js',
    './js/lib/image.js',
    './js/lib/quality.js',
    './js/lib/pdf-utils.js',
    './js/lib/zine.js',
    './js/lib/magazine.js',
    './js/lib/social.js',
    './js/lib/infographic.js',
    './js/lib/instagram-client.js',
    './js/lib/brockmann.js',
    './js/lib/layoutgen.js',
    './js/lib/aitext.js',
    './js/lib/zip.js',
    './js/lib/qr.js',
    './js/lib/gif.js',
    './js/lib/chameleon.js',
    './js/lib/riso.js',
    './js/lib/overprint.js',
    './js/lib/studio3d.js',
    './js/lib/sequencer.js',
    './js/lib/design-spec.js',
    './js/lib/narrative-continuity.js',
    './js/lib/text-fit.js',
    './js/lib/composition-engine.js',
    './js/lib/quality-reviewer.js',
    './js/lib/publication-integrity.js',
    './js/lib/ai-reply.js',
    './js/lib/feed.js',
    './js/lib/visual-research.js',
    './js/lib/art-director.js',
    './js/data/themes.js',
    './js/data/layouts.js',
    './js/data/image-bank.js',
    './js/data/images/architecture.js',
    './js/data/images/art.js',
    './js/data/images/fashion.js',
    './js/data/images/music.js',
    './js/data/images/technology.js',
    './js/state.js',
    './js/projects.js',
    './js/palettes.js',
    './js/images.js',
    './js/media.js',
    './js/zine.js',
    './js/magazine.js',
    './js/social.js',
    './js/infographic.js',
    './js/instagram.js',
    './js/aitext.js',
    './js/art-direction.js',
    './js/feed-source.js',
    './js/favorites.js',
    './js/compare.js',
    './js/pages.js',
    './js/stage.js',
    './js/quality.js',
    './js/typography.js',
    './js/render.js',
    './js/actions.js',
    './js/layout-edit.js',
    './js/export.js',
    './js/svg-export.js',
    './js/pdf.js',
    './js/pdf-layers.js',
    './js/report.js',
    './js/autofix.js',
    './js/generator.js',
    './js/export-check.js',
    './js/presentation.js',
    './js/chameleon.js',
    './js/riso.js',
    './js/overprint.js',
    './js/studio3d.js',
    './js/sequencer.js',
    './js/fonts.js',
    './js/svg-picker.js',
    './js/shortcuts.js',
    './js/pwa.js',
    './js/main.js'
];

const CACHEABLE_HOSTS = new Set([
    'cdn.tailwindcss.com',
    'cdn.jsdelivr.net',
    'cdnjs.cloudflare.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com'
]);

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(APP_SHELL))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    let url;
    try { url = new URL(req.url); } catch (e) { return; }

    // Excluir APIs dinámicas (Instagram bridge, Graph API, Cloudinary, Wikipedia, Iconify)
    if (url.port === '3789' || /graph\.facebook\.com|cloudinary\.com|wikipedia\.org|wikimedia\.org|iconify\.design/i.test(url.hostname)) {
        return;
    }

    const sameOrigin = url.origin === self.location.origin;
    const isStaticCdn = CACHEABLE_HOSTS.has(url.hostname);
    if (!sameOrigin && !isStaticCdn) return;

    // App shell y CDNs: cache-first con actualización en segundo plano (stale-while-revalidate)
    // Evitar devolver respuestas opacas (no-cors) a peticiones cors (ej. getEmbeddedFontCss sobre Google Fonts).
    event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
            cache.match(req).then((cached) => {
                const usableCached = (cached && !(req.mode === 'cors' && cached.type === 'opaque')) ? cached : null;
                const doFetch = () => {
                    if (isStaticCdn && req.mode === 'no-cors') {
                        return fetch(req.url, { mode: 'cors', credentials: 'omit' }).catch(() => fetch(req));
                    }
                    return fetch(req);
                };
                const netPromise = doFetch().then((res) => {
                    if (res && res.ok && res.type !== 'opaque') {
                        cache.put(req, res.clone());
                    }
                    return res;
                }).catch(() => usableCached || (isStaticCdn ? new Response('', { status: 503, statusText: 'Offline' }) : Response.error()));
                return usableCached || netPromise;
            })
        )
    );
});
