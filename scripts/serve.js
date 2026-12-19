'use strict';

// Servidor estático local sin dependencias para ejecutar e instalar Atelier Modular como PWA.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf'
};

function createStaticServer() {
    return http.createServer((req, res) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
        }
        const rawUrl = (req.url || '/').split('?')[0];
        const decoded = decodeURIComponent(rawUrl === '/' ? '/Grilla.html' : rawUrl);
        const target = path.resolve(ROOT, '.' + decoded);
        if (!target.startsWith(ROOT + path.sep) && target !== ROOT) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
        }
        fs.stat(target, (err, st) => {
            if (err || !st.isFile()) {
                res.statusCode = 404;
                res.end('Not Found');
                return;
            }
            const ext = path.extname(target).toLowerCase();
            res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
            if (decoded === '/sw.js') res.setHeader('Service-Worker-Allowed', '/');
            res.setHeader('Cache-Control', 'no-cache');
            if (req.method === 'HEAD') { res.end(); return; }
            fs.createReadStream(target).pipe(res);
        });
    });
}

if (require.main === module) {
    const server = createStaticServer();
    server.listen(PORT, HOST, () => {
        console.log(`Atelier Modular (PWA) disponible en http://${HOST}:${PORT}/Grilla.html`);
    });
}

module.exports = { createStaticServer, ROOT };
