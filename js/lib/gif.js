// Codificador GIF89a animado puro en JavaScript (LZW + paleta fija 256 colores + dithering Bayer 4×4).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function () {

    // Paleta global de 256 colores: cubo RGB 6×6×6 (216) + rampa de grises finos (40)
    const GLOBAL_PALETTE = (() => {
        const pal = new Uint8Array(256 * 3);
        let p = 0;
        for (let r = 0; r < 6; r++) {
            for (let g = 0; g < 6; g++) {
                for (let b = 0; b < 6; b++) {
                    pal[p++] = r * 51;
                    pal[p++] = g * 51;
                    pal[p++] = b * 51;
                }
            }
        }
        for (let i = 0; i < 40; i++) {
            const v = Math.round((i * 255) / 39);
            pal[p++] = v;
            pal[p++] = v;
            pal[p++] = v;
        }
        return pal;
    })();

    const BAYER_4X4 = [
        -7.5, 0.5, -5.5, 2.5,
        4.5, -3.5, 6.5, -1.5,
        -4.5, 3.5, -6.5, 1.5,
        7.5, -0.5, 5.5, -2.5
    ];

    /** Cuantiza un fotograma RGBA a índices 0..255 de la paleta global. */
    function quantizeRgbaFrame(rgba, width, height) {
        const out = new Uint8Array(width * height);
        const clamp = (v) => (v < 0 ? 0 : (v > 255 ? 255 : v));
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                const o = idx * 4;
                const dither = BAYER_4X4[((y & 3) << 2) | (x & 3)] * 2.2;
                const a = rgba[o + 3] / 255;
                const r = clamp(Math.round((rgba[o] * a + 255 * (1 - a)) + dither));
                const g = clamp(Math.round((rgba[o + 1] * a + 255 * (1 - a)) + dither));
                const b = clamp(Math.round((rgba[o + 2] * a + 255 * (1 - a)) + dither));
                const maxC = Math.max(r, g, b);
                const minC = Math.min(r, g, b);
                if (maxC - minC <= 12) {
                    const lum = Math.round((r + g + b) / 3);
                    out[idx] = 216 + Math.min(39, Math.round((lum * 39) / 255));
                } else {
                    const ri = Math.round((r * 5) / 255);
                    const gi = Math.round((g * 5) / 255);
                    const bi = Math.round((b * 5) / 255);
                    out[idx] = ri * 36 + gi * 6 + bi;
                }
            }
        }
        return out;
    }

    function lzwEncode(indices, minCodeSize = 8) {
        const clearCode = 1 << minCodeSize;
        const eoiCode = clearCode + 1;
        const out = [];
        let codeSize = minCodeSize + 1;
        let nextCode = eoiCode + 1;
        let dict = new Map();

        let bitBuf = 0;
        let bitCount = 0;
        const writeCode = (code) => {
            bitBuf |= (code << bitCount);
            bitCount += codeSize;
            while (bitCount >= 8) {
                out.push(bitBuf & 0xff);
                bitBuf >>>= 8;
                bitCount -= 8;
            }
        };

        const resetDict = () => {
            dict.clear();
            codeSize = minCodeSize + 1;
            nextCode = eoiCode + 1;
        };

        writeCode(clearCode);
        let prefix = indices[0];
        for (let i = 1; i < indices.length; i++) {
            const k = indices[i];
            const key = (prefix << 8) | k;
            const hit = dict.get(key);
            if (hit !== undefined) {
                prefix = hit;
            } else {
                writeCode(prefix);
                if (nextCode < 4096) {
                    dict.set(key, nextCode++);
                    if (nextCode === (1 << codeSize) + 1 && codeSize < 12) codeSize++;
                } else {
                    writeCode(clearCode);
                    resetDict();
                }
                prefix = k;
            }
        }
        writeCode(prefix);
        writeCode(eoiCode);
        if (bitCount > 0) out.push(bitBuf & 0xff);

        // Empaquetar en sub-bloques de máximo 255 bytes
        const blocks = [minCodeSize];
        for (let i = 0; i < out.length; i += 255) {
            const slice = out.slice(i, i + 255);
            blocks.push(slice.length);
            for (const byte of slice) blocks.push(byte);
        }
        blocks.push(0);
        return blocks;
    }

    /** Codifica una secuencia de buffers RGBA (mismo width×height) en un GIF89a animado en bucle. */
    function encodeAnimatedGif(frames, width, height, { delayCs = 50, loop = 0 } = {}) {
        if (!Array.isArray(frames) || !frames.length) throw new Error('Sin fotogramas para codificar GIF');
        const bytes = [];
        const pushStr = (s) => { for (let i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i)); };
        const pushU16 = (v) => { bytes.push(v & 0xff, (v >> 8) & 0xff); };

        // Cabecera GIF89a + Logical Screen Descriptor (bit TCT=1, colorRes=7, GCT size=7 -> 256)
        pushStr('GIF89a');
        pushU16(width);
        pushU16(height);
        bytes.push(0xf7, 0x00, 0x00);

        // Global Color Table (768 bytes)
        for (let i = 0; i < GLOBAL_PALETTE.length; i++) bytes.push(GLOBAL_PALETTE[i]);

        // Extensión NETSCAPE2.0 para reproducción en bucle infinito (loop = 0)
        bytes.push(0x21, 0xff, 0x0b);
        pushStr('NETSCAPE2.0');
        bytes.push(0x03, 0x01);
        pushU16(Math.max(0, loop | 0));
        bytes.push(0x00);

        const delay = Math.max(2, Math.min(6000, Math.round(delayCs)));
        for (const frame of frames) {
            // Graphic Control Extension
            bytes.push(0x21, 0xf9, 0x04, 0x04);
            pushU16(delay);
            bytes.push(0x00, 0x00);

            // Image Descriptor
            bytes.push(0x2c);
            pushU16(0);
            pushU16(0);
            pushU16(width);
            pushU16(height);
            bytes.push(0x00);

            const indices = frame instanceof Uint8Array && frame.length === width * height
                ? frame
                : quantizeRgbaFrame(frame, width, height);
            const lzw = lzwEncode(indices, 8);
            for (const b of lzw) bytes.push(b);
        }

        bytes.push(0x3b); // Tráiler GIF
        return new Uint8Array(bytes);
    }

    return { encodeAnimatedGif, quantizeRgbaFrame, GLOBAL_PALETTE };
});
