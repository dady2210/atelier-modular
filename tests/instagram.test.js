'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const igClient = require('../js/lib/instagram-client.js');
const { parseEnvText, getConfig, summarizeConfig } = require('../mcp-instagram/lib/env.js');
const {
    MAX_IG_IMAGE_BYTES,
    assertValidJpegBuffer,
    decodeDataUrlToJpegBuffer,
    signCloudinaryParams,
    uploadToCloudinary,
    destroyFromCloudinary,
    uploadToImgBB
} = require('../mcp-instagram/lib/hosting.js');
const {
    resolveApiBase,
    validatePublishPayload,
    publishToInstagram,
    verifyInstagramAccount
} = require('../mcp-instagram/lib/instagram.js');
const { sanitizeDraftId, saveDraft, listDrafts, loadDraft } = require('../mcp-instagram/lib/drafts.js');
const { createBridgeServer, isAllowedOrigin } = require('../mcp-instagram/lib/bridge.js');
const { MCP_TOOLS } = require('../mcp-instagram/lib/mcp-protocol.js');

// JPEG mínimo válido con magic bytes FF D8 FF E0
function makeFakeJpeg(tag = 'slide') {
    const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const body = Buffer.from(`TEST-${tag}`, 'utf8');
    const eoi = Buffer.from([0xff, 0xd9]);
    return Buffer.concat([header, body, eoi]);
}

function makeJpegDataUrl(tag = 'slide') {
    return `data:image/jpeg;base64,${makeFakeJpeg(tag).toString('base64')}`;
}

function makeTempDir(prefix = 'atelier-ig-test-') {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function startMockExternalServer() {
    const events = {
        graphCalls: [],
        cloudinaryUploads: [],
        cloudinaryDestroys: [],
        imgbbUploads: []
    };
    const statusPollCounts = new Map();
    let childSeq = 0;
    let parentSeq = 0;
    let storySeq = 0;

    const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', c => chunks.push(c));
        req.on('end', () => {
            const rawBody = Buffer.concat(chunks).toString('utf8');
            const url = new URL(req.url, 'http://127.0.0.1');

            const send = (code, obj) => {
                const payload = JSON.stringify(obj);
                res.statusCode = code;
                res.setHeader('Content-Type', 'application/json');
                res.end(payload);
            };

            // Mock Cloudinary
            if (url.pathname.endsWith('/image/upload')) {
                const pubMatch = /name="public_id"\r\n\r\n([^\r\n]+)/.exec(rawBody);
                const sigMatch = /name="signature"\r\n\r\n([^\r\n]+)/.exec(rawBody);
                const folderMatch = /name="folder"\r\n\r\n([^\r\n]+)/.exec(rawBody);
                const pub = pubMatch ? pubMatch[1] : `img-${events.cloudinaryUploads.length + 1}`;
                const fullPub = folderMatch ? `${folderMatch[1]}/${pub}` : pub;
                events.cloudinaryUploads.push({ publicId: fullPub, signature: sigMatch && sigMatch[1], rawLen: rawBody.length });
                send(200, { public_id: fullPub, secure_url: `https://res.cloudinary.com/demo/image/upload/${fullPub}.jpg` });
                return;
            }
            if (url.pathname.endsWith('/image/destroy')) {
                const pubMatch = /name="public_id"\r\n\r\n([^\r\n]+)/.exec(rawBody);
                events.cloudinaryDestroys.push({ publicId: pubMatch && pubMatch[1] });
                send(200, { result: 'ok' });
                return;
            }
            // Mock ImgBB
            if (url.pathname === '/1/upload') {
                events.imgbbUploads.push({
                    key: url.searchParams.get('key'),
                    expiration: url.searchParams.get('expiration')
                });
                send(200, {
                    success: true,
                    data: {
                        url: `https://i.ibb.co/demo/img-${events.imgbbUploads.length}.jpg`,
                        delete_url: 'https://ibb.co/delete/demo'
                    }
                });
                return;
            }

            // Mock Graph API
            let json = {};
            try { json = rawBody ? JSON.parse(rawBody) : {}; } catch { json = {}; }
            events.graphCalls.push({
                method: req.method,
                path: url.pathname,
                search: url.search,
                auth: req.headers.authorization || '',
                body: json
            });

            if (req.method === 'GET' && url.pathname === '/v22.0/17840001') {
                send(200, { id: '17840001', username: 'atelier_test', name: 'Atelier Test', account_type: 'CREATOR', media_count: 12 });
                return;
            }
            if (req.method === 'GET' && url.pathname === '/v22.0/17840001/content_publishing_limit') {
                send(200, { data: [{ quota_usage: 3, config: { quota_total: 100 } }] });
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media') {
                if (json.is_carousel_item === true) {
                    const id = `c${++childSeq}`;
                    send(200, { id });
                    return;
                }
                if (json.media_type === 'CAROUSEL') {
                    const id = `p${++parentSeq}`;
                    send(200, { id });
                    return;
                }
                if (json.media_type === 'STORIES') {
                    const id = `st${++storySeq}`;
                    send(200, { id });
                    return;
                }
                send(200, { id: 'single1' });
                return;
            }
            if (req.method === 'GET' && /^\/v22\.0\/(c\d+|p\d+|st\d+|single1)$/.test(url.pathname)) {
                const cid = url.pathname.split('/').pop();
                const seen = (statusPollCounts.get(cid) || 0) + 1;
                statusPollCounts.set(cid, seen);
                // Primera consulta de c1 devuelve IN_PROGRESS para probar el polling real
                if (cid === 'c1' && seen === 1) {
                    send(200, { id: cid, status_code: 'IN_PROGRESS' });
                } else {
                    send(200, { id: cid, status_code: 'FINISHED' });
                }
                return;
            }
            if (req.method === 'POST' && url.pathname === '/v22.0/17840001/media_publish') {
                const creation = json.creation_id;
                send(200, { id: `pub_${creation}` });
                return;
            }
            if (req.method === 'GET' && url.pathname.startsWith('/v22.0/pub_')) {
                const pid = url.pathname.split('/').pop();
                send(200, { id: pid, permalink: `https://www.instagram.com/p/${pid}/`, timestamp: '2026-12-18T22:00:00+0000' });
                return;
            }

            send(404, { error: { message: `Unhandled mock route: ${req.method} ${url.pathname}` } });
        });
    });

    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({
                server,
                baseUrl: `http://127.0.0.1:${addr.port}`,
                events,
                close: () => new Promise(r => server.close(r))
            });
        });
    });
}

// ---- 1. js/lib/instagram-client.js --------------------------------------------------------------------
test('instagram-client: normalizeBridgeUrl solo permite loopback', () => {
    assert.equal(igClient.normalizeBridgeUrl(''), 'http://127.0.0.1:3847');
    assert.equal(igClient.normalizeBridgeUrl('http://127.0.0.1:4000/'), 'http://127.0.0.1:4000');
    assert.equal(igClient.normalizeBridgeUrl('http://localhost:3847'), 'http://localhost:3847');
    assert.throws(() => igClient.normalizeBridgeUrl('https://evil.example.com'), /local/i);
    assert.throws(() => igClient.normalizeBridgeUrl('http://192.168.1.5:3847'), /local/i);
    assert.throws(() => igClient.normalizeBridgeUrl('http://127.0.0.1:99999'), /puerto/i);
});

test('instagram-client: modo, caption sugerido, alt_text y validaciones', () => {
    assert.equal(igClient.resolveInstagramPublishMode('carousel', 5), 'carousel');
    assert.equal(igClient.resolveInstagramPublishMode('carousel', 1), 'single');
    assert.equal(igClient.resolveInstagramPublishMode('story_single', 1), 'story');
    assert.equal(igClient.resolveInstagramPublishMode('story_series', 4), 'story');
    assert.equal(igClient.resolveInstagramPublishMode('reel', 3), 'story');

    const cap = igClient.buildSuggestedCaption({
        slides: [
            { modules: { headline: { text: 'La retícula suiza' }, deck: { text: 'Orden y ritmo visual.' } } },
            { modules: { quote: { text: 'Guardá este post para tu próximo proyecto.' } } }
        ],
        themeName: 'Arquitectura',
        kind: 'carousel',
        continuous: true
    });
    assert.match(cap, /La retícula suiza/);
    assert.match(cap, /pliego editorial continuo/i);
    assert.match(cap, /#arquitectura/);
    assert.match(cap, /#ateliermodular/);

    const alt = igClient.buildSlideAltText({ headline: { text: 'Portada' }, deck: { text: 'Bajada' } }, 0, 5);
    assert.equal(alt, 'Placa 1 de 5: Portada — Bajada');

    assert.equal(igClient.validateInstagramCaption(cap).ok, true);
    assert.equal(igClient.validateInstagramCaption('x'.repeat(2201)).ok, false);
    const manyTags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' ');
    assert.equal(igClient.validateInstagramCaption(manyTags).ok, false);
});

// ---- 2. mcp-instagram/lib/env.js ----------------------------------------------------------------------
test('env: parseEnvText, auto-host IG vs EAA y summarizeConfig sin filtrar secretos', () => {
    const parsed = parseEnvText(`
# comentario
export IG_ACCESS_TOKEN="IGTESTSECRET12345"
IG_USER_ID='17840001'
IMGBB_API_KEY=imgbb_secret_key # comentario inline
`);
    assert.equal(parsed.IG_ACCESS_TOKEN, 'IGTESTSECRET12345');
    assert.equal(parsed.IG_USER_ID, '17840001');
    assert.equal(parsed.IMGBB_API_KEY, 'imgbb_secret_key');

    const cfgIg = getConfig(parsed);
    assert.equal(cfgIg.igApiHost, 'instagram');
    assert.equal(cfgIg.mediaHost, 'imgbb');
    assert.equal(resolveApiBase(cfgIg), 'https://graph.instagram.com/v22.0');

    const summary = summarizeConfig(cfgIg);
    assert.equal(summary.readyToPublish, true);
    assert.equal(JSON.stringify(summary).includes('IGTESTSECRET12345'), false);
    assert.equal(JSON.stringify(summary).includes('imgbb_secret_key'), false);

    const cfgFb = getConfig({ IG_ACCESS_TOKEN: 'EAATOKEN', IG_USER_ID: '123' });
    assert.equal(cfgFb.igApiHost, 'facebook');
    assert.equal(resolveApiBase(cfgFb), 'https://graph.facebook.com/v22.0');
    assert.equal(summarizeConfig(cfgFb).readyToPublish, false);
});

// ---- 3. mcp-instagram/lib/hosting.js ------------------------------------------------------------------
test('hosting: validación JPEG, firma SHA-1 exacta Cloudinary y mocks Cloudinary/ImgBB', async () => {
    const jpg = makeFakeJpeg('cover');
    assert.equal(assertValidJpegBuffer(jpg), jpg);
    assert.throws(() => assertValidJpegBuffer(Buffer.from('not-a-jpeg')), /JPEG/i);
    assert.throws(() => assertValidJpegBuffer(Buffer.alloc(MAX_IG_IMAGE_BYTES + 1)), /8 MB/);
    assert.throws(() => decodeDataUrlToJpegBuffer('data:image/png;base64,iVBORw0KGgo='), /jpeg/i);
    assert.ok(decodeDataUrlToJpegBuffer(makeJpegDataUrl('ok')).length > 10);

    // Verificar firma SHA-1 exacta de Cloudinary
    const params = { timestamp: '1700000000', public_id: 'slide-1', folder: 'atelier', file: 'ignored', api_key: 'ignored' };
    const expectedSig = crypto.createHash('sha1').update('folder=atelier&public_id=slide-1&timestamp=1700000000MY_SECRET').digest('hex');
    assert.equal(signCloudinaryParams(params, 'MY_SECRET'), expectedSig);

    const mock = await startMockExternalServer();
    try {
        const cfgCl = getConfig({
            MEDIA_HOST: 'cloudinary',
            CLOUDINARY_CLOUD_NAME: 'demo',
            CLOUDINARY_API_KEY: 'ckey',
            CLOUDINARY_API_SECRET: 'MY_SECRET',
            CLOUDINARY_FOLDER: 'atelier-temp',
            CLOUDINARY_API_BASE_OVERRIDE: mock.baseUrl
        });
        const up = await uploadToCloudinary(jpg, '01-hook.jpg', cfgCl, { nowSec: () => 1700000000 });
        assert.equal(up.provider, 'cloudinary');
        assert.match(up.url, /^https:\/\/res\.cloudinary\.com\/demo\//);
        await destroyFromCloudinary(up.publicId, cfgCl, { nowSec: () => 1700000001 });
        assert.equal(mock.events.cloudinaryUploads.length, 1);
        assert.equal(mock.events.cloudinaryDestroys.length, 1);

        const cfgIb = getConfig({
            MEDIA_HOST: 'imgbb',
            IMGBB_API_KEY: 'ibkey',
            IMGBB_EXPIRATION: '300',
            IMGBB_API_BASE_OVERRIDE: mock.baseUrl
        });
        const ibUp = await uploadToImgBB(jpg, '01-hook.jpg', cfgIb);
        assert.equal(ibUp.provider, 'imgbb');
        assert.equal(ibUp.expiresIn, 300);
        assert.equal(mock.events.imgbbUploads[0].expiration, '300');
    } finally {
        await mock.close();
    }
});

// ---- 4. mcp-instagram/lib/instagram.js ----------------------------------------------------------------
test('instagram: carrusel 3 placas (Bearer, alt_text, polling, children coma-separado, permalink, destroy)', async () => {
    const mock = await startMockExternalServer();
    try {
        const cfg = getConfig({
            IG_ACCESS_TOKEN: 'IG_TEST_TOKEN_SECRET',
            IG_USER_ID: '17840001',
            IG_API_VERSION: 'v22.0',
            IG_API_BASE_OVERRIDE: `${mock.baseUrl}/v22.0`,
            CLOUDINARY_CLOUD_NAME: 'demo',
            CLOUDINARY_API_KEY: 'ckey',
            CLOUDINARY_API_SECRET: 'csec',
            CLOUDINARY_FOLDER: 'atelier-temp',
            CLOUDINARY_AUTO_DELETE: 'true',
            CLOUDINARY_API_BASE_OVERRIDE: mock.baseUrl
        });

        const slides = [
            { name: '01-hook.jpg', altText: 'Placa 1', buffer: makeFakeJpeg('1') },
            { name: '02-mid.jpg', altText: 'Placa 2', buffer: makeFakeJpeg('2') },
            { name: '03-cta.jpg', altText: 'Placa 3', buffer: makeFakeJpeg('3') }
        ];

        const res = await publishToInstagram({
            slides,
            caption: 'Prueba carrusel editorial #ateliermodular',
            mode: 'carousel',
            cfg,
            pollIntervalMs: 1,
            sleepImpl: async () => {}
        });

        assert.equal(res.ok, true);
        assert.equal(res.mode, 'carousel');
        assert.equal(res.slideCount, 3);
        assert.deepEqual(res.childIds, ['c1', 'c2', 'c3']);
        assert.equal(res.containerId, 'p1');
        assert.equal(res.postId, 'pub_p1');
        assert.equal(res.permalink, 'https://www.instagram.com/p/pub_p1/');
        assert.equal(res.cleanedPublicIds.length, 3);
        assert.equal(res.cleanupWarnings.length, 0);
        assert.equal(mock.events.cloudinaryUploads.length, 3);
        assert.equal(mock.events.cloudinaryDestroys.length, 3);

        // Todos los llamados a Graph API usan Authorization: Bearer
        for (const call of mock.events.graphCalls) {
            assert.equal(call.auth, 'Bearer IG_TEST_TOKEN_SECRET');
        }

        const childPosts = mock.events.graphCalls.filter(c => c.method === 'POST' && c.body.is_carousel_item === true);
        assert.equal(childPosts.length, 3);
        assert.equal(childPosts[0].body.alt_text, 'Placa 1');
        assert.equal(childPosts[2].body.alt_text, 'Placa 3');

        const parentPost = mock.events.graphCalls.find(c => c.method === 'POST' && c.body.media_type === 'CAROUSEL');
        assert.ok(parentPost);
        assert.equal(typeof parentPost.body.children, 'string', 'children debe ser string separado por comas, no array');
        assert.equal(parentPost.body.children, 'c1,c2,c3');
        assert.equal(parentPost.body.caption, 'Prueba carrusel editorial #ateliermodular');

        // Single + Stories + Dry Run
        const dry = await publishToInstagram({
            slides,
            caption: 'Dry run',
            mode: 'carousel',
            dryRun: true,
            cfg
        });
        assert.equal(dry.ok, true);
        assert.equal(dry.dryRun, true);
        assert.equal(mock.events.cloudinaryUploads.length, 3, 'dryRun no debe subir nada');

        const singleRes = await publishToInstagram({
            slides: [slides[0]],
            caption: 'Post simple',
            mode: 'single',
            cfg,
            pollIntervalMs: 1,
            sleepImpl: async () => {}
        });
        assert.equal(singleRes.mode, 'single');
        assert.equal(singleRes.postId, 'pub_single1');

        const storyRes = await publishToInstagram({
            slides: [slides[0], slides[1]],
            mode: 'story',
            cfg,
            pollIntervalMs: 1,
            sleepImpl: async () => {}
        });
        assert.equal(storyRes.mode, 'story');
        assert.deepEqual(storyRes.postIds, ['pub_st1', 'pub_st2']);

        const acct = await verifyInstagramAccount(cfg);
        assert.equal(acct.ok, true);
        assert.equal(acct.account.username, 'atelier_test');
        assert.deepEqual(acct.quota, { usage: 3, total: 100 });
    } finally {
        await mock.close();
    }
});

test('instagram: errores de validación', () => {
    const oneSlide = [{ buffer: makeFakeJpeg('1') }];
    const eleven = Array.from({ length: 11 }, (_, i) => ({ buffer: makeFakeJpeg(String(i)) }));
    assert.throws(() => validatePublishPayload({ slides: oneSlide, mode: 'carousel' }), /entre 2 y 10/);
    assert.throws(() => validatePublishPayload({ slides: eleven, mode: 'carousel' }), /entre 2 y 10/);
    assert.throws(() => validatePublishPayload({ slides: oneSlide, caption: 'a'.repeat(2201), mode: 'single' }), /2200/);
});

// ---- 5. mcp-instagram/lib/drafts.js -------------------------------------------------------------------
test('drafts: guardar, listar, cargar latest y bloquear path traversal', () => {
    const tmp = makeTempDir();
    try {
        assert.throws(() => sanitizeDraftId('../etc/passwd'), /inválido/i);
        assert.throws(() => sanitizeDraftId('a/b'), /inválido/i);

        const saved = saveDraft(tmp, {
            mode: 'carousel',
            title: 'Retícula Suiza 2026',
            caption: 'Copy de prueba',
            slides: [
                { name: '01-hook.jpg', altText: 'Alt 1', buffer: makeFakeJpeg('d1') },
                { name: '02-cta.jpg', altText: 'Alt 2', buffer: makeFakeJpeg('d2') }
            ]
        });
        assert.equal(saved.slideCount, 2);
        const list = listDrafts(tmp);
        assert.equal(list.length, 1);
        assert.equal(list[0].id, saved.id);

        const loaded = loadDraft(tmp, 'latest');
        assert.equal(loaded.id, saved.id);
        assert.equal(loaded.slides.length, 2);
        assert.equal(loaded.slides[0].altText, 'Alt 1');
        assert.throws(() => loadDraft(tmp, '../hack'), /inválido/i);
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

// ---- 6. mcp-instagram/lib/bridge.js -------------------------------------------------------------------
test('bridge: CORS seguro (null / localhost ok, externo 403), /health, /drafts y /publish', async () => {
    assert.equal(isAllowedOrigin('null'), true);
    assert.equal(isAllowedOrigin('http://127.0.0.1:3847'), true);
    assert.equal(isAllowedOrigin('http://localhost:8080'), true);
    assert.equal(isAllowedOrigin('https://evil.example'), false);

    const mock = await startMockExternalServer();
    const tmp = makeTempDir();
    const cfg = getConfig({
        IG_ACCESS_TOKEN: 'IG_BRIDGE_TOKEN',
        IG_USER_ID: '17840001',
        IG_API_VERSION: 'v22.0',
        IG_API_BASE_OVERRIDE: `${mock.baseUrl}/v22.0`,
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'ckey',
        CLOUDINARY_API_SECRET: 'csec',
        CLOUDINARY_API_BASE_OVERRIDE: mock.baseUrl,
        IG_OUTBOX_DIR: tmp
    });
    const bridge = createBridgeServer({ getConfigFn: () => cfg, pollIntervalMs: 1, sleepImpl: async () => {}, outboxDir: tmp });
    await new Promise(r => bridge.listen(0, '127.0.0.1', r));
    const bridgeUrl = `http://127.0.0.1:${bridge.address().port}`;

    try {
        const forbidden = await fetch(`${bridgeUrl}/health`, { headers: { Origin: 'https://evil.example' } });
        assert.equal(forbidden.status, 403);

        const health = await fetch(`${bridgeUrl}/health`, { headers: { Origin: 'null' } });
        assert.equal(health.status, 200);
        assert.equal(health.headers.get('access-control-allow-origin'), 'null');
        assert.equal(health.headers.get('access-control-allow-private-network'), 'true');
        const hJson = await health.json();
        assert.equal(hJson.config.readyToPublish, true);

        const draftRes = await fetch(`${bridgeUrl}/drafts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'null' },
            body: JSON.stringify({
                mode: 'carousel',
                title: 'Borrador Bridge',
                caption: 'Hola desde bridge',
                slides: [
                    { name: '01.jpg', dataUrl: makeJpegDataUrl('b1'), altText: 'Uno' },
                    { name: '02.jpg', dataUrl: makeJpegDataUrl('b2'), altText: 'Dos' }
                ]
            })
        });
        assert.equal(draftRes.status, 201);
        const listRes = await (await fetch(`${bridgeUrl}/drafts`)).json();
        assert.equal(listRes.drafts.length, 1);

        const pubRes = await fetch(`${bridgeUrl}/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'null' },
            body: JSON.stringify({
                mode: 'carousel',
                caption: 'Publicado vía puente',
                dryRun: false,
                slides: [
                    { name: '01.jpg', dataUrl: makeJpegDataUrl('p1'), altText: 'P1' },
                    { name: '02.jpg', dataUrl: makeJpegDataUrl('p2'), altText: 'P2' }
                ]
            })
        });
        assert.equal(pubRes.status, 200);
        const pubJson = await pubRes.json();
        assert.equal(pubJson.ok, true);
        assert.equal(pubJson.postId, 'pub_p1');
        assert.equal(pubJson.cleanedPublicIds.length, 2);
    } finally {
        await new Promise(r => bridge.close(r));
        await mock.close();
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

// ---- 7. Proceso real stdio MCP ------------------------------------------------------------------------
test('mcp-server stdio: initialize, tools/list (5 tools), instagram_status y dry_run real con archivo JPEG', async () => {
    const tmp = makeTempDir();
    const jpg1 = path.join(tmp, 'slide1.jpg');
    const jpg2 = path.join(tmp, 'slide2.jpg');
    fs.writeFileSync(jpg1, makeFakeJpeg('m1'));
    fs.writeFileSync(jpg2, makeFakeJpeg('m2'));

    const serverPath = path.join(__dirname, '..', 'mcp-instagram', 'mcp-server.js');
    const proc = spawn(process.execPath, [serverPath], {
        env: Object.assign({}, process.env, { IG_ACCESS_TOKEN: '', IG_USER_ID: '', IG_OUTBOX_DIR: tmp }),
        stdio: ['pipe', 'pipe', 'pipe']
    });

    const responses = [];
    let stdoutBuf = '';
    proc.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8');
        let idx;
        while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
            const line = stdoutBuf.slice(0, idx).trim();
            stdoutBuf = stdoutBuf.slice(idx + 1);
            if (line) responses.push(JSON.parse(line));
        }
    });

    const waitCount = (n) => new Promise((resolve, reject) => {
        const deadline = Date.now() + 5000;
        const tick = () => {
            if (responses.length >= n) resolve();
            else if (Date.now() > deadline) reject(new Error(`Timeout esperando ${n} respuestas MCP (recibidas: ${responses.length})`));
            else setTimeout(tick, 20);
        };
        tick();
    });

    try {
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } } }) + '\n');
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');
        proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'instagram_status', arguments: {} } }) + '\n');
        proc.stdin.write(JSON.stringify({
            jsonrpc: '2.0',
            id: 4,
            method: 'tools/call',
            params: {
                name: 'instagram_publish_carousel',
                arguments: {
                    images: [jpg1, jpg2],
                    caption: 'Test MCP dry run',
                    dry_run: true
                }
            }
        }) + '\n');

        await waitCount(4);

        const r1 = responses.find(r => r.id === 1);
        assert.equal(r1.result.serverInfo.name, 'atelier-instagram-mcp');

        const r2 = responses.find(r => r.id === 2);
        const names = r2.result.tools.map(t => t.name);
        assert.equal(names.length, MCP_TOOLS.length);
        assert.deepEqual(names, [
            'instagram_status',
            'instagram_publish_carousel',
            'instagram_publish_stories',
            'instagram_list_drafts',
            'instagram_publish_draft'
        ]);

        const r3 = responses.find(r => r.id === 3);
        const statusJson = JSON.parse(r3.result.content[0].text);
        assert.equal(statusJson.ok, false);
        assert.equal(statusJson.config.readyToPublish, false);

        const r4 = responses.find(r => r.id === 4);
        const dryJson = JSON.parse(r4.result.content[0].text);
        assert.equal(dryJson.ok, true);
        assert.equal(dryJson.dryRun, true);
        assert.equal(dryJson.mode, 'carousel');
        assert.equal(dryJson.slideCount, 2);
    } finally {
        proc.kill();
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});
