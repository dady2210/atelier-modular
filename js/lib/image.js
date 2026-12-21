// Utilidades de imagen. Las funciones puras (geometría, filtros por píxel, metadatos PNG) se prueban
// con Node; las que usan canvas solo existen en el navegador.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    /** Reduce (w,h) para que el lado mayor no supere max. Nunca amplía. */
    function fitWithin(w, h, max) {
        const longest = Math.max(w, h);
        if (!(longest > max)) return { w, h };
        const k = max / longest;
        return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
    }

    /** Factor de escala para exportar a un DPI dado desde puntos de diseño (72 pt/pulgada), con tope por lado. */
    function computeExportScale(designW, designH, dpi = 300, maxDimension = 8000) {
        return Math.min(dpi / 72, maxDimension / Math.max(designW, designH));
    }

    /** Recorte "cover" con punto focal [0..1] y zoom (>=1): rectángulo de origen que llena un destino cw×ch. */
    function coverRect(iw, ih, cw, ch, focalX = 0.5, focalY = 0.5, zoom = 1) {
        const z = Math.max(1, Number.isFinite(zoom) ? zoom : 1);
        const fx = Math.max(0, Math.min(1, Number.isFinite(focalX) ? focalX : 0.5));
        const fy = Math.max(0, Math.min(1, Number.isFinite(focalY) ? focalY : 0.5));
        const r = Math.max(cw / iw, ch / ih) * z;
        const sw = cw / r;
        const sh = ch / r;
        return {
            sx: Math.max(0, Math.min(iw - sw, (iw - sw) * fx)),
            sy: Math.max(0, Math.min(ih - sh, (ih - sh) * fy)),
            sw,
            sh
        };
    }

    /** Ajuste "contain" centrado dentro de cw×ch sin recortar la imagen (opcionalmente con zoom >= 1). */
    function containRect(iw, ih, cw, ch, zoom = 1) {
        const z = Math.max(1, Number.isFinite(zoom) ? zoom : 1);
        const scale = Math.min(cw / Math.max(1, iw), ch / Math.max(1, ih)) * z;
        const dw = Math.max(1, iw * scale);
        const dh = Math.max(1, ih * scale);
        return {
            dx: (cw - dw) / 2,
            dy: (ch - dh) / 2,
            dw,
            dh
        };
    }

    function hexToRgbArray(hex) {
        let c = String(hex).replace('#', '');
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        const n = parseInt(c, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    /**
     * Aplica el tratamiento editorial directamente sobre los píxeles (RGBA), replicando el CSS:
     *  - bw:      grayscale(100%) contrast(135%)
     *  - duotone: grayscale + contraste/brillo, mezclado con la tinta (multiply sobre papel blanco, screen sobre negro)
     */
    function processPixels(data, mode, accentRgb = [245, 158, 11], onBlackPaper = false) {
        if (mode !== 'bw' && mode !== 'duotone') return data;
        const contrast = mode === 'bw' ? 1.35 : (onBlackPaper ? 1.5 : 1.4);
        const brightness = mode === 'bw' ? 1 : (onBlackPaper ? 1.1 : 0.95);
        const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

        for (let i = 0; i < data.length; i += 4) {
            let g = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            g = clamp(((g / 255 - 0.5) * contrast + 0.5) * 255);
            g = clamp(g * brightness);
            if (mode === 'bw') {
                data[i] = data[i + 1] = data[i + 2] = g;
            } else if (onBlackPaper) {
                for (let k = 0; k < 3; k++) data[i + k] = 255 - ((255 - g) * (255 - accentRgb[k])) / 255;
            } else {
                for (let k = 0; k < 3; k++) data[i + k] = (g * accentRgb[k]) / 255;
            }
        }
        return data;
    }

    // --- Metadatos PNG: pHYs (densidad) para que el archivo declare 300 DPI reales ---
    let CRC_TABLE = null;
    function crc32(bytes) {
        if (!CRC_TABLE) {
            CRC_TABLE = new Uint32Array(256);
            for (let n = 0; n < 256; n++) {
                let c = n;
                for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
                CRC_TABLE[n] = c >>> 0;
            }
        }
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    }

    /** Inserta/sustituye el chunk pHYs de un PNG (Uint8Array). Devuelve un Uint8Array nuevo. */
    function setPngDpi(png, dpi) {
        const sig = [137, 80, 78, 71, 13, 10, 26, 10];
        if (png.length < 33 || sig.some((b, i) => png[i] !== b)) return png;

        const ppm = Math.round(dpi / 0.0254);
        const chunk = new Uint8Array(21); // longitud(4) + tipo(4) + datos(9) + crc(4)
        const view = new DataView(chunk.buffer);
        view.setUint32(0, 9);
        chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
        view.setUint32(8, ppm);
        view.setUint32(12, ppm);
        chunk[16] = 1; // unidad: metro
        view.setUint32(17, crc32(chunk.subarray(4, 17)));

        // Quita un pHYs previo y lo coloca justo tras IHDR (offset 8 + 25).
        const parts = [png.subarray(0, 33), chunk];
        let pos = 33;
        const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
        while (pos + 12 <= png.length) {
            const len = dv.getUint32(pos);
            const type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7]);
            const end = pos + 12 + len;
            if (type !== 'pHYs') parts.push(png.subarray(pos, end));
            pos = end;
        }
        const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
        let o = 0;
        for (const p of parts) { out.set(p, o); o += p.length; }
        return out;
    }

    // --- Solo navegador ---------------------------------------------------------------------------
    const hasDom = typeof document !== 'undefined';

    const pendingImages = new Set();

    function loadImageElement(src) {
        if (!src) return Promise.reject(new Error('Imagen vacía'));
        return new Promise((resolve, reject) => {
            const img = new Image();
            pendingImages.add(img);
            const done = (fn, arg) => {
                img.onload = null;
                img.onerror = null;
                pendingImages.delete(img);
                fn(arg);
            };
            if (!src.startsWith('data:') && !src.startsWith('blob:')) img.crossOrigin = 'anonymous';
            img.onload = () => done(resolve, img);
            img.onerror = () => done(reject, new Error('No se pudo cargar la imagen'));
            img.src = src;
            if (img.complete && img.naturalWidth > 0) done(resolve, img);
        });
    }

    /** Lee un archivo, lo reduce a maxDim y lo devuelve como data URL (WebP si el navegador lo soporta, si no JPEG). */
    async function downscaleImageFile(file, maxDim = 1600, quality = 0.85) {
        if (!hasDom) throw new Error('Solo disponible en el navegador');
        if (!file || !/^image\//.test(file.type)) throw new Error('El archivo no es una imagen');

        const objectUrl = URL.createObjectURL(file);
        try {
            const img = await loadImageElement(objectUrl);
            const { w, h } = fitWithin(img.naturalWidth, img.naturalHeight, maxDim);
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, w, h);

            let out = canvas.toDataURL('image/webp', quality);
            if (!out.startsWith('data:image/webp')) {
                // Sin alfa en JPEG: se rellena de blanco.
                const flat = document.createElement('canvas');
                flat.width = w; flat.height = h;
                const fctx = flat.getContext('2d');
                fctx.fillStyle = '#ffffff';
                fctx.fillRect(0, 0, w, h);
                fctx.drawImage(canvas, 0, 0);
                out = flat.toDataURL('image/jpeg', quality);
            }
            return out;
        } finally {
            URL.revokeObjectURL(objectUrl);
        }
    }

    /**
     * Renderiza un <img> ya recortado ("cover") al tamaño de su caja × scale con el tratamiento aplicado.
     * Devuelve un data URL PNG. Sirve para exportar respetando filtros sin depender de CSS filter/blend.
     */
    async function bakeImageToCanvas(img, scale, mode, accentHex, onBlackPaper, matte = null, riso = null) {
        const w = img.offsetWidth;
        const h = img.offsetHeight;
        if (!w || !h) return null;

        const source = await loadImageElement(img.currentSrc || img.src);
        const cw = Math.round(w * scale);
        const ch = Math.round(h * scale);
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        if (matte) { ctx.fillStyle = matte; ctx.fillRect(0, 0, cw, ch); } // formatos sin transparencia
        const fx = img.dataset && img.dataset.focalX !== undefined ? parseFloat(img.dataset.focalX) : 0.5;
        const fy = img.dataset && img.dataset.focalY !== undefined ? parseFloat(img.dataset.focalY) : 0.5;
        const zoom = img.dataset && img.dataset.zoom !== undefined ? parseFloat(img.dataset.zoom) : 1;
        const fit = img.dataset && img.dataset.fit === 'contain' ? 'contain' : 'cover';
        const effectiveMode = (img.dataset && img.dataset.filter && img.dataset.filter !== 'inherit')
            ? img.dataset.filter
            : mode;
        if (fit === 'contain') {
            const { dx, dy, dw, dh } = containRect(source.naturalWidth, source.naturalHeight, cw, ch, zoom);
            ctx.drawImage(source, 0, 0, source.naturalWidth, source.naturalHeight, dx, dy, dw, dh);
        } else {
            const { sx, sy, sw, sh } = coverRect(source.naturalWidth, source.naturalHeight, cw, ch, fx, fy, zoom);
            ctx.drawImage(source, sx, sy, sw, sh, 0, 0, cw, ch);
        }

        if (riso && riso.enabled && typeof composeRisoOverprint === 'function' && effectiveMode !== 'normal') {
            const data = ctx.getImageData(0, 0, cw, ch);
            const composed = composeRisoOverprint(data.data, cw, ch, riso.inks, {
                offsetXPx: Math.round((riso.offsetXMm || 0) * 2.8346 * scale),
                offsetYPx: Math.round((riso.offsetYMm || 0) * 2.8346 * scale),
                opacity: riso.opacity !== undefined ? riso.opacity : 0.88,
                grain: riso.grain !== false,
                paperRgb: riso.paperRgb || [255, 255, 255]
            });
            data.data.set(composed);
            ctx.putImageData(data, 0, 0);
        } else if (effectiveMode === 'bw' || effectiveMode === 'duotone') {
            const data = ctx.getImageData(0, 0, cw, ch);
            processPixels(data.data, effectiveMode, hexToRgbArray(accentHex), onBlackPaper);
            ctx.putImageData(data, 0, 0);
        }
        // Esquinas redondeadas (fotos libres): máscara con transparencia; con matte se rellena el fondo detrás.
        const radiusPct = img.dataset && img.dataset.radius !== undefined ? parseFloat(img.dataset.radius) : 0;
        if (radiusPct > 0 && typeof ctx.roundRect === 'function') {
            const r = Math.min(cw, ch) * Math.min(50, radiusPct) / 100;
            ctx.globalCompositeOperation = 'destination-in';
            ctx.fillStyle = '#000000';
            ctx.beginPath();
            ctx.roundRect(0, 0, cw, ch, r);
            ctx.fill();
            ctx.globalCompositeOperation = 'source-over';
            if (matte) {
                ctx.globalCompositeOperation = 'destination-over';
                ctx.fillStyle = matte;
                ctx.fillRect(0, 0, cw, ch);
                ctx.globalCompositeOperation = 'source-over';
            }
        }
        return canvas;
    }

    /** Igual que bakeImageToCanvas pero devuelve un data URL (PNG, o JPEG con fondo blanco). */
    async function bakeImageElement(img, scale, mode, accentHex, onBlackPaper, mime = 'image/png', quality = 0.92, riso = null) {
        const canvas = await bakeImageToCanvas(img, scale, mode, accentHex, onBlackPaper, mime === 'image/jpeg' ? '#ffffff' : null, riso);
        if (!canvas) return null;
        return mime === 'image/jpeg' ? canvas.toDataURL('image/jpeg', quality) : canvas.toDataURL('image/png');
    }

    return {
        fitWithin,
        computeExportScale,
        coverRect,
        containRect,
        hexToRgbArray,
        processPixels,
        crc32,
        setPngDpi,
        loadImageElement,
        downscaleImageFile,
        bakeImageToCanvas,
        bakeImageElement
    };
});
