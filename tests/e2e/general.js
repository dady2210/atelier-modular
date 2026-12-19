const { launch, APP_URL, OUT } = require('./cdp.js');
const fs = require('node:fs');
const SP = OUT;
const URL = APP_URL;

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { (cond ? pass++ : fail++); console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + extra)); };

(async () => {
    const b = await launch({ width: 1440, height: 900 });
    const ev = (x) => b.evaluate(x);
    try {
        await b.goto(URL);
        check('carga sin errores', b.errors().length === 0, JSON.stringify(b.errors()));

        // 1. Temáticas ---------------------------------------------------------------------------
        const themeResult = await ev(`(() => {
            const out = {};
            for (const key of Object.keys(EDITORIAL_THEMES)) {
                const before = JSON.stringify([state.modules.quote.text, state.modules.colophon.title, state.modules.masthead.pub, state.modules.body1.text]);
                switchEditorialTheme(key, true);
                const after = JSON.stringify([state.modules.quote.text, state.modules.colophon.title, state.modules.masthead.pub, state.modules.body1.text]);
                const t = EDITORIAL_THEMES[key];
                out[key] = {
                    quoteFromTheme: t.quotes.some(q => q.text === state.modules.quote.text),
                    colophonFromTheme: t.colophons.some(c => c.title === state.modules.colophon.title),
                    mastheadFromTheme: t.mastheads.some(m => m.pub === state.modules.masthead.pub),
                    deckFromTheme: t.decks.includes(state.modules.deck.text),
                    headlineFromTheme: t.headlines.includes(state.modules.headline.text),
                    accent: state.accentColor === t.accent,
                    cells: document.querySelectorAll('.module-cell').length
                };
            }
            return JSON.stringify(out);
        })()`);
        const themes = JSON.parse(themeResult);
        for (const [k, v] of Object.entries(themes)) {
            check(`temática ${k}: aplica todos los módulos`, v.quoteFromTheme && v.colophonFromTheme && v.mastheadFromTheme && v.deckFromTheme && v.headlineFromTheme && v.accent && v.cells === 8, JSON.stringify(v));
        }
        check('sin errores tras cambiar temáticas', b.errors().length === 0, JSON.stringify(b.errors()));

        // 2. Atajos con Ctrl ----------------------------------------------------------------------
        const keys = JSON.parse(await ev(`(() => {
            const fire = (init) => { const e = new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)); window.dispatchEvent(e); return e.defaultPrevented; };
            return JSON.stringify({
                ctrlR: fire({ key: 'r', ctrlKey: true }),
                ctrlP: fire({ key: 'p', ctrlKey: true }),
                ctrlS: fire({ key: 's', ctrlKey: true }),
                ctrlE: fire({ key: 'e', ctrlKey: true }),
                metaR: fire({ key: 'r', metaKey: true }),
                altR: fire({ key: 'r', altKey: true }),
                plainT: fire({ key: 't' }),
                plainR: fire({ key: 'r' })
            });
        })()`));
        check('Ctrl+R/P/S/E no se interceptan', !keys.ctrlR && !keys.ctrlP && !keys.ctrlS && !keys.ctrlE && !keys.metaR && !keys.altR, JSON.stringify(keys));
        check('R y T sin modificador sí funcionan', keys.plainR && keys.plainT, JSON.stringify(keys));

        // 3. Seguridad: import con payloads --------------------------------------------------------
        const xss = JSON.parse(await ev(`(() => {
            window.__xss = 0;
            const evil = { state: {
                gap: 10,
                modules: {
                    headline: { text: '<img src=x onerror="window.__xss=1"> TITULAR' },
                    masthead: { pub: '"><img src=x onerror="window.__xss=2">', issue: '<b onmouseover=1>i</b>', date: 'd', meta: 'm' },
                    heroImg: { url: 'javascript:window.__xss=3', caption: '<script>window.__xss=4<\\/script>' },
                    secondaryImg: { url: 'https://x.test/a.png" onerror="window.__xss=5' },
                    quote: { text: '<svg onload="window.__xss=6">', author: 'a' }
                },
                currentSlots: { headline: { c: 1, cs: 4, r: 1, rs: 1 } },
                accentColor: 'red; background:url(javascript:1)'
            } };
            const blob = new Blob([JSON.stringify(evil)], { type: 'application/json' });
            const file = new File([blob], 'evil.json');
            const dt = new DataTransfer(); dt.items.add(file);
            const input = document.getElementById('project-json-input');
            input.files = dt.files;
            handleProjectImport({ target: input });
            return new Promise(res => setTimeout(() => res(JSON.stringify({
                xss: window.__xss,
                evilImgs: document.querySelectorAll('#a4-sheet [onerror], #a4-sheet svg[onload], #a4-sheet b[onmouseover], #a4-sheet script').length,
                heroUrl: state.modules.heroImg.url,
                secUrl: state.modules.secondaryImg.url,
                headline: state.modules.headline.text,
                accent: state.accentColor,
                headlineHtml: document.querySelector('[data-fit-role=headline]').innerHTML.slice(0, 120)
            })), 800));
        })()`));
        check('XSS: ningún handler se ejecutó', xss.xss === 0, JSON.stringify(xss));
        check('XSS: no hay elementos con handlers inyectados', xss.evilImgs === 0, JSON.stringify(xss));
        check('URL javascript: descartada', !/^javascript:/.test(xss.heroUrl) && !/onerror/.test(xss.secUrl), JSON.stringify(xss));
        check('texto malicioso se conserva como texto literal', xss.headline.includes('<img') && xss.headlineHtml.includes('&lt;'), xss.headlineHtml);
        check('acento inválido descartado', /^#[0-9a-f]{6}$/.test(xss.accent), xss.accent);
        await b.screenshot(SP + '/s_xss.png');

        // reset para el resto de pruebas
        await ev(`localStorage.clear()`);
        await b.goto(URL);

        // 4. Ritmo vertical ---------------------------------------------------------------------------
        const rhythm = JSON.parse(await ev(`(() => {
            const r = {};
            const fs = getBodyFontBase();
            r.fs = fs;
            setBaselineStep(14, false);
            r.a = { step: state.baselineStep, leading: state.leading, slider: document.getElementById('rng-leading').value, css: document.documentElement.style.getPropertyValue('--ed-baseline-grid') };
            onLeadingInput('1.5');
            r.b = { step: state.baselineStep, leading: state.leading, btn20: document.getElementById('btn-step-20').className.includes('amber-500/20') };
            const trackEl = document.getElementById('rng-tracking'); trackEl.value = '0.05'; applyTypographySettings();
            r.c = { step: state.baselineStep, leading: state.leading };
            const bodyEl = document.querySelector('[data-fit-role=body-copy]');
            r.d = { lh: getComputedStyle(bodyEl).lineHeight, fsz: getComputedStyle(bodyEl).fontSize };
            return JSON.stringify(r);
        })()`));
        check('botón de paso 14px fija línea base e interlineado derivado', rhythm.a.step === 14 && Math.abs(rhythm.a.leading - 14 / rhythm.fs) < 0.01 && rhythm.a.css === '14px', JSON.stringify(rhythm.a));
        check('slider de interlineado mueve la línea base', rhythm.b.step === Math.round(rhythm.fs * 1.5) && rhythm.b.btn20, JSON.stringify(rhythm.b));
        check('cambiar tracking ya no pisa la línea base', rhythm.c.step === rhythm.b.step && rhythm.c.leading === rhythm.b.leading, JSON.stringify(rhythm.c));
        check('cuerpo asentado: line-height = paso de línea base', parseFloat(rhythm.d.lh) === rhythm.b.step, JSON.stringify(rhythm.d));

        // 5. Deshacer / rehacer ----------------------------------------------------------------------
        const hist = JSON.parse(await ev(`(async () => {
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            const out = {};
            await sleep(500); flushSave();
            out.start = { size: docHistory.size(), accent: state.accentColor };
            setAccentColor('#2563eb', 'Azul Klein'); await sleep(600);
            setAccentColor('#059669', 'Verde Editorial'); await sleep(600);
            out.afterChanges = { size: docHistory.size(), accent: state.accentColor, undo: !document.getElementById('btn-undo').disabled };
            undo();
            out.u1 = { accent: state.accentColor, css: document.documentElement.style.getPropertyValue('--ed-accent'), redo: !document.getElementById('btn-redo').disabled };
            undo();
            out.u2 = { accent: state.accentColor };
            redo(); redo();
            out.r2 = { accent: state.accentColor };
            // un cambio tras deshacer descarta el futuro
            undo(); setImageFilter('bw'); await sleep(600);
            out.branch = { redoDisabled: document.getElementById('btn-redo').disabled, filter: state.imageFilter };
            // ráfaga de slider = una sola entrada
            const before = docHistory.size();
            const gap = document.getElementById('rng-gap');
            for (const v of [12, 14, 16, 18]) { gap.value = v; applyGridMetrics(); }
            await sleep(600);
            out.burst = { added: docHistory.size() - before, gap: state.gap };
            undo();
            out.burstUndo = { gap: state.gap, sliderValue: document.getElementById('rng-gap').value };
            // atajos
            const prevAccent = state.accentColor;
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, cancelable: true }));
            out.shortcut = { changed: state.gap !== out.burstUndo.gap || state.imageFilter !== 'bw' };
            return JSON.stringify(out);
        })()`));
        check('historial inicial = 1 entrada', hist.start.size >= 1, JSON.stringify(hist.start));
        check('cada cambio espaciado crea una entrada', hist.afterChanges.size === hist.start.size + 2 && hist.afterChanges.undo, JSON.stringify(hist.afterChanges));
        check('deshacer restaura estado y CSS', hist.u1.accent === '#2563eb' && hist.u1.css === '#2563eb' && hist.u1.redo, JSON.stringify(hist.u1));
        check('segundo deshacer', hist.u2.accent === '#f59e0b' || hist.u2.accent !== '#2563eb', JSON.stringify(hist.u2));
        check('rehacer x2 vuelve al final', hist.r2.accent === '#059669', JSON.stringify(hist.r2));
        check('nuevo cambio tras deshacer descarta el futuro', hist.branch.redoDisabled && hist.branch.filter === 'bw', JSON.stringify(hist.branch));
        check('ráfaga de slider = 1 entrada de historial', hist.burst.added === 1 && hist.burst.gap === 18, JSON.stringify(hist.burst));
        check('deshacer sincroniza el slider', hist.burstUndo.gap !== 18 && String(hist.burstUndo.gap) === hist.burstUndo.sliderValue, JSON.stringify(hist.burstUndo));
        check('Ctrl+Z deshace', hist.shortcut.changed, JSON.stringify(hist.shortcut));

        // 6. Persistencia con debounce ------------------------------------------------------------------
        const persist = JSON.parse(await ev(`(async () => {
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            localStorage.removeItem(STORAGE_KEY);
            let writes = 0;
            const orig = Storage.prototype.setItem;
            Storage.prototype.setItem = function (k, v) { if (k === STORAGE_KEY) writes++; return orig.call(this, k, v); };
            const gap = document.getElementById('rng-gap');
            for (let i = 0; i < 20; i++) { gap.value = 2 + (i % 10) * 2; applyGridMetrics(); }
            const immediately = localStorage.getItem(STORAGE_KEY);
            await sleep(700);
            Storage.prototype.setItem = orig;
            return JSON.stringify({ writes, immediately: immediately === null, saved: localStorage.getItem(STORAGE_KEY) !== null });
        })()`));
        check('20 cambios seguidos = 1 escritura diferida', persist.writes === 1 && persist.immediately && persist.saved, JSON.stringify(persist));

        // 7. Reducción de imágenes ----------------------------------------------------------------------
        const img = JSON.parse(await ev(`(async () => {
            const c = document.createElement('canvas'); c.width = 4200; c.height = 2800;
            const ctx = c.getContext('2d');
            const g = ctx.createLinearGradient(0, 0, 4200, 2800); g.addColorStop(0, '#f59e0b'); g.addColorStop(1, '#2563eb');
            ctx.fillStyle = g; ctx.fillRect(0, 0, 4200, 2800);
            for (let i = 0; i < 400; i++) { ctx.fillStyle = 'hsl(' + (i * 7) + ',70%,50%)'; ctx.fillRect((i * 97) % 4000, (i * 53) % 2600, 120, 90); }
            const blob = await new Promise(r => c.toBlob(r, 'image/png'));
            const file = new File([blob], 'grande.png', { type: 'image/png' });
            const url = await downscaleImageFile(file, 1600, 0.85);
            const im = await loadImageElement(url);
            // ruta completa por el input
            const dt = new DataTransfer(); dt.items.add(file);
            const input = document.getElementById('global-image-input'); input.files = dt.files;
            triggerImageUpload && (ui.activeUploadTarget = 'heroImg');
            await processImageUpload({ target: input });
            return JSON.stringify({ origBytes: blob.size, outLen: url.length, w: im.naturalWidth, h: im.naturalHeight, mime: url.slice(5, url.indexOf(';')), stored: state.modules.heroImg.url.slice(0, 22), storedLen: state.modules.heroImg.url.length });
        })()`));
        check('imagen 4200×2800 → máx 1600 px', Math.max(img.w, img.h) === 1600 && img.w / img.h > 1.49 && img.w / img.h < 1.51, JSON.stringify(img));
        check('imagen guardada como data URL comprimida', img.stored.startsWith('data:image/') && img.storedLen < img.origBytes, JSON.stringify(img));

        // 8. Hoja fija: la composición no depende de la ventana ------------------------------------------------
        const snap = async () => JSON.parse(await ev(`JSON.stringify({
            scale: view.scale, sheet: [a4 = document.getElementById('a4-sheet').offsetWidth, document.getElementById('a4-sheet').offsetHeight],
            body: (() => { const e = document.querySelector('[data-fit-role=body-copy]'); const s = getComputedStyle(e); return [s.fontSize, s.lineHeight, e.style.paddingTop]; })(),
            head: (() => { const e = document.querySelector('[data-fit-role=headline]'); const s = getComputedStyle(e); return [s.fontSize, s.lineHeight, e.style.paddingTop]; })(),
            deck: getComputedStyle(document.querySelector('[data-fit-role=deck-copy]')).fontSize,
            lines: (() => { const e = document.querySelector('[data-fit-role=body-copy]'); return Math.round(e.scrollHeight / parseFloat(getComputedStyle(e).lineHeight)); })()
        })`));
        await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await b.sleep(500);
        const big = await snap();
        await b.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 640, deviceScaleFactor: 1, mobile: false });
        await b.sleep(700);
        const small = await snap();
        await b.screenshot(SP + '/s_small.png');
        await b.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
        await b.sleep(500);
        check('hoja de tamaño fijo 595×842 en cualquier ventana', big.sheet[0] === 595 && big.sheet[1] === 842 && small.sheet[0] === 595 && small.sheet[1] === 842, JSON.stringify([big.sheet, small.sheet]));
        check('la escala de vista cambia con la ventana', big.scale > small.scale + 0.05, JSON.stringify([big.scale, small.scale]));
        check('tipografía idéntica en ventana grande y pequeña', JSON.stringify([big.body, big.head, big.deck, big.lines]) === JSON.stringify([small.body, small.head, small.deck, small.lines]), JSON.stringify([big, small]));

        check('sin errores durante las pruebas', b.errors().length === 0, JSON.stringify(b.errors()));
    } catch (e) {
        fail++; console.log('FALLO GENERAL', e.stack || e.message); console.log(JSON.stringify(b.errors()));
    }
    console.log(`\nRESULTADO: ${pass} ok, ${fail} fallos`);
    b.close();
})();
