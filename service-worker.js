const CACHE_NAME = 'modelo-transporte-udm-v5';
const ARCHIVOS_CACHE = [
    './',
    './index.html',
    './styles.css',
    './script.js',
    './manifest.json'
];

// Genera un archivo PNG real en binario puro (sin depender de imágenes externas)
function crearPNGSolido(ancho, alto, r, g, b) {
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[n] = c;
    }
    function crc32(buf) {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    }
    function chunk(type, data) {
        const len = new Uint8Array(4);
        new DataView(len.buffer).setUint32(0, data.length);
        const typeBytes = new TextEncoder().encode(type);
        const body = new Uint8Array(typeBytes.length + data.length);
        body.set(typeBytes, 0);
        body.set(data, typeBytes.length);
        const crc = new Uint8Array(4);
        new DataView(crc.buffer).setUint32(0, crc32(body));
        const out = new Uint8Array(len.length + body.length + crc.length);
        out.set(len, 0);
        out.set(body, 4);
        out.set(crc, 4 + body.length);
        return out;
    }

    // Firma PNG + IHDR
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = new Uint8Array(13);
    const dv = new DataView(ihdr.buffer);
    dv.setUint32(0, ancho);
    dv.setUint32(4, alto);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB

    // Datos de imagen sin comprimir (blocks zlib deflate store)
    const rowSize = 1 + ancho * 3;
    const raw = new Uint8Array(rowSize * alto);
    for (let y = 0; y < alto; y++) {
        const offset = y * rowSize;
        raw[offset] = 0; // filtro None
        // Dibujar marco y cuadrícula blanca sobre fondo verde (#145342)
        const margin = Math.floor(ancho * 0.18);
        const stroke = Math.max(4, Math.floor(ancho * 0.045));
        const g1 = Math.floor(ancho * 0.39);
        const g2 = Math.floor(ancho * 0.61);

        for (let x = 0; x < ancho; x++) {
            const px = offset + 1 + x * 3;
            const enCaja = x >= margin && x <= ancho - margin && y >= margin && y <= alto - margin;
            const enBorde = enCaja && (
                x < margin + stroke || x > ancho - margin - stroke ||
                y < margin + stroke || y > alto - margin - stroke ||
                Math.abs(x - g1) < stroke / 2 || Math.abs(x - g2) < stroke / 2 ||
                Math.abs(y - g1) < stroke / 2 || Math.abs(y - g2) < stroke / 2
            );
            if (enBorde) {
                raw[px] = 255; raw[px + 1] = 255; raw[px + 2] = 255;
            } else {
                raw[px] = r; raw[px + 1] = g; raw[px + 2] = b;
            }
        }
    }

    // Empaquetado zlib sin compresión (bloques de máximo 65535 bytes)
    const maxBlock = 65535;
    const numBlocks = Math.ceil(raw.length / maxBlock);
    const zlibLen = 2 + raw.length + numBlocks * 5 + 4;
    const zlib = new Uint8Array(zlibLen);
    zlib[0] = 0x78; zlib[1] = 0x01;
    let pos = 2, srcPos = 0, s1 = 1, s2 = 0;

    for (let i = 0; i < raw.length; i++) {
        s1 = (s1 + raw[i]) % 65521;
        s2 = (s2 + s1) % 65521;
    }

    while (srcPos < raw.length) {
        const len = Math.min(maxBlock, raw.length - srcPos);
        const isLast = (srcPos + len === raw.length) ? 1 : 0;
        zlib[pos++] = isLast;
        zlib[pos++] = len & 0xff;
        zlib[pos++] = (len >>> 8) & 0xff;
        zlib[pos++] = (~len) & 0xff;
        zlib[pos++] = ((~len) >>> 8) & 0xff;
        zlib.set(raw.subarray(srcPos, srcPos + len), pos);
        pos += len;
        srcPos += len;
    }
    new DataView(zlib.buffer).setUint32(pos, ((s2 << 16) | s1) >>> 0);

    const ihdrChunk = chunk('IHDR', ihdr);
    const idatChunk = chunk('IDAT', zlib);
    const iendChunk = chunk('IEND', new Uint8Array(0));

    const png = new Uint8Array(sig.length + ihdrChunk.length + idatChunk.length + iendChunk.length);
    let p = 0;
    png.set(sig, p); p += sig.length;
    png.set(ihdrChunk, p); p += ihdrChunk.length;
    png.set(idatChunk, p); p += idatChunk.length;
    png.set(iendChunk, p);
    return png;
}

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async cache => {
            await cache.addAll(ARCHIVOS_CACHE);
            // Guardar los íconos PNG generados en caché dentro del mismo dominio
            const png192 = crearPNGSolido(192, 192, 20, 83, 66);
            const png512 = crearPNGSolido(512, 512, 20, 83, 66);
            await cache.put('./icon-192.png', new Response(png192, { headers: { 'Content-Type': 'image/png' } }));
            await cache.put('./icon-512.png', new Response(png512, { headers: { 'Content-Type': 'image/png' } }));
        }).then(() => self.skipWaiting())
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
    const url = new URL(event.request.url);
    if (url.pathname.endsWith('/icon-192.png')) {
        event.respondWith(
            caches.match('./icon-192.png').then(res => res || new Response(crearPNGSolido(192, 192, 20, 83, 66), { headers: { 'Content-Type': 'image/png' } }))
        );
        return;
    }
    if (url.pathname.endsWith('/icon-512.png')) {
        event.respondWith(
            caches.match('./icon-512.png').then(res => res || new Response(crearPNGSolido(512, 512, 20, 83, 66), { headers: { 'Content-Type': 'image/png' } }))
        );
        return;
    }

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