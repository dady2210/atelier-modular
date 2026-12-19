'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { launch, APP_URL } = require('./cdp.js');
const { getConfig } = require('../../mcp-instagram/lib/env.js');
const { createBridgeServer } = require('../../mcp-instagram/lib/bridge.js');

function startMockExternal() {
    const events = { uploads: [], destroys: [], graphPosts: [] };
    let childSeq = 0;
    let parentSeq = 0;
    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            const url = new URL(req.url, 'http://127.0.0.1');
            const send = (code, obj) => {
                res.statusCode = code;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(obj));
            };
            if (url.pathname.endsWith('/image/upload')) {
                const pub = (/name="public_id"\r\n\r\n([^\r\n]+)/.exec(raw) || [])[1] || `u${events.uploads.length + 1}`;
                const hasJpegHeader = Buffer.concat(chunks).includes(Buffer.from([0xff, 0xd8, 0xff]));
                events.uploads.push({ pub, hasJpegHeader });
                send(200, { public_id: `atelier-temp/${pub}`, secure_url: `https://res.cloudinary.com/demo/image/upload/atelier-temp/${pub}.jpg` });
                return;
            }
            if (url.pathname.endsWith('/image/destroy')) {
                const pub = (/name="public_id"\r\n\r\n([^\r\n]+)/.exec(raw) || [])[1];
                events.destroys.push({ pub });
                send(200, { result: 'ok' });
                return;
            }
            const json = raw ? JSON.parse(raw) : {};
            if (req.method === 'GET' && url.pathname === '/v22.0/17840001') {
                send(200, { id: '17840001', username: 'atelier_test', account_type: 'CREATOR' });
                return;
            }
            if (req.method === 'GET' && url.pathname === '/v22.0/17840001/content_publishing_limit') {
                send(200, { data: [{ quota_usage: 1, config: { quota_total: 100 } }] });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media') {
                events.graphPosts.push(json);
                if (json.is_carousel_item) {
                    send(200, { id: `c${++childSeq}` });
                    return;
                }
                if (json.media_type === 'CAROUSEL') {
                    send(200, { id: `p${++parentSeq}` });
                    return;
                }
                send(200, { id: 's1' });
                return;
            }
            if (req.method === 'GET' && /^\/v22\.0\/(c\d+|p\d+|s1)$/.test(url.pathname)) {
                send(200, { id: url.pathname.split('/').pop(), status_code: 'FINISHED' });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media_publish') {
                send(200, { id: `pub_${json.creation_id}` });
                return;
            }
            if (req.method === 'GET' && url.pathname.startsWith('/v22.0/pub_')) {
                const id = url.pathname.split('/').pop();
                send(200, { id, permalink: `https://www.instagram.com/p/${id}/` });
                return;
            }
            send(404, { error: { message: `Unhandled ${req.method} ${url.pathname}` } });
        });
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => {
        resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}`, events, close: () => new Promise(r => server.close(r)) });
    }));
}

(async () => {
    const mock = await startMockExternal();
    const tmpOutbox = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-ig-e2e-'));
    const cfg = getConfig({
        IG_ACCESS_TOKEN: 'IG_E2E_TOKEN',
        IG_USER_ID: '17840001',
        IG_API_VERSION: 'v22.0',
        IG_API_BASE_OVERRIDE: `${mock.baseUrl}/v22.0`,
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'ckey',
        CLOUDINARY_API_SECRET: 'csec',
        CLOUDINARY_FOLDER: 'atelier-temp',
        CLOUDINARY_AUTO_DELETE: 'true',
        CLOUDINARY_API_BASE_OVERRIDE: mock.baseUrl,
        IG_OUTBOX_DIR: tmpOutbox
    });
    const bridge = createBridgeServer({ getConfigFn: () => cfg, pollIntervalMs: 1, sleepImpl: async () => {}, outboxDir: tmpOutbox });
    await new Promise(r => bridge.listen(0, '127.0.0.1', r));
    const bridgeUrl = `http://127.0.0.1:${bridge.address().port}`;

    const b = await launch({ width: 1550, height: 950 });
    const ev = (x) => b.evaluate(x);
    const JA = async (x) => JSON.parse(await ev(`(() => { const p = (async () => JSON.stringify(await (${x})))(); (window.__cdpP ||= new Set()).add(p); p.finally(() => setTimeout(() => window.__cdpP.delete(p), 500)); return p; })()`));

    try {
        await b.goto(APP_URL);
        await b.sleep(400);

        // Preconfigurar la URL del puente efímero de prueba antes de abrir el modal
        await ev(`localStorage.setItem('atelier_ig_bridge_url', ${JSON.stringify(bridgeUrl)})`);

        // Entrar a Modo Redes (Carrusel 4:5 de 5 placas)
        await ev('enterSocial("carousel")');
        await b.sleep(250);
        assert.equal(await ev('socialActive()'), true);
        assert.equal(await ev('state.social.count'), 5);

        // Hacer clic en el botón #btn-social-instagram (verifica conexión automática con @atelier_test)
        await ev("document.getElementById('btn-social-instagram').click()");
        await b.sleep(350);
        assert.equal(await ev("!document.getElementById('instagram-modal').classList.contains('hidden')"), true);
        const connected = await JA('checkInstagramBridge()');
        assert.equal(connected, true);
        const statusText = await ev("document.getElementById('ig-bridge-status').textContent");
        assert.match(statusText, /@atelier_test/);
        assert.match(statusText, /1\/100/);

        // Verificar caption sugerido y contador
        const counterText = await ev("document.getElementById('ig-caption-counter').textContent");
        assert.match(counterText, /^\d+ \/ 2200 · \d+ hashtags$/);

        // Guardar borrador MCP desde el modal
        const draftRes = await JA('saveInstagramMcpDraft()');
        assert.ok(draftRes && draftRes.ok && draftRes.draft && draftRes.draft.slideCount === 5);

        // Desactivar Dry Run y publicar el carrusel real de 5 placas contra puente + mock
        await ev("document.getElementById('ig-dry-run').checked = false");
        const pubRes = await JA('publishInstagramFromModal()');
        assert.ok(pubRes && pubRes.ok && pubRes.mode === 'carousel' && pubRes.slideCount === 5);
        assert.equal(pubRes.permalink, 'https://www.instagram.com/p/pub_p1/');

        // Verificar resultado visible en el modal
        const resultText = await ev("document.getElementById('ig-result-box').innerHTML");
        assert.match(resultText, /pub_p1/);
        assert.match(resultText, /https:\/\/www\.instagram\.com\/p\/pub_p1\//);

        // Verificar en el mock que llegaron 5 JPEGs reales, 5 alt_text, parent children coma-separado y 5 destroys
        assert.equal(mock.events.uploads.length, 5);
        assert.ok(mock.events.uploads.every(u => u.hasJpegHeader), 'Todas las placas subidas deben ser JPEG válidos');
        assert.equal(mock.events.destroys.length, 5, 'Los 5 temporales de Cloudinary deben borrarse tras publicar');
        const childPosts = mock.events.graphPosts.filter(p => p.is_carousel_item === true);
        assert.equal(childPosts.length, 5);
        assert.ok(childPosts.every(c => typeof c.alt_text === 'string' && c.alt_text.length > 0), 'Cada hijo recibe alt_text');
        const parentPost = mock.events.graphPosts.find(p => p.media_type === 'CAROUSEL');
        assert.ok(parentPost);
        assert.equal(parentPost.children, 'c1,c2,c3,c4,c5');

        // Verificar cierre con Escape
        await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await b.sleep(100);
        assert.equal(await ev("document.getElementById('instagram-modal').classList.contains('hidden')"), true);

        // Sin errores de consola
        const errs = b.errors();
        assert.deepEqual(errs, []);
        console.log('PASS instagram-publish e2e (5 placas JPEG 1080×1350, borrador MCP, carousel children c1..c5, permalink, destroy x5, 0 errores)');
    } finally {
        await b.close();
        await new Promise(r => bridge.close(r));
        await mock.close();
        fs.rmSync(tmpOutbox, { recursive: true, force: true });
    }
})();
