# Kit de marca de KRON

Identidad visual de @kronstudio.ar. Abre `guia-de-marca.html` para verla completa.

- `logo/`: `principal-*` (úsalo por defecto), `herramienta-*` (con cursor), `ornamental-*` (solo grande), `horizontal-*`, avatares de Instagram y `comparativa.html` con las propuestas.
- `elementos/`: vectores SVG en los colores de la marca (manchas, garabato, flecha, asterisco, esquinas de corchete, semitono, rejilla…).
- `fuente/`: `trazo-bruto.json` (K vectorizada desde la imagen de Instagram, 320 px) y `logo.json` (datos que usa el collage de Atelier).
- `ejemplos/`: placas generadas con el kit.

Regenerar: `node kit-marca/generar.js && node kit-marca/elementos.js && node kit-marca/guia.js`.

Atelier lo usa con `"kit": true` en `marca.json`: el sello del collage es el logo, las marcas de esquina son corchetes, la cabecera dice KRON, el pie el @usuario y la leyenda lleva la firma.

**Pendiente:** el logo se trazó de una imagen de 320 px. Con el archivo original (vector o PNG grande) conviene volver a trazar la K con más precisión: ejecutar `node kit-marca/trazar.js kit-marca/fuente/trazo-bruto.json ruta/al/logo.png` y regenerar.
