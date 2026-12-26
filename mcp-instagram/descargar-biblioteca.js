'use strict';
// Descarga las publicaciones propias (API oficial, solo lectura) a una biblioteca de imágenes local.
// Uso: node mcp-instagram/descargar-biblioteca.js [--cantidad 60] [--destino D:/TIPOGRAFIA/biblioteca-kron]

const fs = require('node:fs');
const path = require('node:path');
const { loadEnvFile, getConfig } = require('./lib/env.js');
const { listMedia } = require('./lib/instagram.js');

const MAX_BYTES = 12 * 1024 * 1024;

function arg(nombre, porDefecto) {
    const i = process.argv.indexOf('--' + nombre);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

function esHttps(u) {
    try { return new URL(u).protocol === 'https:'; } catch { return false; }
}

async function bajar(url, archivo) {
    if (!esHttps(url)) throw new Error('URL no HTTPS');
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error('archivo demasiado grande');
    fs.writeFileSync(archivo, buf);
    return buf.length;
}

async function main() {
    loadEnvFile();
    const cfg = getConfig();
    const cantidad = Math.max(1, Math.min(300, parseInt(arg('cantidad', '60'), 10) || 60));
    const destino = path.resolve(arg('destino', path.join(__dirname, '..', 'biblioteca-kron')));
    fs.mkdirSync(destino, { recursive: true });

    const posts = await listMedia(cfg, { limit: cantidad });
    const indice = [];
    let descargadas = 0, fallidas = 0;
    for (const p of posts) {
        const fecha = (p.timestamp || '').slice(0, 10);
        const hijos = Array.isArray(p.children && p.children.data) ? p.children.data.slice(0, 10) : [];
        const fuentes = hijos.length ? hijos : [p];
        const archivos = [];
        for (let i = 0; i < fuentes.length; i++) {
            const f = fuentes[i];
            const url = f.media_type === 'VIDEO' ? (f.thumbnail_url || '') : (f.media_url || '');
            if (!url) continue;
            const nombre = `${fecha}_${p.id}_${String(i + 1).padStart(2, '0')}.jpg`;
            const ruta = path.join(destino, nombre);
            try {
                if (!fs.existsSync(ruta)) await bajar(url, ruta);
                archivos.push(nombre);
                descargadas++;
            } catch (e) {
                fallidas++;
                console.error('No se pudo bajar', nombre, '-', e.message);
            }
        }
        indice.push({
            id: p.id, fecha, tipo: p.media_type, permalink: p.permalink,
            texto: p.caption || '', likes: p.like_count ?? null, comentarios: p.comments_count ?? null,
            archivos
        });
    }
    fs.writeFileSync(path.join(destino, 'indice.json'), JSON.stringify(indice, null, 2));
    console.log(JSON.stringify({ publicaciones: posts.length, imagenes: descargadas, fallidas, destino }));
}

main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
