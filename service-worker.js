const CACHE_NAME = 'modelo-transporte-udm-v2';
const ARCHIVOS_CACHE = [
    './',
    './index.html',
    './styles.css',
    './script.js',
    './manifest.json',
    './icon-192.png',
    './icon-512.png'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(ARCHIVOS_CACHE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys => {
            return Promise.all(
                keys.filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            );
        }).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    event.respondWith(
        caches.match(event.request)
            .then(respuestaCache => {
                return respuestaCache || fetch(event.request).then(respuestaRed => {
                    return caches.open(CACHE_NAME).then(cache => {
                        if (event.request.method === 'GET' && event.request.url.startsWith('http')) {
                            cache.put(event.request, respuestaRed.clone());
                        }
                        return respuestaRed;
                    });
                });
            })
            .catch(() => {
                if (event.request.mode === 'navigate') {
                    return caches.match('./index.html');
                }
            })
    );
});   